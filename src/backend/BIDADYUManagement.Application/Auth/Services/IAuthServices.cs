using BIDADYUManagement.Domain.Entities.Auth;

namespace BIDADYUManagement.Application.Auth.Services;

public interface ITokenService
{
    /// <summary>Bu bilgiyi taşıyan token, şifre değişene kadar yalnızca hesap işlemlerine izin verir.</summary>
    const string MustChangePasswordClaim = "must_change_password";

    string GenerateAccessToken(User user, IEnumerable<string> roles, bool mustChangePassword);
    string GenerateRefreshToken();
    string HashToken(string token);
}

public interface IPasswordService
{
    string HashPassword(string password);
    bool VerifyPassword(string password, string hash);
}
