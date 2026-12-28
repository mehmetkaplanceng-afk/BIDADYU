using BIDADYUManagement.Api.Security;
using BIDADYUManagement.Domain.Enums;
using BIDADYUManagement.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BIDADYUManagement.Api.Controllers;

/// <summary>Kullanıcının onayıyla ekran izleme: panelin kullandığı uçlar.</summary>
[Route("api/[controller]")]
[ApiController]
[Authorize(Roles = Roles.SuperAdmin + "," + Roles.SystemAdmin + "," + Roles.ITOperator)]
public class ScreenController(ApplicationDbContext context, ScreenSessions sessions) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Start([FromBody] ScreenRequest request)
    {
        var approved = await context.Agents.AnyAsync(a =>
            a.ComputerId == request.ComputerId && a.IsActive && a.RegistrationStatus == AgentRegistrationStatus.Approved);
        if (!approved) return NotFound(new { Message = "Bilgisayar bulunamadı veya onaylı değil." });
        if (!sessions.IsListening(request.ComputerId))
            return Conflict(new { Message = "Bilgisayara ulaşılamıyor. Agent kapalı olabilir veya sürümü ekran izlemeyi desteklemiyor (en az 1.3.0 gerekir)." });

        var userId = User.GetUserId()!.Value;
        var user = await context.Users.Where(u => u.Id == userId).Select(u => new { u.Username, Name = u.FirstName + " " + u.LastName }).FirstAsync();
        var session = new ScreenSession
        {
            ComputerId = request.ComputerId,
            UserId = userId,
            UserName = user.Username,
            RequestedBy = user.Name.Trim(),
            IpAddress = Request.Headers["X-Real-IP"].FirstOrDefault() ?? HttpContext.Connection.RemoteIpAddress?.ToString()
        };

        // Kayıt yazılamıyorsa oturum da açılmaz
        context.AddAudit(HttpContext, "SCREEN_VIEW_REQUESTED", "Computer", request.ComputerId);
        await context.SaveChangesAsync();
        if (!sessions.TryStart(session)) return Conflict(new { Message = "Bu bilgisayarda açık bir izleme isteği var. Biraz sonra yeniden deneyin." });
        return Ok(new { session.Id });
    }

    /// <summary>Yeni kare varsa JPEG, yoksa durumu JSON olarak döner.</summary>
    [HttpGet("{id}")]
    public async Task<IActionResult> Next(Guid id, [FromQuery] int after, [FromQuery] ScreenState state, [FromQuery] bool blocked, CancellationToken cancellationToken)
    {
        if (Own(id) is not { } session) return NotFound(new { Message = "İzleme oturumu bulunamadı." });
        var next = await session.WaitAsync(after, state, blocked, cancellationToken);
        Response.Headers.CacheControl = "no-store";
        if (next.Frame != null)
        {
            Response.Headers["X-Frame"] = next.FrameNo.ToString();
            return File(next.Frame, "image/jpeg");
        }
        return Ok(new { State = next.State.ToString(), next.Blocked, Reason = session.EndReason });
    }

    [HttpDelete("{id}")]
    public IActionResult Stop(Guid id)
    {
        Own(id)?.End("İzleyen kapattı.");
        return NoContent();
    }

    // Başkasının oturumu, kimliği bilinse bile izlenemez
    private ScreenSession? Own(Guid id) => sessions.Find(id) is { } session && session.UserId == User.GetUserId() ? session : null;
}

/// <summary>Ekran izlemenin agent tarafı.</summary>
[Route("api/Agent/screen")]
[ApiController]
[AllowAnonymous] // Kimlik X-Agent-Token ile doğrulanır
public class AgentScreenController(ApplicationDbContext context, ScreenSessions sessions) : ControllerBase
{
    private const int MaxFrameBytes = 4 * 1024 * 1024;

    [HttpGet("wait")]
    public async Task<IActionResult> Wait([FromHeader(Name = "X-Agent-Token")] string? token, CancellationToken cancellationToken)
    {
        if (await ComputerIdAsync(token) is not { } computerId) return Unauthorized();
        var session = await sessions.WaitForRequestAsync(computerId, cancellationToken);
        return session == null ? NoContent() : Ok(new { session.Id, session.RequestedBy });
    }

    [HttpPost("{id}/answer")]
    public async Task<IActionResult> Answer(Guid id, [FromHeader(Name = "X-Agent-Token")] string? token, [FromBody] ScreenAnswer answer)
    {
        if (await FindAsync(id, token) is not { } session) return NotFound();
        if (!answer.Accepted)
        {
            session.End("Kullanıcı izin vermedi.");
            return NoContent();
        }
        return session.Accept() ? NoContent() : StatusCode(StatusCodes.Status410Gone);
    }

    /// <summary>Boş gövde "ekran değişmedi" demektir. 410 dönünce agent aktarımı bitirir.</summary>
    [HttpPost("{id}/frame")]
    [RequestSizeLimit(MaxFrameBytes)]
    public async Task<IActionResult> Frame(Guid id, [FromHeader(Name = "X-Agent-Token")] string? token, [FromQuery] bool blocked, CancellationToken cancellationToken)
    {
        if (await FindAsync(id, token) is not { } session) return NotFound();
        using var body = new MemoryStream();
        await Request.Body.CopyToAsync(body, cancellationToken);
        var frame = body.Length == 0 ? null : body.ToArray();
        if (frame != null && !frame.AsSpan().StartsWith((ReadOnlySpan<byte>)[0xFF, 0xD8, 0xFF])) return BadRequest();
        return await session.PutFrameAsync(frame, blocked, cancellationToken) ? NoContent() : StatusCode(StatusCodes.Status410Gone);
    }

    [HttpPost("{id}/end")]
    public async Task<IActionResult> End(Guid id, [FromHeader(Name = "X-Agent-Token")] string? token)
    {
        (await FindAsync(id, token))?.End("Kullanıcı bağlantıyı kesti.");
        return NoContent();
    }

    private async Task<ScreenSession?> FindAsync(Guid id, string? token) =>
        sessions.Find(id) is { } session && await ComputerIdAsync(token) == session.ComputerId ? session : null;

    private async Task<Guid?> ComputerIdAsync(string? token)
    {
        if (string.IsNullOrEmpty(token)) return null;
        var hash = AgentController.HashToken(token);
        return await context.Agents
            .Where(a => a.ApiTokenHash == hash && a.IsActive && a.RegistrationStatus == AgentRegistrationStatus.Approved)
            .Select(a => (Guid?)a.ComputerId)
            .FirstOrDefaultAsync();
    }
}

public record ScreenRequest(Guid ComputerId);

public record ScreenAnswer(bool Accepted);
