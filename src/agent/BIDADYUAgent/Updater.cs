using System.Diagnostics;
using System.IO.Compression;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;

namespace BIDADYUAgent;

internal sealed record UpdateOffer(string Version, string Sha256, long Size);

/// <summary>Kullanıcının agent'la o anda bir işi var mı? Güncelleme işini bölmez.</summary>
internal static class AgentUse
{
    private static int _screenSessions;
    public static volatile bool WindowOpen;

    public static void ScreenStarted() => Interlocked.Increment(ref _screenSessions);
    public static void ScreenEnded() => Interlocked.Decrement(ref _screenSessions);

    /// <summary>Açık unutulan pencere güncellemeyi sonsuza dek ertelemesin diye 10 dakika hareketsizlik yeterlidir.</summary>
    public static bool Busy => Volatile.Read(ref _screenSessions) > 0 || (WindowOpen && IdleTime() < TimeSpan.FromMinutes(10));

    private static TimeSpan IdleTime()
    {
        var info = new LastInput { Size = (uint)Marshal.SizeOf<LastInput>() };
        return GetLastInputInfo(ref info) ? TimeSpan.FromMilliseconds(unchecked((uint)Environment.TickCount - info.Time)) : TimeSpan.Zero;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct LastInput
    {
        public uint Size;
        public uint Time;
    }

    [DllImport("user32.dll")] private static extern bool GetLastInputInfo(ref LastInput info);
}

/// <summary>
/// Agent'ı sunucudaki sürüme geçirir. Dosya yalnızca kurumun kök sertifikasıyla doğrulanan bağlantıdan alınır.
/// Bu kopya, yeni sürüm sunucuyla konuşana kadar açık kalır; konuşamazsa eski dosya geri konur ve çalışmaya devam edilir.
/// </summary>
internal sealed class Updater(ILogger logger)
{
    /// <summary>Yeni sürüm bu parametreyle başlar: tek kopya denetimini atlar ve pencere açmaz.</summary>
    public const string Argument = "--guncelleme";
    private const string ReadySignal = @"Local\BIDADYUAgentHazir";
    private static readonly TimeSpan RetryAfter = TimeSpan.FromHours(6);

    private static string Current => Environment.ProcessPath!;
    private static string Next => Path.Combine(AppContext.BaseDirectory, "BIDADYUAgent.yeni.exe");
    private static string Previous => Path.Combine(AppContext.BaseDirectory, "BIDADYUAgent.eski.exe");
    private static string FailureNote => Path.Combine(AppContext.BaseDirectory, "guncelleme-hatasi.txt");

    private readonly HttpClient _http = new(ServerTrust.CreateHandler(onlyOwnRoot: true)) { Timeout = Timeout.InfiniteTimeSpan };
    private bool _cleaned;

    /// <summary>Sunucudan yanıt alınınca çağrılır: eski kopyaya devraldığını bildirir ve artıkları siler.</summary>
    public void ConfirmRunning()
    {
        if (_cleaned) return;
        try
        {
            if (EventWaitHandle.TryOpenExisting(ReadySignal, out var ready))
                using (ready) ready.Set();
            File.Delete(Previous); // eski kopya henüz kapanmadıysa sonraki turda silinir
            File.Delete(Next);
            _cleaned = true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
        }
    }

    /// <summary>Yeni sürüm işi devraldıysa true döner; bu kopya kapanmalıdır.</summary>
    public async Task<bool> TryAsync(UpdateOffer offer, AppSettings settings, CancellationToken stop)
    {
        if (!settings.ServerUrl.StartsWith("https://") || !File.Exists(Path.Combine(AppContext.BaseDirectory, ServerTrust.FileName))) return false;
        if (!Version.TryParse(offer.Version, out var next) || next <= typeof(Updater).Assembly.GetName().Version) return false;
        if (offer.Size is <= 0 or > 1_000_000_000 || AgentUse.Busy || FailedRecently(offer)) return false;

        try
        {
            if (!await DownloadAsync(offer, settings, stop)) return false;
            if (AgentUse.Busy) return false; // indirme sırasında kullanıcı işe başladı; dosya sonra yeniden denetlenir
            if (await HandOverAsync(stop)) return true;
            Fail(offer, "yeni sürüm sunucuya bağlanamadı, eski sürüme dönüldü");
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or HttpRequestException or InvalidDataException or System.ComponentModel.Win32Exception)
        {
            Fail(offer, ex.Message);
        }
        catch (OperationCanceledException) when (!stop.IsCancellationRequested)
        {
            Fail(offer, "indirme zaman aşımına uğradı");
        }
        return false;
    }

    private async Task<bool> DownloadAsync(UpdateOffer offer, AppSettings settings, CancellationToken stop)
    {
        if (File.Exists(Next) && await MatchesAsync(offer, stop)) return true;

        using var request = new HttpRequestMessage(HttpMethod.Get, $"{settings.ServerUrl}/api/AgentUpdate/file");
        request.Headers.Add("X-Agent-Token", settings.Token);
        using var idle = CancellationTokenSource.CreateLinkedTokenSource(stop);
        idle.CancelAfter(TimeSpan.FromSeconds(60));
        using var response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, idle.Token);
        if (response.StatusCode is HttpStatusCode.TooManyRequests or HttpStatusCode.ServiceUnavailable or HttpStatusCode.NotFound) return false; // sıra bekle
        response.EnsureSuccessStatusCode();

        await using (var file = File.Create(Next))
        await using (var source = new GZipStream(await response.Content.ReadAsStreamAsync(idle.Token), CompressionMode.Decompress))
        {
            var buffer = new byte[1 << 17];
            for (int read; (read = await source.ReadAsync(buffer, idle.Token)) > 0;)
            {
                idle.CancelAfter(TimeSpan.FromSeconds(60));
                if (file.Position + read > offer.Size) throw new InvalidDataException("dosya beklenenden büyük");
                await file.WriteAsync(buffer.AsMemory(0, read), stop);
            }
        }
        if (await MatchesAsync(offer, stop)) return true;
        File.Delete(Next);
        throw new InvalidDataException("dosyanın özeti veya sürümü uyuşmuyor");
    }

    private static async Task<bool> MatchesAsync(UpdateOffer offer, CancellationToken stop)
    {
        await using (var file = File.OpenRead(Next))
        {
            if (file.Length != offer.Size || Convert.ToHexString(await SHA256.HashDataAsync(file, stop)) != offer.Sha256) return false;
        }
        return FileVersionInfo.GetVersionInfo(Next).ProductVersion?.Split('+')[0] == offer.Version;
    }

    private static async Task<bool> HandOverAsync(CancellationToken stop)
    {
        using var ready = new EventWaitHandle(false, EventResetMode.ManualReset, ReadySignal);
        ready.Reset();
        File.Delete(Previous);
        File.Replace(Next, Current, Previous); // çalışan dosyanın adı değişebilir, içeriği değişmez

        Process? started = null;
        var taken = false;
        try
        {
            started = Process.Start(new ProcessStartInfo(Current, Argument) { UseShellExecute = false, WorkingDirectory = AppContext.BaseDirectory });
            for (var i = 0; i < 180 && started is { HasExited: false } && !taken; i++)
            {
                await Task.Delay(500, stop);
                taken = ready.WaitOne(0);
            }
            return taken;
        }
        finally
        {
            if (!taken)
            {
                if (started is { HasExited: false })
                {
                    started.Kill();
                    started.WaitForExit(5000);
                }
                File.Move(Current, Next, overwrite: true);
                File.Move(Previous, Current);
                // Yeni kapanan programın dosyası kısa süre kilitli kalabilir; kalırsa bir sonraki açılışta silinir
                try { File.Delete(Next); }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
            }
            started?.Dispose();
        }
    }

    private static bool FailedRecently(UpdateOffer offer)
    {
        try { return File.Exists(FailureNote) && DateTime.UtcNow - File.GetLastWriteTimeUtc(FailureNote) < RetryAfter && File.ReadAllText(FailureNote).StartsWith(offer.Sha256); }
        catch (IOException) { return false; }
    }

    private void Fail(UpdateOffer offer, string reason)
    {
        logger.LogWarning("Agent {Version} sürümüne güncellenemedi: {Reason}", offer.Version, reason);
        try { File.WriteAllText(FailureNote, $"{offer.Sha256}\n{offer.Version}: {reason}"); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
    }
}
