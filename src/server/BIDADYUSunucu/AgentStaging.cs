using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using BIDADYUManagement.Api.Security;

namespace BIDADYUSunucu;

/// <summary>Uygulamanın yanındaki agent'ı panelden yayınlanabilecek hale getirir. Kendiliğinden yayınlamaz.</summary>
internal static class AgentStaging
{
    public const string FileName = "BIDADYUAgent.exe";

    public static string? Find() => new[] { AppContext.BaseDirectory, Path.Combine(AppContext.BaseDirectory, "..", "BIDADYU-Agent-LAN-Package") }
        .Select(folder => Path.GetFullPath(Path.Combine(folder, FileName))).FirstOrDefault(File.Exists);

    public static string VersionOf(string agent) => FileVersionInfo.GetVersionInfo(agent).ProductVersion?.Split('+')[0] ?? "";

    public static void Prepare(string storageRoot)
    {
        if (Find() is not { } agent || !Version.TryParse(VersionOf(agent), out var version)) return;
        var folder = Directory.CreateDirectory(AgentPackages.FolderIn(storageRoot)).FullName;
        var manifest = Path.Combine(folder, AgentPackages.ManifestName);
        var known = File.Exists(manifest) ? JsonSerializer.Deserialize<AgentPackage>(File.ReadAllBytes(manifest)) : null;
        if (known != null && Version.Parse(known.Version) > version) return; // eski bir EXE yeni sürümün yerini almaz

        using var source = File.OpenRead(agent);
        var hash = Convert.ToHexString(SHA256.HashData(source));
        var target = Path.Combine(folder, hash + ".gz");
        if (known?.Sha256 == hash && File.Exists(target)) return;

        source.Position = 0;
        using (var gzip = new GZipStream(File.Create(target + ".tmp"), CompressionLevel.Optimal)) source.CopyTo(gzip);
        File.Move(target + ".tmp", target, overwrite: true);
        File.WriteAllBytes(manifest + ".tmp", JsonSerializer.SerializeToUtf8Bytes(new AgentPackage(version.ToString(), hash, source.Length, new FileInfo(target).Length)));
        File.Move(manifest + ".tmp", manifest, overwrite: true);
        foreach (var old in Directory.EnumerateFiles(folder, "*.gz").Where(path => path != target)) File.Delete(old);
    }
}
