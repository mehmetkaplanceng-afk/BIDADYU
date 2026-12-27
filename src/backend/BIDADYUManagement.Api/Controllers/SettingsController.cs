using System.Net.Mail;
using System.Security.Claims;
using BIDADYUManagement.Api.Security;
using BIDADYUManagement.Domain.Entities.System;
using BIDADYUManagement.Domain.Enums;
using BIDADYUManagement.Infrastructure.Data;
using BIDADYUManagement.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BIDADYUManagement.Api.Controllers;

/// <summary>
/// E-posta ve reCAPTCHA ayarları. Sıfırlama iletilerinin nereden geçeceğini belirlediği için yalnızca
/// SuperAdmin erişir. Kayıtlı şifre ve gizli anahtar hiçbir yanıtta geri dönmez.
/// </summary>
[Route("api/[controller]")]
[ApiController]
[Authorize(Roles = Roles.SuperAdmin)]
public class SettingsController : ControllerBase
{
    private readonly ApplicationDbContext _context;
    private readonly SettingsStore _settings;
    private readonly EmailSender _email;
    private readonly RecaptchaVerifier _recaptcha;
    private readonly ILogger<SettingsController> _logger;

    public SettingsController(
        ApplicationDbContext context, SettingsStore settings, EmailSender email, RecaptchaVerifier recaptcha, ILogger<SettingsController> logger)
    {
        _context = context;
        _settings = settings;
        _email = email;
        _recaptcha = recaptcha;
        _logger = logger;
    }

    [HttpGet]
    public async Task<IActionResult> Get()
    {
        var email = await _settings.GetAsync<EmailSettings>();
        var recaptcha = await _settings.GetAsync<RecaptchaSettings>();
        return Ok(new
        {
            Email = email == null ? null : new { email.Host, email.Port, email.Username, email.From, email.PublicUrl, HasPassword = email.Password.Length > 0 },
            RecaptchaSiteKey = recaptcha?.SiteKey
        });
    }

    [HttpPut("email")]
    public async Task<IActionResult> SaveEmail([FromBody] SaveEmailSettingsRequest request)
    {
        var host = request.Host.Trim();
        var username = request.Username?.Trim() ?? "";
        var from = request.From.Trim();
        var publicUrl = request.PublicUrl.Trim().TrimEnd('/');

        if (Uri.CheckHostName(host) == UriHostNameType.Unknown) return BadRequest(new { Message = "Geçerli bir sunucu adresi girin." });
        if (request.Port is < 1 or > 65535) return BadRequest(new { Message = "Geçerli bir port girin." });
        if (!MailAddress.TryCreate(from, out var address) || address.Address != from)
            return BadRequest(new { Message = "Geçerli bir gönderen adresi girin." });
        if (!Uri.TryCreate(publicUrl, UriKind.Absolute, out var url) || (url.Scheme != "http" && url.Scheme != "https") || url.Query != "" || url.Fragment != "")
            return BadRequest(new { Message = "Panel adresi http:// veya https:// ile başlamalı." });

        var password = request.Password ?? "";
        if (username.Length > 0 && password.Length == 0)
        {
            // Kayıtlı şifre yalnızca aynı sunucu ve hesapla kullanılır; yoksa başka bir sunucuya gönderilebilirdi
            var current = await _settings.GetAsync<EmailSettings>();
            if (current == null || current.Host != host || current.Port != request.Port || current.Username != username || current.Password.Length == 0)
                return BadRequest(new { Message = "E-posta hesabının şifresini girin." });
            password = current.Password;
        }

        await _settings.SetAsync(new EmailSettings(host, request.Port, username, username.Length > 0 ? password : "", from, publicUrl), UserId);
        return await SavedAsync("EMAIL_SETTINGS_CHANGE");
    }

    [HttpDelete("email")]
    public async Task<IActionResult> DeleteEmail()
    {
        await _settings.SetAsync<EmailSettings>(null, UserId);
        return await SavedAsync("EMAIL_SETTINGS_DELETE");
    }

    /// <summary>Kayıtlı ayarlarla, isteği yapan kullanıcının kendi adresine deneme iletisi gönderir.</summary>
    [HttpPost("email/test")]
    public async Task<IActionResult> TestEmail()
    {
        var settings = await _settings.GetAsync<EmailSettings>();
        if (settings == null) return BadRequest(new { Message = "Önce e-posta ayarlarını kaydedin." });
        var to = await _context.Users.Where(u => u.Id == UserId).Select(u => u.Email).FirstOrDefaultAsync();
        if (string.IsNullOrWhiteSpace(to)) return BadRequest(new { Message = "Hesabınızda e-posta adresi yok. Sol alttaki \"E-posta adresi\" bağlantısından ekleyin." });

        try
        {
            await _email.SendAsync(settings, to, "BİDADYU deneme iletisi", "E-posta ayarları çalışıyor. Şifre sıfırlama bağlantıları bu adresten gönderilecek.");
            return Ok(new { Message = $"Deneme iletisi {to} adresine gönderildi." });
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Deneme iletisi gönderilemedi.");
            return BadRequest(new
            {
                Message = ex switch
                {
                    MailKit.Security.AuthenticationException => "Sunucu kullanıcı adını veya şifreyi kabul etmedi.",
                    MailKit.Security.SslHandshakeException => "Güvenli bağlantı kurulamadı. Port numarasını ve sunucunun sertifikasını kontrol edin.",
                    NotSupportedException => "Sunucu bu portta şifreli bağlantıyı desteklemiyor. 587 veya 465 portunu deneyin.",
                    System.Net.Sockets.SocketException or OperationCanceledException or TimeoutException => "Sunucuya bağlanılamadı. Adresi, portu ve güvenlik duvarını kontrol edin.",
                    MailKit.CommandException => $"Sunucu iletiyi kabul etmedi: {ex.Message}",
                    _ => "İleti gönderilemedi. Ayrıntı sunucu loglarında."
                }
            });
        }
    }

    /// <summary>
    /// Anahtarlar, yeni site anahtarıyla çözülmüş bir doğrulama Google'da geçmeden kaydedilmez;
    /// yanlış anahtar herkesi giriş ekranının dışında bırakırdı.
    /// </summary>
    [HttpPut("recaptcha")]
    public async Task<IActionResult> SaveRecaptcha([FromBody] SaveRecaptchaSettingsRequest request)
    {
        var siteKey = request.SiteKey.Trim();
        var secretKey = request.SecretKey.Trim();
        if (siteKey.Length == 0 || secretKey.Length == 0) return BadRequest(new { Message = "İki anahtarı da girin." });
        if (siteKey == secretKey) return BadRequest(new { Message = "Site anahtarı ile gizli anahtar aynı olamaz." });

        var problem = await _recaptcha.VerifyAsync(secretKey, request.RecaptchaToken) switch
        {
            RecaptchaResult.Passed => null,
            RecaptchaResult.InvalidSecret => "Google gizli anahtarı kabul etmedi. Anahtarı yeniden kopyalayın.",
            RecaptchaResult.Unavailable => "Google'a ulaşılamadı. Sunucunun internet bağlantısını kontrol edin.",
            _ => "Doğrulama geçmedi. Kutuyu yeniden işaretleyin; sürerse iki anahtarın aynı kayda ait olduğunu kontrol edin."
        };
        if (problem != null) return BadRequest(new { Message = problem });

        await _settings.SetAsync(new RecaptchaSettings(siteKey, secretKey), UserId);
        return await SavedAsync("RECAPTCHA_SETTINGS_CHANGE");
    }

    [HttpDelete("recaptcha")]
    public async Task<IActionResult> DeleteRecaptcha()
    {
        await _settings.SetAsync<RecaptchaSettings>(null, UserId);
        return await SavedAsync("RECAPTCHA_SETTINGS_DELETE");
    }

    private Guid? UserId => Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    private async Task<IActionResult> SavedAsync(string action)
    {
        _context.AuditLogs.Add(new AuditLog
        {
            UserId = UserId,
            UserName = User.Identity?.Name ?? "",
            Action = action,
            EntityType = nameof(SystemSetting),
            IpAddress = Request.Headers["X-Real-IP"].FirstOrDefault() ?? HttpContext.Connection.RemoteIpAddress?.ToString(),
            UserAgent = Request.Headers.UserAgent.ToString()
        });
        await _context.SaveChangesAsync();
        return NoContent();
    }
}

public class SaveEmailSettingsRequest
{
    public string Host { get; set; } = string.Empty;
    public int Port { get; set; } = 587;
    public string? Username { get; set; }
    /// <summary>Boşsa kayıtlı şifre korunur</summary>
    public string? Password { get; set; }
    public string From { get; set; } = string.Empty;
    public string PublicUrl { get; set; } = string.Empty;
}

public class SaveRecaptchaSettingsRequest
{
    public string SiteKey { get; set; } = string.Empty;
    public string SecretKey { get; set; } = string.Empty;
    public string? RecaptchaToken { get; set; }
}
