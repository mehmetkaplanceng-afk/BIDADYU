using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

namespace BIDADYUSunucu;

/// <summary>Sunucunun ağdaki adı, güncel IP'si ve HTTPS sertifikasının bunları kapsayıp kapsamadığı.</summary>
internal static class ServerAddress
{
    public static string Name => Dns.GetHostName().ToLowerInvariant() + ".local";
    public static string SecureUrl => $"https://{Name}:5443";

    /// <summary>İnternete giden kartın iç ağ IP'si; Docker ve WSL'in sanal kartları seçilmez.</summary>
    public static IPAddress? CurrentIp()
    {
        try
        {
            using var socket = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
            socket.Connect(new IPAddress([8, 8, 8, 8]), 53); // UDP: paket gönderilmez, yalnızca yol seçilir
            var ip = ((IPEndPoint)socket.LocalEndPoint!).Address;
            return IsPrivate(ip) ? ip : null;
        }
        catch (SocketException)
        {
            return null; // ağ bağlı değil
        }
    }

    private static bool IsPrivate(IPAddress ip) => ip.GetAddressBytes() is var b && (b[0] == 10 || (b[0] == 172 && b[1] is >= 16 and < 32) || (b[0] == 192 && b[1] == 168));

    public static CertificateState ReadCertificate(string folder)
    {
        var certs = Path.Combine(folder, "certs");
        var hasRoot = File.Exists(Path.Combine(certs, "ca.key")) && File.Exists(Path.Combine(certs, "bidadyu-ca.crt"));
        try
        {
            using var server = new X509Certificate2(Path.Combine(certs, "server", "server.crt"));
            var names = server.Extensions.OfType<X509SubjectAlternativeNameExtension>().FirstOrDefault();
            return new(hasRoot, true, [.. names?.EnumerateDnsNames() ?? []], [.. names?.EnumerateIPAddresses() ?? []], server.NotAfter);
        }
        catch (Exception ex) when (ex is CryptographicException or IOException)
        {
            return new(hasRoot, false, [], [], default);
        }
    }
}

internal sealed record CertificateState(bool HasRoot, bool Exists, string[] Names, IPAddress[] Addresses, DateTime EndsOn)
{
    /// <summary>Kök anahtar yoksa kendiliğinden yenilenmez: yeni kök, dağıtılmış agent'ların bağlantısını keser.</summary>
    public bool NeedsRenewal(string name, IPAddress? ip) =>
        Exists && HasRoot && (!Names.Contains(name, StringComparer.OrdinalIgnoreCase) || (ip != null && !Addresses.Contains(ip)) || EndsOn < DateTime.Now.AddDays(30));

    /// <summary>Yeni sertifikaya yazılacaklar: ad, güncel IP ve varsa DNS'te kayıtlı kurum adı.</summary>
    public IEnumerable<string> NextNames(string name, IPAddress? ip) =>
        new[] { name, ip?.ToString() }.OfType<string>().Concat(Names.Where(n => n != "localhost" && !n.EndsWith(".local", StringComparison.OrdinalIgnoreCase)));
}
