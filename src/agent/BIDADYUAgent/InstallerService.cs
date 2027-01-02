using System.Diagnostics;
using System.Net.Http.Json;
using System.Security.Principal;
using System.ServiceProcess;
using System.Text.Json;
using Microsoft.Win32;

namespace BIDADYUAgent;

/// <summary>
/// Yönetici izni isteyen programları kuran Windows hizmeti. Agent'ın Program Files'taki ayrı kopyasıdır:
/// SYSTEM olarak çalıştığı için dosyaları, kök sertifikası ve indirme klasörü normal kullanıcının yazamadığı yerdedir.
/// Agent'tan yalnızca sunucu adresini ve anahtarı okur, adresi her zaman kurumun kök sertifikasıyla doğrular.
/// </summary>
internal static class InstallerService
{
    public const string RunArgument = "--hizmet", InstallArgument = "--hizmet-kur", RemoveArgument = "--hizmet-kaldir", QuietArgument = "--sessiz";
    private const string Name = "BIDADYUKurulum";
    private static string Folder => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "BIDADYU");
    private static string Config(string folder) => Path.Combine(folder, "hizmet.json");

    public static bool IsAdministrator => new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator);

    /// <summary>Hizmet çalışıyor ve bu agent için mi kurulmuş?</summary>
    public static bool Ready
    {
        get
        {
            try
            {
                using var service = new ServiceController(Name);
                return service.Status == ServiceControllerStatus.Running && SamePath(ReadAgentFolder(Folder), AppContext.BaseDirectory);
            }
            catch (Exception ex) when (ex is InvalidOperationException or IOException or UnauthorizedAccessException or JsonException)
            {
                return false; // kurulu değil
            }
        }
    }

    private static bool SamePath(string a, string b) =>
        string.Equals(Path.TrimEndingDirectorySeparator(a), Path.TrimEndingDirectorySeparator(b), StringComparison.OrdinalIgnoreCase);

    private static string ReadAgentFolder(string folder) =>
        JsonSerializer.Deserialize<Settings>(File.ReadAllText(Config(folder)))?.AgentFolder ?? throw new JsonException("Agent klasörü yazılı değil.");

    private sealed record Settings(string AgentFolder);

    /// <summary>Hizmeti kurar veya kaldırır; yönetici değilse Windows'un izin penceresini açar. Çıkış kodu döner.</summary>
    public static int Manage(string[] args)
    {
        var quiet = args.Contains(QuietArgument);
        var remove = args.Contains(RemoveArgument);
        try
        {
            if (!IsAdministrator)
            {
                using var elevated = Process.Start(new ProcessStartInfo(Environment.ProcessPath!, string.Join(' ', args)) { UseShellExecute = true, Verb = "runas" })!;
                elevated.WaitForExit();
                return elevated.ExitCode;
            }
            if (remove) Remove();
            else Install(AppContext.BaseDirectory);
            if (!quiet) MessageBox.Show(remove ? "Program kurma hizmeti kaldırıldı." : "Program kurma hizmeti çalışıyor. Yönetici izni isteyen programlar artık panelden kurulabilir.",
                "BİDADYU Agent", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return 0;
        }
        catch (Exception ex)
        {
            if (!quiet && ex is not System.ComponentModel.Win32Exception { NativeErrorCode: 1223 }) // kullanıcı izin vermedi
                MessageBox.Show($"İşlem tamamlanamadı: {ex.Message}", "BİDADYU Agent", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    private static void Install(string agentFolder)
    {
        var root = Path.Combine(agentFolder, ServerTrust.FileName);
        if (!File.Exists(root)) throw new InvalidOperationException($"{ServerTrust.FileName} agent'ın yanında yok. Hizmet, sertifikasız sunucudan program kurmaz.");

        Stop();
        Directory.CreateDirectory(Folder);
        File.Copy(Environment.ProcessPath!, Path.Combine(Folder, "BIDADYUAgent.exe"), overwrite: true);
        File.Copy(root, Path.Combine(Folder, ServerTrust.FileName), overwrite: true);
        File.WriteAllText(Config(Folder), JsonSerializer.Serialize(new Settings(agentFolder)));

        if (!Exists()) Sc("create", Name, "binPath=", $"\"{Path.Combine(Folder, "BIDADYUAgent.exe")}\" {RunArgument}", "start=", "delayed-auto", "DisplayName=", "BİDADYU Program Kurma");
        Sc("description", Name, "BİDADYU panelinden gönderilen programları kurar.");
        Sc("failure", Name, "reset=", "86400", "actions=", "restart/60000");
        // Tek dosyalı uygulama kitaplıklarını açar; varsayılan yer olan Windows\Temp'e herkes yazabilir
        using (var key = Registry.LocalMachine.OpenSubKey($@"SYSTEM\CurrentControlSet\Services\{Name}", writable: true)!)
            key.SetValue("Environment", new[] { "DOTNET_BUNDLE_EXTRACT_BASE_DIR=" + Path.Combine(Folder, "net") }, RegistryValueKind.MultiString);
        using var service = new ServiceController(Name);
        service.Start();
        service.WaitForStatus(ServiceControllerStatus.Running, TimeSpan.FromSeconds(40));
    }

    private static void Remove()
    {
        if (!Exists()) return;
        Stop();
        Sc("delete", Name);
        Directory.Delete(Folder, recursive: true);
    }

    private static bool Exists() => ServiceController.GetServices().Any(s => s.ServiceName == Name);

    private static void Stop()
    {
        if (!Exists()) return;
        using var service = new ServiceController(Name);
        if (service.Status == ServiceControllerStatus.Stopped) return;
        var pid = Process.GetProcessesByName("BIDADYUAgent").Where(p => p.SessionId == 0).ToList();
        service.Stop();
        service.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(30));
        foreach (var process in pid) using (process) process.WaitForExit(10_000); // dosya kilidi kalksın
    }

    private static void Sc(params string[] args)
    {
        var info = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "sc.exe")) { UseShellExecute = false, CreateNoWindow = true };
        foreach (var arg in args) info.ArgumentList.Add(arg);
        using var process = Process.Start(info)!;
        process.WaitForExit();
        if (process.ExitCode != 0) throw new InvalidOperationException($"Windows hizmeti ayarlanamadı (sc {args[0]}, kod {process.ExitCode}).");
    }

    public static async Task RunAsync(string[] args)
    {
        var builder = Host.CreateEmptyApplicationBuilder(new HostApplicationBuilderSettings { Args = args });
        builder.Logging.SetMinimumLevel(LogLevel.Warning).AddEventLog();
        builder.Services.AddWindowsService(options => options.ServiceName = Name);
        builder.Services.AddHostedService<InstallWorker>();
        await builder.Build().RunAsync();
    }

    private sealed class InstallWorker(ILogger<InstallWorker> logger) : BackgroundService
    {
        private readonly HttpClient _http = new(ServerTrust.CreateHandler(onlyOwnRoot: true)) { Timeout = Timeout.InfiniteTimeSpan };
        private bool _warned;

        protected override async Task ExecuteAsync(CancellationToken stop)
        {
            var home = AppContext.BaseDirectory;
            if (!File.Exists(Path.Combine(home, ServerTrust.FileName))) throw new InvalidOperationException($"{ServerTrust.FileName} yok; hizmet çalışmaz.");
            AppSettings agent = new();
            var runner = new JobRunner(logger, _http, () => (agent.ServerUrl, agent.Token), Path.Combine(home, "indirilen"));
            while (!stop.IsCancellationRequested)
            {
                try
                {
                    // Agent sunucu değiştirince veya yeniden kaydolunca yeni bilgiler buradan gelir
                    agent = JsonSerializer.Deserialize<AppSettings>(await File.ReadAllTextAsync(Path.Combine(ReadAgentFolder(home), "agentSettings.json"), stop)) ?? agent;
                    if (!runner.Busy && agent.Token is { Length: > 0 } && agent.ServerUrl.StartsWith("https://")) runner.Start(await FetchAsync(agent, stop));
                    _warned = false;
                }
                catch (Exception ex) when (ex is HttpRequestException or IOException or UnauthorizedAccessException or JsonException or InvalidOperationException
                    || (ex is OperationCanceledException && !stop.IsCancellationRequested))
                {
                    if (!_warned) logger.LogWarning("Kurulum işleri alınamadı: {Message}", ex.GetBaseException().Message);
                    _warned = true;
                }
                await Task.Delay(TimeSpan.FromSeconds(15), stop);
            }
        }

        private async Task<List<AgentJob>> FetchAsync(AppSettings agent, CancellationToken stop)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, $"{agent.ServerUrl}/api/Agent/jobs");
            request.Headers.Add("X-Agent-Token", agent.Token);
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(stop);
            limit.CancelAfter(TimeSpan.FromSeconds(30));
            using var response = await _http.SendAsync(request, limit.Token);
            if (!response.IsSuccessStatusCode) return []; // onay bekleniyor veya sunucu eski
            return (await response.Content.ReadFromJsonAsync<JobList>(limit.Token))?.Jobs.Where(job => !job.CopyOnly).ToList() ?? [];
        }

        private sealed record JobList(List<AgentJob> Jobs);
    }
}
