using BIDADYUManagement.Domain.Entities.Base;

namespace BIDADYUManagement.Domain.Entities.Auth;

public class User : SoftDeletableEntity
{
    public string Username { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    /// <summary>Kurumdaki unvan; yetki vermez</summary>
    public string? Title { get; set; }
    /// <summary>Baktığı arıza türleri, virgülle ayrılmış (TicketCategories)</summary>
    public string Areas { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    /// <summary>Şifreyi yönetici verdiyse kullanıcı ilk girişte değiştirir</summary>
    public bool MustChangePassword { get; set; }
    public DateTime? LastLoginAt { get; set; }

    // Navigation
    public ICollection<UserRole> UserRoles { get; set; } = new List<UserRole>();
    public ICollection<RefreshToken> RefreshTokens { get; set; } = new List<RefreshToken>();
}
