using System.IO.Compression;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.RegularExpressions;
using BIDADYUManagement.Api.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;

namespace BIDADYUSunucu;

/// <summary>
/// Taşıma isteklerinin kanıtı. Kod ağda gönderilmez; koddan, bağlantının sertifikasıyla birlikte bir kanıt hesaplanır.
/// Araya giren biri başka sertifika sunmak zorunda olduğu için kanıtı kullanamaz. Yanıtın kanıtı da sunucuyu doğrular.
/// </summary>
internal static class MoveProof
{
    public const string ProofHeader = "X-Kanit", NonceHeader = "X-Nonce", AddressHeader = "X-Adres", SizeHeader = "X-Boyut";

    public static string Compute(string code, string side, string step, string certificate, string nonce, string address) =>
        Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(code), Encoding.UTF8.GetBytes(string.Join('|', "BIDADYU-TASIMA-1", side, step, certificate, nonce, address))));

    public static bool Same(string a, string b) => CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(a), Encoding.UTF8.GetBytes(b));

    public static string Thumbprint(byte[] certificate) => Convert.ToHexString(SHA256.HashData(certificate));

    /// <summary>Elle yazılan kodda boşluk, tire ve karışan harfler sorun olmaz.</summary>
    public static string Normalize(string code) =>
        new string(code.ToUpperInvariant().Where(char.IsAsciiLetterOrDigit).ToArray()).Replace('O', '0').Replace('I', '1').Replace('L', '1');
}

/// <summary>
/// Taşımanın eski sunucudaki ucu. Kopya alınırken yazmalar durur; yeni sunucu onaylayınca bu sunucu
/// kapanır ve gelenleri yeni adrese yönlendirir. Buradaki kayıtlar silinmez.
/// </summary>
internal sealed partial class MoveSource(LocalServer server, ServerMove codes)
{
    private enum Phase { Active, Frozen, Moved }

    private static readonly TimeSpan Patience = TimeSpan.FromMinutes(10);
    private readonly SemaphoreSlim _gate = new(1, 1);
    private volatile Phase _phase;
    private string? _session;
    private int _writes;
    private CancellationTokenSource? _thaw;

    private string Marker => Path.Combine(server.Options.Data, "tasindi.txt");

    /// <summary>Sunucu taşındıysa yeni adresi</summary>
    public string? NewAddress { get; private set; }
    public bool Active => _phase == Phase.Active;

    /// <summary>Açılışta önceki taşımanın durumunu okur.</summary>
    public void Load()
    {
        _thaw?.Cancel();
        _session = null;
        NewAddress = File.Exists(Marker) ? File.ReadAllText(Marker).Trim() : null;
        _phase = NewAddress is null ? Phase.Active : Phase.Moved;
    }

    /// <summary>Yeni sunucu kullanılamaz hale geldiyse buradaki eski kayıtlarla devam eder.</summary>
    public void Undo()
    {
        File.Delete(Marker);
        Load();
    }

    public void Use(WebApplication app) => app.Use(async (context, next) =>
    {
        if (context.Request.Path.StartsWithSegments("/tasima", out var step))
        {
            await HandleAsync(context, step.Value ?? "");
            return;
        }

        var isWrite = !HttpMethods.IsGet(context.Request.Method) && !HttpMethods.IsHead(context.Request.Method);
        if (isWrite) Interlocked.Increment(ref _writes);
        try
        {
            if (_phase == Phase.Active) await next();
            else await RefuseAsync(context);
        }
        finally
        {
            if (isWrite) Interlocked.Decrement(ref _writes);
        }
    });

    private async Task RefuseAsync(HttpContext context)
    {
        var isApi = context.Request.Path.StartsWithSegments("/api") || context.Request.Path.StartsWithSegments("/health");
        if (NewAddress is { } address)
        {
            if (!isApi)
            {
                context.Response.Redirect(address);
                return;
            }
            context.Response.Headers["X-BIDADYU-Sunucu"] = address; // agent'lar yeni adresi buradan öğrenir
        }
        context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
        var text = NewAddress is null ? "Sunucu taşınıyor. Birkaç dakika sonra yeniden deneyin." : $"Sunucu taşındı: {NewAddress}";
        if (isApi) await context.Response.WriteAsJsonAsync(new { Message = text });
        else
        {
            context.Response.ContentType = "text/plain; charset=utf-8";
            await context.Response.WriteAsync(text);
        }
    }

    private async Task HandleAsync(HttpContext context, string step)
    {
        if (!context.Request.IsHttps)
        {
            context.Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }
        if (step == "/durum" && HttpMethods.IsGet(context.Request.Method))
        {
            await context.Response.WriteAsJsonAsync(new MoveInfo(ServerAddress.Name, LocalServer.Version, NewAddress));
            return;
        }
        if (!HttpMethods.IsPost(context.Request.Method) || step is not ("/al" or "/tamam" or "/vazgec"))
        {
            context.Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }

        string Header(string name) => context.Request.Headers[name].ToString();
        string nonce = Header(MoveProof.NonceHeader), address = Header(MoveProof.AddressHeader), proof = Header(MoveProof.ProofHeader), certificate = server.CertificateThumbprint;
        bool Matches(string code) => nonce.Length == 32 && MoveProof.Same(proof, MoveProof.Compute(code, "istek", step, certificate, nonce, address));

        await _gate.WaitAsync(context.RequestAborted);
        try
        {
            var code = step == "/al" ? codes.Take(Matches) : _session is { } session && Matches(session) ? session : null;
            if (code is null)
            {
                await FailAsync(context, StatusCodes.Status403Forbidden, "Kod yanlış, kullanılmış veya süresi dolmuş. Panelden yeni kod alın.");
                return;
            }
            context.Response.Headers[MoveProof.ProofHeader] = MoveProof.Compute(code, "yanit", step, certificate, nonce, address);

            if (step == "/al") await SendAsync(context, code);
            else if (step == "/vazgec") Thaw();
            else if (_phase == Phase.Moved) return; // yanıtı kaybolan onayın tekrarı
            else if (_phase != Phase.Frozen) await FailAsync(context, StatusCodes.Status409Conflict, "Eski sunucu beklemekten vazgeçip yeniden çalışmaya başlamış.");
            else if (!AddressPattern().IsMatch(address)) await FailAsync(context, StatusCodes.Status400BadRequest, "Yeni adres geçersiz.");
            else
            {
                _thaw?.Cancel();
                File.WriteAllText(Marker, address); // önce kalıcı kayıt: yeniden açılsa da çalışmaz
                NewAddress = address;
                _phase = Phase.Moved;
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task SendAsync(HttpContext context, string code)
    {
        if (_phase != Phase.Active)
        {
            await FailAsync(context, StatusCodes.Status409Conflict, "Sunucu şu anda taşınıyor veya taşınmış.");
            return;
        }
        if (!ServerAddress.ReadCertificate(server.Certs).HasRoot)
        {
            await FailAsync(context, StatusCodes.Status409Conflict, "Eski sunucuda kök anahtar (ca.key) yok; taşınırsa agent'lar bağlanamaz.");
            return;
        }

        _phase = Phase.Frozen;
        var copy = Path.Combine(server.Options.Root, $"tasima-{Guid.NewGuid():N}.db");
        try
        {
            for (var i = 0; Volatile.Read(ref _writes) > 0; i++) // başlamış yazmalar bitsin
            {
                if (i == 100)
                {
                    Thaw();
                    await FailAsync(context, StatusCodes.Status409Conflict, "Sunucuda süren bir yükleme var. Bitince yeni kodla deneyin.");
                    return;
                }
                await Task.Delay(100, context.RequestAborted);
            }

            await Task.Run(() => server.CopyDatabase(copy));
            var data = server.Options.Data;
            var files = new List<(string Path, string Name)> { (copy, "bidadyu.db") };
            foreach (var name in new[] { "ayarlar.json", "certs/ca.key", "certs/" + LocalServer.RootCertificate, "certs/server/server.crt" })
                files.Add((Path.Combine(data, name), name));
            var storage = Path.Combine(data, "storage");
            if (Directory.Exists(storage))
                foreach (var file in Directory.EnumerateFiles(storage, "*", SearchOption.AllDirectories))
                    files.Add((file, Path.GetRelativePath(data, file).Replace('\\', '/')));

            context.Features.Get<IHttpBodyControlFeature>()!.AllowSynchronousIO = true; // ZipArchive eşzamanlı yazar
            context.Response.ContentType = "application/zip";
            context.Response.Headers[MoveProof.SizeHeader] = files.Sum(f => new FileInfo(f.Path).Length).ToString();
            await Task.Run(() =>
            {
                using var zip = new ZipArchive(context.Response.Body, ZipArchiveMode.Create, leaveOpen: true);
                foreach (var (path, name) in files) zip.CreateEntryFromFile(path, name, CompressionLevel.NoCompression);
            });

            _session = code;
            _thaw = new CancellationTokenSource();
            _ = ThawLaterAsync(_thaw.Token);
        }
        catch
        {
            Thaw(); // gönderim yarıda kaldı, bu sunucu çalışmaya devam eder
            throw;
        }
        finally
        {
            File.Delete(copy);
        }
    }

    /// <summary>Yeni sunucudan haber gelmezse bu sunucu çalışmaya devam eder.</summary>
    private async Task ThawLaterAsync(CancellationToken cancelled)
    {
        try { await Task.Delay(Patience, cancelled); }
        catch (OperationCanceledException) { return; }
        await _gate.WaitAsync(CancellationToken.None);
        try { if (!cancelled.IsCancellationRequested) Thaw(); }
        finally { _gate.Release(); }
    }

    private void Thaw()
    {
        if (_phase != Phase.Frozen) return;
        _thaw?.Cancel();
        _session = null;
        _phase = Phase.Active;
    }

    private static Task FailAsync(HttpContext context, int status, string message)
    {
        context.Response.StatusCode = status;
        return context.Response.WriteAsJsonAsync(new MoveError(message));
    }

    [GeneratedRegex(@"^https://[a-z0-9][a-z0-9.-]{0,252}:[0-9]{1,5}\z")]
    private static partial Regex AddressPattern();
}

internal sealed record MoveInfo(string Name, string Version, string? NewAddress);

internal sealed record MoveError(string Message);
