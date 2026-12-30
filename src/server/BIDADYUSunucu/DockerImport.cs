using System.Diagnostics;
using System.Text;

namespace BIDADYUSunucu;

/// <summary>
/// Docker'daki eski sunucunun kayıtlarını bu uygulamaya aktarır. Docker'daki hiçbir şey silinmez:
/// eski sunucu yalnızca durdurulur, aktarma tamamlanmazsa yeniden başlatılır.
/// </summary>
internal sealed class DockerImport(LocalServer server)
{
    private const string EnginePipe = @"\\.\pipe\dockerDesktopLinuxEngine";
    private static readonly string DockerFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Docker", "Docker");
    private static readonly string Desktop = Path.Combine(DockerFolder, "Docker Desktop.exe");

    private readonly string _backend = server.Options.ContainerPrefix + "-backend";
    private readonly string _frontend = server.Options.ContainerPrefix + "-frontend";

    public static bool DockerInstalled => File.Exists(Desktop);

    /// <summary>Aktarılan kullanıcı sayısını döndürür.</summary>
    public async Task<long> RunAsync(Action<string> progress)
    {
        var options = server.Options;
        if (Directory.Exists(options.Data)) throw new ServerException("Bu bilgisayarda zaten bir sunucu kurulu.");
        await StartEngineAsync(progress);

        var (code, environment) = await DockerAsync(15, "inspect", _backend, "--format", "{{range .Config.Env}}{{println .}}{{end}}");
        if (code != 0) throw new ServerException("Bu bilgisayarın Docker'ında BİDADYU sunucusu bulunamadı.");
        var values = environment.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
            .Select(line => line.Split('=', 2)).Where(pair => pair.Length == 2).ToDictionary(pair => pair[0], pair => pair[1]);
        var secret = values.GetValueOrDefault("JwtSettings__Secret") ?? "";
        if (secret.Length < 32) throw new ServerException("Docker'daki sunucunun oturum anahtarı okunamadı.");
        var project = (await RequireAsync(15, "inspect", _backend, "--format", "{{index .Config.Labels \"com.docker.compose.project.working_dir\"}}")).Trim();
        var certs = Path.Combine(project, "certs");
        var hasRoot = project.Length > 0 && File.Exists(Path.Combine(certs, LocalServer.RootCertificate));
        if (hasRoot && !File.Exists(Path.Combine(certs, "ca.key")))
            throw new ServerException($"Kök anahtar bulunamadı: {Path.Combine(certs, "ca.key")}. Onsuz mevcut agent'lar yeni sunucuya bağlanamaz.");

        options.ProtectRoot();
        var staging = Path.Combine(options.Root, "aktarim-" + Guid.NewGuid().ToString("N")[..8]);
        Directory.CreateDirectory(Path.Combine(staging, "storage", "packages"));
        var moved = false;
        try
        {
            progress("Docker'daki sunucu durduruluyor");
            // restart=always kalsaydı Docker her açılışta eski sunucuyu da başlatırdı
            foreach (var name in new[] { _frontend, _backend })
                if ((await DockerAsync(15, "inspect", name)).Code == 0) await RequireAsync(40, "update", "--restart", "no", name);
            await DockerAsync(60, "stop", _frontend);
            await RequireAsync(60, "stop", _backend);

            progress("Kayıtlar kopyalanıyor");
            await RequireAsync(300, "cp", $"{_backend}:/app/data/bidadyu.db", Path.Combine(staging, "bidadyu.db"));
            foreach (var suffix in new[] { "-journal", "-wal" }) // yalnızca sunucu düzgün kapanmadıysa vardır
                await DockerAsync(60, "cp", $"{_backend}:/app/data/bidadyu.db{suffix}", Path.Combine(staging, "bidadyu.db" + suffix));
            await RequireAsync(600, "cp", $"{_backend}:/app/wwwroot/storage/.", Path.Combine(staging, "storage"));
            if (hasRoot) CopyCertificates(certs, Path.Combine(staging, "certs"));
            LocalServer.WriteSettings(staging, secret, bool.TryParse(values.GetValueOrDefault("Recaptcha__Disabled"), out var disabled) && disabled);
            var users = await Task.Run(() => LocalServer.CheckDatabase(Path.Combine(staging, "bidadyu.db")));
            if (users == 0) throw new ServerException("Docker'daki veritabanında kullanıcı yok; aktarma durduruldu.");

            progress("Sunucu başlatılıyor");
            Directory.Move(staging, options.Data);
            moved = true;
            await server.StartAsync();
            return users;
        }
        catch
        {
            progress("Docker'daki sunucuya dönülüyor");
            await server.StopAsync();
            if (moved) Directory.Move(options.Data, staging);
            foreach (var name in new[] { _backend, _frontend })
            {
                await DockerAsync(15, "update", "--restart", "always", name);
                await DockerAsync(60, "start", name);
            }
            try { Directory.Delete(staging, recursive: true); } // bu işlemin oluşturduğu yarım kopya
            catch (IOException) { }
            throw;
        }
    }

    private static void CopyCertificates(string source, string target)
    {
        Directory.CreateDirectory(Path.Combine(target, "server"));
        foreach (var file in new[] { "ca.key", LocalServer.RootCertificate, @"server\server.crt", @"server\server.key" })
            if (File.Exists(Path.Combine(source, file))) File.Copy(Path.Combine(source, file), Path.Combine(target, file));
    }

    private static async Task StartEngineAsync(Action<string> progress)
    {
        if (await EngineReadyAsync()) return;
        if (!DockerInstalled) throw new ServerException("Docker Desktop bu bilgisayarda bulunamadı.");
        progress("Docker açılıyor");
        Process.Start(new ProcessStartInfo(Desktop) { UseShellExecute = true })?.Dispose();
        var clock = Stopwatch.StartNew();
        while (!await EngineReadyAsync())
        {
            if (clock.Elapsed > TimeSpan.FromMinutes(4)) throw new ServerException("Docker 4 dakikada açılmadı. Docker Desktop penceresinde bir uyarı olup olmadığına bakın.");
            await Task.Delay(2000);
        }
    }

    private static async Task<bool> EngineReadyAsync() =>
        File.Exists(EnginePipe) && (await DockerAsync(15, "version", "--format", "{{.Server.Version}}")).Code == 0;

    private static async Task<string> RequireAsync(int seconds, params string[] args)
    {
        var (code, output) = await DockerAsync(seconds, args);
        if (code == 0) return output;
        var reason = output.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).LastOrDefault() ?? $"kod {code}";
        throw new ServerException("Docker komutu tamamlanamadı: " + reason);
    }

    private static async Task<(int Code, string Output)> DockerAsync(int seconds, params string[] args)
    {
        var installed = Path.Combine(DockerFolder, "resources", "bin", "docker.exe");
        var info = new ProcessStartInfo(File.Exists(installed) ? installed : "docker.exe")
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8,
        };
        foreach (var arg in args) info.ArgumentList.Add(arg);
        Process process;
        try { process = Process.Start(info)!; }
        catch (System.ComponentModel.Win32Exception) { return (-1, "docker komutu bulunamadı"); }
        using (process)
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(seconds));
            var output = process.StandardOutput.ReadToEndAsync(timeout.Token);
            var error = process.StandardError.ReadToEndAsync(timeout.Token);
            try
            {
                await process.WaitForExitAsync(timeout.Token);
                return (process.ExitCode, process.ExitCode == 0 ? await output : await output + "\n" + await error);
            }
            catch (OperationCanceledException)
            {
                try { process.Kill(entireProcessTree: true); } catch (InvalidOperationException) { }
                return (-1, "komut zamanında bitmedi");
            }
        }
    }
}
