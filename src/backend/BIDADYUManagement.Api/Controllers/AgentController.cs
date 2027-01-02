using BIDADYUManagement.Api.Security;
using BIDADYUManagement.Domain.Entities.Computers;
using BIDADYUManagement.Domain.Enums;
using BIDADYUManagement.Infrastructure.Data;
using BIDADYUManagement.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using System.Text;

namespace BIDADYUManagement.Api.Controllers;

[Route("api/[controller]")]
[ApiController]
public class AgentController : ControllerBase
{
    public const string RegisterPolicy = "agent-register";
    private const int MaxPending = 1000;

    private readonly ApplicationDbContext _context;

    public AgentController(ApplicationDbContext context)
    {
        _context = context;
    }

    [HttpPost("register")]
    [AllowAnonymous]
    [EnableRateLimiting(RegisterPolicy)]
    public async Task<IActionResult> Register([FromBody] AgentRegistrationRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.DeviceId) || request.DeviceId.Length > 64 || string.IsNullOrWhiteSpace(request.Hostname) || request.Hostname.Length > 64)
            return BadRequest(new { Message = "Bilgisayar bilgisi eksik." });

        // Kayıt anonimdir: yalnızca cihaz kimliği eşleşirse var olan kayda dokunulur. Aynı adlı başka bir
        // bilgisayar ayrı kayıt olarak onay bekler, onaylı olanın bağlantısını kesemez (ApproveAgent'a bakın).
        var agent = await _context.Agents.Include(a => a.Computer).FirstOrDefaultAsync(a => a.DeviceId == request.DeviceId);
        if (agent == null && await _context.Agents.CountAsync(a => a.RegistrationStatus == AgentRegistrationStatus.Pending) >= MaxPending)
            return StatusCode(StatusCodes.Status429TooManyRequests, new { Message = "Onay bekleyen çok fazla bilgisayar var." });

        string rawToken = Guid.NewGuid().ToString("N");
        string tokenHash = HashToken(rawToken);

        if (agent == null)
        {
            // First time registration
            var computer = new Computer
            {
                Id = Guid.NewGuid(),
                Hostname = request.Hostname,
                MacAddress = request.MacAddress,
                IpAddress = request.IpAddress,
                OsVersion = request.OsVersion,
                Status = ComputerStatus.Pending
            };
            await _context.Computers.AddAsync(computer);

            agent = new Agent
            {
                Id = Guid.NewGuid(),
                ComputerId = computer.Id,
                DeviceId = request.DeviceId,
                AgentVersion = request.AgentVersion,
                RegistrationStatus = AgentRegistrationStatus.Pending,
                ApiTokenHash = tokenHash,
                RegistrationIp = request.IpAddress,
                LastKnownIp = request.IpAddress
            };
            await _context.Agents.AddAsync(agent);
        }
        else
        {
            // Kayıt anonim olduğu için DeviceId'yi bilen biri onaylı bir makinenin kimliğini alabilir. Bu yüzden yeni token verilen her
            // yeniden kayıt, yönetici tekrar onaylayana kadar Pending'e düşer.
            if (agent.RegistrationStatus == AgentRegistrationStatus.Approved)
            {
                agent.RegistrationStatus = AgentRegistrationStatus.Pending;
                agent.ApprovedAt = null;
                agent.Computer.Status = ComputerStatus.Pending;
            }

            agent.ApiTokenHash = tokenHash;
            agent.LastKnownIp = request.IpAddress;
            agent.AgentVersion = request.AgentVersion;
            
            agent.Computer.Hostname = request.Hostname;
            agent.Computer.MacAddress = request.MacAddress;
            agent.Computer.IpAddress = request.IpAddress;
            agent.Computer.OsVersion = request.OsVersion;
        }

        await _context.SaveChangesAsync();

        return Ok(new
        {
            Status = agent.RegistrationStatus.ToString(),
            Token = rawToken // Sent only once!
        });
    }

    [HttpPost("heartbeat")]
    [AllowAnonymous] // Will use custom token auth in a real scenario (via middleware)
    public async Task<IActionResult> Heartbeat(
        [FromHeader(Name = "X-Agent-Token")] string token, [FromBody] AgentHeartbeatRequest request,
        [FromServices] SettingsStore settings, [FromServices] AgentPackages packages)
    {
        if (string.IsNullOrEmpty(token)) return Unauthorized();

        string tokenHash = HashToken(token);
        var agent = await _context.Agents.Include(a => a.Computer).FirstOrDefaultAsync(a => a.ApiTokenHash == tokenHash && a.IsActive);

        if (agent == null) return Unauthorized(new { Message = "Geçersiz agent token'ı." });

        // 401 değil 403: agent 401'de token'ını atıp yeniden kaydolur, bu da verilen onayı geri alırdı.
        if (agent.RegistrationStatus != AgentRegistrationStatus.Approved)
        {
            return StatusCode(StatusCodes.Status403Forbidden, new { Message = "Agent yönetici onayı bekliyor." });
        }

        agent.LastHeartbeatAt = DateTime.UtcNow;
        agent.LastKnownIp = request.IpAddress;
        agent.CanInstall = request.CanInstall;
        if (agent.Computer != null)
        {
            agent.Computer.Status = Domain.Enums.ComputerStatus.Online;
            if (!string.IsNullOrEmpty(request.IpAddress)) agent.Computer.IpAddress = request.IpAddress;
        }

        var pendingJobs = await PendingJobsAsync(agent.ComputerId);
        await _context.SaveChangesAsync();

        // 1.6.0 öncesi agent'lar bu alanı yok sayar
        var update = packages.OfferFor(await settings.GetAsync<AgentReleaseSettings>(), agent.ComputerId, agent.AgentVersion);
        return Ok(new { Jobs = pendingJobs, Update = update == null ? null : new { update.Version, update.Sha256, update.Size } });
    }

    /// <summary>Program kurma hizmetinin işleri. Kopyalama işlerini kullanıcının agent'ı yapar.</summary>
    [HttpPost("jobs")]
    [AllowAnonymous]
    public async Task<IActionResult> Jobs([FromHeader(Name = "X-Agent-Token")] string? token)
    {
        if (string.IsNullOrEmpty(token)) return Unauthorized();
        var tokenHash = HashToken(token);
        var agent = await _context.Agents.FirstOrDefaultAsync(a => a.ApiTokenHash == tokenHash && a.IsActive && a.RegistrationStatus == AgentRegistrationStatus.Approved);
        if (agent == null) return Unauthorized();
        return Ok(new { Jobs = (await PendingJobsAsync(agent.ComputerId)).Where(j => j.Action != nameof(DeploymentAction.CopyOnly)) });
    }

    private Task<List<AgentJob>> PendingJobsAsync(Guid computerId) => _context.DeploymentJobTargets
        .Where(t => t.ComputerId == computerId && (t.Status == JobTargetStatus.Pending || t.Status == JobTargetStatus.Queued) && t.Job.Package != null)
        .OrderBy(t => t.Job.CreatedAt)
        .Select(t => new AgentJob(t.Id, t.Job.Action.ToString(), t.Job.PackageId, t.Job.Package!.FileName, t.Job.Package.SilentInstallArgs, t.Job.Package.InstallerType.ToString(), t.Job.Package.Sha256Hash))
        .ToListAsync();

    [HttpPost("inventory")]
    [AllowAnonymous]
    public async Task<IActionResult> ReportInventory([FromHeader(Name = "X-Agent-Token")] string token, [FromBody] AgentInventoryRequest request)
    {
        if (string.IsNullOrEmpty(token)) return Unauthorized();

        string tokenHash = HashToken(token);
        var agent = await _context.Agents.FirstOrDefaultAsync(a => a.ApiTokenHash == tokenHash && a.IsActive);

        if (agent == null || agent.RegistrationStatus != AgentRegistrationStatus.Approved)
        {
            return Unauthorized();
        }

        // Mark all existing as not seen (soft delete logic for inventory)
        var existingSoftware = await _context.InstalledSoftwares
            .Where(s => s.ComputerId == agent.ComputerId && s.IsStillInstalled)
            .ToListAsync();

        foreach (var software in existingSoftware)
        {
            software.IsStillInstalled = false;
        }

        // Add or update from report
        foreach (var item in request.SoftwareList)
        {
            var match = existingSoftware.FirstOrDefault(s => s.SoftwareName == item.Name && s.Version == item.Version);
            
            if (match != null)
            {
                match.IsStillInstalled = true;
                match.LastSeenAt = DateTime.UtcNow;
            }
            else
            {
                var newSoftware = new BIDADYUManagement.Domain.Entities.Inventory.InstalledSoftware
                {
                    Id = Guid.NewGuid(),
                    ComputerId = agent.ComputerId,
                    SoftwareName = item.Name,
                    Publisher = item.Publisher,
                    Version = item.Version,
                    InstallLocation = item.InstallLocation,
                    UninstallString = item.UninstallString,
                    IsStillInstalled = true,
                    DetectedAt = DateTime.UtcNow,
                    LastSeenAt = DateTime.UtcNow
                };
                await _context.InstalledSoftwares.AddAsync(newSoftware);
            }
        }

        await _context.SaveChangesAsync();
        return Ok();
    }

    /// <summary>Agent'ın okuduğu donanım bilgisi (1.4.0 ve üstü)</summary>
    [HttpPost("hardware")]
    [AllowAnonymous]
    public async Task<IActionResult> ReportHardware([FromHeader(Name = "X-Agent-Token")] string? token, [FromBody] AgentHardwareRequest request)
    {
        if (string.IsNullOrEmpty(token)) return Unauthorized();
        var tokenHash = HashToken(token);
        var agent = await _context.Agents.Include(a => a.Computer)
            .FirstOrDefaultAsync(a => a.ApiTokenHash == tokenHash && a.IsActive && a.RegistrationStatus == AgentRegistrationStatus.Approved);
        if (agent == null) return Unauthorized();

        static string? Clean(string? value, int max = 200) => string.IsNullOrWhiteSpace(value) ? null : value.Trim()[..Math.Min(value.Trim().Length, max)];
        var computer = agent.Computer;
        computer.CpuInfo = Clean(request.Cpu);
        computer.RamGb = request.RamGb is > 0 and < 100_000 ? request.RamGb : null;
        computer.DiskInfo = Clean(request.Disks, 500);
        computer.Manufacturer = Clean(request.Manufacturer);
        computer.Model = Clean(request.Model);
        computer.SerialNumber = Clean(request.SerialNumber);
        computer.Printers = Clean(request.Printers, 2000);
        if (Clean(request.AgentVersion, 20) is { } version) agent.AgentVersion = version;
        await _context.SaveChangesAsync();
        return NoContent();
    }

    [HttpPost("ticket")]
    [AllowAnonymous]
    public async Task<IActionResult> CreateTicket([FromHeader(Name = "X-Agent-Token")] string token, [FromBody] CreateAgentTicketRequest request)
    {
        if (string.IsNullOrEmpty(token)) return Unauthorized();

        string tokenHash = HashToken(token);
        var agent = await _context.Agents.Include(a => a.Computer).FirstOrDefaultAsync(a => a.ApiTokenHash == tokenHash && a.IsActive);

        if (agent == null || agent.RegistrationStatus != AgentRegistrationStatus.Approved) return Unauthorized("Geçersiz Agent simgesi.");
        var text = request.Message?.Trim();
        if (string.IsNullOrEmpty(text) || text.Length > 2000) return BadRequest(new { Message = "Açıklama girin (en fazla 2000 karakter)." });
        if (request.ReporterName?.Length > 100 || request.ReporterContact?.Length > 100) return BadRequest(new { Message = "Ad ve iletişim bilgisi en fazla 100 karakter olabilir." });

        var notification = new BIDADYUManagement.Domain.Entities.System.Notification
        {
            Id = Guid.NewGuid(),
            Title = request.TicketType == "HardwareIssue" ? $"Arıza kaydı: {agent.Computer.Hostname}" : $"Program talebi: {agent.Computer.Hostname}",
            Message = text,
            ReporterName = string.IsNullOrWhiteSpace(request.ReporterName) ? null : request.ReporterName.Trim(),
            ReporterContact = string.IsNullOrWhiteSpace(request.ReporterContact) ? null : request.ReporterContact.Trim(),
            Category = request.TicketType != "HardwareIssue" ? TicketCategories.Software
                : request.Category != null && TicketCategories.All.ContainsKey(request.Category) ? request.Category : null,
            Type = request.TicketType == "HardwareIssue" ? BIDADYUManagement.Domain.Enums.NotificationType.Warning : BIDADYUManagement.Domain.Enums.NotificationType.Info,
            EntityType = "Computer",
            EntityId = agent.ComputerId.ToString(),
            Status = "Pending",
            CreatedAt = DateTime.UtcNow
        };

        await _context.Notifications.AddAsync(notification);
        await _context.AssignByCategoryAsync(notification);
        await _context.SaveChangesAsync();

        return Ok(new { Message = "Talebiniz başarıyla yönetime iletildi!", NotificationId = notification.Id });
    }

    [HttpGet("ticket-status")]
    [AllowAnonymous]
    public async Task<IActionResult> GetLastTicketStatus([FromHeader(Name = "X-Agent-Token")] string token)
    {
        if (string.IsNullOrEmpty(token)) return Unauthorized();

        string tokenHash = HashToken(token);
        var agent = await _context.Agents.FirstOrDefaultAsync(a => a.ApiTokenHash == tokenHash && a.IsActive);

        if (agent == null) return Unauthorized();

        var lastTicket = await _context.Notifications
            .Where(n => n.EntityType == "Computer" && n.EntityId == agent.ComputerId.ToString())
            .OrderByDescending(n => n.CreatedAt)
            .FirstOrDefaultAsync();

        if (lastTicket == null)
        {
            return Ok(new { HasTicket = false });
        }

        return Ok(new
        {
            HasTicket = true,
            Title = lastTicket.Title,
            Message = lastTicket.Message,
            Status = lastTicket.Status, // Pending, InProgress, Completed
            CreatedAt = lastTicket.CreatedAt
        });
    }

    internal static string HashToken(string token)
    {
        using var sha256 = SHA256.Create();
        var bytes = sha256.ComputeHash(Encoding.UTF8.GetBytes(token));
        return Convert.ToBase64String(bytes);
    }
}

public record AgentJob(Guid TargetId, string Action, Guid? PackageId, string FileName, string? SilentArgs, string InstallerType, string? Sha256);

public record AgentHardwareRequest(string? Cpu, int? RamGb, string? Disks, string? Manufacturer, string? Model, string? SerialNumber, string? Printers, string? AgentVersion);

public class CreateAgentTicketRequest
{
    public string TicketType { get; set; } = "HardwareIssue"; // HardwareIssue, SoftwareRequest
    /// <summary>Arıza türü (agent 1.7.0 ve üstü)</summary>
    public string? Category { get; set; }
    /// <summary>Agent 1.9.0 ve üstü</summary>
    public string? ReporterName { get; set; }
    public string? ReporterContact { get; set; }
    public string Message { get; set; } = string.Empty;
}

public class AgentRegistrationRequest
{
    public string DeviceId { get; set; } = string.Empty;
    public string Hostname { get; set; } = string.Empty;
    public string? MacAddress { get; set; }
    public string? IpAddress { get; set; }
    public string? OsVersion { get; set; }
    public string AgentVersion { get; set; } = string.Empty;
}

public class AgentHeartbeatRequest
{
    public string? IpAddress { get; set; }
    /// <summary>1.8.0 ve üstü gönderir. Eski agent'ların gönderdiği sabit CPU, RAM ve disk değerleri okunmaz.</summary>
    public bool? CanInstall { get; set; }
}

public class AgentInventoryRequest
{
    public List<SoftwareInventoryItem> SoftwareList { get; set; } = new List<SoftwareInventoryItem>();
}

public class SoftwareInventoryItem
{
    public string Name { get; set; } = string.Empty;
    public string? Publisher { get; set; }
    public string? Version { get; set; }
    public string? InstallLocation { get; set; }
    public string? UninstallString { get; set; }
}
