using System.Diagnostics;
using System.IO.Compression;
using System.Text;

namespace BIDADYUSunucu;

/// <summary>Kullanıcıya olduğu gibi gösterilebilecek hata</summary>
internal sealed class ServerException(string message) : Exception(message);

internal sealed record ServerState(bool Docker, bool Panel, bool Api)
{
    public bool Ready => Docker && Panel && Api;
}

/// <summary>Docker'daki BİDADYU sunucusunu başlatır, izler ve yedekler. Veri silen hiçbir komut çalıştırmaz.</summary>
internal sealed class DockerServer(string folder)
{
    public const string PanelUrl = "http://localhost:5173";
    private const string Backend = "bidadyu-backend", Frontend = "bidadyu-frontend";
    private const string EnginePipe = @"\\.\pipe\dockerDesktopLinuxEngine";

    private static readonly string DockerFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Docker", "Docker");
    private readonly HttpClient _http = new(new SocketsHttpHandler { UseProxy = false }) { Timeout = TimeSpan.FromSeconds(4) };

    public string Folder => folder;
    private string AgentFolder => Path.Combine(folder, "BIDADYU-Agent-LAN-Package");

    /// <summary>Uygulamanın bulunduğu klasörden yukarı doğru docker-compose.yml arar.</summary>
    public static string? FindFolder(string start)
    {
        for (var dir = new DirectoryInfo(start); dir != null; dir = dir.Parent)
            if (File.Exists(Path.Combine(dir.FullName, "docker-compose.yml")) && Directory.Exists(Path.Combine(dir.FullName, "docker"))) return dir.FullName;
        return null;
    }

    /// <summary>Yalnızca iki kısa yerel istek; docker komutu çalıştırmaz.</summary>
    public async Task<ServerState> CheckAsync()
    {
        if (!File.Exists(EnginePipe)) return new(false, false, false);
        var panel = RespondsAsync("http://127.0.0.1:5173/");
        var api = RespondsAsync("http://127.0.0.1:5000/health");
        return new(true, await panel, await api);
    }

    private async Task<bool> RespondsAsync(string url)
    {
        try
        {
            using var response = await _http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead);
            return response.IsSuccessStatusCode;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            return false;
        }
    }

    public async Task StartAsync(Action<string> progress)
    {
        if (!await EngineReadyAsync())
        {
            var desktop = Path.Combine(DockerFolder, "Docker Desktop.exe");
            if (!File.Exists(desktop)) throw new ServerException("Docker Desktop bu bilgisayarda bulunamadı.");
            progress("Docker açılıyor");
            Process.Start(new ProcessStartInfo(desktop) { UseShellExecute = true })?.Dispose();
            var clock = Stopwatch.StartNew();
            while (!await EngineReadyAsync())
            {
                if (clock.Elapsed > TimeSpan.FromMinutes(4)) throw new ServerException("Docker 4 dakikada açılmadı. Docker Desktop penceresinde bir uyarı olup olmadığına bakın.");
                await Task.Delay(2000);
            }
        }

        progress("Sunucu başlatılıyor");
        await ComposeAsync(TimeSpan.FromMinutes(3), "up", "-d", "--no-build");
        await WaitReadyAsync();
    }

    public async Task RestartAsync(Action<string> progress)
    {
        progress("Yeniden başlatılıyor");
        await ComposeAsync(TimeSpan.FromMinutes(2), "restart");
        await WaitReadyAsync();
    }

    private async Task WaitReadyAsync()
    {
        var clock = Stopwatch.StartNew();
        while (!(await CheckAsync()).Ready)
        {
            if (clock.Elapsed > TimeSpan.FromSeconds(90)) throw new ServerException("Sunucu başladı ama 90 saniyede yanıt vermedi. Yeniden başlatmayı deneyin.");
            await Task.Delay(1000);
        }
    }

    private static async Task<bool> EngineReadyAsync() =>
        File.Exists(EnginePipe) && (await RunAsync(TimeSpan.FromSeconds(15), "version", "--format", "{{.Server.Version}}")).Code == 0;

    /// <summary>Sunucu çalışırken yedek alır; dosya adını döndürür.</summary>
    public async Task<string> BackupAsync()
    {
        var target = Directory.CreateDirectory(Path.Combine(folder, "yedekler")).FullName;
        var name = $"bidadyu-{DateTime.Now:yyyy-MM-dd-HHmmss}.db";
        await DockerAsync(TimeSpan.FromMinutes(2), "run", "--rm", "--network", "none", "--volumes-from", Backend, "-v", $"{target}:/out", await ImageAsync(), "yedekle", name);
        return Path.Combine(target, name);
    }

    /// <summary>Kök sertifika varsa aynı kalır, yalnızca sunucu sertifikası yenilenir.</summary>
    public async Task RenewCertificateAsync(IEnumerable<string> names)
    {
        var certs = Directory.CreateDirectory(Path.Combine(folder, "certs")).FullName;
        await DockerAsync(TimeSpan.FromMinutes(1), ["run", "--rm", "--network", "none", "-v", $"{certs}:/out", await ImageAsync(), "sertifika", .. names]);
        // HTTPS zaten açıksa bağlantılar kesilmeden yeni sertifikaya geçilir; ilk kurulumda panel yeniden başlar
        if ((await RunAsync(TimeSpan.FromSeconds(30), "exec", Frontend, "test", "-e", "/etc/nginx/conf.d/https.conf")).Code == 0)
            await DockerAsync(TimeSpan.FromSeconds(30), "exec", Frontend, "nginx", "-s", "reload");
        else
            await DockerAsync(TimeSpan.FromMinutes(1), "restart", Frontend);
    }

    /// <summary>Diğer bilgisayarlara verilecek zip. Bu bilgisayarın kimliği (agentSettings.json) hiçbir zaman eklenmez.</summary>
    public string CreateAgentZip(string address)
    {
        var agent = Path.Combine(AgentFolder, "BIDADYUAgent.exe");
        if (!File.Exists(agent)) throw new ServerException("Agent bulunamadı: BIDADYU-Agent-LAN-Package klasöründe BIDADYUAgent.exe olmalı.");
        var version = FileVersionInfo.GetVersionInfo(agent).ProductVersion?.Split('+')[0] ?? "yeni";
        var zipPath = Path.Combine(AgentFolder, $"BIDADYU-Agent-{version}.zip");
        var temporary = zipPath + ".tmp";
        using (var zip = new ZipArchive(File.Create(temporary), ZipArchiveMode.Create))
        {
            zip.CreateEntryFromFile(agent, "BIDADYUAgent.exe");
            var root = Path.Combine(folder, "certs", "bidadyu-ca.crt");
            if (address.StartsWith("https://") && File.Exists(root)) zip.CreateEntryFromFile(root, "bidadyu-ca.crt");
            using var writer = new StreamWriter(zip.CreateEntry("server_ip.txt").Open(), new UTF8Encoding(false));
            writer.Write(address);
        }
        File.Move(temporary, zipPath, overwrite: true);
        return zipPath;
    }

    private async Task<string> ImageAsync() => (await DockerAsync(TimeSpan.FromSeconds(15), "inspect", Frontend, "--format", "{{.Config.Image}}")).Trim();

    private Task ComposeAsync(TimeSpan limit, params string[] args) => DockerAsync(limit, ["compose", "-f", Path.Combine(folder, "docker-compose.yml"), .. args]);

    private static async Task<string> DockerAsync(TimeSpan limit, params string[] args)
    {
        var (code, output) = await RunAsync(limit, args);
        if (code == 0) return output;
        var reason = output.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).LastOrDefault() ?? $"kod {code}";
        throw new ServerException("Docker komutu tamamlanamadı: " + reason);
    }

    private static async Task<(int Code, string Output)> RunAsync(TimeSpan limit, params string[] args)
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
            using var timeout = new CancellationTokenSource(limit);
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
