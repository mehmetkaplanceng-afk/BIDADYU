using System.Drawing;
using System.Drawing.Imaging;
using System.Net;
using System.Net.Http.Json;
using System.Runtime.InteropServices;
using Microsoft.Extensions.Options;

namespace BIDADYUAgent;

/// <summary>
/// Bilgi İşlem'in uzaktan destek isteğini bekler. Kullanıcı izin vermeden hiçbir görüntü alınmaz;
/// izleme sürerken ekranda uyarı çubuğu durur ve kullanıcı istediği an kesebilir.
/// </summary>
public sealed class ScreenShare(ILogger<ScreenShare> logger, IHttpClientFactory clients, IOptions<AppSettings> options) : BackgroundService
{
    private static readonly TimeSpan Retry = TimeSpan.FromSeconds(10);
    private readonly AppSettings _settings = options.Value;
    private readonly HttpClient _http = clients.CreateClient();

    private sealed record ScreenRequest(Guid Id, string RequestedBy);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var offline = false;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                if (string.IsNullOrEmpty(_settings.Token))
                {
                    await Task.Delay(Retry, stoppingToken);
                    continue;
                }
                using var response = await SendAsync(HttpMethod.Get, "wait", null, stoppingToken);
                offline = false;
                if (response.StatusCode == HttpStatusCode.OK)
                {
                    var request = await response.Content.ReadFromJsonAsync<ScreenRequest>(stoppingToken);
                    if (request != null) await HandleAsync(request, stoppingToken);
                }
                else if (response.StatusCode != HttpStatusCode.NoContent)
                {
                    await Task.Delay(Retry, stoppingToken); // onay bekleniyor veya sunucu eski sürüm
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
            }
            catch (Exception ex)
            {
                if (!offline) logger.LogWarning("Ekran izleme bağlantısı kurulamadı: {Message}", ex.GetBaseException().Message);
                offline = true;
                await Task.Delay(Retry, stoppingToken);
            }
        }
    }

    private async Task HandleAsync(ScreenRequest request, CancellationToken stoppingToken)
    {
        logger.LogInformation("{Name} ekranı izlemek istiyor.", request.RequestedBy);
        var accepted = await ScreenPrompt.AskAsync(PromptKind.View, request.RequestedBy, stoppingToken);
        using (var answer = await SendAsync(HttpMethod.Post, $"{request.Id}/answer", JsonContent.Create(new { accepted }), stoppingToken))
        {
            if (!accepted || !answer.IsSuccessStatusCode) return;
        }

        using var stop = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
        using var banner = ScreenBanner.Show(request.RequestedBy, stop.Cancel);
        AgentUse.ScreenStarted();
        try
        {
            // Görüntü bitince (izleyen kapattı veya bağlantı koptu) kontrol ve ses de biter
            using var extras = CancellationTokenSource.CreateLinkedTokenSource(stop.Token);
            var control = ExtrasAsync(request, banner, extras.Token);
            try { await StreamAsync(request.Id, stop.Token); }
            finally
            {
                extras.Cancel();
                await control;
            }
        }
        catch (OperationCanceledException) when (stop.IsCancellationRequested)
        {
        }
        finally
        {
            AgentUse.ScreenEnded();
            // Bağlantı hatasında da sunucuya haber verilir; ulaşmazsa sunucu sessizlikten anlar
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            try { (await SendAsync(HttpMethod.Post, $"{request.Id}/end", null, limit.Token)).Dispose(); }
            catch (Exception ex) { logger.LogWarning("İzlemenin bittiği bildirilemedi: {Message}", ex.Message); }
            logger.LogInformation("Ekran izleme bitti.");
        }
    }

    private async Task StreamAsync(Guid id, CancellationToken cancellationToken)
    {
        using var capture = new ScreenCapture();
        while (true)
        {
            var frame = capture.Take();
            var changed = frame is { Length: > 0 };

            using var content = new ByteArrayContent(frame ?? []);
            using var response = await SendAsync(HttpMethod.Post, $"{id}/frame?blocked={(frame == null ? "true" : "false")}&screens={Screen.AllScreens.Length}", content, cancellationToken);
            if (!response.IsSuccessStatusCode) return; // izleyen kapattı
            await Task.Delay(changed ? 100 : 300, cancellationToken);
        }
    }

    private sealed record Extras(int Version, string Control, string Audio, InputEvent[] Events);

    /// <summary>
    /// Fare, klavye ve ses isteklerini dinler. Her biri için kullanıcıya ayrıca sorulur ve
    /// izin, kırmızı çubuktan geri alınabilir.
    /// </summary>
    private async Task ExtrasAsync(ScreenRequest request, ScreenBanner.Remote banner, CancellationToken cancellationToken)
    {
        var isPrivate = ServerTrust.IsPrivate(_settings.ServerUrl);
        if (!isPrivate) logger.LogInformation("Bağlantı şifresiz; fare, klavye ve ses kapalı.");
        using var input = new RemoteInput();
        CancellationTokenSource? sound = null;
        Task? controlPrompt = null, audioPrompt = null;
        var version = -1;
        // Bu bilgisayardaki karar sunucunun sözünden önce gelir: burada izin verilmediyse olay uygulanmaz
        bool controlAllowed = false, audioAllowed = false;

        async Task Ask(PromptKind kind, string name)
        {
            var accepted = await ScreenPrompt.AskAsync(kind, request.RequestedBy, cancellationToken);
            if (kind == PromptKind.Control) controlAllowed = accepted;
            else audioAllowed = accepted;
            (await SendAsync(HttpMethod.Post, $"{request.Id}/grant/{name}", JsonContent.Create(new { accepted }), cancellationToken)).Dispose();
        }

        void Revoke(PromptKind kind)
        {
            if (kind == PromptKind.Control) controlAllowed = false;
            else audioAllowed = false;
            _ = Tell(kind == PromptKind.Control ? "control" : "audio");
        }

        async Task Tell(string name)
        {
            try { (await SendAsync(HttpMethod.Post, $"{request.Id}/grant/{name}", JsonContent.Create(new { accepted = false }), cancellationToken)).Dispose(); }
            catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException) { }
        }

        banner.Revoke = Revoke;
        try
        {
            while (true)
            {
                Extras? extras;
                try
                {
                    using var response = await SendAsync(HttpMethod.Get, $"{request.Id}/extras?version={version}", null, cancellationToken);
                    if (!response.IsSuccessStatusCode) return; // oturum bitti
                    extras = await response.Content.ReadFromJsonAsync<Extras>(cancellationToken);
                }
                catch (HttpRequestException)
                {
                    await Task.Delay(1000, cancellationToken);
                    continue;
                }
                if (extras == null) return;
                version = extras.Version;

                if (isPrivate)
                {
                    if (extras.Control == "Requested" && controlPrompt is not { IsCompleted: false }) controlPrompt = Ask(PromptKind.Control, "control");
                    if (extras.Audio == "Requested" && audioPrompt is not { IsCompleted: false }) audioPrompt = Ask(PromptKind.Audio, "audio");
                }

                // İzin kapandıysa burada da kapanır; yeniden açılması için kullanıcıya yeniden sorulur
                if (extras.Control is "Off" or "Refused") controlAllowed = false;
                if (extras.Audio is "Off" or "Refused") audioAllowed = false;

                var controlling = controlAllowed && extras.Control == "On";
                var listening = audioAllowed && extras.Audio == "On";
                banner.Update(controlling, listening);
                if (controlling)
                {
                    foreach (var e in extras.Events)
                    {
                        if (!controlAllowed) break;
                        input.Apply(e);
                    }
                }
                else
                {
                    input.Release();
                }

                if (listening && sound == null)
                {
                    sound = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
                    _ = SendAudioAsync(request.Id, () => audioAllowed, sound.Token);
                }
                else if (!listening && sound != null)
                {
                    sound.Cancel();
                    sound = null;
                }
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
        }
        catch (Exception ex)
        {
            logger.LogWarning("Fare, klavye ve ses bağlantısı kapandı: {Message}", ex.Message);
        }
        finally
        {
            sound?.Cancel();
        }
    }

    private async Task SendAudioAsync(Guid id, Func<bool> allowed, CancellationToken cancellationToken)
    {
        try
        {
            await foreach (var chunk in SystemAudio.Start(cancellationToken).ReadAllAsync(cancellationToken))
            {
                if (!allowed()) return;
                using var content = new ByteArrayContent(chunk);
                try { (await SendAsync(HttpMethod.Post, $"{id}/audio", content, cancellationToken)).Dispose(); }
                catch (HttpRequestException) { } // bir parça kaybolur, sonraki denenir
            }
        }
        catch (OperationCanceledException)
        {
        }
    }

    private Task<HttpResponseMessage> SendAsync(HttpMethod method, string path, HttpContent? content, CancellationToken cancellationToken)
    {
        var request = new HttpRequestMessage(method, $"{_settings.ServerUrl}/api/Agent/screen/{path}") { Content = content };
        request.Headers.Add("X-Agent-Token", _settings.Token);
        return _http.SendAsync(request, cancellationToken);
    }
}

/// <summary>Ekran değişmediyse küçültme ve JPEG adımlarını atlar; bitmap'ler izleme boyunca yeniden kullanılır.</summary>
internal sealed class ScreenCapture : IDisposable
{
    private const int MaxWidth = 1600;
    /// <summary>Son görüntünün alındığı ekran; uzaktan tıklamalar buna göre yerleştirilir</summary>
    public static Rectangle Area { get; private set; }

    private static readonly ImageCodecInfo Jpeg = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);

    private Bitmap? _current, _previous, _small;
    private bool _hasPrevious;

    /// <summary>Farenin bulunduğu ekranın JPEG görüntüsü; önceki görüntüyle aynıysa boş, ekran kilitliyken veya izin penceresi açıkken null.</summary>
    public byte[]? Take()
    {
        try
        {
            var area = Area = Screen.FromPoint(Cursor.Position).Bounds;
            if (_current?.Size != area.Size)
            {
                Dispose();
                _current = new Bitmap(area.Width, area.Height, PixelFormat.Format32bppRgb);
                _previous = new Bitmap(area.Width, area.Height, PixelFormat.Format32bppRgb);
            }
            using (var g = Graphics.FromImage(_current!))
            {
                g.CopyFromScreen(area.Location, Point.Empty, area.Size);
                DrawPointer(g, area.Location);
            }

            if (_hasPrevious && Same(_current!, _previous!)) return [];

            var frame = _current!;
            var scale = Math.Min(1f, (float)MaxWidth / area.Width);
            if (scale < 1)
            {
                _small ??= new Bitmap((int)(area.Width * scale), (int)(area.Height * scale), PixelFormat.Format32bppRgb);
                using var g = Graphics.FromImage(_small);
                g.DrawImage(_current!, 0, 0, _small.Width, _small.Height);
                frame = _small;
            }
            using var quality = new EncoderParameters(1) { Param = [new EncoderParameter(Encoder.Quality, 60L)] };
            using var stream = new MemoryStream();
            frame.Save(stream, Jpeg, quality);
            (_current, _previous) = (_previous, _current);
            _hasPrevious = true;
            return stream.ToArray();
        }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or ExternalException or ArgumentException)
        {
            _hasPrevious = false; // engel kalkınca görüntü yeniden gönderilir
            return null;
        }
    }

    private static unsafe bool Same(Bitmap a, Bitmap b)
    {
        var area = new Rectangle(Point.Empty, a.Size);
        var x = a.LockBits(area, ImageLockMode.ReadOnly, a.PixelFormat);
        var y = b.LockBits(area, ImageLockMode.ReadOnly, b.PixelFormat);
        try
        {
            var length = x.Stride * x.Height;
            return new ReadOnlySpan<byte>((void*)x.Scan0, length).SequenceEqual(new ReadOnlySpan<byte>((void*)y.Scan0, length));
        }
        finally
        {
            a.UnlockBits(x);
            b.UnlockBits(y);
        }
    }

    public void Dispose()
    {
        _current?.Dispose();
        _previous?.Dispose();
        _small?.Dispose();
        _current = _previous = _small = null;
        _hasPrevious = false;
    }

    private static void DrawPointer(Graphics g, Point origin)
    {
        var info = new CursorInfo { Size = Marshal.SizeOf<CursorInfo>() };
        if (!GetCursorInfo(ref info) || info.Flags != 1 || !GetIconInfo(info.Handle, out var icon)) return;
        if (icon.Mask != 0) DeleteObject(icon.Mask);
        if (icon.Color != 0) DeleteObject(icon.Color);
        var hdc = g.GetHdc();
        DrawIconEx(hdc, info.X - origin.X - icon.HotspotX, info.Y - origin.Y - icon.HotspotY, info.Handle, 0, 0, 0, 0, 3);
        g.ReleaseHdc(hdc);
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct CursorInfo { public int Size; public int Flags; public nint Handle; public int X; public int Y; }

    [StructLayout(LayoutKind.Sequential)]
    private struct IconInfo { public int IsIcon; public int HotspotX; public int HotspotY; public nint Mask; public nint Color; }

    [DllImport("user32.dll")] private static extern bool GetCursorInfo(ref CursorInfo info);
    [DllImport("user32.dll")] private static extern bool GetIconInfo(nint icon, out IconInfo info);
    [DllImport("user32.dll")] private static extern bool DrawIconEx(nint hdc, int x, int y, nint icon, int width, int height, int step, nint brush, int flags);
    [DllImport("gdi32.dll")] private static extern bool DeleteObject(nint handle);
}
