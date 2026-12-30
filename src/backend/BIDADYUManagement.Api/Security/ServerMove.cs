using System.Security.Cryptography;

namespace BIDADYUManagement.Api.Security;

/// <summary>
/// Sunucuyu başka bilgisayara taşımak için tek kullanımlık kod. Taşımayı BİDADYU Sunucu uygulaması yapar;
/// Docker kurulumunda kapalıdır.
/// </summary>
public sealed class ServerMove(bool available = false)
{
    private const string Alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // karışan I, L, O ve U yok
    private readonly object _lock = new();
    private string? _code;
    private DateTime _expiresAt;

    public const int ValidMinutes = 10;
    public bool Available => available;

    /// <summary>Yeni kod üretir, öncekini geçersiz kılar. 100 bit olduğu için denenerek bulunamaz.</summary>
    public string Create()
    {
        var code = RandomNumberGenerator.GetString(Alphabet, 20);
        lock (_lock)
        {
            _code = code;
            _expiresAt = DateTime.UtcNow.AddMinutes(ValidMinutes);
        }
        return string.Join('-', code.Chunk(5).Select(part => new string(part)));
    }

    /// <summary>Kod <paramref name="matches"/> denetiminden geçerse kullanılmış sayılır ve döndürülür.</summary>
    public string? Take(Func<string, bool> matches)
    {
        lock (_lock)
        {
            if (_code is not { } code || DateTime.UtcNow > _expiresAt || !matches(code)) return null;
            _code = null;
            return code;
        }
    }
}
