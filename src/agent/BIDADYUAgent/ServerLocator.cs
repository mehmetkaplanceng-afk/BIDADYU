using System.Security.Cryptography.X509Certificates;

namespace BIDADYUAgent;

/// <summary>
/// Sunucu taşındığında yeni adresini bulur. Yalnızca HTTPS ve bidadyu-ca.crt ile kurulan agent'larda çalışır:
/// ağdan gelen adrese, sunucu bu kökle imzalanmış sertifikasını göstermeden geçilmez.
/// </summary>
internal sealed class ServerLocator(HttpClient http)
{
    public const string MovedHeader = "X-BIDADYU-Sunucu";
    private static readonly TimeSpan SearchEvery = TimeSpan.FromMinutes(1);
    private readonly string? _root = ReadRoot();
    private DateTime _searchedAt = DateTime.MinValue;

    private static string? ReadRoot()
    {
        var path = Path.Combine(AppContext.BaseDirectory, ServerTrust.FileName);
        if (!File.Exists(path)) return null;
        using var root = new X509Certificate2(path);
        return ServerDiscovery.RootId(root.RawData);
    }

    /// <summary>Eski sunucunun bildirdiği adresi dener.</summary>
    public async Task<string?> FollowAsync(string current, HttpResponseMessage response) =>
        response.Headers.TryGetValues(MovedHeader, out var values) && await WorksAsync(current, values.First()) ? values.First() : null;

    /// <summary>Yerel ağda aynı kuruma ait çalışan bir sunucu arar.</summary>
    public async Task<string?> SearchAsync(string current)
    {
        if (_root is null || !current.StartsWith("https://") || DateTime.UtcNow - _searchedAt < SearchEvery) return null;
        _searchedAt = DateTime.UtcNow;
        foreach (var server in await ServerDiscovery.FindAsync(TimeSpan.FromSeconds(3)))
        {
            if (server.Root != _root) continue;
            foreach (var url in new[] { server.Url, $"https://{server.Address}:{server.Port}" }) // ad çözülemiyorsa IP
                if (await WorksAsync(current, url)) return url;
        }
        return null;
    }

    private async Task<bool> WorksAsync(string current, string url)
    {
        if (_root is null || !current.StartsWith("https://") || url == current
            || !Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps || uri.PathAndQuery != "/") return false;
        try
        {
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(8));
            using var response = await http.GetAsync(url.TrimEnd('/') + "/health", limit.Token); // yalnızca kurumun köküyle imzalı sertifika geçer
            return response.IsSuccessStatusCode;
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException)
        {
            return false;
        }
    }
}
