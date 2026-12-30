using System.Security.AccessControl;
using System.Security.Principal;

namespace BIDADYUSunucu;

/// <summary>Kullanıcıya olduğu gibi gösterilebilecek hata</summary>
internal sealed class ServerException(string message) : Exception(message);

/// <summary>
/// Verilerin yeri ve kapılar. Deneme kipi (--deneme klasör) ayrı klasör ve kapılar kullanır,
/// ağdan erişilemez ve gerçek sunucuya dokunmaz.
/// </summary>
internal sealed record HostOptions(string Root, bool Trial)
{
    private int Shift => Trial ? 10000 : 0;
    public int HttpPort => 5173 + Shift;
    public int HttpsPort => 5443 + Shift;
    /// <summary>HTTPS kullanmayan eski agent'ların bağlandığı kapı</summary>
    public int AgentPort => 5000 + Shift;
    public string InstanceName => Trial ? "BIDADYUSunucuDeneme" : "BIDADYUSunucu";
    public string ContainerPrefix => Trial ? "bidadyu-deneme" : "bidadyu";

    /// <summary>Sunucunun bütün verisi: veritabanı, paketler, ayarlar ve sertifikalar</summary>
    public string Data => Path.Combine(Root, "sunucu");
    public string Backups => Path.Combine(Root, "yedekler");
    public string Logs => Path.Combine(Root, "gunluk");

    public static HostOptions Parse(string[] args)
    {
        var i = Array.IndexOf(args, "--deneme");
        return i >= 0 && i + 1 < args.Length
            ? new(Path.GetFullPath(args[i + 1]), true)
            // ProgramData\BIDADYU klasörünü agent kullanır; izinleri karışmasın
            : new(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "BIDADYU Sunucu"), false);
    }

    /// <summary>Klasörde şifre anahtarı ve kullanıcı kayıtları var; bu bilgisayardaki diğer standart kullanıcılar okuyamaz.</summary>
    public void ProtectRoot()
    {
        var me = WindowsIdentity.GetCurrent().User!;
        var system = new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null);
        var admins = new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null);
        var folder = new DirectoryInfo(Root);
        if (folder.Exists)
        {
            var owner = folder.GetAccessControl(AccessControlSections.Owner).GetOwner(typeof(SecurityIdentifier));
            if (!me.Equals(owner) && !admins.Equals(owner) && !system.Equals(owner))
                throw new ServerException($"{Root} klasörü başka bir Windows kullanıcısına ait. Sunucuyu kuran kullanıcıyla oturum açın.");
        }

        var security = new DirectorySecurity();
        security.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);
        foreach (var user in new[] { me, system, admins })
            security.AddAccessRule(new FileSystemAccessRule(user, FileSystemRights.FullControl, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
        if (folder.Exists) folder.SetAccessControl(security);
        else folder.Create(security);
    }
}
