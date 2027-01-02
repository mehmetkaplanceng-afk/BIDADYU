using BIDADYUManagement.Api.Security;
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
        var me = User.GetUserId();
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
                n.CreatedAt,
                n.Priority,
                n.Category,
                n.ReporterName,
                n.ReporterContact,
                n.AssignedToId,
                AssignedToMe = n.AssignedToId != null && n.AssignedToId == me,
                AssignedTo = _context.Users.Where(u => u.Id == n.AssignedToId).Select(u => u.FirstName + " " + u.LastName).FirstOrDefault(),
                CommentCount = _context.TicketComments.Count(c => c.NotificationId == n.Id && !c.IsSystem)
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

        if (notification.Status != request.Status) AddHistory(id, $"Durum: {StatusText(notification.Status)} → {StatusText(request.Status)}");
        // Talebe başlayan kişi, sorumlusu yoksa sorumlusu olur
        if (request.Status == "InProgress" && notification.AssignedToId == null)
        {
            var me = User.GetUserId();
            if ((await AssigneesAsync()).FirstOrDefault(u => u.Id == me) is { } person)
            {
                notification.AssignedToId = person.Id;
                AddHistory(id, $"Sorumlu: {person.Name}");
            }
        }
        notification.Status = request.Status;
        notification.IsRead = true;
        if (!notification.ReadAt.HasValue) notification.ReadAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();
        return Ok(new { notification.Status });
    }

    /// <summary>Telefonla veya yüz yüze gelen talebi personel kaydeder.</summary>
    [HttpPost]
    [Authorize(Roles = Roles.Operators)]
    public async Task<IActionResult> Create([FromBody] CreateTicketRequest request)
    {
        var text = request.Message?.Trim();
        if (string.IsNullOrEmpty(text) || text.Length > 2000) return BadRequest(new { Message = "Açıklama girin (en fazla 2000 karakter)." });
        if (!request.IsSoftware && (request.Category == null || !TicketCategories.All.ContainsKey(request.Category)))
            return BadRequest(new { Message = "Arıza türünü seçin." });
        if (!Priorities.ContainsKey(request.Priority)) return BadRequest(new { Message = "Geçersiz öncelik." });
        var computer = request.ComputerId == null ? null : await _context.Computers.FindAsync(request.ComputerId);
        if (request.ComputerId != null && computer == null) return BadRequest(new { Message = "Bilgisayar bulunamadı." });

        var kind = request.IsSoftware ? "Program talebi" : "Arıza kaydı";
        var from = computer?.Hostname ?? request.Requester?.Trim();
        var ticket = new Notification
        {
            Title = string.IsNullOrEmpty(from) ? kind : $"{kind}: {from}",
            Message = text,
            Type = request.IsSoftware ? NotificationType.Info : NotificationType.Warning,
            EntityType = computer == null ? null : "Computer",
            EntityId = computer?.Id.ToString(),
            Priority = request.Priority,
            Category = request.IsSoftware ? TicketCategories.Software : request.Category,
            ReporterName = string.IsNullOrWhiteSpace(request.Requester) ? null : request.Requester.Trim()
        };
        _context.Notifications.Add(ticket);
        AddHistory(ticket.Id, "Talebi personel kaydetti.");
        await _context.AssignByCategoryAsync(ticket);
        await _context.SaveChangesAsync();
        return Ok(new { ticket.Id });
    }

    /// <summary>Öncelik, sorumlu ve arıza türü. Tür değişir, sorumlu aynı bırakılırsa talep yeni türe bakan kişiye geçer.</summary>
    [HttpPut("{id}")]
    [Authorize(Roles = Roles.Operators)]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateTicketRequest request)
    {
        var ticket = await _context.Notifications.FindAsync(id);
        if (ticket == null) return NotFound(new { Message = "Talep bulunamadı." });
        if (!Priorities.TryGetValue(request.Priority, out var priority)) return BadRequest(new { Message = "Geçersiz öncelik." });

        if (request.Category != null && !TicketCategories.All.ContainsKey(request.Category)) return BadRequest(new { Message = "Geçersiz arıza türü." });

        var samePerson = ticket.AssignedToId == request.AssignedToId;
        if (request.Category != null && ticket.Category != request.Category)
        {
            AddHistory(id, $"Arıza türü: {TicketCategories.All[request.Category]}");
            ticket.Category = request.Category;
            if (samePerson)
            {
                var previous = ticket.AssignedToId;
                await _context.AssignByCategoryAsync(ticket);
                ticket.AssignedToId ??= previous; // türe bakan yoksa sorumlu değişmez
            }
        }
        if (!samePerson)
        {
            var name = request.AssignedToId == null ? null : (await AssigneesAsync()).FirstOrDefault(u => u.Id == request.AssignedToId)?.Name;
            if (request.AssignedToId != null && name == null) return BadRequest(new { Message = "Bu kişiye talep atanamaz." });
            AddHistory(id, name == null ? "Sorumlu kaldırıldı." : $"Sorumlu: {name}");
            ticket.AssignedToId = request.AssignedToId;
        }
        if (ticket.Priority != request.Priority)
        {
            AddHistory(id, $"Öncelik: {priority}");
            ticket.Priority = request.Priority;
        }
        await _context.SaveChangesAsync();
        return NoContent();
    }

    [HttpGet("assignees")]
    [Authorize(Roles = Roles.Operators)]
    public async Task<IActionResult> Assignees() => Ok((await AssigneesAsync()).Select(u => new { u.Id, u.Name, IsMe = u.Id == User.GetUserId() }));

    [HttpGet("{id}/comments")]
    public async Task<IActionResult> Comments(Guid id) => Ok(await _context.TicketComments
        .Where(c => c.NotificationId == id)
        .OrderBy(c => c.CreatedAt)
        .Select(c => new { c.Id, c.Text, c.UserName, c.IsSystem, c.CreatedAt })
        .ToListAsync());

    [HttpPost("{id}/comments")]
    [Authorize(Roles = Roles.Operators)]
    public async Task<IActionResult> AddComment(Guid id, [FromBody] TicketCommentRequest request)
    {
        var text = request.Text?.Trim();
        if (string.IsNullOrEmpty(text) || text.Length > 2000) return BadRequest(new { Message = "Not girin (en fazla 2000 karakter)." });
        if (!await _context.Notifications.AnyAsync(n => n.Id == id)) return NotFound(new { Message = "Talep bulunamadı." });
        _context.TicketComments.Add(new TicketComment { NotificationId = id, Text = text, UserName = User.Identity?.Name ?? "" });
        await _context.SaveChangesAsync();
        return NoContent();
    }

    private static readonly Dictionary<string, string> Priorities = new() { ["Low"] = "Düşük", ["Normal"] = "Normal", ["High"] = "Yüksek", ["Urgent"] = "Acil" };

    private static string StatusText(string status) => status switch { "Pending" => "Bekliyor", "InProgress" => "İlgileniliyor", _ => "Tamamlandı" };

    private void AddHistory(Guid ticketId, string text) =>
        _context.TicketComments.Add(new TicketComment { NotificationId = ticketId, Text = text, UserName = User.Identity?.Name ?? "", IsSystem = true });

    private Task<List<Assignee>> AssigneesAsync() => _context.Users
        .Where(u => u.IsActive && u.UserRoles.Any(r => r.Role.Name != Roles.Viewer))
        .OrderBy(u => u.FirstName)
        .Select(u => new Assignee(u.Id, (u.FirstName + " " + u.LastName).Trim()))
        .ToListAsync();

    private sealed record Assignee(Guid Id, string Name);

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

public record CreateTicketRequest(string? Message, bool IsSoftware, Guid? ComputerId, string? Requester, string Priority = "Normal", string? Category = null);

public record UpdateTicketRequest(string Priority, Guid? AssignedToId, string? Category = null);

public record TicketCommentRequest(string? Text);

public class UpdateNotificationStatusRequest
{
    public string Status { get; set; } = "InProgress"; // Pending, InProgress, Completed
}
