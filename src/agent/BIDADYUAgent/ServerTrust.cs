using System.Net.Security;
using System.Security.Cryptography.X509Certificates;

namespace BIDADYUAgent;

/// <summary>
/// HTTPS bağlantısında sunucunun kimliğini doğrular. Agent'ın yanında bidadyu-ca.crt varsa ona güvenilir;
/// yoksa Windows'un güvendiği sertifikalar geçerlidir. Doğrulama hiçbir durumda atlanmaz.
/// </summary>
internal static class ServerTrust
{
    public const string FileName = "bidadyu-ca.crt";

    public static HttpMessageHandler CreateHandler()
    {
        var handler = new SocketsHttpHandler();
        var path = Path.Combine(AppContext.BaseDirectory, FileName);
        if (!File.Exists(path)) return handler;

        var root = new X509Certificate2(path);
        handler.SslOptions.RemoteCertificateValidationCallback = (_, certificate, _, errors) =>
        {
            if (errors == SslPolicyErrors.None) return true;
            if (certificate is not X509Certificate2 server || (errors & ~SslPolicyErrors.RemoteCertificateChainErrors) != 0) return false;
            using var chain = new X509Chain();
            chain.ChainPolicy.TrustMode = X509ChainTrustMode.CustomRootTrust;
            chain.ChainPolicy.CustomTrustStore.Add(root);
            chain.ChainPolicy.RevocationMode = X509RevocationMode.NoCheck; // yerel sertifikanın iptal listesi yok
            return chain.Build(server);
        };
        return handler;
    }

    /// <summary>Fare, klavye ve ses yalnızca şifreli bağlantıda veya aynı bilgisayarda kullanılabilir.</summary>
    public static bool IsPrivate(string serverUrl) =>
        Uri.TryCreate(serverUrl, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttps || uri.IsLoopback);
}
