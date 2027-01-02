namespace BIDADYUManagement.Application.Auth.Dtos;

public class LoginRequestDto
{
    /// <summary>Kullanıcı adı veya e-posta adresi</summary>
    public string Username { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public string? RecaptchaToken { get; set; }
}

public class ForgotPasswordRequestDto
{
    /// <summary>Kullanıcı adı veya e-posta adresi</summary>
    public string Account { get; set; } = string.Empty;
    public string? RecaptchaToken { get; set; }
}

public class ResetPasswordRequestDto
{
    public string Token { get; set; } = string.Empty;
    public string NewPassword { get; set; } = string.Empty;
}

public class ChangePasswordRequestDto
{
    public string CurrentPassword { get; set; } = string.Empty;
    public string NewPassword { get; set; } = string.Empty;
}

public class ChangeEmailRequestDto
{
    public string CurrentPassword { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
}

public class RefreshTokenRequestDto
{
    public string RefreshToken { get; set; } = string.Empty;
}

public class AuthResponseDto
{
    public string AccessToken { get; set; } = string.Empty;
    public string RefreshToken { get; set; } = string.Empty;
    public DateTime ExpiresAt { get; set; }
    public UserDto User { get; set; } = null!;
    public bool MustChangePassword { get; set; }
}

public class UserDto
{
    public Guid Id { get; set; }
    public string Username { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string? Title { get; set; }
    public List<string> Roles { get; set; } = new List<string>();
}
