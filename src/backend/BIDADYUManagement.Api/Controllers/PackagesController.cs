using BIDADYUManagement.Application.Common.Interfaces;
using BIDADYUManagement.Domain.Entities.Software;
using BIDADYUManagement.Domain.Enums;
using BIDADYUManagement.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace BIDADYUManagement.Api.Controllers;

[Route("api/[controller]")]
[ApiController]
[Authorize]
public class PackagesController : ControllerBase
{
    private const long MaxPackageBytes = 4L * 1024 * 1024 * 1024;

    private readonly ApplicationDbContext _context;
    private readonly IStorageService _storageService;

    public PackagesController(ApplicationDbContext context, IStorageService storageService)
    {
        _context = context;
        _storageService = storageService;
    }

    [HttpGet]
    public async Task<IActionResult> GetAllPackages()
    {
        var packages = await _context.SoftwarePackages
            .Include(p => p.SoftwareVersion)
                .ThenInclude(v => v.Software)
                    .ThenInclude(s => s.Category)
            .Select(p => new
            {
                p.Id,
                p.FileName,
                SoftwareId = p.SoftwareVersion != null ? p.SoftwareVersion.SoftwareId : (Guid?)null,
                SoftwareVersionId = p.SoftwareVersionId,
                SoftwareName = p.SoftwareVersion != null && p.SoftwareVersion.Software != null ? p.SoftwareVersion.Software.Name : "Genel Paket",
                CategoryName = p.SoftwareVersion != null && p.SoftwareVersion.Software != null && p.SoftwareVersion.Software.Category != null ? p.SoftwareVersion.Software.Category.Name : "Genel",
                Version = p.SoftwareVersion != null ? p.SoftwareVersion.Version : "1.0",
                p.InstallerType,
                p.Architecture,
                p.SilentInstallArgs,
                p.Sha256Hash,
                p.FileSizeBytes,
                p.FilePath,
                p.CreatedAt
            })
            .ToListAsync();

        return Ok(packages);
    }

    [HttpPost("upload")]
    [RequestSizeLimit(MaxPackageBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxPackageBytes)]
    [Authorize(Roles = Roles.SuperAdmin + "," + Roles.SystemAdmin + "," + Roles.ITOperator)]
    public async Task<IActionResult> UploadPackage([FromForm] Guid? softwareVersionId, [FromForm] IFormFile file, [FromForm] string? silentArgs)
    {
        if (file == null || file.Length == 0)
            return BadRequest(new { Message = "Lütfen bir dosya yükleyin." });

        if (!softwareVersionId.HasValue || !await _context.SoftwareVersions.AnyAsync(v => v.Id == softwareVersionId.Value))
            return BadRequest(new { Message = "Paketin ait olduğu yazılım sürümünü seçin." });

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (ext is not (".msi" or ".exe" or ".zip"))
            return BadRequest(new { Message = "Yalnızca .msi, .exe ve .zip dosyaları yüklenebilir." });

        using var stream = file.OpenReadStream();
        var (filePath, fileHash, fileSize) = await _storageService.SavePackageAsync(stream, file.FileName);

        var installerType = ext == ".msi" ? InstallerType.Msi : InstallerType.Exe;

        var package = new SoftwarePackage
        {
            Id = Guid.NewGuid(),
            SoftwareVersionId = softwareVersionId.Value,
            FileName = file.FileName,
            FilePath = filePath,
            InstallerType = installerType,
            Architecture = Architecture.X64,
            SilentInstallArgs = silentArgs ?? (installerType == InstallerType.Msi ? "/qn /norestart" : "/S"),
            Sha256Hash = fileHash,
            FileSizeBytes = fileSize,
            CreatedAt = DateTime.UtcNow
        };

        await _context.SoftwarePackages.AddAsync(package);
        await _context.SaveChangesAsync();

        return Ok(package);
    }

    [HttpPut("{id}")]
    [Authorize(Roles = Roles.SuperAdmin + "," + Roles.SystemAdmin + "," + Roles.ITOperator)]
    public async Task<IActionResult> UpdatePackage(Guid id, [FromBody] UpdatePackageRequest request)
    {
        var package = await _context.SoftwarePackages.FindAsync(id);
        if (package == null) return NotFound("Paket bulunamadı.");

        if (request.SoftwareVersionId.HasValue && request.SoftwareVersionId.Value != Guid.Empty)
        {
            package.SoftwareVersionId = request.SoftwareVersionId.Value;
        }

        if (!string.IsNullOrEmpty(request.SilentArgs))
        {
            package.SilentInstallArgs = request.SilentArgs;
        }

        await _context.SaveChangesAsync();
        return Ok(package);
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = Roles.SuperAdmin + "," + Roles.SystemAdmin + "," + Roles.ITOperator)]
    public async Task<IActionResult> DeletePackage(Guid id)
    {
        var package = await _context.SoftwarePackages.FindAsync(id);
        if (package == null) return NotFound("Paket bulunamadı.");

        if (await _context.DeploymentJobs.AnyAsync(j => j.PackageId == id))
            return Conflict(new { Message = "Paket bir dağıtımda kullanılıyor. Önce o dağıtımı silin." });

        _context.SoftwarePackages.Remove(package);
        await _context.SaveChangesAsync();
        if (!string.IsNullOrEmpty(package.FilePath)) _storageService.DeletePackage(package.FilePath);
        return Ok();
    }

    [HttpGet("download/{packageId}")]
    [AllowAnonymous]
    public async Task<IActionResult> DownloadPackage(Guid packageId, [FromHeader(Name = "X-Agent-Token")] string? token)
    {
        // Paketi yalnızca panel kullanıcıları ve onaylı agent'lar indirebilir
        if (User.Identity?.IsAuthenticated != true && !await IsApprovedAgentAsync(token)) return Unauthorized();

        var package = await _context.SoftwarePackages.FindAsync(packageId);
        if (package == null) return NotFound("Paket veritabanında bulunamadı.");

        if (string.IsNullOrEmpty(package.FilePath)) return NotFound("Paketin dosyası yok.");

        var fullPath = _storageService.GetPhysicalPath(package.FilePath);
        if (!System.IO.File.Exists(fullPath)) return NotFound("Paket dosyası sunucuda bulunamadı.");

        var contentType = package.InstallerType == InstallerType.Msi ? "application/x-msi" : "application/octet-stream";
        return PhysicalFile(fullPath, contentType, package.FileName);
    }

    private async Task<bool> IsApprovedAgentAsync(string? token)
    {
        if (string.IsNullOrEmpty(token)) return false;
        var hash = AgentController.HashToken(token);
        return await _context.Agents.AnyAsync(a =>
            a.ApiTokenHash == hash && a.IsActive && a.RegistrationStatus == AgentRegistrationStatus.Approved);
    }
}

public class UpdatePackageRequest
{
    public Guid? SoftwareVersionId { get; set; }
    public string? SilentArgs { get; set; }
}
