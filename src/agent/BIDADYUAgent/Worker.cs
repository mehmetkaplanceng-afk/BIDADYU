using System.Net;
using System.Net.Http.Json;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace BIDADYUAgent;

public class Worker : BackgroundService
{
    private readonly ILogger<Worker> _logger;
    private readonly HttpClient _httpClient;
    private AppSettings _appSettings;
    private readonly ServerLocator _locator;
    private readonly Updater _updater;
    private readonly IHostApplicationLifetime _lifetime;
    private UpdateOffer? _offer;
    private int _failures;
    private readonly string _settingsPath = Path.Combine(AppContext.BaseDirectory, "agentSettings.json");
    private readonly JobRunner _jobs;

    public Worker(ILogger<Worker> logger, HttpClient httpClient, IOptions<AppSettings> options, IHostApplicationLifetime lifetime)
    {
        _logger = logger;
        _httpClient = httpClient;
        _appSettings = options.Value;
        _lifetime = lifetime;
        _updater = new Updater(logger);
        _locator = new ServerLocator(new HttpClient(ServerTrust.CreateHandler(onlyOwnRoot: true)));

        _jobs = new JobRunner(logger, new HttpClient(ServerTrust.CreateHandler()) { Timeout = Timeout.InfiniteTimeSpan }, () => (_appSettings.ServerUrl, _appSettings.Token),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BIDADYU", "indirilen"));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        LoadSettings();
        NetworkChange.NetworkAddressChanged += (_, _) => _network = null;
        _logger.LogInformation($"[BIDADYU AGENT BAŞLATILDI] Cihaz ID: #{_appSettings.DeviceId.Substring(0, 8).ToUpper()}");

        while (!stoppingToken.IsCancellationRequested)
        {
            if (string.IsNullOrEmpty(_appSettings.Token))
            {
                await RegisterAgentAsync();
            }
            else
            {
                await SendHeartbeatAndFetchJobsAsync();
            }

            // Tek seferlik kopmada değil, yarım dakika ulaşılamayınca aranır
            if (_failures >= 3) UseServer(await _locator.SearchAsync(_appSettings.ServerUrl));

            if (_offer is { } offer && !_jobs.Busy) // süren kurulum kesilmesin
            {
                _offer = null;
                if (await _updater.TryAsync(offer, _appSettings, stoppingToken))
                {
                    _lifetime.StopApplication(); // yeni sürüm devraldı
                    return;
                }
            }

            await Task.Delay(10000, stoppingToken); // 10 saniyede bir kontrol et
        }
    }

    private void LoadSettings()
    {
        // 1. Öncelik: Eğer yanındaki server_ip.txt dosyasında IP yazıyorsa onu kullan
        string ipFilePath = Path.Combine(AppContext.BaseDirectory, "server_ip.txt");
        if (File.Exists(ipFilePath))
        {
            try
            {
                string ip = File.ReadAllText(ipFilePath).Trim();
                if (!string.IsNullOrEmpty(ip))
                {
                    if (!ip.StartsWith("http://") && !ip.StartsWith("https://"))
                        ip = "http://" + ip;
                    // https adresi olduğu gibi kullanılır; şifresiz bağlantı eskisi gibi 5000 kapısına gider
                    if (ip.StartsWith("https://"))
                        ip = ip.TrimEnd('/');
                    else if (!ip.Contains(":5000"))
                        ip = ip.TrimEnd('/') + ":5000";
                    _appSettings.ServerUrl = ip;
                }
            }
            catch { }
        }

        if (File.Exists(_settingsPath))
        {
            try
            {
                var json = File.ReadAllText(_settingsPath);
                var saved = JsonSerializer.Deserialize<AppSettings>(json);
                if (saved != null)
                {
                    // Eğer server_ip.txt yoksa veya geçersizse JSON'daki ServerUrl kalır
                    if (!File.Exists(ipFilePath))
                        _appSettings.ServerUrl = saved.ServerUrl;
                    _appSettings.DeviceId = saved.DeviceId;
                    _appSettings.Token = saved.Token;
                }
            }
            catch { }
        }

        if (string.IsNullOrEmpty(_appSettings.DeviceId))
        {
            _appSettings.DeviceId = Guid.NewGuid().ToString("N");
            SaveSettings();
        }
    }

    /// <summary>Doğrulanmış yeni adrese geçer ve yeniden başlatmada da kullanılması için kaydeder.</summary>
    private void UseServer(string? url)
    {
        if (url is null) return;
        _logger.LogWarning("Sunucu adresi değişti: {Old} yerine {New}", _appSettings.ServerUrl, url);
        _appSettings.ServerUrl = url.TrimEnd('/');
        _failures = 0;
        _network = null;
        try
        {
            File.WriteAllText(Path.Combine(AppContext.BaseDirectory, "server_ip.txt"), _appSettings.ServerUrl);
            SaveSettings();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            _logger.LogWarning("Yeni sunucu adresi kaydedilemedi: {Message}", ex.Message);
        }
    }

    /// <summary>Taşınan veya taşınmakta olan sunucu 503 döner.</summary>
    private async Task CheckMovedAsync(HttpResponseMessage response)
    {
        if (response.StatusCode != HttpStatusCode.ServiceUnavailable)
        {
            _failures = 0;
            _updater.ConfirmRunning();
            return;
        }
        _failures++;
        UseServer(await _locator.FollowAsync(_appSettings.ServerUrl, response));
    }

    private void SaveSettings()
    {
        var json = JsonSerializer.Serialize(_appSettings);
        File.WriteAllText(_settingsPath, json);
    }

    private (string Ip, string Mac)? _network;

    /// <summary>Sunucuya giden bağlantının kullandığı ağ kartının IP ve MAC adresi. Ağ değişene kadar saklanır.</summary>
    private (string Ip, string Mac) GetNetworkIdentity()
    {
        if (_network is { } known) return known;
        try
        {
            var server = new Uri(_appSettings.ServerUrl);
            using var socket = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
            socket.Connect(server.Host, server.Port); // UDP: paket gönderilmez, yalnızca yol seçilir
            var ip = ((IPEndPoint)socket.LocalEndPoint!).Address;

            var adapter = NetworkInterface.GetAllNetworkInterfaces()
                .FirstOrDefault(n => n.GetIPProperties().UnicastAddresses.Any(a => a.Address.Equals(ip)));
            var mac = adapter?.GetPhysicalAddress().GetAddressBytes() ?? [];
            _network = (ip.ToString(), string.Join(":", mac.Select(b => b.ToString("X2"))));
            return _network.Value;
        }
        catch (Exception ex)
        {
            if (!_offline) _logger.LogWarning("Ağ bilgisi okunamadı: {Message}", ex.Message);
            return ("", "");
        }
    }

    private async Task RegisterAgentAsync()
    {
        _logger.LogInformation("Agent sunucuya kaydoluyor...");
        try
        {
            var (ipAddress, macAddress) = GetNetworkIdentity();
            var req = new
            {
                DeviceId = _appSettings.DeviceId,
                Hostname = Environment.MachineName,
                IpAddress = ipAddress,
                MacAddress = macAddress,
                OsVersion = Environment.OSVersion.VersionString,
                AgentVersion = typeof(Worker).Assembly.GetName().Version?.ToString(3) ?? ""
            };

            var response = await _httpClient.PostAsJsonAsync($"{_appSettings.ServerUrl}/api/Agent/register", req);
            await CheckMovedAsync(response);
            
            if (response.IsSuccessStatusCode)
            {
                var result = await response.Content.ReadFromJsonAsync<JsonElement>();
                if (result.TryGetProperty("token", out var tokenProp))
                {
                    _appSettings.Token = tokenProp.GetString() ?? "";
                    SaveSettings();
                    _logger.LogInformation($"Agent başarıyla kaydoldu! [Cihaz ID: #{_appSettings.DeviceId.Substring(0, 8).ToUpper()}]");
                }
            }
        }
        catch (Exception ex)
        {
            ReportFailure(ex);
        }
    }

    private async Task SendHeartbeatAndFetchJobsAsync()
    {
        try
        {
            _httpClient.DefaultRequestHeaders.Clear();
            _httpClient.DefaultRequestHeaders.Add("X-Agent-Token", _appSettings.Token);

            var service = InstallerService.Ready;
            var req = new
            {
                IpAddress = GetNetworkIdentity().Ip,
                CanInstall = service || InstallerService.IsAdministrator
            };

            var response = await _httpClient.PostAsJsonAsync($"{_appSettings.ServerUrl}/api/Agent/heartbeat", req);
            await CheckMovedAsync(response);

            if (_offline)
            {
                _offline = false;
                _logger.LogWarning("Sunucu bağlantısı yeniden kuruldu.");
            }

            if (response.IsSuccessStatusCode)
            {
                var result = await response.Content.ReadFromJsonAsync<JsonElement>();
                _offer = result.TryGetProperty("update", out var update) ? update.Deserialize<UpdateOffer>(JsonOptions) : null;
                if (result.TryGetProperty("jobs", out var jobs) && !_jobs.Busy)
                {
                    // Hizmet varsa kurulumları o yapar; kopyalama için yönetici yetkisi gerekmez
                    var mine = (jobs.Deserialize<List<AgentJob>>(JsonOptions) ?? []).Where(job => job.CopyOnly || !service).ToList();
                    _jobs.Start(mine, () => _lastInventoryScan = DateTime.MinValue);
                }
            }
            else if (response.StatusCode == System.Net.HttpStatusCode.Forbidden)
            {
                _logger.LogInformation("Yönetici onayı bekleniyor.");
                return;
            }
            else if (response.StatusCode == System.Net.HttpStatusCode.Unauthorized)
            {
                _logger.LogWarning("Agent Token yetkisiz (401). Token sıfırlanıyor ve yeniden kaydolunuyor...");
                _appSettings.Token = "";
                SaveSettings();
            }

            if (!response.IsSuccessStatusCode) return; // sunucu hazır değil; envanter sonra gönderilir

            // Periyodik envanter taraması (Her 5 dakikada bir veya belirli aralıklarla)
            if (DateTime.UtcNow - _lastInventoryScan > TimeSpan.FromMinutes(5))
            {
                await ScanAndReportInventoryAsync();
                await ReportHardwareAsync();
                _lastInventoryScan = DateTime.UtcNow;
                _network = null; // ağ değişikliği bildirimi kaçmış olabilir
            }
        }
        catch (Exception ex)
        {
            ReportFailure(ex);
        }
    }

    private DateTime _lastInventoryScan = DateTime.MinValue;

    private bool _offline;

    /// <summary>Bağlantı kesikken her denemede değil, yalnızca ilkinde günlüğe yazar.</summary>
    private void ReportFailure(Exception ex)
    {
        if (ex is not (HttpRequestException or TaskCanceledException)) _logger.LogError(ex, "Sunucuyla iletişim hatası.");
        else if (!_offline) _logger.LogWarning("Sunucuya ulaşılamıyor ({Server}): {Message}", _appSettings.ServerUrl, ex.GetBaseException().Message);
        if (ex is HttpRequestException or TaskCanceledException) _failures++;
        _offline = true;
    }

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private static readonly TimeSpan ResendAfter = TimeSpan.FromHours(6);
    private readonly Dictionary<string, (string Hash, DateTime At)> _reports = [];

    /// <summary>Sunucunun bildiği içerik değişmediyse göndermez; 6 saatte bir yine de tazeler.</summary>
    private async Task ReportAsync(string path, object payload)
    {
        var body = JsonSerializer.SerializeToUtf8Bytes(payload, JsonOptions);
        // Bilgisayar yeniden kaydolunca anahtar değişir ve her şey baştan gönderilir
        var hash = _appSettings.Token + Convert.ToHexString(SHA256.HashData(body));
        if (_reports.TryGetValue(path, out var last) && last.Hash == hash && DateTime.UtcNow - last.At < ResendAfter) return;

        using var content = new ByteArrayContent(body);
        content.Headers.ContentType = new("application/json");
        using var response = await _httpClient.PostAsync($"{_appSettings.ServerUrl}/api/Agent/{path}", content);
        if (response.IsSuccessStatusCode) _reports[path] = (hash, DateTime.UtcNow);
        else _logger.LogWarning("{Path} bilgisi kaydedilmedi: {Status}", path, (int)response.StatusCode);
    }

    private async Task ReportHardwareAsync()
    {
        try
        {
            await ReportAsync("hardware", HardwareInfo.Read());
        }
        catch (Exception ex)
        {
            _logger.LogWarning("Donanım bilgisi gönderilemedi: {Message}", ex.Message);
        }
    }

    private async Task ScanAndReportInventoryAsync()
    {
        _logger.LogInformation("Bilgisayarda kurulu yazılımlar taranıyor (Registry Audit)...");
        var softwareList = new List<object>();

        try
        {
            string[] registryKeys = new[]
            {
                @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
                @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"
            };

            foreach (var keyPath in registryKeys)
            {
                using var hklm = Microsoft.Win32.RegistryKey.OpenBaseKey(Microsoft.Win32.RegistryHive.LocalMachine, Microsoft.Win32.RegistryView.Registry64);
                using var key = hklm.OpenSubKey(keyPath);
                if (key == null) continue;

                foreach (var subkeyName in key.GetSubKeyNames())
                {
                    using var subkey = key.OpenSubKey(subkeyName);
                    if (subkey == null) continue;

                    var name = subkey.GetValue("DisplayName")?.ToString();
                    var version = subkey.GetValue("DisplayVersion")?.ToString();
                    var publisher = subkey.GetValue("Publisher")?.ToString();
                    var installLocation = subkey.GetValue("InstallLocation")?.ToString();
                    var uninstallString = subkey.GetValue("UninstallString")?.ToString();

                    var systemComponent = subkey.GetValue("SystemComponent");
                    var parentDisplayName = subkey.GetValue("ParentDisplayName");

                    // Sistem bileşeni veya güncelleme değilse ekle
                    if (!string.IsNullOrWhiteSpace(name) && systemComponent == null && parentDisplayName == null)
                    {
                        softwareList.Add(new
                        {
                            Name = name,
                            Publisher = publisher ?? "",
                            Version = version ?? "1.0",
                            InstallLocation = installLocation ?? "",
                            UninstallString = uninstallString ?? ""
                        });
                    }
                }
            }

            _logger.LogInformation($"[ENVANTER] Toplam {softwareList.Count} kurulu program tespit edildi. Sunucuya gönderiliyor...");

            _httpClient.DefaultRequestHeaders.Clear();
            _httpClient.DefaultRequestHeaders.Add("X-Agent-Token", _appSettings.Token);

            await ReportAsync("inventory", new { SoftwareList = softwareList });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Yazılım envanteri taranırken hata oluştu.");
        }
    }
}
