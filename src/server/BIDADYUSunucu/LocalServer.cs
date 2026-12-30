using System.Diagnostics;
using System.IO.Compression;
using System.Net;
using System.Net.NetworkInformation;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;
using BIDADYUManagement.Api;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Configuration;
using Serilog;

namespace BIDADYUSunucu;

internal sealed record ServerState(bool Panel, bool Database)
{
    public bool Ready => Panel && Database;
}

/// <summary>Bu uygulamanın içinde çalışan sunucu: panel, API ve veritabanı.</summary>
internal sealed class LocalServer(HostOptions options)
{
    public const string RootCertificate = "bidadyu-ca.crt";

    private readonly HttpClient _http = new(new SocketsHttpHandler { UseProxy = false }) { Timeout = TimeSpan.FromSeconds(4) };
    private WebApplication? _app;
    private volatile X509Certificate2? _certificate;

    public HostOptions Options => options;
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

    public async Task StartAsync(string? initialPassword = null)
    {
        await StopAsync();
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
        }
        catch
        {
            await StopAsync();
            throw;
        }
    }

    public async Task StopAsync()
    {
        if (_app is not { } app) return;
        _app = null;
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(8));
        await app.StopAsync(limit.Token).ConfigureAwait(false);
        await app.DisposeAsync().ConfigureAwait(false);
        SqliteConnection.ClearAllPools(); // veritabanı dosyası bırakılsın
        await Log.CloseAndFlushAsync().ConfigureAwait(false);
    }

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
            new PanelFiles().Use);
    }

    public async Task<ServerState> CheckAsync()
    {
        if (_app is null) return new(false, false);
        try
        {
            using var response = await _http.GetAsync($"http://127.0.0.1:{options.HttpPort}/health");
            return new(true, response.IsSuccessStatusCode);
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

    /// <summary>Sunucu çalışırken doğrulanmış bir kopya alır; dosya yolunu döndürür.</summary>
    public string Backup()
    {
        Directory.CreateDirectory(options.Backups);
        var target = Path.Combine(options.Backups, $"bidadyu-{DateTime.Now:yyyy-MM-dd-HHmmss}.db");
        var temporary = target + ".tmp";
        using (var source = Open(Path.Combine(options.Data, "bidadyu.db")))
        using (var command = source.CreateCommand())
        {
            command.CommandText = "VACUUM INTO $file";
            command.Parameters.AddWithValue("$file", temporary);
            command.ExecuteNonQuery();
        }
        CheckDatabase(temporary);
        File.Move(temporary, target);
        return target;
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
        var folder = new[] { AppContext.BaseDirectory, Path.Combine(AppContext.BaseDirectory, "..", "BIDADYU-Agent-LAN-Package") }
            .FirstOrDefault(f => File.Exists(Path.Combine(f, "BIDADYUAgent.exe")))
            ?? throw new ServerException("BIDADYUAgent.exe bulunamadı. Bu uygulamayla aynı klasöre koyun.");
        var agent = Path.GetFullPath(Path.Combine(folder, "BIDADYUAgent.exe"));
        var version = FileVersionInfo.GetVersionInfo(agent).ProductVersion?.Split('+')[0] ?? "yeni";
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
