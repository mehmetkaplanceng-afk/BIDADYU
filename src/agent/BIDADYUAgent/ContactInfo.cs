using System.Text.Json;

namespace BIDADYUAgent;

/// <summary>Talebi gönderen kişi. Yalnızca oturumdaki Windows kullanıcısının klasöründe saklanır, talep gönderilince sunucuya gider.</summary>
internal sealed record ContactInfo(string Name, string Contact)
{
    public const int MaxLength = 100;
    private static string FilePath => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BIDADYU", "iletisim.json");

    public static ContactInfo Load()
    {
        try { return JsonSerializer.Deserialize<ContactInfo>(File.ReadAllText(FilePath)) is { } saved ? new(saved.Name ?? "", saved.Contact ?? "") : new("", ""); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException) { return new("", ""); }
    }

    public void Save()
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(FilePath)!);
            File.WriteAllText(FilePath, JsonSerializer.Serialize(this));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // Hatırlanamazsa kullanıcı bir sonraki talepte yeniden yazar
        }
    }
}
