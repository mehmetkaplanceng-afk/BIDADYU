using System.IO.Compression;
using System.Net;
using System.Net.NetworkInformation;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;
using BIDADYUAgent;
using BIDADYUManagement.Api;
using BIDADYUManagement.Api.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Serilog;

namespace BIDADYUSunucu;

internal sealed record ServerState(bool Panel, bool Database)
{
    public bool Ready => Panel && Database;
}

/// <summary>Bu uygulamanın içinde çalışan sunucu: panel, API ve veritabanı.</summary>
internal sealed class LocalServer
{
    public static string Version { get; } = typeof(LocalServer).Assembly.GetName().Version!.ToString(3);
    public const string RootCertificate = "bidadyu-ca.crt";

    private readonly HttpClient _http = new(new SocketsHttpHandler { UseProxy = false }) { Timeout = TimeSpan.FromSeconds(4) };
    private WebApplication? _app;
    private volatile X509Certificate2? _certificate;
    private readonly HostOptions options;
    private readonly ServerMove _codes = new(available: true);
    private CancellationTokenSource? _answering;
    private Task _preparing = Task.CompletedTask;

    public LocalServer(HostOptions options)
    {
        this.options = options;
        Move = new MoveSource(this, _codes);
        Move.Load();
    }

    public HostOptions Options => options;
    public MoveSource Move { get; }
    /// <summary>Taşıma onaylanana kadar yeni sunucu ağdaki aramalara yanıt vermez.</summary>
    public bool Announce { get; set; }
    /// <summary>Agent'ların ve panelin kullandığı adres. Deneme kopyasına ağdan ulaşılamadığı için adı localhost'tur.</summary>
    public string PublicUrl => $"https://{PublicName}:{options.HttpsPort}";
    private string PublicName => options.Trial ? "localhost" : ServerAddress.Name;
    public string CertificateThumbprint => _certificate is { } current ? MoveProof.Thumbprint(current.RawData) : "";
    public string Certs => Path.Combine(options.Data, "certs");
    public bool Installed => File.Exists(Path.Combine(options.Data, "bidadyu.db"));
    public string PanelUrl => $"http://localhost:{options.HttpPort}";

    /// <summary>Boş sunucu kurar; ilk yönetici şifresini döndürür. Şifre ilk girişte değiştirilir.</summary>
    public async Task<string> CreateAsync()
    {
        if (Directory.Exists(options.Data)) throw new ServerException($"{options.Data} klasörü zaten var. İçindekiler korunuyor; incelemeden yeni sunucu kurulmaz.");
        options.ProtectRoot();
        Directory.CreateDirectory(options.Data);
        WriteSettings(options.Data, Convert.ToBase64String(RandomNumberGenerator.GetBytes(48)), false);
        var password = Convert.ToHexString(RandomNumberGenerator.GetBytes(8));
        await StartAsync(password);
        return password;
    }

    /// <summary>JWT anahtarı panelde kayıtlı e-posta şifresini de çözer; taşınırken aynı kalmalıdır.</summary>
    public static void WriteSettings(string folder, string secret, bool recaptchaDisabled) =>
        File.WriteAllText(Path.Combine(folder, "ayarlar.json"), JsonSerializer.Serialize(new { JwtSettings = new { Secret = secret }, Recaptcha = new { Disabled = recaptchaDisabled } }));

    public async Task StartAsync(string? initialPassword = null, bool announce = true)
    {
        await StopAsync();
        Move.Load();
        int[] ports = [options.HttpPort, options.HttpsPort, options.AgentPort];
        var busy = IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners().Select(e => e.Port).Intersect(ports).ToList();
        if (busy.Count > 0) throw new ServerException($"{string.Join(", ", busy)} kapısı başka bir program tarafından kullanılıyor. Docker'daki eski sunucu açık kalmış olabilir.");
        try
        {
            if (!File.Exists(Path.Combine(Certs, "server", "server.crt")))
                CertificateAuthority.Issue(Certs, new CertificateState(true, true, [], [], default).NextNames(ServerAddress.Name, ServerAddress.CurrentIp()));
            _certificate = CertificateAuthority.LoadServer(Certs);
            _app = await Task.Run(() => BuildAsync(initialPassword));
            await _app.StartAsync();
            if (!(await CheckAsync()).Ready) throw new ServerException($"Veritabanı açılamadı. Ayrıntılar {options.Logs} klasöründe.");
            Announce = announce;
            _answering = new CancellationTokenSource();
            _ = AnswerSearchesAsync(_answering.Token);
            _preparing = Task.Run(PrepareAgent);
        }
        catch
        {
            await StopAsync();
            throw;
        }
    }

    public async Task StopAsync()
    {
        _answering?.Cancel();
        await _preparing.ConfigureAwait(false); // veri klasöründe açık dosya kalmasın
        if (_app is not { } app) return;
        _app = null;
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(8));
        await app.StopAsync(limit.Token).ConfigureAwait(false);
        await app.DisposeAsync().ConfigureAwait(false);
        SqliteConnection.ClearAllPools(); // veritabanı dosyası bırakılsın
        await Log.CloseAndFlushAsync().ConfigureAwait(false);
    }

    private void PrepareAgent()
    {
        try { AgentStaging.Prepare(options.Data); }
        catch (Exception ex) { Log.Warning(ex, "Agent güncellemesi hazırlanamadı."); }
    }

    private async Task AnswerSearchesAsync(CancellationToken stop)
    {
        try
        {
            using var root = new X509Certificate2(Path.Combine(Certs, RootCertificate));
            var id = ServerDiscovery.RootId(root.RawData);
            var listen = new IPEndPoint(options.Trial ? IPAddress.Loopback : IPAddress.Any, options.DiscoveryPort);
            await ServerDiscovery.AnswerAsync(listen, () => Announce && Move.Active ? (PublicName, options.HttpsPort, id, Version) : null, stop);
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            Log.Warning(ex, "Ağdaki aramalar yanıtlanamıyor; sunucu adresiyle çalışmaya devam eder.");
        }
    }

    /// <summary>Ağdaki diğer sunucular; bu uygulamadaki sunucu listeye girmez.</summary>
    public async Task<List<FoundServer>> FindOthersAsync() =>
        (await Task.Run(() => ServerDiscovery.FindAsync(TimeSpan.FromSeconds(2), options.SearchPorts)))
        .Where(found => found.Name != PublicName || found.Port != options.HttpsPort).ToList();

    private Task<WebApplication> BuildAsync(string? initialPassword)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            ApplicationName = typeof(ServerApp).Assembly.GetName().Name, // denetleyiciler bu derlemede
            ContentRootPath = options.Data,
            EnvironmentName = "Production",
        });
        using var defaults = typeof(LocalServer).Assembly.GetManifestResourceStream("appsettings.json")!;
        builder.Configuration
            .AddJsonStream(defaults)
            .AddJsonFile(Path.Combine(options.Data, "ayarlar.json"), optional: false, reloadOnChange: false)
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = $"Data Source={Path.Combine(options.Data, "bidadyu.db")}",
                ["Storage:Root"] = options.Data,
                ["Admin:InitialPassword"] = initialPassword,
            });

        builder.Services.AddSingleton(_codes);
        builder.WebHost.ConfigureKestrel(kestrel =>
        {
            kestrel.AddServerHeader = false;
            void Listen(int port, Action<ListenOptions> configure)
            {
                if (options.Trial) kestrel.ListenLocalhost(port, configure);
                else kestrel.ListenAnyIP(port, configure);
            }
            Listen(options.HttpPort, _ => { });
            Listen(options.AgentPort, _ => { });
            Listen(options.HttpsPort, listen => listen.UseHttps(https =>
            {
                https.SslProtocols = SslProtocols.Tls12 | SslProtocols.Tls13;
                https.ServerCertificateSelector = (_, _) => _certificate; // yenilenince yeniden başlatmak gerekmez
            }));
        });

        return ServerApp.CreateAsync(
            builder,
            logging => logging.WriteTo.File(Path.Combine(options.Logs, "sunucu-.log"), rollingInterval: RollingInterval.Day, retainedFileCountLimit: 14, fileSizeLimitBytes: 10_000_000, rollOnFileSizeLimit: true),
            app =>
            {
                Move.Use(app);
                new PanelFiles().Use(app);
            });
    }

    public async Task<ServerState> CheckAsync()
    {
        if (_app is null) return new(false, false);
        try
        {
            using var response = await _http.GetAsync($"http://127.0.0.1:{options.HttpPort}/health");
            return new(true, response.IsSuccessStatusCode || !Move.Active); // taşınırken bilerek hata döner
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            return new(false, false);
        }
    }

    public void RenewCertificate(IEnumerable<string> names)
    {
        CertificateAuthority.Issue(Certs, names);
        _certificate = CertificateAuthority.LoadServer(Certs); // eskisi süren bağlantılarda kullanılabilir, bu yüzden kapatılmaz
    }

    /// <summary>Veritabanı dışında sunucuyu yeniden kurmak için gerekenler. Sunucu sertifikasının anahtarı girmez, yenisi üretilir.</summary>
    public IEnumerable<(string Path, string Name)> CoreFiles() =>
        new[] { "ayarlar.json", "certs/ca.key", "certs/" + RootCertificate, "certs/server/server.crt" }.Select(name => (Path.Combine(options.Data, name), name));

    /// <summary>
    /// Hazır klasörü sunucu verisi yapar ve başlatır. Buradaki önceki kayıtlar silinmez, kenara alınır.
    /// Dönen işlev kurulumu geri alır; hata olursa kendiliğinden geri alınır.
    /// </summary>
    public async Task<Func<Task>> InstallAsync(string staging, bool announce = true)
    {
        var previous = Path.Combine(options.Root, $"sunucu-eski-{DateTime.Now:yyyy-MM-dd-HHmmss}");
        bool setAside = false, moved = false;
        async Task Undo()
        {
            await StopAsync();
            if (moved) Directory.Move(options.Data, staging);
            moved = false;
            if (!setAside) return;
            Directory.Move(previous, options.Data);
            setAside = false;
            await StartAsync();
        }

        try
        {
            await StopAsync();
            if (Directory.Exists(options.Data))
            {
                Directory.Move(options.Data, previous);
                setAside = true;
            }
            Directory.Move(staging, options.Data);
            moved = true;
            await StartAsync(announce: announce);
            return Undo;
        }
        catch
        {
            await Undo();
            throw;
        }
    }

    /// <summary>Aynı kök sertifikayı kullanan, yani aynı kayıtlara sahip başka bir sunucu çalışıyor mu?</summary>
    public async Task<FoundServer?> FindTwinAsync(string certs)
    {
        using var root = new X509Certificate2(Path.Combine(certs, RootCertificate));
        var id = ServerDiscovery.RootId(root.RawData);
        return (await FindOthersAsync()).FirstOrDefault(found => found.Root == id);
    }

    /// <summary>Çalışan veritabanının tutarlı ve doğrulanmış kopyasını yazar.</summary>
    public void CopyDatabase(string target)
    {
        using (var source = Open(Path.Combine(options.Data, "bidadyu.db")))
        using (var command = source.CreateCommand())
        {
            command.CommandText = "VACUUM INTO $file";
            command.Parameters.AddWithValue("$file", target);
            command.ExecuteNonQuery();
        }
        CheckDatabase(target);
    }

    /// <summary>Dosya sağlam değilse veya BİDADYU veritabanı değilse hata verir; kullanıcı sayısını döndürür.</summary>
    public static long CheckDatabase(string path)
    {
        try
        {
            using var connection = Open(path);
            using var command = connection.CreateCommand();
            command.CommandText = "PRAGMA integrity_check";
            if (command.ExecuteScalar() as string != "ok") throw new ServerException("Veritabanı kopyası doğrulanamadı.");
            command.CommandText = "SELECT COUNT(*) FROM Users";
            return (long)command.ExecuteScalar()!;
        }
        catch (SqliteException ex)
        {
            throw new ServerException("Veritabanı kopyası okunamadı: " + ex.Message);
        }
    }

    private static SqliteConnection Open(string path)
    {
        var connection = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = path, Mode = SqliteOpenMode.ReadOnly, Pooling = false }.ToString());
        connection.Open();
        return connection;
    }

    /// <summary>Diğer bilgisayarlara verilecek zip. Bu bilgisayarın kimliği (agentSettings.json) hiçbir zaman eklenmez.</summary>
    public string CreateAgentZip(string address)
    {
        var agent = AgentStaging.Find() ?? throw new ServerException("BIDADYUAgent.exe bulunamadı. Bu uygulamayla aynı klasöre koyun.");
        var version = AgentStaging.VersionOf(agent);
        var zipPath = Path.Combine(Path.GetDirectoryName(agent)!, $"BIDADYU-Agent-{version}.zip");
        var temporary = zipPath + ".tmp";
        using (var zip = new ZipArchive(File.Create(temporary), ZipArchiveMode.Create))
        {
            zip.CreateEntryFromFile(agent, "BIDADYUAgent.exe");
            zip.CreateEntryFromFile(Path.Combine(Certs, RootCertificate), RootCertificate);
            using var writer = new StreamWriter(zip.CreateEntry("server_ip.txt").Open(), new UTF8Encoding(false));
            writer.Write(address);
        }
        File.Move(temporary, zipPath, overwrite: true);
        return zipPath;
    }
}
