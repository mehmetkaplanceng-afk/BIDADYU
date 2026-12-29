using System.Drawing.Printing;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;

namespace BIDADYUAgent;

/// <summary>Bilgisayarın donanım bilgisi. Okunamayan alan null kalır, tahmin yazılmaz.</summary>
internal static class HardwareInfo
{
    // Gerçek yazıcı olmayan Windows yazıcıları listeye alınmaz
    private static readonly string[] VirtualPrinters = ["Microsoft Print to PDF", "XPS Document Writer", "OneNote", "Fax", "Faks"];
    // Üreticinin doldurmadığı BIOS alanlarında duran metinler
    private static readonly string[] Placeholders = ["O.E.M.", "Default string", "System Serial Number", "System Product Name", "System manufacturer", "Not Specified", "None", "N/A", "INVALID"];

    public static object Read()
    {
        var (manufacturer, model, serial) = Bios();
        return new
        {
            Cpu = Registry.GetValue(@"HKEY_LOCAL_MACHINE\HARDWARE\DESCRIPTION\System\CentralProcessor\0", "ProcessorNameString", null)?.ToString()?.Trim(),
            RamGb = GetPhysicallyInstalledSystemMemory(out var kb) ? (int?)Math.Round(kb / 1024.0 / 1024.0) : null,
            Disks = Disks(),
            Manufacturer = manufacturer,
            Model = model,
            SerialNumber = serial,
            Printers = Printers(),
            AgentVersion = typeof(HardwareInfo).Assembly.GetName().Version?.ToString(3)
        };
    }

    private static string? Disks()
    {
        const double gb = 1024.0 * 1024 * 1024;
        var lines = new List<string>();
        foreach (var drive in DriveInfo.GetDrives())
        {
            try
            {
                if (drive.DriveType == DriveType.Fixed && drive.IsReady && drive.TotalSize >= gb)
                    lines.Add($"{drive.Name.TrimEnd('\\')} {drive.TotalSize / gb:0} GB, {drive.AvailableFreeSpace / gb:0} GB boş");
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
        return lines.Count == 0 ? null : string.Join("\n", lines);
    }

    private static string? Printers()
    {
        try
        {
            var names = PrinterSettings.InstalledPrinters.Cast<string>()
                .Where(name => !VirtualPrinters.Any(v => name.Contains(v, StringComparison.OrdinalIgnoreCase)))
                .Order();
            return string.Join("\n", names) is { Length: > 0 } text ? text : null;
        }
        catch (System.ComponentModel.Win32Exception)
        {
            return null; // yazdırma hizmeti kapalı
        }
    }

    /// <summary>SMBIOS tablosundaki "sistem bilgisi" (tür 1) kaydı</summary>
    private static (string? Manufacturer, string? Model, string? Serial) Bios()
    {
        const uint provider = 0x52534D42; // "RSMB"
        var size = GetSystemFirmwareTable(provider, 0, null, 0);
        if (size <= 8) return default;
        var data = new byte[size];
        if (GetSystemFirmwareTable(provider, 0, data, size) != size) return default;

        var at = 8;
        while (at + 4 < data.Length)
        {
            int type = data[at], length = data[at + 1], text = at + length;
            if (length < 4) break;
            var strings = new List<string>();
            var i = text;
            while (i < data.Length && data[i] != 0)
            {
                var end = Array.IndexOf(data, (byte)0, i);
                if (end < 0) break;
                strings.Add(Encoding.UTF8.GetString(data, i, end - i).Trim());
                i = end + 1;
            }
            if (type == 1 && length >= 8)
            {
                string? Text(int offset) => data[at + offset] is var n and > 0 && n <= strings.Count ? Clean(strings[n - 1]) : null;
                return (Text(4), Text(5), Text(7));
            }
            at = strings.Count == 0 ? text + 2 : i + 1;
        }
        return default;
    }

    private static string? Clean(string value) =>
        value.Length == 0 || Placeholders.Any(p => value.Contains(p, StringComparison.OrdinalIgnoreCase)) || value.All(c => c is '0' or ' ' or '-') ? null : value;

    [DllImport("kernel32.dll")] private static extern bool GetPhysicallyInstalledSystemMemory(out long kilobytes);
    [DllImport("kernel32.dll")] private static extern uint GetSystemFirmwareTable(uint provider, uint table, byte[]? buffer, uint size);
}
