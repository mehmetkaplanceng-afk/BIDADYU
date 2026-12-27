using System.Security.Claims;
using BIDADYUManagement.Domain.Entities.System;
using BIDADYUManagement.Infrastructure.Data;

namespace BIDADYUManagement.Api.Security;

public static class AuditExtensions
{
    public static Guid? GetUserId(this ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    /// <summary>Oturumdaki kullanıcı adına denetim kaydı ekler; kaydetmek çağırana aittir.</summary>
    public static void AddAudit(this ApplicationDbContext context, HttpContext http, string action, string entityType, Guid? entityId = null, string? details = null) =>
        context.AuditLogs.Add(new AuditLog
        {
            UserId = http.User.GetUserId(),
            UserName = http.User.Identity?.Name ?? "",
            Action = action,
            EntityType = entityType,
            EntityId = entityId?.ToString(),
            NewValues = details,
            IpAddress = http.Request.Headers["X-Real-IP"].FirstOrDefault() ?? http.Connection.RemoteIpAddress?.ToString(),
            UserAgent = http.Request.Headers.UserAgent.ToString()
        });
}
