using BIDADYUManagement.Domain.Entities.Base;

namespace BIDADYUManagement.Domain.Entities.System;

/// <summary>Talebin iç notu veya geçmiş satırı; talebi açan kullanıcıya gösterilmez.</summary>
public class TicketComment : BaseEntity
{
    public Guid NotificationId { get; set; }
    public string Text { get; set; } = string.Empty;
    public string UserName { get; set; } = string.Empty;
    /// <summary>Durum veya atama değişince sunucunun eklediği satır</summary>
    public bool IsSystem { get; set; }
}
