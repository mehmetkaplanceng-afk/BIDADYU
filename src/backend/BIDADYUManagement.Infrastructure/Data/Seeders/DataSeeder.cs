using BIDADYUManagement.Domain.Entities.Auth;
using BIDADYUManagement.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using System.Security.Cryptography;

namespace BIDADYUManagement.Infrastructure.Data.Seeders;

public static class DataSeeder
{
    public static async Task SeedAsync(ApplicationDbContext context, string? initialAdminPassword, ILogger logger)
    {
        if (await context.Roles.AnyAsync()) return; // Already seeded

        // 1. Roles
        var roles = new List<Role>
        {
            new Role { Id = Guid.NewGuid(), Name = Roles.SuperAdmin, Description = "Tam yetkili sistem yöneticisi" },
            new Role { Id = Guid.NewGuid(), Name = Roles.SystemAdmin, Description = "Sistem yöneticisi" },
            new Role { Id = Guid.NewGuid(), Name = Roles.ITOperator, Description = "BT Operatörü" },
            new Role { Id = Guid.NewGuid(), Name = Roles.Viewer, Description = "Sadece görüntüleme" }
        };
        await context.Roles.AddRangeAsync(roles);

        // 2. Users
        if (string.IsNullOrWhiteSpace(initialAdminPassword))
        {
            initialAdminPassword = Convert.ToHexString(RandomNumberGenerator.GetBytes(8));
            logger.LogWarning("İlk admin şifresi üretildi: {Password} (giriş yaptıktan sonra değiştirin)", initialAdminPassword);
        }

        var adminId = Guid.NewGuid();
        var adminUser = new User
        {
            Id = adminId,
            Username = "admin",
            Email = string.Empty, // İlk girişten sonra panelden eklenir
            FirstName = "Sistem",
            LastName = "Yöneticisi",
            Title = "Bilgi İşlem Daire Başkan Vekili",
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(initialAdminPassword),
            IsActive = true,
            MustChangePassword = true // kurulum şifresi ilk girişte değiştirilir
        };
        await context.Users.AddAsync(adminUser);

        var userRole = new UserRole
        {
            UserId = adminId,
            RoleId = roles.First(r => r.Name == Roles.SuperAdmin).Id,
            AssignedBy = adminId
        };
        await context.UserRoles.AddAsync(userRole);

        await context.SaveChangesAsync();
    }
}
