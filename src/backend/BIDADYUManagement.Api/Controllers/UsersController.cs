using System.Net.Mail;
using System.Text.RegularExpressions;
using BIDADYUManagement.Api.Security;
using BIDADYUManagement.Application.Auth;
using BIDADYUManagement.Application.Auth.Services;
using BIDADYUManagement.Domain.Entities.Auth;
using BIDADYUManagement.Domain.Enums;
using BIDADYUManagement.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BIDADYUManagement.Api.Controllers;

/// <summary>
/// Kullanıcı yönetimi. SuperAdmin hesaplarına yalnızca SuperAdmin dokunabilir ve bu yetkiyi yalnızca o verebilir.
/// Kimse kendi yetkisini değiştiremez veya kendini kapatamaz; böylece panelde her zaman bir SuperAdmin kalır.
/// </summary>
[Route("api/[controller]")]
[ApiController]
[Authorize(Roles = Roles.SuperAdmin + "," + Roles.SystemAdmin)]
public partial class UsersController : ControllerBase
{
    private readonly ApplicationDbContext _context;
    private readonly IPasswordService _passwordService;
    private readonly LoginThrottle _throttle;

    public UsersController(ApplicationDbContext context, IPasswordService passwordService, LoginThrottle throttle)
    {
        _context = context;
        _passwordService = passwordService;
        _throttle = throttle;
    }

    [HttpGet]
    public async Task<IActionResult> GetUsers()
    {
        var users = await _context.Users
            .OrderBy(u => u.Username)
            .Select(u => new
            {
                u.Id,
                u.Username,
                u.Email,
                u.FirstName,
                u.LastName,
                u.Title,
                u.Areas,
                u.IsActive,
                u.LastLoginAt,
                u.MustChangePassword,
                Roles = u.UserRoles.Select(ur => ur.Role.Name).ToList()
            })
            .ToListAsync();

        return Ok(users.Select(u => new
        {
            u.Id, u.Username, u.Email, u.FirstName, u.LastName, u.Title, u.IsActive, u.LastLoginAt, u.MustChangePassword, u.Roles,
            Areas = u.Areas.Split(',', StringSplitOptions.RemoveEmptyEntries)
        }));
    }

    [HttpPost]
    public async Task<IActionResult> CreateUser([FromBody] CreateUserRequest request)
    {
        var username = request.Username.Trim().ToLowerInvariant();
        if (!UsernamePattern().IsMatch(username))
            return BadRequest(new { Message = "Kullanıcı adı 3-50 karakter olmalı; harf (a-z), rakam, nokta, tire ve alt çizgi kullanılabilir." });
        if (PasswordPolicy.Validate(request.Password, username) is { } problem) return BadRequest(new { Message = problem });
        if (await _context.Users.IgnoreQueryFilters().AnyAsync(u => u.Username.ToLower() == username))
            return BadRequest(new { Message = "Bu kullanıcı adı zaten kullanılıyor." });

        var user = new User
        {
            Username = username,
            PasswordHash = _passwordService.HashPassword(request.Password),
            MustChangePassword = true,
            CreatedBy = User.GetUserId()
        };
        if (await ApplyAsync(user, request) is { } rejected) return rejected;

        _context.Users.Add(user);
        _context.AddAudit(HttpContext, AuditActions.CreateUser, nameof(Domain.Entities.Auth.User), user.Id, $"{username}, {request.Role}");
        await _context.SaveChangesAsync();
        return CreatedAtAction(nameof(GetUsers), new { id = user.Id }, new { user.Id, user.Username });
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateUser(Guid id, [FromBody] UpdateUserRequest request)
    {
        var user = await _context.Users.Include(u => u.UserRoles).ThenInclude(ur => ur.Role).FirstOrDefaultAsync(u => u.Id == id);
        if (user == null) return NotFound();
        if (!CanManage(user)) return Forbidden("Tam yetkili bir hesabı yalnızca tam yetkili kullanıcı değiştirebilir.");
        if (id == User.GetUserId() && (!request.IsActive || user.UserRoles.All(ur => ur.Role.Name != request.Role)))
            return BadRequest(new { Message = "Kendi yetkinizi değiştiremez veya hesabınızı kapatamazsınız." });

        if (await ApplyAsync(user, request) is { } rejected) return rejected;
        user.IsActive = request.IsActive;
        user.UpdatedAt = DateTime.UtcNow;
        user.UpdatedBy = User.GetUserId();
        if (!user.IsActive) await CloseAccessAsync(user.Id, "Hesap kapatıldı");

        _context.AddAudit(HttpContext, AuditActions.UpdateUser, nameof(Domain.Entities.Auth.User), id, $"{user.Username}, {request.Role}, {(user.IsActive ? "etkin" : "kapalı")}");
        await _context.SaveChangesAsync();
        if (!user.IsActive || request.Role == Roles.Viewer) await _context.ReleaseTicketsAsync(id);
        return NoContent();
    }

    /// <summary>Geçici şifre verir; kullanıcı ilk girişinde değiştirmek zorundadır.</summary>
    [HttpPost("{id}/reset-password")]
    public async Task<IActionResult> ResetPassword(Guid id, [FromBody] AdminResetPasswordRequest request)
    {
        var user = await _context.Users.Include(u => u.UserRoles).ThenInclude(ur => ur.Role).FirstOrDefaultAsync(u => u.Id == id);
        if (user == null) return NotFound();
        if (!CanManage(user)) return Forbidden("Tam yetkili bir hesabı yalnızca tam yetkili kullanıcı değiştirebilir.");
        if (id == User.GetUserId()) return BadRequest(new { Message = "Kendi şifreniz için \"Şifre değiştir\" bağlantısını kullanın." });
        if (PasswordPolicy.Validate(request.Password, user.Username) is { } problem) return BadRequest(new { Message = problem });

        user.PasswordHash = _passwordService.HashPassword(request.Password);
        user.MustChangePassword = true;
        await CloseAccessAsync(id, "Şifre yönetici tarafından sıfırlandı");
        _context.AddAudit(HttpContext, "ADMIN_PASSWORD_RESET", nameof(Domain.Entities.Auth.User), id, user.Username);
        await _context.SaveChangesAsync();
        _throttle.Reset(id.ToString());
        return NoContent();
    }

    /// <summary>Ortak alanları doğrulayıp yazar; sorun varsa gösterilecek yanıtı döner.</summary>
    private async Task<IActionResult?> ApplyAsync(User user, UserFields request)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        // İlk admin hesabı e-postasız kurulur; onun dışında adres zorunludur
        if (email != user.Email || email == "" && user.CreatedBy != null)
        {
            if (!MailAddress.TryCreate(email, out var parsed) || parsed.Address != email || !parsed.Host.Contains('.'))
                return BadRequest(new { Message = "Geçerli bir e-posta adresi girin." });
            if (await _context.Users.IgnoreQueryFilters().AnyAsync(u => u.Id != user.Id && u.Email.ToLower() == email))
                return BadRequest(new { Message = "Bu e-posta adresi başka bir hesapta kullanılıyor." });
        }
        if (string.IsNullOrWhiteSpace(request.FirstName)) return BadRequest(new { Message = "Ad girin." });
        if (request.Role == Roles.SuperAdmin && !User.IsInRole(Roles.SuperAdmin))
            return Forbidden("Tam yetkiyi yalnızca tam yetkili kullanıcı verebilir.");
        if (request.Title?.Trim().Length > 80) return BadRequest(new { Message = "Unvan en fazla 80 karakter olabilir." });
        if (request.Areas?.Any(a => !TicketCategories.All.ContainsKey(a)) == true) return BadRequest(new { Message = "Geçersiz arıza türü." });
        var role = await _context.Roles.FirstOrDefaultAsync(r => r.Name == request.Role);
        if (role == null) return BadRequest(new { Message = "Geçerli bir yetki seçin." });

        // Eski adrese gönderilmiş sıfırlama bağlantısı artık çalışmasın
        if (email != user.Email) await _context.PasswordResetTokens.Where(t => t.UserId == user.Id).ExecuteDeleteAsync();
        user.Email = email;
        user.FirstName = request.FirstName.Trim();
        user.LastName = request.LastName?.Trim() ?? "";
        user.Title = string.IsNullOrWhiteSpace(request.Title) ? null : request.Title.Trim();
        // İzleyici talebe bakamaz
        if (role.Name == Roles.Viewer) user.Areas = "";
        else if (request.Areas != null) user.Areas = string.Join(',', request.Areas.Distinct());
        if (user.UserRoles.Count != 1 || user.UserRoles.First().RoleId != role.Id)
        {
            user.UserRoles.Clear();
            user.UserRoles.Add(new UserRole { UserId = user.Id, RoleId = role.Id, Role = role, AssignedBy = User.GetUserId() });
        }
        return null;
    }

    private bool CanManage(User user) =>
        User.IsInRole(Roles.SuperAdmin) || user.UserRoles.All(ur => ur.Role.Name != Roles.SuperAdmin);

    private async Task CloseAccessAsync(Guid userId, string reason)
    {
        await _context.PasswordResetTokens.Where(t => t.UserId == userId).ExecuteDeleteAsync();
        await _context.RefreshTokens
            .Where(rt => rt.UserId == userId && rt.RevokedAt == null)
            .ExecuteUpdateAsync(s => s
                .SetProperty(rt => rt.RevokedAt, DateTime.UtcNow)
                .SetProperty(rt => rt.RevokedReason, reason));
    }

    private ObjectResult Forbidden(string message) => StatusCode(StatusCodes.Status403Forbidden, new { Message = message });

    [GeneratedRegex("^[a-z0-9._-]{3,50}$")]
    private static partial Regex UsernamePattern();
}

public abstract class UserFields
{
    public string Email { get; set; } = string.Empty;
    public string FirstName { get; set; } = string.Empty;
    public string? LastName { get; set; }
    public string? Title { get; set; }
    /// <summary>Baktığı arıza türleri; gönderilmezse değişmez</summary>
    public List<string>? Areas { get; set; }
    /// <summary>Roles sınıfındaki adlardan biri</summary>
    public string Role { get; set; } = string.Empty;
}

public class CreateUserRequest : UserFields
{
    public string Username { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
}

public class UpdateUserRequest : UserFields
{
    public bool IsActive { get; set; } = true;
}

public class AdminResetPasswordRequest
{
    public string Password { get; set; } = string.Empty;
}
