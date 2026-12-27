using System.Text;

namespace BIDADYUManagement.Application.Auth;

public static class PasswordPolicy
{
    public const int MinLength = 10;
    private const int MaxBytes = 72; // BCrypt bundan sonrasını dikkate almaz

    /// <summary>Şifre uygunsa null, değilse kullanıcıya gösterilecek açıklama döner.</summary>
    public static string? Validate(string password, string username)
    {
        if (password.Length < MinLength) return $"Şifre en az {MinLength} karakter olmalı.";
        if (Encoding.UTF8.GetByteCount(password) > MaxBytes) return "Şifre çok uzun.";
        if (password.Distinct().Count() < 5) return "Şifre çok basit; daha çeşitli karakterler kullanın.";
        if (username.Length >= 3 && password.Contains(username, StringComparison.OrdinalIgnoreCase))
            return "Şifre kullanıcı adınızı içermemeli.";
        return null;
    }
}
