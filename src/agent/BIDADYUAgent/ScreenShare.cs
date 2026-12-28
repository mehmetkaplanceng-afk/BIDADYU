using System.Drawing;
using System.Drawing.Imaging;
using System.Net;
using System.Net.Http.Json;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using Microsoft.Extensions.Options;

namespace BIDADYUAgent;

/// <summary>
/// Bilgi İşlem'in ekran izleme isteğini bekler. Kullanıcı izin vermeden hiçbir görüntü alınmaz;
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
                logger.LogWarning("Ekran izleme bağlantısı kurulamadı: {Message}", ex.Message);
                await Task.Delay(Retry, stoppingToken);
            }
        }
    }

    private async Task HandleAsync(ScreenRequest request, CancellationToken stoppingToken)
    {
        logger.LogInformation("{Name} ekranı izlemek istiyor.", request.RequestedBy);
        var accepted = await ScreenPrompt.AskAsync(request.RequestedBy);
        using (var answer = await SendAsync(HttpMethod.Post, $"{request.Id}/answer", JsonContent.Create(new { accepted }), stoppingToken))
        {
            if (!accepted || !answer.IsSuccessStatusCode) return;
        }

        using var stop = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
        using var banner = ScreenBanner.Show(request.RequestedBy, stop.Cancel);
        try
        {
            await StreamAsync(request.Id, stop.Token);
        }
        catch (OperationCanceledException) when (stop.IsCancellationRequested)
        {
        }
        finally
        {
            // Bağlantı hatasında da sunucuya haber verilir; ulaşmazsa sunucu sessizlikten anlar
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            try { (await SendAsync(HttpMethod.Post, $"{request.Id}/end", null, limit.Token)).Dispose(); }
            catch (Exception ex) { logger.LogWarning("İzlemenin bittiği bildirilemedi: {Message}", ex.Message); }
            logger.LogInformation("Ekran izleme bitti.");
        }
    }

    private async Task StreamAsync(Guid id, CancellationToken cancellationToken)
    {
        var last = Array.Empty<byte>();
        while (true)
        {
            var frame = ScreenCapture.Take();
            var hash = frame == null ? [] : SHA256.HashData(frame);
            var changed = frame != null && !hash.AsSpan().SequenceEqual(last);
            last = hash;

            using var content = new ByteArrayContent(changed ? frame! : []);
            using var response = await SendAsync(HttpMethod.Post, $"{id}/frame?blocked={(frame == null ? "true" : "false")}", content, cancellationToken);
            if (!response.IsSuccessStatusCode) return; // izleyen kapattı
            await Task.Delay(changed ? 100 : 300, cancellationToken);
        }
    }

    private Task<HttpResponseMessage> SendAsync(HttpMethod method, string path, HttpContent? content, CancellationToken cancellationToken)
    {
        var request = new HttpRequestMessage(method, $"{_settings.ServerUrl}/api/Agent/screen/{path}") { Content = content };
        request.Headers.Add("X-Agent-Token", _settings.Token);
        return _http.SendAsync(request, cancellationToken);
    }
}

internal static class ScreenCapture
{
    private const int MaxWidth = 1600;
    private static readonly ImageCodecInfo Jpeg = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);

    /// <summary>Farenin bulunduğu ekranın JPEG görüntüsü; ekran kilitliyken veya izin penceresi açıkken null.</summary>
    public static byte[]? Take()
    {
        try
        {
            var area = Screen.FromPoint(Cursor.Position).Bounds;
            using var full = new Bitmap(area.Width, area.Height, PixelFormat.Format24bppRgb);
            using (var g = Graphics.FromImage(full))
            {
                g.CopyFromScreen(area.Location, Point.Empty, area.Size);
                DrawPointer(g, area.Location);
            }

            var scale = Math.Min(1f, (float)MaxWidth / area.Width);
            using var small = scale < 1 ? new Bitmap(full, (int)(area.Width * scale), (int)(area.Height * scale)) : null;
            using var quality = new EncoderParameters(1) { Param = [new EncoderParameter(Encoder.Quality, 60L)] };
            using var stream = new MemoryStream();
            (small ?? full).Save(stream, Jpeg, quality);
            return stream.ToArray();
        }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or ExternalException or ArgumentException)
        {
            return null;
        }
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
