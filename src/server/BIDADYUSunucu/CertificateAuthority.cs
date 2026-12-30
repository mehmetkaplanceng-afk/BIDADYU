using System.Formats.Asn1;
using System.Net;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

namespace BIDADYUSunucu;

/// <summary>
/// Kurum içi sertifikalar. docker/https/sertifika.sh ile aynı dosyaları ve kuralları kullanır:
/// kök anahtar varsa korunur, yalnızca sunucu sertifikası yenilenir.
/// </summary>
internal static class CertificateAuthority
{
    public static void Issue(string certs, IEnumerable<string> names)
    {
        var folder = Directory.CreateDirectory(Path.Combine(certs, "server")).FullName;
        string rootKeyPath = Path.Combine(certs, "ca.key"), rootPath = Path.Combine(certs, "bidadyu-ca.crt");
        if (!File.Exists(rootKeyPath))
        {
            if (File.Exists(rootPath)) throw new ServerException("Kök anahtar (ca.key) bulunamadı. Yeni kök üretilirse dağıtılmış agent'lar bağlanamaz; önce yedeğini geri koyun.");
            CreateRoot(rootPath, rootKeyPath);
        }

        using var root = X509Certificate2.CreateFromPemFile(rootPath, rootKeyPath);
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var all = names.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        var request = new CertificateRequest(new X500DistinguishedName("CN=" + all[0]), key, HashAlgorithmName.SHA256);
        var san = new SubjectAlternativeNameBuilder();
        san.AddDnsName("localhost");
        san.AddIpAddress(IPAddress.Loopback);
        foreach (var name in all)
            if (IPAddress.TryParse(name, out var ip)) san.AddIpAddress(ip);
            else san.AddDnsName(name);
        request.CertificateExtensions.Add(san.Build());
        request.CertificateExtensions.Add(new X509BasicConstraintsExtension(false, false, 0, true));
        request.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature, true));
        request.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension([new Oid("1.3.6.1.5.5.7.3.1")], false));
        request.CertificateExtensions.Add(new X509SubjectKeyIdentifierExtension(request.PublicKey, false));
        request.CertificateExtensions.Add(X509AuthorityKeyIdentifierExtension.CreateFromCertificate(root, true, false));

        var now = DateTimeOffset.UtcNow;
        var ends = now.AddDays(825);
        if (ends > root.NotAfter) ends = root.NotAfter;
        using var server = request.Create(root, now.AddMinutes(-5), ends, NewSerial());
        Verify(server, root);

        // Önce yanına yazılır; yarım kalmış dosya kullanılmaz
        File.WriteAllText(Path.Combine(folder, "server.key.yeni"), key.ExportPkcs8PrivateKeyPem());
        File.WriteAllText(Path.Combine(folder, "server.crt.yeni"), server.ExportCertificatePem());
        File.Move(Path.Combine(folder, "server.key.yeni"), Path.Combine(folder, "server.key"), true);
        File.Move(Path.Combine(folder, "server.crt.yeni"), Path.Combine(folder, "server.crt"), true);
    }

    public static X509Certificate2 LoadServer(string certs)
    {
        using var pem = X509Certificate2.CreateFromPemFile(Path.Combine(certs, "server", "server.crt"), Path.Combine(certs, "server", "server.key"));
        return new X509Certificate2(pem.Export(X509ContentType.Pkcs12)); // Windows TLS katmanı geçici anahtarı kabul etmez
    }

    private static void Verify(X509Certificate2 server, X509Certificate2 root)
    {
        using var chain = new X509Chain();
        chain.ChainPolicy.TrustMode = X509ChainTrustMode.CustomRootTrust;
        chain.ChainPolicy.CustomTrustStore.Add(root);
        chain.ChainPolicy.RevocationMode = X509RevocationMode.NoCheck;
        if (!chain.Build(server)) throw new ServerException("Sertifika doğrulanamadı. Adresler iç ağ IP'si, .local adı veya adiyaman.edu.tr altında olmalı.");
    }

    private static void CreateRoot(string rootPath, string keyPath)
    {
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var request = new CertificateRequest(new X500DistinguishedName("CN=BIDADYU Yerel Kok Sertifikasi"), key, HashAlgorithmName.SHA256);
        request.CertificateExtensions.Add(new X509BasicConstraintsExtension(true, true, 0, true));
        request.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.KeyCertSign | X509KeyUsageFlags.CrlSign, true));
        request.CertificateExtensions.Add(new X509SubjectKeyIdentifierExtension(request.PublicKey, false));
        request.CertificateExtensions.Add(new X509Extension("2.5.29.30", NameConstraints(), true));
        var now = DateTimeOffset.UtcNow;
        using var root = request.CreateSelfSigned(now.AddMinutes(-5), now.AddDays(3650));
        File.WriteAllText(keyPath, key.ExportPkcs8PrivateKeyPem());
        File.WriteAllText(rootPath, root.ExportCertificatePem());
    }

    /// <summary>Kök yalnızca iç ağ adresleri, .local bilgisayar adları ve üniversitenin alan adı için geçerlidir.</summary>
    private static byte[] NameConstraints()
    {
        var writer = new AsnWriter(AsnEncodingRules.DER);
        using (writer.PushSequence())
        using (writer.PushSequence(new Asn1Tag(TagClass.ContextSpecific, 0)))
        {
            foreach (var name in new[] { "localhost", "local", "adiyaman.edu.tr" })
                using (writer.PushSequence())
                    writer.WriteCharacterString(UniversalTagNumber.IA5String, name, new Asn1Tag(TagClass.ContextSpecific, 2));
            foreach (var range in new byte[][] { [127, 0, 0, 0, 255, 0, 0, 0], [10, 0, 0, 0, 255, 0, 0, 0], [172, 16, 0, 0, 255, 240, 0, 0], [192, 168, 0, 0, 255, 255, 0, 0] })
                using (writer.PushSequence())
                    writer.WriteOctetString(range, new Asn1Tag(TagClass.ContextSpecific, 7));
        }
        return writer.Encode();
    }

    private static byte[] NewSerial()
    {
        var serial = RandomNumberGenerator.GetBytes(16);
        serial[0] = (byte)((serial[0] & 0x7F) | 0x40); // pozitif ve sabit uzunlukta
        return serial;
    }
}
