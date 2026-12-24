using System.Security.Claims;
using BIDADYUManagement.Application.Auth.Dtos;
using BIDADYUManagement.Application.Auth.Services;
using BIDADYUManagement.Domain.Entities.Auth;
using BIDADYUManagement.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BIDADYUManagement.Api.Controllers;

[Route("api/[controller]")]
[ApiController]
public class AuthController : ControllerBase
{
    // Eski sürümlerin kurulum şifresi; kaynak kodda yayımlandığı için güvenli sayılmaz.
    private const string PublishedDefaultPassword = "Admin123!";
    private const int MinPasswordLength = 10;

    private readonly ApplicationDbContext _context;
    private readonly ITokenService _tokenService;
    private readonly IPasswordService _passwordService;
    private readonly IConfiguration _configuration;

    public AuthController(ApplicationDbContext context, ITokenService tokenService, IPasswordService passwordService, IConfiguration configuration)
    {
        _context = context;
        _tokenService = tokenService;
        _passwordService = passwordService;
        _configuration = configuration;
    }

    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthResponseDto>> Login([FromBody] LoginRequestDto request)
    {
        var user = await UsersWithRoles().FirstOrDefaultAsync(u => u.Username == request.Username && u.IsActive);

        if (user == null || !_passwordService.VerifyPassword(request.Password, user.PasswordHash))
        {
            return Unauthorized(new { Message = "Kullanıcı adı veya şifre hatalı." });
        }

        var response = IssueTokens(user);
        response.MustChangePassword = request.Password == PublishedDefaultPassword;
        await _context.SaveChangesAsync();
        return Ok(response);
    }

    [HttpPost("refresh")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthResponseDto>> RefreshToken([FromBody] RefreshTokenRequestDto request)
    {
        var activeToken = await _context.RefreshTokens
            .Include(rt => rt.User)
            .ThenInclude(u => u.UserRoles)
            .ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(rt => rt.Token == request.RefreshToken && rt.ExpiresAt > DateTime.UtcNow && rt.RevokedAt == null);

        if (activeToken == null || !activeToken.User.IsActive)
        {
            return Unauthorized(new { Message = "Oturum geçersiz veya süresi dolmuş." });
        }

        var response = IssueTokens(activeToken.User);
        activeToken.RevokedAt = DateTime.UtcNow;
        activeToken.RevokedReason = "Yenilendi";
        activeToken.ReplacedByToken = response.RefreshToken;
        await _context.SaveChangesAsync();
        return Ok(response);
    }

    [HttpPost("change-password")]
    [Authorize]
    public async Task<ActionResult<AuthResponseDto>> ChangePassword([FromBody] ChangePasswordRequestDto request)
    {
        if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
        var user = await UsersWithRoles().FirstOrDefaultAsync(u => u.Id == userId && u.IsActive);
        if (user == null) return Unauthorized();

        if (!_passwordService.VerifyPassword(request.CurrentPassword, user.PasswordHash))
            return BadRequest(new { Message = "Mevcut şifre hatalı." });
        if (request.NewPassword.Length < MinPasswordLength)
            return BadRequest(new { Message = $"Yeni şifre en az {MinPasswordLength} karakter olmalı." });
        if (request.NewPassword == request.CurrentPassword)
            return BadRequest(new { Message = "Yeni şifre mevcut şifreden farklı olmalı." });

        user.PasswordHash = _passwordService.HashPassword(request.NewPassword);

        // Diğer cihazlardaki oturumları kapat
        var now = DateTime.UtcNow;
        foreach (var token in await _context.RefreshTokens.Where(rt => rt.UserId == userId && rt.RevokedAt == null).ToListAsync())
        {
            token.RevokedAt = now;
            token.RevokedReason = "Şifre değiştirildi";
        }

        var response = IssueTokens(user);
        await _context.SaveChangesAsync();
        return Ok(response);
    }

    private IQueryable<User> UsersWithRoles() =>
        _context.Users.Include(u => u.UserRoles).ThenInclude(ur => ur.Role);

    /// <summary>Token çifti üretir ve yenileme token'ını ekler; kaydetmek çağırana aittir.</summary>
    private AuthResponseDto IssueTokens(User user)
    {
        var roles = user.UserRoles.Select(ur => ur.Role.Name).ToList();
        var refreshToken = _tokenService.GenerateRefreshToken();

        _context.RefreshTokens.Add(new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            Token = refreshToken,
            ExpiresAt = DateTime.UtcNow.AddDays(_configuration.GetValue("JwtSettings:RefreshTokenExpirationDays", 7))
        });

        return new AuthResponseDto
        {
            AccessToken = _tokenService.GenerateAccessToken(user, roles),
            RefreshToken = refreshToken,
            ExpiresAt = DateTime.UtcNow.AddMinutes(_configuration.GetValue("JwtSettings:AccessTokenExpirationMinutes", 15)),
            User = new UserDto
            {
                Id = user.Id,
                Username = user.Username,
                Email = user.Email,
                FirstName = user.FirstName,
                LastName = user.LastName,
                Roles = roles
            }
        };
    }
}
