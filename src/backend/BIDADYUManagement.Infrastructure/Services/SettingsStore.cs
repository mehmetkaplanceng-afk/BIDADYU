using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using BIDADYUManagement.Domain.Entities.System;
using BIDADYUManagement.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace BIDADYUManagement.Infrastructure.Services;

public record EmailSettings(string Host, int Port, string Username, string Password, string From, string PublicUrl);

public record RecaptchaSettings(string SiteKey, string SecretKey);

/// <summary>
/// Panelden girilen ayarlar. Şifre ve gizli anahtar içerdikleri için veritabanında JWT_SECRET'tan
/// türetilen anahtarla şifrelenir; yalnızca veritabanını ele geçiren biri okuyamaz.
/// </summary>
public class SettingsStore
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<SettingsStore> _logger;
    private readonly byte[] _key;

    public SettingsStore(ApplicationDbContext context, IConfiguration configuration, ILogger<SettingsStore> logger)
    {
        _context = context;
        _logger = logger;
        var secret = configuration["JwtSettings:Secret"] ?? throw new InvalidOperationException("JwtSettings:Secret tanımlı değil.");
        _key = HKDF.DeriveKey(HashAlgorithmName.SHA256, Encoding.UTF8.GetBytes(secret), 32, info: "bidadyu-settings"u8.ToArray());
    }

    /// <summary>Kayıt yoksa veya JWT_SECRET değiştiği için çözülemiyorsa null döner.</summary>
    public async Task<T?> GetAsync<T>() where T : class
    {
        var name = typeof(T).Name;
        var value = await _context.SystemSettings.AsNoTracking().Where(s => s.Key == name).Select(s => s.Value).FirstOrDefaultAsync();
        if (value == null) return null;
        try
        {
            return JsonSerializer.Deserialize<T>(Decrypt(value, name));
        }
        catch (Exception ex) when (ex is CryptographicException or FormatException or JsonException)
        {
            _logger.LogError("{Setting} okunamadı; JWT_SECRET değiştiyse ayarı panelden yeniden girin.", name);
            return null;
        }
    }

    /// <summary>Ayarı yazar, null ise siler. Kaydetmek çağırana aittir.</summary>
    public async Task SetAsync<T>(T? settings, Guid? userId) where T : class
    {
        var name = typeof(T).Name;
        var row = await _context.SystemSettings.FirstOrDefaultAsync(s => s.Key == name);
        if (settings == null)
        {
            if (row != null) _context.SystemSettings.Remove(row);
            return;
        }
        if (row == null) _context.SystemSettings.Add(row = new SystemSetting { Key = name, IsEncrypted = true });
        row.Value = Encrypt(JsonSerializer.Serialize(settings), name);
        row.UpdatedAt = DateTime.UtcNow;
        row.UpdatedBy = userId;
    }

    private string Encrypt(string text, string name)
    {
        var nonce = RandomNumberGenerator.GetBytes(AesGcm.NonceByteSizes.MaxSize);
        var plain = Encoding.UTF8.GetBytes(text);
        var cipher = new byte[plain.Length];
        var tag = new byte[AesGcm.TagByteSizes.MaxSize];
        using var aes = new AesGcm(_key, tag.Length);
        aes.Encrypt(nonce, plain, cipher, tag, Encoding.UTF8.GetBytes(name));
        return Convert.ToBase64String([.. nonce, .. tag, .. cipher]);
    }

    private string Decrypt(string value, string name)
    {
        var data = Convert.FromBase64String(value);
        var nonceSize = AesGcm.NonceByteSizes.MaxSize;
        var tagSize = AesGcm.TagByteSizes.MaxSize;
        if (data.Length < nonceSize + tagSize) throw new FormatException();
        var plain = new byte[data.Length - nonceSize - tagSize];
        using var aes = new AesGcm(_key, tagSize);
        aes.Decrypt(data.AsSpan(0, nonceSize), data.AsSpan(nonceSize + tagSize), data.AsSpan(nonceSize, tagSize), plain, Encoding.UTF8.GetBytes(name));
        return Encoding.UTF8.GetString(plain);
    }
}
