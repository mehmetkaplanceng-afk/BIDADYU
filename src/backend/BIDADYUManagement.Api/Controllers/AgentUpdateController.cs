using BIDADYUManagement.Api.Security;
using BIDADYUManagement.Domain.Entities.System;
using BIDADYUManagement.Domain.Enums;
using BIDADYUManagement.Infrastructure.Data;
using BIDADYUManagement.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BIDADYUManagement.Api.Controllers;

/// <summary>Agent'ların kendini güncellemesi. Yayınlama bütün bilgisayarlarda program çalıştırdığı için yalnızca SuperAdmin yapar.</summary>
[Route("api/[controller]")]
[ApiController]
[Authorize(Roles = Roles.SuperAdmin)]
public class AgentUpdateController(ApplicationDbContext context, SettingsStore settings, AgentPackages packages) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get()
    {
        var release = await settings.GetAsync<AgentReleaseSettings>();
        var available = packages.Current;
        // Sunucudaki dosya değiştiyse eski yayın artık kimseye verilmez
        var active = release != null && available?.Sha256 == release.Sha256;
        return Ok(new
        {
            Available = available == null ? null : new { available.Version, available.DownloadSize },
            Release = active ? new { release!.Version, release.ComputerId } : null
        });
    }

    [HttpPut]
    public async Task<IActionResult> Publish([FromBody] PublishAgentRequest request)
    {
        if (packages.Current is not { } package) return BadRequest(new { Message = "Sunucuda yayınlanacak agent dosyası yok." });
        if (package.Version != request.Version) return Conflict(new { Message = "Sunucudaki sürüm değişmiş. Sayfayı yenileyip tekrar deneyin." });
        if (request.ComputerId is { } id && !await context.Computers.AnyAsync(c => c.Id == id)) return BadRequest(new { Message = "Bilgisayar bulunamadı." });
        await settings.SetAsync(new AgentReleaseSettings(package.Version, package.Sha256, request.ComputerId), User.GetUserId());
        context.AddAudit(HttpContext, "AGENT_RELEASE_PUBLISH", nameof(SystemSetting), request.ComputerId, $"{package.Version}, {(request.ComputerId == null ? "tüm bilgisayarlar" : "tek bilgisayar")}");
        await context.SaveChangesAsync();
        return NoContent();
    }

    /// <summary>Yayını durdurur; güncellenmiş bilgisayarlar eski sürüme dönmez.</summary>
    [HttpDelete]
    public async Task<IActionResult> Stop()
    {
        await settings.SetAsync<AgentReleaseSettings>(null, User.GetUserId());
        context.AddAudit(HttpContext, "AGENT_RELEASE_STOP", nameof(SystemSetting));
        await context.SaveChangesAsync();
        return NoContent();
    }

    [HttpGet("file")]
    [AllowAnonymous] // agent anahtarıyla doğrulanır
    public async Task<IActionResult> Download([FromHeader(Name = "X-Agent-Token")] string? token, CancellationToken cancellationToken)
    {
        if (string.IsNullOrEmpty(token)) return Unauthorized();
        var hash = AgentController.HashToken(token);
        var agent = await context.Agents.AsNoTracking().FirstOrDefaultAsync(a => a.ApiTokenHash == hash && a.IsActive && a.RegistrationStatus == AgentRegistrationStatus.Approved, cancellationToken);
        if (agent == null) return Unauthorized();
        if (packages.OfferFor(await settings.GetAsync<AgentReleaseSettings>(), agent.ComputerId, agent.AgentVersion) is not { } package) return NotFound();
        if (!packages.Downloads.Wait(0, cancellationToken)) return StatusCode(StatusCodes.Status429TooManyRequests);
        HttpContext.Response.OnCompleted(() =>
        {
            packages.Downloads.Release();
            return Task.CompletedTask;
        });
        return File(packages.Open(package), "application/gzip");
    }
}

public record PublishAgentRequest(string Version, Guid? ComputerId);
