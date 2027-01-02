using BIDADYUManagement.Domain.Entities.Base;
using BIDADYUManagement.Domain.Enums;

namespace BIDADYUManagement.Domain.Entities.System;

public class Notification : BaseEntity
{
    public Guid? UserId { get; set; }               // null = all users
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public NotificationType Type { get; set; } = NotificationType.Info;
    public string? EntityType { get; set; }
    public string? EntityId { get; set; }
    public string? ActionUrl { get; set; }
    public bool IsRead { get; set; } = false;
    public DateTime? ReadAt { get; set; }
    public string Status { get; set; } = "Pending"; // Pending, InProgress, Completed
    public string Priority { get; set; } = "Normal"; // Low, Normal, High, Urgent
    /// <summary>TicketCategories anahtarı; eski agent'ların taleplerinde boştur</summary>
    public string? Category { get; set; }
    /// <summary>Talebi bildiren kişi ve oda/telefonu; agent 1.9.0 ve üstü gönderir</summary>
    public string? ReporterName { get; set; }
    public string? ReporterContact { get; set; }
    public Guid? AssignedToId { get; set; }
}
