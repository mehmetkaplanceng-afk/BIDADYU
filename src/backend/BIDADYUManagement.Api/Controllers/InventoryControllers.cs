using BIDADYUManagement.Api.Security;
using BIDADYUManagement.Domain.Entities.Inventory;
using BIDADYUManagement.Domain.Enums;
using BIDADYUManagement.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BIDADYUManagement.Api.Controllers;

internal static class Input
{
    /// <summary>Boş metni null yapar, fazlasını reddetmek yerine çağırana bildirir.</summary>
    public static string? Text(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    public static string? TooLong(int max, params string?[] values) =>
        values.Any(v => v?.Trim().Length > max) ? $"Alanlar en fazla {max} karakter olabilir." : null;
}

[Route("api/[controller]")]
[ApiController]
[Authorize]
public class AssetsController(ApplicationDbContext context) : ControllerBase
{
    private const int MaxImport = 2000;

    [HttpGet]
    public async Task<IActionResult> GetAll() => Ok(await context.Assets
        .OrderBy(a => a.Name)
        .Select(a => new
        {
            a.Id, a.Tag, a.Category, a.Name, a.SerialNumber, a.Status, a.Location, a.Department, a.AssignedTo, a.IpAddress,
            a.Supplier, a.PurchasedOn, a.WarrantyEndsOn, a.Notes, a.CreatedAt, a.ComputerId,
            Hostname = a.Computer != null ? a.Computer.Hostname : null
        })
        .ToListAsync());

    [HttpGet("{id}/events")]
    public async Task<IActionResult> Events(Guid id) => Ok(await context.AssetEvents
        .Where(e => e.AssetId == id)
        .OrderByDescending(e => e.CreatedAt)
        .Select(e => new { e.Id, e.Kind, e.Text, e.UserName, e.CreatedAt })
        .ToListAsync());

    [HttpPost]
    [Authorize(Roles = Roles.Operators)]
    public async Task<IActionResult> Create([FromBody] AssetRequest request)
    {
        if (await ErrorAsync(request, null) is { } error) return BadRequest(new { Message = error });
        var asset = Add(request);
        await context.SaveChangesAsync();
        return Ok(new { asset.Id });
    }

    /// <summary>Listedeki bütün satırlar geçerliyse hepsini ekler, değilse hiçbirini eklemez.</summary>
    [HttpPost("import")]
    [Authorize(Roles = Roles.Operators)]
    public async Task<IActionResult> Import([FromBody] List<AssetRequest> rows)
    {
        if (rows.Count is 0 or > MaxImport) return BadRequest(new { Message = $"Dosyada 1 ile {MaxImport} arasında satır olmalı." });
        var tags = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < rows.Count; i++)
        {
            var error = await ErrorAsync(rows[i], null);
            if (error == null && Input.Text(rows[i].Tag) is { } tag && !tags.Add(tag)) error = $"{tag} demirbaş numarası dosyada iki kez geçiyor.";
            if (error != null) return BadRequest(new { Message = $"{i + 2}. satır: {error}" }); // 1. satır başlık
        }
        foreach (var row in rows) Add(row);
        await context.SaveChangesAsync();
        return Ok(new { rows.Count });
    }

    [HttpPut("{id}")]
    [Authorize(Roles = Roles.Operators)]
    public async Task<IActionResult> Update(Guid id, [FromBody] AssetRequest request)
    {
        var asset = await context.Assets.FindAsync(id);
        if (asset == null) return NotFound(new { Message = "Demirbaş bulunamadı." });
        if (await ErrorAsync(request, id) is { } error) return BadRequest(new { Message = error });

        var changes = new List<string>();
        void Compare(string label, string? before, string? after)
        {
            if (before != Input.Text(after)) changes.Add($"{label}: {before ?? "boş"} → {Input.Text(after) ?? "boş"}");
        }
        Compare("Zimmet", asset.AssignedTo, request.AssignedTo);
        Compare("Birim", asset.Department, request.Department);
        Compare("Yer", asset.Location, request.Location);
        if (asset.Status != request.Status) changes.Add($"Durum: {StatusText(asset.Status)} → {StatusText(request.Status)}");
        Compare("Demirbaş no", asset.Tag, request.Tag);
        Compare("Seri no", asset.SerialNumber, request.SerialNumber);

        Apply(asset, request);
        asset.UpdatedAt = DateTime.UtcNow;
        asset.UpdatedBy = User.GetUserId();
        if (changes.Count > 0) AddEvent(id, "Changed", string.Join("\n", changes));
        await context.SaveChangesAsync();
        return NoContent();
    }

    [HttpPost("{id}/events")]
    [Authorize(Roles = Roles.Operators)]
    public async Task<IActionResult> AddNote(Guid id, [FromBody] AssetEventRequest request)
    {
        var text = Input.Text(request.Text);
        if (text == null || text.Length > 2000) return BadRequest(new { Message = "Açıklama girin (en fazla 2000 karakter)." });
        if (!await context.Assets.AnyAsync(a => a.Id == id)) return NotFound(new { Message = "Demirbaş bulunamadı." });
        AddEvent(id, request.IsMaintenance ? "Maintenance" : "Note", text);
        await context.SaveChangesAsync();
        return NoContent();
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = Roles.Admins)]
    public async Task<IActionResult> Delete(Guid id)
    {
        var asset = await context.Assets.FindAsync(id);
        if (asset == null) return NotFound(new { Message = "Demirbaş bulunamadı." });
        context.Assets.Remove(asset);
        context.AddAudit(HttpContext, "ASSET_DELETED", "Asset", id, $"{asset.Tag} {asset.Name}".Trim());
        await context.SaveChangesAsync();
        return NoContent();
    }

    private Asset Add(AssetRequest request)
    {
        var asset = new Asset { CreatedBy = User.GetUserId() };
        Apply(asset, request);
        context.Assets.Add(asset);
        AddEvent(asset.Id, "Created", asset.AssignedTo == null ? "Envantere eklendi." : $"Envantere eklendi. Zimmet: {asset.AssignedTo}");
        return asset;
    }

    private void AddEvent(Guid assetId, string kind, string text) =>
        context.AssetEvents.Add(new AssetEvent { AssetId = assetId, Kind = kind, Text = text, UserName = User.Identity?.Name ?? "" });

    private async Task<string?> ErrorAsync(AssetRequest r, Guid? id)
    {
        if (Input.Text(r.Name) == null) return "Marka ve modeli girin.";
        if (!Asset.Categories.Contains(r.Category)) return "Geçersiz kategori.";
        if (!Asset.Statuses.Contains(r.Status)) return "Geçersiz durum.";
        if (Input.TooLong(200, r.Name, r.Tag, r.SerialNumber, r.Location, r.Department, r.AssignedTo, r.IpAddress, r.Supplier) is { } error) return error;
        if (r.Notes?.Length > 2000) return "Not en fazla 2000 karakter olabilir.";
        if (Input.Text(r.Tag) is { } tag && await context.Assets.AnyAsync(a => a.Tag == tag && a.Id != id)) return $"{tag} demirbaş numarası başka bir kayıtta var.";
        if (r.ComputerId != null && !await context.Computers.AnyAsync(c => c.Id == r.ComputerId)) return "Bağlanan bilgisayar bulunamadı.";
        return null;
    }

    private static void Apply(Asset a, AssetRequest r)
    {
        a.Tag = Input.Text(r.Tag);
        a.Category = r.Category;
        a.Name = r.Name!.Trim();
        a.SerialNumber = Input.Text(r.SerialNumber);
        a.Status = r.Status;
        a.Location = Input.Text(r.Location);
        a.Department = Input.Text(r.Department);
        a.AssignedTo = Input.Text(r.AssignedTo);
        a.IpAddress = Input.Text(r.IpAddress);
        a.Supplier = Input.Text(r.Supplier);
        a.PurchasedOn = r.PurchasedOn;
        a.WarrantyEndsOn = r.WarrantyEndsOn;
        a.Notes = Input.Text(r.Notes);
        a.ComputerId = r.ComputerId;
    }

    private static string StatusText(string status) => status switch
    {
        "InUse" => "Kullanımda", "InStock" => "Depoda", "Faulty" => "Arızalı", "InRepair" => "Serviste", _ => "Hurda"
    };
}

[Route("api/[controller]")]
[ApiController]
[Authorize]
public class StockController(ApplicationDbContext context) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> GetAll() => Ok(await context.StockItems
        .OrderBy(s => s.Name)
        .Select(s => new { s.Id, s.Name, s.Unit, s.Quantity, s.MinQuantity, s.Location, s.UsedWith })
        .ToListAsync());

    [HttpGet("{id}/movements")]
    public async Task<IActionResult> Movements(Guid id) => Ok(await context.StockMovements
        .Where(m => m.StockItemId == id)
        .OrderByDescending(m => m.CreatedAt)
        .Take(100)
        .Select(m => new { m.Id, m.Change, m.Reason, m.UserName, m.CreatedAt })
        .ToListAsync());

    [HttpPost]
    [Authorize(Roles = Roles.Operators)]
    public async Task<IActionResult> Create([FromBody] StockRequest request)
    {
        if (Error(request) is { } error) return BadRequest(new { Message = error });
        if (request.Quantity is < 0 or > 1_000_000) return BadRequest(new { Message = "Geçerli bir miktar girin." });
        var item = new StockItem { CreatedBy = User.GetUserId(), Quantity = request.Quantity };
        Apply(item, request);
        context.StockItems.Add(item);
        if (item.Quantity > 0) AddMovement(item.Id, item.Quantity, "Açılış miktarı");
        await context.SaveChangesAsync();
        return Ok(new { item.Id });
    }

    /// <summary>Miktar buradan değişmez; her giriş ve çıkış hareket olarak yazılır.</summary>
    [HttpPut("{id}")]
    [Authorize(Roles = Roles.Operators)]
    public async Task<IActionResult> Update(Guid id, [FromBody] StockRequest request)
    {
        var item = await context.StockItems.FindAsync(id);
        if (item == null) return NotFound(new { Message = "Malzeme bulunamadı." });
        if (Error(request) is { } error) return BadRequest(new { Message = error });
        Apply(item, request);
        item.UpdatedAt = DateTime.UtcNow;
        item.UpdatedBy = User.GetUserId();
        await context.SaveChangesAsync();
        return NoContent();
    }

    [HttpPost("{id}/movements")]
    [Authorize(Roles = Roles.Operators)]
    public async Task<IActionResult> Move(Guid id, [FromBody] StockMoveRequest request)
    {
        if (request.Change is 0 or < -1_000_000 or > 1_000_000) return BadRequest(new { Message = "Geçerli bir miktar girin." });
        if (Input.TooLong(500, request.Reason) is { } error) return BadRequest(new { Message = error });

        // Koşul güncellemenin içinde: aynı anda iki çıkış yapılsa da stok eksiye düşmez
        await using var transaction = await context.Database.BeginTransactionAsync();
        var changed = await context.StockItems
            .Where(s => s.Id == id && s.Quantity + request.Change >= 0)
            .ExecuteUpdateAsync(s => s.SetProperty(i => i.Quantity, i => i.Quantity + request.Change));
        if (changed == 0)
            return await context.StockItems.AnyAsync(s => s.Id == id)
                ? Conflict(new { Message = "Stokta bu kadar yok." })
                : NotFound(new { Message = "Malzeme bulunamadı." });
        AddMovement(id, request.Change, Input.Text(request.Reason));
        await context.SaveChangesAsync();
        await transaction.CommitAsync();
        return NoContent();
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = Roles.Admins)]
    public async Task<IActionResult> Delete(Guid id)
    {
        var item = await context.StockItems.FindAsync(id);
        if (item == null) return NotFound(new { Message = "Malzeme bulunamadı." });
        context.StockItems.Remove(item);
        context.AddAudit(HttpContext, "STOCK_DELETED", "StockItem", id, item.Name);
        await context.SaveChangesAsync();
        return NoContent();
    }

    private void AddMovement(Guid id, int change, string? reason) =>
        context.StockMovements.Add(new StockMovement { StockItemId = id, Change = change, Reason = reason, UserName = User.Identity?.Name ?? "" });

    private static string? Error(StockRequest r) =>
        Input.Text(r.Name) == null ? "Malzemenin adını girin."
        : r.MinQuantity is < 0 or > 1_000_000 ? "Geçerli bir alt sınır girin."
        : Input.TooLong(200, r.Name, r.Unit, r.Location, r.UsedWith);

    private static void Apply(StockItem s, StockRequest r)
    {
        s.Name = r.Name!.Trim();
        s.Unit = Input.Text(r.Unit) ?? "adet";
        s.MinQuantity = r.MinQuantity;
        s.Location = Input.Text(r.Location);
        s.UsedWith = Input.Text(r.UsedWith);
    }
}

[Route("api/[controller]")]
[ApiController]
[Authorize]
public class LicensesController(ApplicationDbContext context) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var licenses = await context.Licenses.OrderBy(l => l.Name).ToListAsync();
        var installed = licenses.Any(l => l.InstalledName != null)
            ? await context.InstalledSoftwares.Where(i => i.IsStillInstalled).Select(i => new { i.ComputerId, i.SoftwareName }).Distinct().ToListAsync()
            : [];
        return Ok(licenses.Select(l => new
        {
            l.Id, l.Name, l.Vendor, l.Seats, l.ExpiresOn, l.InstalledName, l.Notes,
            Used = l.InstalledName == null
                ? (int?)null
                : installed.Where(i => i.SoftwareName.Contains(l.InstalledName, StringComparison.OrdinalIgnoreCase)).Select(i => i.ComputerId).Distinct().Count()
        }));
    }

    [HttpPost]
    [Authorize(Roles = Roles.Operators)]
    public async Task<IActionResult> Create([FromBody] LicenseRequest request)
    {
        if (Error(request) is { } error) return BadRequest(new { Message = error });
        var license = new License { CreatedBy = User.GetUserId() };
        Apply(license, request);
        context.Licenses.Add(license);
        await context.SaveChangesAsync();
        return Ok(new { license.Id });
    }

    [HttpPut("{id}")]
    [Authorize(Roles = Roles.Operators)]
    public async Task<IActionResult> Update(Guid id, [FromBody] LicenseRequest request)
    {
        var license = await context.Licenses.FindAsync(id);
        if (license == null) return NotFound(new { Message = "Lisans bulunamadı." });
        if (Error(request) is { } error) return BadRequest(new { Message = error });
        Apply(license, request);
        license.UpdatedAt = DateTime.UtcNow;
        license.UpdatedBy = User.GetUserId();
        await context.SaveChangesAsync();
        return NoContent();
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = Roles.Admins)]
    public async Task<IActionResult> Delete(Guid id)
    {
        var license = await context.Licenses.FindAsync(id);
        if (license == null) return NotFound(new { Message = "Lisans bulunamadı." });
        context.Licenses.Remove(license);
        context.AddAudit(HttpContext, "LICENSE_DELETED", "License", id, license.Name);
        await context.SaveChangesAsync();
        return NoContent();
    }

    private static string? Error(LicenseRequest r) =>
        Input.Text(r.Name) == null ? "Lisansın adını girin."
        : r.Seats is < 1 or > 1_000_000 ? "Geçerli bir lisans adedi girin."
        : r.InstalledName?.Trim().Length is 1 or 2 ? "Kurulu program adı en az 3 karakter olmalı."
        : Input.TooLong(200, r.Name, r.Vendor, r.InstalledName) ?? (r.Notes?.Length > 2000 ? "Not en fazla 2000 karakter olabilir." : null);

    private static void Apply(License l, LicenseRequest r)
    {
        l.Name = r.Name!.Trim();
        l.Vendor = Input.Text(r.Vendor);
        l.Seats = r.Seats;
        l.ExpiresOn = r.ExpiresOn;
        l.InstalledName = Input.Text(r.InstalledName);
        l.Notes = Input.Text(r.Notes);
    }
}

public record AssetRequest(
    string? Name, string Category, string Status, string? Tag, string? SerialNumber, string? Location, string? Department, string? AssignedTo,
    string? IpAddress, string? Supplier, DateOnly? PurchasedOn, DateOnly? WarrantyEndsOn, string? Notes, Guid? ComputerId);

public record AssetEventRequest(string? Text, bool IsMaintenance);

public record StockRequest(string? Name, string? Unit, int Quantity, int MinQuantity, string? Location, string? UsedWith);

public record StockMoveRequest(int Change, string? Reason);

public record LicenseRequest(string? Name, string? Vendor, int? Seats, DateOnly? ExpiresOn, string? InstalledName, string? Notes);
