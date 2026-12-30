using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace BIDADYUAgent;

/// <summary>Ağdan gelen yanıt. Doğrulanmış değildir: bağlanırken sertifika yine denetlenmelidir.</summary>
internal sealed record FoundServer(string Name, IPAddress Address, int Port, string Root, string Version)
{
    public string Url => $"https://{Name}:{Port}";
}

/// <summary>Yerel ağda BİDADYU sunucusu arar ve aramaları yanıtlar. Agent ile sunucu uygulaması bu dosyayı paylaşır.</summary>
internal static partial class ServerDiscovery
{
    public const int DefaultPort = 5444;
    private const int NonceLength = 16;
    /// <summary>İstek yanıttan uzun tutulur; sunucu başkasına trafik büyütmek için kullanılamaz.</summary>
    private const int RequestLength = 512;
    private static readonly byte[] Magic = Encoding.ASCII.GetBytes("BIDADYU-ARA-1");

    private sealed record Reply(string Nonce, string Name, int Port, string Root, string Version);

    /// <summary>Kök sertifikanın özeti: aynı kuruma ait sunucuları ayırt eder.</summary>
    public static string RootId(byte[] certificate) => Convert.ToHexString(SHA256.HashData(certificate));

    public static async Task<List<FoundServer>> FindAsync(TimeSpan wait, params int[] ports)
    {
        if (ports.Length == 0) ports = [DefaultPort];
        var nonce = RandomNumberGenerator.GetBytes(NonceLength);
        var request = new byte[RequestLength];
        Magic.CopyTo(request, 0);
        nonce.CopyTo(request, Magic.Length);

        using var stop = new CancellationTokenSource(wait);
        var answers = await Task.WhenAll(Routes().Select(route => AskAsync(route.From, route.To, ports, request, Convert.ToHexString(nonce), stop.Token)));
        return answers.SelectMany(list => list).DistinctBy(server => (server.Name, server.Port)).ToList();
    }

    /// <summary>Her ağ kartının yayın adresi ve bu bilgisayarın kendisi.</summary>
    private static IEnumerable<(IPAddress From, IPAddress To)> Routes()
    {
        yield return (IPAddress.Loopback, IPAddress.Loopback);
        foreach (var adapter in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (adapter.OperationalStatus != OperationalStatus.Up || adapter.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
            foreach (var unicast in adapter.GetIPProperties().UnicastAddresses)
            {
                if (unicast.Address.AddressFamily != AddressFamily.InterNetwork || !IsLocal(unicast.Address)) continue;
                byte[] ip = unicast.Address.GetAddressBytes(), mask = unicast.IPv4Mask.GetAddressBytes();
                yield return (unicast.Address, new IPAddress(ip.Select((part, i) => (byte)(part | ~mask[i])).ToArray()));
            }
        }
    }

    private static async Task<List<FoundServer>> AskAsync(IPAddress from, IPAddress to, int[] ports, byte[] request, string nonce, CancellationToken stop)
    {
        var found = new List<FoundServer>();
        try
        {
            using var client = new UdpClient(new IPEndPoint(from, 0)) { EnableBroadcast = true };
            IgnoreUnreachable(client);
            foreach (var port in ports) await client.SendAsync(request, new IPEndPoint(to, port), stop);
            while (true)
            {
                var packet = await client.ReceiveAsync(stop);
                if (Parse(packet, nonce) is { } server) found.Add(server);
            }
        }
        catch (Exception ex) when (ex is OperationCanceledException or SocketException)
        {
            return found; // süre doldu veya bu ağ kartı kullanılamıyor
        }
    }

    private static FoundServer? Parse(UdpReceiveResult packet, string nonce)
    {
        if (packet.Buffer.Length > RequestLength || !IsLocal(packet.RemoteEndPoint.Address)) return null;
        try
        {
            var reply = JsonSerializer.Deserialize<Reply>(packet.Buffer);
            return reply is { Name: not null, Root: not null, Version: not null, Port: > 0 and < 65536 } && reply.Nonce == nonce && NamePattern().IsMatch(reply.Name)
                ? new(reply.Name, packet.RemoteEndPoint.Address, reply.Port, reply.Root, reply.Version)
                : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>Aramaları yanıtlar. <paramref name="current"/> null dönerse sessiz kalınır.</summary>
    public static async Task AnswerAsync(IPEndPoint listen, Func<(string Name, int Port, string Root, string Version)?> current, CancellationToken stop)
    {
        using var client = new UdpClient(listen);
        IgnoreUnreachable(client);
        while (true)
        {
            try
            {
                var packet = await client.ReceiveAsync(stop);
                if (packet.Buffer.Length != RequestLength || !packet.Buffer.AsSpan().StartsWith(Magic) || !IsLocal(packet.RemoteEndPoint.Address)) continue;
                if (current() is not { } server) continue;
                var nonce = Convert.ToHexString(packet.Buffer, Magic.Length, NonceLength);
                await client.SendAsync(JsonSerializer.SerializeToUtf8Bytes(new Reply(nonce, server.Name, server.Port, server.Root, server.Version)), packet.RemoteEndPoint, stop);
            }
            catch (SocketException)
            {
                await Task.Delay(1000, stop); // ağ değişiyor
            }
        }
    }

    /// <summary>Windows, yanıtsız bir pakette sonraki okumayı da hatayla bitirir; bu davranış kapatılır.</summary>
    private static void IgnoreUnreachable(UdpClient client) => client.Client.IOControl(unchecked((int)0x9800000C), [0], null);

    public static bool IsLocal(IPAddress ip) =>
        ip.GetAddressBytes() is { Length: 4 } b && (b[0] is 10 or 127 || (b[0] == 172 && b[1] is >= 16 and < 32) || (b[0] == 192 && b[1] == 168));

    [GeneratedRegex(@"^[a-z0-9][a-z0-9.-]{0,252}\z", RegexOptions.CultureInvariant)]
    private static partial Regex NamePattern();
}
