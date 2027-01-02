using System.Net.Mail;
using System.Security.Claims;
using BIDADYUManagement.Api.Security;
using BIDADYUManagement.Application.Auth;
using BIDADYUManagement.Application.Auth.Dtos;
using BIDADYUManagement.Application.Auth.Services;
using BIDADYUManagement.Domain.Entities.Auth;
using BIDADYUManagement.Domain.Entities.System;
using BIDADYUManagement.Domain.Enums;
using BIDADYUManagement.Infrastructure.Data;
using BIDADYUManagement.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace BIDADYUManagement.Api.Controllers;

[Route("api/[controller]")]
[ApiController]
public class AuthController : ControllerBase
{
    public const string RateLimitPolicy = "auth";

    // Eski sürümlerin kurulum şifresi; kaynak kodda yayımlandığı için güvenli sayılmaz.
    private const string PublishedDefaultPassword = "Admin123!";
    private const string Rotated = "Yenilendi";
    private const int ResetLinkMinutes = 30;

    // Kullanıcı bulunamadığında da aynı süre harcansın diye doğrulanan geçersiz özet
    private static readonly string DummyHash = BCrypt.Net.BCrypt.HashPassword(Guid.NewGuid().ToString());

    private readonly ApplicationDbContext _context;
    private readonly ITokenService _tokenService;
    private readonly IPasswordService _passwordService;
    private readonly IConfiguration _configuration;
    private readonly RecaptchaVerifier _recaptcha;
    private readonly LoginThrottle _throttle;
    private readonly EmailSender _email;

    public AuthController(
        ApplicationDbContext context,
        ITokenService tokenService,
        IPasswordService passwordService,
        IConfiguration configuration,
        RecaptchaVerifier recaptcha,
        LoginThrottle throttle,
        EmailSender email)
    {
        _context = context;
        _tokenService = tokenService;
        _passwordService = passwordService;
        _configuration = configuration;
        _recaptcha = recaptcha;
        _throttle = throttle;
        _email = email;
    }

    /// <summary>Giriş ekranının ihtiyaç duyduğu, gizli olmayan ayarlar.</summary>
    [HttpGet("config")]
    [AllowAnonymous]
    public async Task<IActionResult> GetConfig() => Ok(new
    {
        RecaptchaSiteKey = (await _recaptcha.GetSettingsAsync())?.SiteKey,
        PasswordResetEnabled = await _email.GetSettingsAsync() != null
    });

    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicy)]
    public async Task<ActionResult<AuthResponseDto>> Login([FromBody] LoginRequestDto request)
    {
        if (await CheckRecaptchaAsync(request.RecaptchaToken) is { } rejected) return rejected;

        var user = await FindByAccountAsync(request.Username);
        var throttleKey = user?.Id.ToString() ?? request.Username.Trim().ToLowerInvariant();
        if (_throttle.IsLocked(throttleKey)) return TooManyFailures();

        var passwordMatches = _passwordService.VerifyPassword(request.Password, user?.PasswordHash ?? DummyHash);
        if (user == null || !passwordMatches)
        {
            var locked = _throttle.RegisterFailure(throttleKey);
            Audit(user, "LOGIN", locked ? "Hatalı şifre, hesap geçici olarak kilitlendi" : "Hatalı kullanıcı adı veya şifre");
            await _context.SaveChangesAsync();
            return locked ? TooManyFailures() : Unauthorized(new { Message = "Kullanıcı adı veya şifre hatalı." });
        }

        _throttle.Reset(throttleKey);
        user.LastLoginAt = DateTime.UtcNow;
        Audit(user, "LOGIN");
        var response = IssueTokens(user);
        await _context.SaveChangesAsync();
        return Ok(response);
    }

    [HttpPost("refresh")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthResponseDto>> RefreshToken([FromBody] RefreshTokenRequestDto request)
    {
        var now = DateTime.UtcNow;
        var hash = _tokenService.HashToken(request.RefreshToken);
        var token = await _context.RefreshTokens
            .Include(rt => rt.User)
            .ThenInclude(u => u.UserRoles)
            .ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(rt => rt.TokenHash == hash);

        // Yenilenmiş bir token'ın sonradan tekrar kullanılması çalındığını gösterir.
        // Aynı anda yenileyen sekmeler için bir dakika tolerans var.
        if (token is { RevokedReason: Rotated } && token.RevokedAt < now.AddMinutes(-1))
        {
            await RevokeSessionsAsync(token.UserId, "Eski token yeniden kullanıldı");
            Audit(token.User, "REFRESH_TOKEN_REUSE", "Kullanılmış yenileme token'ı gönderildi; oturumlar kapatıldı");
            await _context.SaveChangesAsync();
        }

        if (token == null || token.RevokedAt != null || token.ExpiresAt <= now || !token.User.IsActive)
        {
            return Unauthorized(new { Message = "Oturum geçersiz veya süresi dolmuş." });
        }

        var response = IssueTokens(token.User);
        token.RevokedAt = now;
        token.RevokedReason = Rotated;
        await _context.SaveChangesAsync();
        return Ok(response);
    }

    [HttpPost("logout")]
    [AllowAnonymous]
    public async Task<IActionResult> Logout([FromBody] RefreshTokenRequestDto request)
    {
        var hash = _tokenService.HashToken(request.RefreshToken);
        await _context.RefreshTokens
            .Where(rt => rt.TokenHash == hash && rt.RevokedAt == null)
            .ExecuteUpdateAsync(s => s
                .SetProperty(rt => rt.RevokedAt, DateTime.UtcNow)
                .SetProperty(rt => rt.RevokedReason, "Çıkış yapıldı"));
        return NoContent();
    }

    [HttpPost("forgot-password")]
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicy)]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequestDto request)
    {
        var emailSettings = await _email.GetSettingsAsync();
        if (emailSettings == null)
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { Message = "E-posta gönderimi henüz ayarlanmamış. Sistem yöneticinize başvurun." });
        if (await CheckRecaptchaAsync(request.RecaptchaToken) is { } rejected) return rejected;

        var user = await FindByAccountAsync(request.Account);
        var now = DateTime.UtcNow;

        // Art arda istekle kullanıcının posta kutusu doldurulamasın
        var recentlySent = user != null &&
            await _context.PasswordResetTokens.AnyAsync(t => t.UserId == user.Id && t.CreatedAt > now.AddMinutes(-2));

        if (user != null && !string.IsNullOrWhiteSpace(user.Email) && !recentlySent)
        {
            await _context.PasswordResetTokens.Where(t => t.UserId == user.Id).ExecuteDeleteAsync();

            var token = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32));
            _context.PasswordResetTokens.Add(new PasswordResetToken
            {
                UserId = user.Id,
                TokenHash = _tokenService.HashToken(token),
                ExpiresAt = now.AddMinutes(ResetLinkMinutes)
            });
            Audit(user, "PASSWORD_RESET_REQUEST");
            await _context.SaveChangesAsync();

            // Adres istekten değil ayardan alınır; yoksa sahte Host başlığıyla bağlantı başka siteye yönlendirilebilir.
            // Token '#' sonrasında olduğu için sunucu loglarına düşmez.
            await _email.QueueAsync(user.Email, "BİDADYU şifre sıfırlama",
                $"""
                Merhaba {user.FirstName},

                {user.Username} hesabı için şifre sıfırlama isteği aldık. Yeni şifre belirlemek için bağlantıyı açın:

                {emailSettings.PublicUrl}/#sifre-sifirla?token={token}

                Bağlantı {ResetLinkMinutes} dakika geçerlidir ve bir kez kullanılabilir.
                Bu isteği siz yapmadıysanız iletiyi dikkate almayın; şifreniz değişmez.
                """);
        }

        return Ok(new { Message = "Bilgiler kayıtlıysa sıfırlama bağlantısı e-posta adresine gönderildi." });
    }

    [HttpPost("reset-password")]
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicy)]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequestDto request)
    {
        var invalidLink = BadRequest(new { Message = "Bağlantı geçersiz veya süresi dolmuş. Yeni bir bağlantı isteyin." });
        var now = DateTime.UtcNow;
        var hash = _tokenService.HashToken(request.Token);

        var reset = await _context.PasswordResetTokens.AsNoTracking()
            .FirstOrDefaultAsync(t => t.TokenHash == hash && t.UsedAt == null && t.ExpiresAt > now);
        if (reset == null) return invalidLink;
        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == reset.UserId && u.IsActive);
        if (user == null) return invalidLink;

        if (CheckNewPassword(request.NewPassword, user) is { } problem) return BadRequest(new { Message = problem });

        // Aynı bağlantıyla eşzamanlı iki istekten yalnızca biri geçer
        var claimed = await _context.PasswordResetTokens
            .Where(t => t.Id == reset.Id && t.UsedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.UsedAt, now));
        if (claimed == 0) return invalidLink;

        user.PasswordHash = _passwordService.HashPassword(request.NewPassword);
        user.MustChangePassword = false;
        await RevokeSessionsAsync(user.Id, "Şifre sıfırlandı");
        Audit(user, "PASSWORD_RESET");
        await _context.SaveChangesAsync();
        _throttle.Reset(user.Id.ToString());
        await NotifyPasswordChangedAsync(user);
        return Ok(new { Message = "Şifreniz değiştirildi. Yeni şifrenizle giriş yapabilirsiniz." });
    }

    [HttpPost("change-password")]
    [Authorize]
    [EnableRateLimiting(RateLimitPolicy)]
    public async Task<ActionResult<AuthResponseDto>> ChangePassword([FromBody] ChangePasswordRequestDto request)
    {
        var user = await CurrentUserAsync();
        if (user == null) return Unauthorized();
        if (await CheckCurrentPasswordAsync(user, request.CurrentPassword) is { } rejected) return rejected;
        if (CheckNewPassword(request.NewPassword, user) is { } problem) return BadRequest(new { Message = problem });

        user.PasswordHash = _passwordService.HashPassword(request.NewPassword);
        user.MustChangePassword = false;
        await RevokeSessionsAsync(user.Id, "Şifre değiştirildi");
        await _context.PasswordResetTokens.Where(t => t.UserId == user.Id).ExecuteDeleteAsync();
        Audit(user, "PASSWORD_CHANGE");
        var response = IssueTokens(user);
        await _context.SaveChangesAsync();
        await NotifyPasswordChangedAsync(user);
        return Ok(response);
    }

    /// <summary>
    /// Sunucuyu başka bilgisayara taşıma kodu. Kod bütün kayıtları ve anahtarları verdiği için şifre yeniden sorulur.
    /// </summary>
    [HttpPost("server-move-code")]
    [Authorize(Roles = Roles.SuperAdmin)]
    [EnableRateLimiting(RateLimitPolicy)]
    public async Task<IActionResult> CreateServerMoveCode([FromBody] ServerMoveCodeRequest request, [FromServices] ServerMove move)
    {
        if (!move.Available) return NotFound();
        if (!Request.IsPrivate()) return BadRequest(new { Message = "Kod yalnızca HTTPS bağlantısında alınabilir." });
        var user = await CurrentUserAsync();
        if (user == null) return Unauthorized();
        if (user.MustChangePassword) return BadRequest(new { Message = "Önce şifrenizi değiştirin." });
        if (await CheckCurrentPasswordAsync(user, request.CurrentPassword) is { } rejected) return rejected;

        Audit(user, "SERVER_MOVE_CODE");
        await _context.SaveChangesAsync();
        Response.Headers.CacheControl = "no-store";
        return Ok(new { Code = move.Create(), ValidMinutes = ServerMove.ValidMinutes });
    }

    [HttpPut("email")]
    [Authorize]
    [EnableRateLimiting(RateLimitPolicy)]
    public async Task<IActionResult> ChangeEmail([FromBody] ChangeEmailRequestDto request)
    {
        var user = await CurrentUserAsync();
        if (user == null) return Unauthorized();

        var email = request.Email.Trim().ToLowerInvariant();
        if (!MailAddress.TryCreate(email, out var parsed) || parsed.Address != email || !parsed.Host.Contains('.'))
            return BadRequest(new { Message = "Geçerli bir e-posta adresi girin." });
        if (await CheckCurrentPasswordAsync(user, request.CurrentPassword) is { } rejected) return rejected;
        if (await _context.Users.IgnoreQueryFilters().AnyAsync(u => u.Id != user.Id && u.Email.ToLower() == email))
            return BadRequest(new { Message = "Bu e-posta adresi başka bir hesapta kullanılıyor." });

        var previous = user.Email;
        user.Email = email;
        await _context.PasswordResetTokens.Where(t => t.UserId == user.Id).ExecuteDeleteAsync();
        Audit(user, "EMAIL_CHANGE");
        await _context.SaveChangesAsync();

        if (previous != email)
        {
            await _email.QueueAsync(email, "BİDADYU e-posta adresiniz kaydedildi",
                $"{user.Username} hesabının şifre sıfırlama bağlantıları artık bu adrese gönderilecek.");
            await _email.QueueAsync(previous, "BİDADYU e-posta adresiniz değiştirildi",
                $"{user.Username} hesabının e-posta adresi değiştirildi. Bu işlemi siz yapmadıysanız hemen sistem yöneticinize başvurun.");
        }
        return Ok(new { user.Email });
    }

    private IQueryable<User> UsersWithRoles() =>
        _context.Users.Include(u => u.UserRoles).ThenInclude(ur => ur.Role);

    private async Task<User?> FindByAccountAsync(string account)
    {
        account = account.Trim();
        if (account.Length == 0) return null;
        var email = account.ToLowerInvariant();
        return await UsersWithRoles().FirstOrDefaultAsync(u => u.IsActive && u.Username == account)
            ?? await UsersWithRoles().FirstOrDefaultAsync(u => u.IsActive && u.Email.ToLower() == email);
    }

    private async Task<User?> CurrentUserAsync() =>
        Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)
            ? await UsersWithRoles().FirstOrDefaultAsync(u => u.Id == userId && u.IsActive)
            : null;

    private async Task<ActionResult?> CheckRecaptchaAsync(string? token) => await _recaptcha.VerifyAsync(token) switch
    {
        RecaptchaResult.Passed => null,
        RecaptchaResult.Failed => BadRequest(new { Message = "\"Ben robot değilim\" doğrulamasını tamamlayın." }),
        _ => StatusCode(StatusCodes.Status503ServiceUnavailable, new { Message = "Robot doğrulama hizmetine ulaşılamıyor. Biraz sonra yeniden deneyin." })
    };

    /// <summary>Açık kalmış bir oturumdan şifre denenmesin diye bu denemeler de hesabın sayacına yazılır.</summary>
    private async Task<ActionResult?> CheckCurrentPasswordAsync(User user, string password)
    {
        var key = user.Id.ToString();
        if (_throttle.IsLocked(key)) return TooManyFailures();
        if (_passwordService.VerifyPassword(password, user.PasswordHash)) return null;

        _throttle.RegisterFailure(key);
        Audit(user, "PASSWORD_CONFIRM", "Mevcut şifre hatalı girildi");
        await _context.SaveChangesAsync();
        return BadRequest(new { Message = "Mevcut şifre hatalı." });
    }

    private string? CheckNewPassword(string newPassword, User user) =>
        PasswordPolicy.Validate(newPassword, user.Username)
        ?? (_passwordService.VerifyPassword(newPassword, user.PasswordHash) ? "Yeni şifre eskisinden farklı olmalı." : null);

    private ObjectResult TooManyFailures() => StatusCode(StatusCodes.Status429TooManyRequests, new
    {
        Message = $"Çok fazla hatalı deneme yapıldı. {LoginThrottle.LockMinutes} dakika sonra yeniden deneyin veya şifrenizi sıfırlayın."
    });

    private Task RevokeSessionsAsync(Guid userId, string reason) =>
        _context.RefreshTokens
            .Where(rt => rt.UserId == userId && rt.RevokedAt == null)
            .ExecuteUpdateAsync(s => s
                .SetProperty(rt => rt.RevokedAt, DateTime.UtcNow)
                .SetProperty(rt => rt.RevokedReason, reason));

    private Task NotifyPasswordChangedAsync(User user) =>
        _email.QueueAsync(user.Email, "BİDADYU şifreniz değiştirildi",
            $"{user.Username} hesabının şifresi değiştirildi. Bu işlemi siz yapmadıysanız hemen sistem yöneticinize başvurun.");

    /// <summary>Denetim kaydı ekler; kaydetmek çağırana aittir.</summary>
    private void Audit(User? user, string action, string? failure = null) => _context.AuditLogs.Add(new AuditLog
    {
        UserId = user?.Id,
        // Bulunamayan ad yazılmaz: kullanıcı yanlışlıkla bu alana şifresini girmiş olabilir
        UserName = user?.Username ?? "(bilinmeyen)",
        Action = action,
        EntityType = nameof(Domain.Entities.Auth.User),
        EntityId = user?.Id.ToString(),
        // Bilgi amaçlıdır; doğrudan API'ye bağlanan biri X-Real-IP başlığını uydurabilir
        IpAddress = Request.Headers["X-Real-IP"].FirstOrDefault() ?? HttpContext.Connection.RemoteIpAddress?.ToString(),
        UserAgent = Request.Headers.UserAgent.ToString(),
        IsSuccess = failure == null,
        FailureReason = failure
    });

    /// <summary>Token çifti üretir ve yenileme token'ını ekler; kaydetmek çağırana aittir.</summary>
    private AuthResponseDto IssueTokens(User user)
    {
        var roles = user.UserRoles.Select(ur => ur.Role.Name).ToList();
        var refreshToken = _tokenService.GenerateRefreshToken();
        var mustChangePassword = user.MustChangePassword || _passwordService.VerifyPassword(PublishedDefaultPassword, user.PasswordHash);

        _context.RefreshTokens.Add(new RefreshToken
        {
            UserId = user.Id,
            TokenHash = _tokenService.HashToken(refreshToken),
            ExpiresAt = DateTime.UtcNow.AddDays(_configuration.GetValue("JwtSettings:RefreshTokenExpirationDays", 7))
        });

        return new AuthResponseDto
        {
            AccessToken = _tokenService.GenerateAccessToken(user, roles, mustChangePassword),
            RefreshToken = refreshToken,
            ExpiresAt = DateTime.UtcNow.AddMinutes(_configuration.GetValue("JwtSettings:AccessTokenExpirationMinutes", 15)),
            MustChangePassword = mustChangePassword,
            User = new UserDto
            {
                Id = user.Id,
                Username = user.Username,
                Email = user.Email,
                FirstName = user.FirstName,
                LastName = user.LastName,
                Title = user.Title,
                Roles = roles
            }
        };
    }
}

public record ServerMoveCodeRequest(string CurrentPassword);
