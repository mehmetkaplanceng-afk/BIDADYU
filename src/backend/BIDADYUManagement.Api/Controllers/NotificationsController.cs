using BIDADYUManagement.Domain.Entities.System;
using BIDADYUManagement.Domain.Enums;
using BIDADYUManagement.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BIDADYUManagement.Api.Controllers;

[Route("api/[controller]")]
[ApiController]
[Authorize]
public class NotificationsController : ControllerBase
{
    private readonly ApplicationDbContext _context;

    public NotificationsController(ApplicationDbContext context)
    {
        _context = context;
    }

    [HttpGet]
    public async Task<IActionResult> GetNotifications([FromQuery] int take = 50)
    {
        var notifications = await _context.Notifications
            .OrderByDescending(n => n.CreatedAt)
            .Take(Math.Clamp(take, 1, 1000))
            .Select(n => new
            {
                n.Id,
                n.Title,
                n.Message,
                Type = n.Type.ToString(),
                n.EntityType,
                n.EntityId,
                n.IsRead,
                n.Status,
                n.CreatedAt
            })
            .ToListAsync();

        int unreadCount = await _context.Notifications.CountAsync(n => !n.IsRead);

        // Liste kısaltılsa da toplamlar bütün talepleri kapsar
        var counts = await _context.Notifications
            .GroupBy(n => n.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.Status, g => g.Count);

        return Ok(new
        {
            Notifications = notifications,
            UnreadCount = unreadCount,
            Counts = new
            {
                Pending = counts.GetValueOrDefault("Pending"),
                InProgress = counts.GetValueOrDefault("InProgress"),
                Completed = counts.GetValueOrDefault("Completed")
            }
        });
    }

    [HttpPut("{id}/read")]
    [Authorize(Roles = Roles.SuperAdmin + "," + Roles.SystemAdmin + "," + Roles.ITOperator)]
    public async Task<IActionResult> MarkAsRead(Guid id)
    {
        var notification = await _context.Notifications.FindAsync(id);
        if (notification == null) return NotFound();

        notification.IsRead = true;
        notification.ReadAt = DateTime.UtcNow;
        if (notification.Status == "Pending")
        {
            notification.Status = "InProgress"; // Admin bildirime tıkladığında duruma 'Şu an ilgileniliyor' atar
        }

        await _context.SaveChangesAsync();
        return Ok(new { notification.Status });
    }

    [HttpPut("{id}/status")]
    [Authorize(Roles = Roles.SuperAdmin + "," + Roles.SystemAdmin + "," + Roles.ITOperator)]
    public async Task<IActionResult> UpdateStatus(Guid id, [FromBody] UpdateNotificationStatusRequest request)
    {
        var notification = await _context.Notifications.FindAsync(id);
        if (notification == null) return NotFound();

        if (request.Status is not ("Pending" or "InProgress" or "Completed"))
            return BadRequest(new { Message = "Geçersiz talep durumu." });

        notification.Status = request.Status;
        notification.IsRead = true;
        if (!notification.ReadAt.HasValue) notification.ReadAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();
        return Ok(new { notification.Status });
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = Roles.SuperAdmin + "," + Roles.SystemAdmin + "," + Roles.ITOperator)]
    public async Task<IActionResult> DeleteNotification(Guid id)
    {
        var notification = await _context.Notifications.FindAsync(id);
        if (notification == null) return NotFound();

        _context.Notifications.Remove(notification);
        await _context.SaveChangesAsync();
        return Ok();
    }
}

public class UpdateNotificationStatusRequest
{
    public string Status { get; set; } = "InProgress"; // Pending, InProgress, Completed
}
