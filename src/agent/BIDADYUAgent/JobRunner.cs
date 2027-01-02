using System.ComponentModel;
using System.Diagnostics;
using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;

namespace BIDADYUAgent;

internal sealed record AgentJob(string TargetId, string Action, string? PackageId, string FileName, string? SilentArgs, string? Sha256)
{
    public bool CopyOnly => Action.Equals("CopyOnly", StringComparison.OrdinalIgnoreCase);
}

/// <summary>
/// Kurulum ve kopyalama işleri. Arka planda sırayla çalışır, sunucuyla bağlantıyı bekletmez.
/// Sonuç sunucuya ulaşana kadar dosyada durur; yarıda kalan iş "kuruluyor" olarak asılı kalmaz.
/// </summary>
/// <param name="server">Güncel sunucu adresi ve anahtar</param>
/// <param name="folder">İndirme klasörü. Hizmette yalnızca yöneticilerin yazabildiği bir yer olmalıdır.</param>
internal sealed class JobRunner(ILogger logger, HttpClient http, Func<(string Url, string Token)> server, string folder)
{
    private static readonly TimeSpan InstallLimit = TimeSpan.FromMinutes(60);
    private static readonly TimeSpan IdleDownloadLimit = TimeSpan.FromSeconds(60);
    private int _running;

    private string Note => Path.Combine(folder, "son-is.txt");
    public bool Busy => Volatile.Read(ref _running) == 1;

    /// <summary>Çalışan iş varken yenileri almaz; sunucu onları sonraki sorguda yeniden gönderir.</summary>
    public void Start(IReadOnlyList<AgentJob> jobs, Action? finished = null)
    {
        if (Interlocked.CompareExchange(ref _running, 1, 0) != 0) return;
        _ = Task.Run(async () =>
        {
            try
            {
                if (!await SendPendingResultAsync()) return;
                foreach (var job in jobs) await RunAsync(job);
                if (jobs.Count > 0) finished?.Invoke();
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Kurulum işi yürütülemedi.");
            }
            finally
            {
                Volatile.Write(ref _running, 0);
            }
        });
    }

    /// <summary>Önceki işin gönderilemeyen sonucunu iletir. Sonuç yoksa iş yarıda kalmıştır.</summary>
    private async Task<bool> SendPendingResultAsync()
    {
        if (!File.Exists(Note)) return true;
        var lines = await File.ReadAllLinesAsync(Note);
        var sent = lines.Length == 0 || (lines.Length >= 3
            ? await ReportAsync(lines[0], lines[1], string.Join(' ', lines.Skip(2)))
            : await ReportAsync(lines[0], "Failed", "İş yarıda kaldı, sonucu bilinmiyor. Bilgisayar veya agent kapanmış olabilir; yeniden gönderin."));
        if (sent)
        {
            File.Delete(Note);
            DeleteDownloads();
        }
        return sent;
    }

    private async Task RunAsync(AgentJob job)
    {
        // Sunucu başladığını bilmeden çalışırsa aynı işi yeniden gönderir
        if (!await ReportAsync(job.TargetId, "Downloading", "Paket indiriliyor.")) return;
        Directory.CreateDirectory(folder);
        DeleteDownloads();
        await File.WriteAllTextAsync(Note, job.TargetId);

        var work = Path.Combine(folder, Guid.NewGuid().ToString("N"));
        string status = "Failed", message;
        try
        {
            Directory.CreateDirectory(work);
            message = await ExecuteAsync(job, work);
            status = "Success";
        }
        catch (JobException ex)
        {
            message = ex.Message;
        }
        catch (Win32Exception ex) when (ex.NativeErrorCode == 740)
        {
            message = "Kurulum yönetici izni istiyor. Bu bilgisayara program kurma hizmetini kurun.";
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Görev yürütülürken hata oluştu.");
            message = $"Hata: {ex.Message}";
        }

        await File.WriteAllTextAsync(Note, $"{job.TargetId}\n{status}\n{message.ReplaceLineEndings(" ")}");
        await SendPendingResultAsync();
    }

    /// <summary>Biten ve yarıda kalan işlerin dosyalarını siler. Hâlâ kullanılan dosya bir sonraki işte silinir.</summary>
    private void DeleteDownloads()
    {
        foreach (var old in Directory.EnumerateDirectories(folder))
        {
            try { Directory.Delete(old, recursive: true); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
        }
    }

    private async Task<string> ExecuteAsync(AgentJob job, string work)
    {
        if (string.IsNullOrEmpty(job.PackageId)) throw new JobException("Bu göreve bağlı bir paket yok.");
        if (job.Action is not ("Install" or "CopyOnly")) throw new JobException($"Bu işlem desteklenmiyor: {job.Action}");
        var freeMb = new DriveInfo(Path.GetPathRoot(work)!).AvailableFreeSpace / (1024 * 1024);
        if (freeMb < 500) throw new JobException($"Yetersiz disk alanı: {freeMb} MB boş, en az 500 MB gerekli.");

        var name = Path.GetFileName(job.FileName);
        var file = Path.Combine(work, name);
        await DownloadAsync(job, file);

        string? extracted = null;
        if (name.EndsWith(".zip", StringComparison.OrdinalIgnoreCase))
        {
            extracted = Path.Combine(work, "icerik");
            try { ZipFile.ExtractToDirectory(file, extracted); }
            catch (InvalidDataException) { throw new JobException("Zip dosyası açılamadı. Paketi yeniden yükleyin."); }
        }

        if (job.CopyOnly)
        {
            var target = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "BIDADYU", "Deployments", Path.GetFileNameWithoutExtension(name));
            if (extracted != null) CopyDirectory(extracted, target);
            else
            {
                Directory.CreateDirectory(target);
                File.Copy(file, Path.Combine(target, name), overwrite: true);
            }
            return $"Kopyalandı: {target}";
        }

        if (extracted != null)
            file = Directory.EnumerateFiles(extracted, "*.msi", SearchOption.AllDirectories).Concat(Directory.EnumerateFiles(extracted, "*.exe", SearchOption.AllDirectories)).FirstOrDefault()
                ?? throw new JobException("Zip içinde kurulum dosyası (.msi veya .exe) yok.");
        await ReportAsync(job.TargetId, "Installing", "Sessiz kurulum başladı.");
        return await InstallAsync(file, job.SilentArgs?.Trim() ?? "");
    }

    private static async Task<string> InstallAsync(string file, string args)
    {
        const string msiDefault = "/qn /norestart";
        var msi = file.EndsWith(".msi", StringComparison.OrdinalIgnoreCase);
        // Çıktı bilerek yönlendirilmez: okunmayan çıktı dolunca kurulum sonsuza dek bekler
        var info = new ProcessStartInfo
        {
            FileName = msi ? Path.Combine(Environment.SystemDirectory, "msiexec.exe") : file,
            Arguments = msi ? $"/i \"{file}\" {(args.Length == 0 ? msiDefault : args)}" : args is "" or msiDefault ? "/S /silent /quiet" : args,
            WorkingDirectory = Path.GetDirectoryName(file)!,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        using var process = Process.Start(info) ?? throw new JobException("Kurulum başlatılamadı.");
        using var limit = new CancellationTokenSource(InstallLimit);
        try
        {
            await process.WaitForExitAsync(limit.Token);
        }
        catch (OperationCanceledException)
        {
            try { process.Kill(entireProcessTree: true); }
            catch (Exception ex) when (ex is InvalidOperationException or Win32Exception or AggregateException) { }
            throw new JobException($"Kurulum {InstallLimit.TotalMinutes:0} dakikada bitmedi ve durduruldu. Sessiz kurulum parametrelerini denetleyin.");
        }
        if (process.ExitCode is 0) return "Kuruldu.";
        if (process.ExitCode is 3010 or 1641) return "Kuruldu. Tamamlanması için bilgisayar yeniden başlatılmalı.";
        throw new JobException($"Kurulum hata kodu ile bitti ({process.ExitCode}).");
    }

    private async Task DownloadAsync(AgentJob job, string file)
    {
        var (url, token) = server();
        using var request = new HttpRequestMessage(HttpMethod.Get, $"{url}/api/Packages/download/{job.PackageId}");
        request.Headers.Add("X-Agent-Token", token);
        using var idle = new CancellationTokenSource(IdleDownloadLimit);
        try
        {
            using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, idle.Token);
            response.EnsureSuccessStatusCode();
            await using var source = await response.Content.ReadAsStreamAsync(idle.Token);
            await using var target = new FileStream(file, FileMode.CreateNew, FileAccess.ReadWrite);
            var buffer = new byte[1 << 17];
            for (int read; (read = await source.ReadAsync(buffer, idle.Token)) > 0;)
            {
                idle.CancelAfter(IdleDownloadLimit);
                await target.WriteAsync(buffer.AsMemory(0, read));
            }
            target.Position = 0;
            var hash = Convert.ToHexString(await SHA256.HashDataAsync(target));
            if (!hash.Equals(job.Sha256, StringComparison.OrdinalIgnoreCase)) throw new JobException("İndirilen dosya sunucudakiyle aynı değil, kurulmadı. Yeniden gönderin.");
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException)
        {
            throw new JobException($"Paket indirilemedi: {ex.Message}");
        }
    }

    private async Task<bool> ReportAsync(string targetId, string status, string message)
    {
        try
        {
            var (url, token) = server();
            using var request = new HttpRequestMessage(HttpMethod.Post, $"{url}/api/Deployments/target-status") { Content = JsonContent.Create(new { TargetId = targetId, Status = status, Message = message }) };
            request.Headers.Add("X-Agent-Token", token);
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(30));
            using var response = await http.SendAsync(request, limit.Token);
            if (response.IsSuccessStatusCode) return true;
            // Silinmiş dağıtımın sonucu beklenmez
            return response.StatusCode == HttpStatusCode.NotFound && (status is "Success" or "Failed");
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException)
        {
            return false;
        }
    }

    private static void CopyDirectory(string source, string target)
    {
        Directory.CreateDirectory(target);
        foreach (var file in Directory.GetFiles(source)) File.Copy(file, Path.Combine(target, Path.GetFileName(file)), overwrite: true);
        foreach (var folder in Directory.GetDirectories(source)) CopyDirectory(folder, Path.Combine(target, Path.GetFileName(folder)));
    }

    /// <summary>Panelde olduğu gibi gösterilecek hata</summary>
    private sealed class JobException(string message) : Exception(message);
}
