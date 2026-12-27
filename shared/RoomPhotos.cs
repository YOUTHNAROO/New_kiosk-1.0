using System.Security.Cryptography;

namespace MapoKiosk;

// The ID uses the original floor and room order, never the display name or search rank.
public sealed record RoomPhotoManifest(string Version, Dictionary<string,string> Photos)
{
    public const int MaxBytes = 96 * 1024;
    public static string Digest(byte[] data) => Convert.ToHexString(SHA256.HashData(data));
    public static bool Known(string id)
    {
        var parts = id.Split('-');
        if (parts.Length != 3 || parts[0] != "v2" || !int.TryParse(parts[2], out int i) ||
            i < 0 || i.ToString(System.Globalization.CultureInfo.InvariantCulture) != parts[2]) return false;
        return parts[1] switch
        {
            "B2" => i < 14,
            "B1" => i < 15 && i != 5,
            "1F" => i < 27,
            "2F" => i < 17 && i != 5,
            "3F" => i < 12 && i != 6,
            _ => false
        };
    }

    // Empty hash explicitly hides a photo. A missing key uses the packaged photograph.
    public bool Valid() => (Version == "0" || Guid.TryParseExact(Version, "N", out _)) &&
        Photos != null && Photos.All(p => Known(p.Key) && (p.Value == "" ||
        p.Value is { Length: 64 } && p.Value.All(char.IsAsciiHexDigitUpper)));
}
