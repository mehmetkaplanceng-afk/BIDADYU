using BIDADYUManagement.Domain.Entities.System;
using BIDADYUManagement.Domain.Enums;
using BIDADYUManagement.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace BIDADYUManagement.Api.Security;

/// <summary>Talebi arıza türüne bakan personele verir; birden çok kişi varsa açık talebi en az olan seçilir.</summary>
public static class TicketRouting
{
    /// <summary>Değişikliği kaydetmez. Türe bakan kimse yoksa talep atanmamış kalır.</summary>
    public static async Task AssignByCategoryAsync(this ApplicationDbContext context, Notification ticket)
    {
        ticket.AssignedToId = null;
        if (ticket.Category == null) return;

        var area = $",{ticket.Category},";
        var person = await context.Users
            .Where(u => u.IsActive && ("," + u.Areas + ",").Contains(area) && u.UserRoles.Any(r => r.Role.Name != Roles.Viewer))
            .OrderBy(u => context.Notifications.Count(n => n.AssignedToId == u.Id && n.Status != "Completed" && n.Id != ticket.Id))
            .ThenBy(u => u.FirstName).ThenBy(u => u.Id)
            .Select(u => new { u.Id, Name = (u.FirstName + " " + u.LastName).Trim() })
            .FirstOrDefaultAsync();
        if (person == null) return;

        ticket.AssignedToId = person.Id;
        context.TicketComments.Add(new TicketComment
        {
            NotificationId = ticket.Id,
            Text = $"Sorumlu: {person.Name} ({TicketCategories.All[ticket.Category]} türüne bakıyor)",
            UserName = "Sistem",
            IsSystem = true
        });
    }

    /// <summary>Hesabı kapanan veya izleyici olan kişinin açık taleplerini başkasına verir.</summary>
    public static async Task ReleaseTicketsAsync(this ApplicationDbContext context, Guid userId)
    {
        foreach (var ticket in await context.Notifications.Where(n => n.AssignedToId == userId && n.Status != "Completed").ToListAsync())
        {
            await context.AssignByCategoryAsync(ticket);
            await context.SaveChangesAsync(); // sonraki talepte kişi başına sayılar güncel olsun
        }
    }
}
