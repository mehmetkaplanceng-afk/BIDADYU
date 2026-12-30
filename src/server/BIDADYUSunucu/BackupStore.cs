using System.IO.Compression;
using System.Text.RegularExpressions;

namespace BIDADYUSunucu;

/// <summary>
/// Yedekler: veritabanı, ayarlar ve kök sertifika tek zip'te. Yüklenen paketler boyutları yüzünden girmez.
/// Otomatik yedek günde bir alınır, son 14'ü tutulur; elle alınanlar hiç silinmez.
/// </summary>
internal sealed partial class BackupStore(LocalServer server)
{
    private const int Keep = 14;
    private const string VersionEntry = "surum.txt";
    private DateTime _triedAt = DateTime.MinValue;

    private string Folder => server.Options.Backups;
    private string SecondFolderNote => Path.Combine(server.Options.Root, "ikinci-yedek.txt");

    /// <summary>Otomatik yedeklerin kopyalanacağı ikinci klasör (başka disk veya ağ klasörü)</summary>
    public string? SecondFolder
    {
        get => File.Exists(SecondFolderNote) ? File.ReadAllText(SecondFolderNote).Trim() : null;
        set
        {
            if (value is null) File.Delete(SecondFolderNote);
            else File.WriteAllText(SecondFolderNote, value);
        }
    }

    public DateTime? Last => Directory.Exists(Folder)
        ? new DirectoryInfo(Folder).EnumerateFiles("*.zip").Select(file => (DateTime?)file.LastWriteTime).Max()
        : null;

    /// <summary>Bugün otomatik yedek alınmadıysa alır. Başarısız olursa bir saat sonra yeniden dener.</summary>
    public async Task RunDailyAsync()
    {
        if (DateTime.Now - _triedAt < TimeSpan.FromHours(1)) return;
        var today = $"otomatik-{DateTime.Now:yyyy-MM-dd}";
        if (Directory.Exists(Folder) && Directory.EnumerateFiles(Folder, today + "*.zip").Any()) return;
        _triedAt = DateTime.Now;
        await Task.Run(() =>
        {
            var file = Create("otomatik");
            Prune(Folder);
            if (SecondFolder is not { } second) return;
            try
            {
                if (!Directory.Exists(second)) throw new DirectoryNotFoundException("klasör bulunamadı");
                var target = Path.Combine(second, Path.GetFileName(file));
                File.Copy(file, target + ".tmp", overwrite: true);
                File.Move(target + ".tmp", target, overwrite: true);
                Prune(second);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                throw new ServerException($"Yedek bu bilgisayara alındı ama ikinci klasöre kopyalanamadı ({second}): {ex.Message}");
            }
        });
    }

    /// <summary>Doğrulanmış yedek alır, dosya yolunu döndürür.</summary>
    public string Create(string kind)
    {
        Directory.CreateDirectory(Folder);
        var target = Path.Combine(Folder, $"{kind}-{DateTime.Now:yyyy-MM-dd-HHmmss}.zip");
        var database = target + ".db.tmp";
        try
        {
            server.CopyDatabase(database);
            using (var zip = new ZipArchive(File.Create(target + ".tmp"), ZipArchiveMode.Create))
            {
                zip.CreateEntryFromFile(database, "bidadyu.db", CompressionLevel.Fastest);
                foreach (var (path, name) in server.CoreFiles()) zip.CreateEntryFromFile(path, name);
                using var writer = new StreamWriter(zip.CreateEntry(VersionEntry).Open());
                writer.Write(LocalServer.Version);
            }
            File.Move(target + ".tmp", target);
            return target;
        }
        finally
        {
            File.Delete(database);
            File.Delete(target + ".tmp");
        }
    }

    /// <summary>Yalnızca bu uygulamanın adlandırdığı otomatik yedeklerin eskilerini siler.</summary>
    private static void Prune(string folder)
    {
        foreach (var old in Directory.EnumerateFiles(folder, "otomatik-*.zip").Where(path => AutomaticName().IsMatch(Path.GetFileName(path)))
            .OrderByDescending(Path.GetFileName, StringComparer.Ordinal).Skip(Keep)) File.Delete(old);
    }

    /// <summary>Yedeği doğrular ve bu bilgisayarda sunucu olarak başlatır. Varsa buradaki eski kayıtlar kenara alınır.</summary>
    public async Task RestoreAsync(string file, Action<string> progress)
    {
        progress("Yedek denetleniyor");
        server.Options.ProtectRoot();
        var staging = Path.Combine(server.Options.Root, "yedekten-" + Guid.NewGuid().ToString("N")[..8]);
        try
        {
            await Task.Run(() =>
            {
                try { ZipFile.ExtractToDirectory(file, staging); }
                catch (InvalidDataException) { throw new ServerException("Bu dosya BİDADYU yedeği değil veya bozuk."); }
                foreach (var name in new[] { "bidadyu.db", "ayarlar.json", VersionEntry, "certs/ca.key", "certs/" + LocalServer.RootCertificate })
                    if (!File.Exists(Path.Combine(staging, name))) throw new ServerException($"Bu dosya tam bir BİDADYU yedeği değil ({name} yok).");
                if (Version.Parse(File.ReadAllText(Path.Combine(staging, VersionEntry))) > Version.Parse(LocalServer.Version))
                    throw new ServerException("Yedek daha yeni bir sürümle alınmış. Önce bu uygulamayı güncelleyin.");
                LocalServer.CheckDatabase(Path.Combine(staging, "bidadyu.db"));
                var certs = Path.Combine(staging, "certs");
                CertificateAuthority.Issue(certs, ServerAddress.ReadCertificate(certs).NextNames(ServerAddress.Name, ServerAddress.CurrentIp()));
            });

            if (await server.FindTwinAsync(Path.Combine(staging, "certs")) is { } twin)
                throw new ServerException($"Aynı kayıtların sunucusu ağda çalışıyor: {twin.Name}. Yedekten kurmak yerine sunucuyu taşıyın.");
            progress("Sunucu başlatılıyor");
            await server.InstallAsync(staging);
        }
        finally
        {
            if (Directory.Exists(staging)) Directory.Delete(staging, recursive: true); // yalnızca kurulum olmadıysa kalır
        }
    }

    [GeneratedRegex(@"^otomatik-\d{4}-\d{2}-\d{2}-\d{6}\.zip\z")]
    private static partial Regex AutomaticName();
}
