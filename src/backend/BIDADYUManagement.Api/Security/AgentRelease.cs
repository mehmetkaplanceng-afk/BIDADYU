using System.Text.Json;

namespace BIDADYUManagement.Api.Security;

/// <summary>Sunucuda hazır duran agent sürümü. Dosyayı BİDADYU Sunucu uygulaması hazırlar.</summary>
public sealed record AgentPackage(string Version, string Sha256, long Size, long DownloadSize);

/// <summary>Yayınlanan sürüm. ComputerId doluysa yalnızca o bilgisayara verilir.</summary>
public sealed record AgentReleaseSettings(string Version, string Sha256, Guid? ComputerId);

public sealed class AgentPackages(IConfiguration configuration)
{
    public const string ManifestName = "agent.json";
    private readonly string _folder = FolderIn(configuration["Storage:Root"] ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot"));

    /// <summary>Aynı anda bu kadar bilgisayar indirir, diğerleri sırasını bekler; ağ ve disk dolmaz.</summary>
    public SemaphoreSlim Downloads { get; } = new(4, 4);

    public static string FolderIn(string storageRoot) => Path.Combine(storageRoot, "storage", "agent");

    public AgentPackage? Current
    {
        get
        {
            try
            {
                var package = JsonSerializer.Deserialize<AgentPackage>(File.ReadAllBytes(Path.Combine(_folder, ManifestName)));
                return package != null && File.Exists(FilePath(package)) ? package : null;
            }
            catch (Exception ex) when (ex is IOException or JsonException or UnauthorizedAccessException)
            {
                return null; // Docker kurulumunda bu klasör yoktur
            }
        }
    }

    public Stream Open(AgentPackage package) => new FileStream(FilePath(package), FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete, 1 << 16, useAsync: true);

    private string FilePath(AgentPackage package) => Path.Combine(_folder, package.Sha256 + ".gz");

    /// <summary>Bu bilgisayara verilecek sürüm; yayınlanmadıysa, kapsamda değilse veya zaten kuruluysa null.</summary>
    public AgentPackage? OfferFor(AgentReleaseSettings? release, Guid computerId, string installed) =>
        release != null && (release.ComputerId == null || release.ComputerId == computerId)
        && IsNewer(release.Version, installed)
        && Current is { } package && package.Sha256 == release.Sha256 ? package : null;

    public static bool IsNewer(string version, string installed) =>
        Version.TryParse(version, out var next) && (!Version.TryParse(installed, out var current) || next > current);
}
