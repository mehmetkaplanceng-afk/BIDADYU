using System.IO.Compression;
using System.Net.Http.Json;
using System.Net.Security;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json;

namespace BIDADYUSunucu;

/// <summary>
/// Taşımanın yeni sunucudaki ucu: kopyayı alır, doğrular, burada başlatır ve ancak ondan sonra eskisini kapattırır.
/// Hata olursa buradaki kopya silinir ve eski sunucu çalışmaya devam eder.
/// </summary>
internal sealed class MoveTarget : IDisposable
{
    private readonly LocalServer _server;
    private readonly string _address, _code;
    private readonly HttpClient _http;
    private string? _certificate;

    public MoveTarget(LocalServer server, string address, string code)
    {
        _server = server;
        _code = MoveProof.Normalize(code);
        if (_code.Length != 20) throw new ServerException("Kod 20 karakter olmalı. Panelde göründüğü gibi yazın.");
        address = address.Trim();
        if (!address.Contains("://")) address = "https://" + address;
        if (!Uri.TryCreate(address, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps) throw new ServerException("Adres sunucu-adi.local veya 10.0.0.5 biçiminde olmalı.");
        _address = $"https://{uri.Host}:{(uri.IsDefaultPort ? 5443 : uri.Port)}";

        _http = new HttpClient(new SocketsHttpHandler
        {
            UseProxy = false,
            SslOptions = new SslClientAuthenticationOptions
            {
                // Bu bilgisayarda kurumun kök sertifikası henüz yok. Karşı tarafı kod doğrular: kanıt, burada görülen
                // sertifikaya bağlıdır. İlk sertifika sabitlenir, sonraki bağlantılarda değişemez.
                RemoteCertificateValidationCallback = (_, certificate, _, _) =>
                {
                    if (certificate is null) return false;
                    var seen = MoveProof.Thumbprint(certificate.GetRawCertData());
                    return (_certificate ??= seen) == seen;
                },
            },
        }) { Timeout = Timeout.InfiniteTimeSpan };
    }

    public void Dispose() => _http.Dispose();

    /// <param name="oldStopped">Eski sunucunun durduğu öğrenilemezse kullanıcıya sorar.</param>
    public async Task RunAsync(Action<string> progress, Func<bool> oldStopped)
    {
        var options = _server.Options;
        progress("Eski sunucuya bağlanılıyor");
        var info = await ReadInfoAsync();
        if (info.NewAddress != null) throw new ServerException($"Bu sunucu zaten taşınmış. Güncel adres: {info.NewAddress}");
        if (Version.Parse(info.Version) > Version.Parse(LocalServer.Version)) throw new ServerException($"Eski sunucu daha yeni bir sürüm kullanıyor ({info.Version}). Önce bu uygulamayı güncelleyin.");

        options.ProtectRoot();
        var staging = Path.Combine(options.Root, "tasima-" + Guid.NewGuid().ToString("N")[..8]);
        string archive = staging + ".zip", previous = Path.Combine(options.Root, $"sunucu-eski-{DateTime.Now:yyyy-MM-dd-HHmmss}");
        bool taken = false, setAside = false, moved = false;
        try
        {
            using (var response = await SendAsync("/al", "", TimeSpan.FromMinutes(3)))
            {
                taken = true;
                await DownloadAsync(response, archive, progress);
            }

            progress("Kopya doğrulanıyor");
            await Task.Run(() =>
            {
                ZipFile.ExtractToDirectory(archive, staging);
                File.Delete(archive);
                if (LocalServer.CheckDatabase(Path.Combine(staging, "bidadyu.db")) == 0) throw new ServerException("Gelen veritabanında kullanıcı yok; taşıma durduruldu.");
                var certs = Path.Combine(staging, "certs");
                CertificateAuthority.Issue(certs, ServerAddress.ReadCertificate(certs).NextNames(ServerAddress.Name, ServerAddress.CurrentIp()));
            });

            progress("Sunucu başlatılıyor");
            await _server.StopAsync();
            if (Directory.Exists(options.Data)) // daha önce buradan taşınmıştı; eski kayıtlar kenara alınır
            {
                Directory.Move(options.Data, previous);
                setAside = true;
            }
            Directory.Move(staging, options.Data);
            moved = true;
            await _server.StartAsync(announce: false);

            progress("Eski sunucu kapatılıyor");
            if (!await ConfirmAsync() && !oldStopped()) throw new ServerException("Taşıma iptal edildi. Eski sunucu en geç 10 dakika içinde yeniden çalışır; beklemeden açmak için orada \"Yeniden başlat\" düğmesine basın.");
            _server.Announce = true;
        }
        catch
        {
            progress("Taşıma geri alınıyor");
            await _server.StopAsync();
            if (moved) Directory.Move(options.Data, staging);
            if (setAside) Directory.Move(previous, options.Data);
            if (taken)
                try { (await SendAsync("/vazgec", "", TimeSpan.FromSeconds(10))).Dispose(); }
                catch (ServerException) { } // haber alamazsa kendisi 10 dakikada devam eder
            try
            {
                File.Delete(archive);
                if (Directory.Exists(staging)) Directory.Delete(staging, recursive: true); // bu işlemin oluşturduğu kopya
            }
            catch (IOException) { }
            if (setAside) await _server.StartAsync();
            throw;
        }
    }

    private async Task<MoveInfo> ReadInfoAsync()
    {
        try
        {
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            return await _http.GetFromJsonAsync<MoveInfo>(_address + "/tasima/durum", limit.Token) ?? throw new JsonException();
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or JsonException)
        {
            throw new ServerException($"{_address} adresinde BİDADYU Sunucu 2.1 veya üstü bulunamadı. Adresi ve eski bilgisayarın güvenlik duvarını kontrol edin.");
        }
    }

    /// <summary>Eski sunucu kapandıysa true, durumu öğrenilemediyse false; reddettiyse hata verir.</summary>
    private async Task<bool> ConfirmAsync()
    {
        for (var attempt = 0; attempt < 5; attempt++)
        {
            try
            {
                (await SendAsync("/tamam", _server.PublicUrl, TimeSpan.FromSeconds(10))).Dispose();
                return true;
            }
            catch (UnreachableException)
            {
                await Task.Delay(2000);
            }
        }
        return false;
    }

    private sealed class UnreachableException() : ServerException("Eski sunucuya ulaşılamadı.");

    private async Task<HttpResponseMessage> SendAsync(string step, string address, TimeSpan limit)
    {
        var nonce = RandomNumberGenerator.GetHexString(32);
        using var request = new HttpRequestMessage(HttpMethod.Post, _address + "/tasima" + step);
        request.Headers.Add(MoveProof.NonceHeader, nonce);
        request.Headers.Add(MoveProof.AddressHeader, address);
        request.Headers.Add(MoveProof.ProofHeader, MoveProof.Compute(_code, "istek", step, _certificate!, nonce, address));
        HttpResponseMessage response;
        try
        {
            using var timeout = new CancellationTokenSource(limit);
            response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException)
        {
            throw new UnreachableException();
        }

        var proof = response.Headers.TryGetValues(MoveProof.ProofHeader, out var values) ? values.First() : "";
        var genuine = MoveProof.Same(proof, MoveProof.Compute(_code, "yanit", step, _certificate!, nonce, address));
        if (response.IsSuccessStatusCode && genuine) return response;
        using (response)
        {
            if (response.IsSuccessStatusCode) throw new ServerException("Karşıdaki bilgisayar kodu bilmiyor; gerçek sunucu olmayabilir. Taşıma durduruldu.");
            string? message = null;
            try { message = (await response.Content.ReadFromJsonAsync<MoveError>())?.Message; }
            catch (JsonException) { }
            throw new ServerException(message ?? $"Eski sunucu isteği kabul etmedi ({(int)response.StatusCode}).");
        }
    }

    private static async Task DownloadAsync(HttpResponseMessage response, string path, Action<string> progress)
    {
        long total = long.TryParse(response.Headers.TryGetValues(MoveProof.SizeHeader, out var values) ? values.First() : "", out var size) ? size : 0, done = 0;
        if (new DriveInfo(Path.GetPathRoot(path)!).AvailableFreeSpace < total * 2 + 200_000_000) throw new ServerException($"Diskte yer yok. En az {total * 2 / 1_000_000 + 200} MB boşaltın.");
        try
        {
            await using var file = File.Create(path);
            await using var source = await response.Content.ReadAsStreamAsync();
            var buffer = new byte[1 << 17];
            var shown = -1L;
            while (true)
            {
                using var idle = new CancellationTokenSource(TimeSpan.FromSeconds(60));
                var read = await source.ReadAsync(buffer, idle.Token);
                if (read == 0) return;
                await file.WriteAsync(buffer.AsMemory(0, read));
                done += read;
                var percent = total == 0 ? 0 : Math.Min(99, done * 100 / total);
                if (percent != shown) progress($"Kayıtlar kopyalanıyor %{shown = percent}");
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or IOException)
        {
            throw new ServerException("Kopyalama yarıda kesildi: " + ex.GetBaseException().Message);
        }
    }
}
