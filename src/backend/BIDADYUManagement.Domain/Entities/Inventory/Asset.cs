using BIDADYUManagement.Domain.Entities.Base;
using BIDADYUManagement.Domain.Entities.Computers;

namespace BIDADYUManagement.Domain.Entities.Inventory;

/// <summary>Yazıcı, monitör, ağ cihazı gibi demirbaşlar.</summary>
public class Asset : AuditableEntity
{
    public static readonly string[] Categories =
        ["Computer", "Laptop", "Monitor", "Printer", "Scanner", "Projector", "Network", "Server", "Phone", "Ups", "Camera", "Other"];
    public static readonly string[] Statuses = ["InUse", "InStock", "Faulty", "InRepair", "Retired"];

    public string? Tag { get; set; }
    public string Category { get; set; } = "Other";
    public string Name { get; set; } = string.Empty;
    public string? SerialNumber { get; set; }
    public string Status { get; set; } = "InUse";
    public string? Location { get; set; }
    public string? Department { get; set; }
    public string? AssignedTo { get; set; }
    public string? IpAddress { get; set; }
    public string? Supplier { get; set; }
    public DateOnly? PurchasedOn { get; set; }
    public DateOnly? WarrantyEndsOn { get; set; }
    public string? Notes { get; set; }
    public Guid? ComputerId { get; set; }
    public Computer? Computer { get; set; }
    public ICollection<AssetEvent> Events { get; set; } = new List<AssetEvent>();
}

/// <summary>Demirbaşın geçmişi: zimmet, durum değişikliği, bakım ve notlar.</summary>
public class AssetEvent : BaseEntity
{
    public Guid AssetId { get; set; }
    public string Kind { get; set; } = "Note"; // Created, Changed, Maintenance, Note
    public string Text { get; set; } = string.Empty;
    public string UserName { get; set; } = string.Empty;
}

/// <summary>Toner, kablo, disk gibi adetle izlenen sarf malzemesi.</summary>
public class StockItem : AuditableEntity
{
    public string Name { get; set; } = string.Empty;
    public string Unit { get; set; } = "adet";
    public int Quantity { get; set; }
    public int MinQuantity { get; set; }
    public string? Location { get; set; }
    public string? UsedWith { get; set; }
    public ICollection<StockMovement> Movements { get; set; } = new List<StockMovement>();
}

public class StockMovement : BaseEntity
{
    public Guid StockItemId { get; set; }
    public int Change { get; set; }
    public string? Reason { get; set; }
    public string UserName { get; set; } = string.Empty;
}

/// <summary>Satın alınan yazılım lisansı. Lisans anahtarı bilerek tutulmaz.</summary>
public class License : AuditableEntity
{
    public string Name { get; set; } = string.Empty;
    public string? Vendor { get; set; }
    public int? Seats { get; set; }
    public DateOnly? ExpiresOn { get; set; }
    /// <summary>Kullanım, adında bu metin geçen kurulu programlardan sayılır.</summary>
    public string? InstalledName { get; set; }
    public string? Notes { get; set; }
}
