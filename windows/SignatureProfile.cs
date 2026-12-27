using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace MapoKiosk;

// NVCAT draws and handles the signature itself. These are only its static skin files.
// No payment command, handwritten points, BMP or signing key enter this component.
internal static class SignatureProfile
{
    internal const string Touch = "TOUCHSCREEN", Pad = "SignUse";
    internal const string Root = @"C:\NICEVCAT";
    internal record Rect(int X, int Y, int Width, int Height);
    internal record Plan(Dictionary<string, Rect> Regions, Dictionary<string, byte[]> Images, byte[] Content);
    static readonly string[] Sections = ["Skin", "SignDlg", "ButtonOK", "ButtonRetry", "ButtonCancel"];

    static byte[] Asset(int size, string suffix)
    {
        using var input = typeof(SignatureProfile).Assembly.GetManifestResourceStream("Signature." + size + suffix)
            ?? throw new InvalidDataException();
        using var data = new MemoryStream();
        input.CopyTo(data);
        return data.ToArray();
    }

    internal static Plan? Layout(int width, int height, byte[] ini)
    {
        Dictionary<string, Rect>? boxes = null;
        int n = 7;
        for (; n >= 4; n--)
        {
            boxes = JsonSerializer.Deserialize<Dictionary<string, Rect>>(Asset(n, ".json"), JsonSerializerOptions.Web)!;
            var bounds = boxes["Skin"];
            if (width >= bounds.Width + 16 && height >= bounds.Height + 16) break;
        }
        if (n < 4 || boxes == null) return null;
        var skin = boxes["Skin"];
        boxes["Skin"] = skin with { X = (width - skin.Width) / 2, Y = (height - skin.Height) / 2 };
        var images = new Dictionary<string, byte[]>();
        var values = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) { ["Settings.CUSTUM"] = "Y" };
        foreach (string section in Sections)
        {
            var r = boxes[section];
            values[section + ".X"] = r.X.ToString(CultureInfo.InvariantCulture);
            values[section + ".Y"] = r.Y.ToString(CultureInfo.InvariantCulture);
            values[section + ".Width"] = r.Width.ToString(CultureInfo.InvariantCulture);
            values[section + ".Height"] = r.Height.ToString(CultureInfo.InvariantCulture);
            if (section == "SignDlg") continue;
            string ext = section == "Skin" ? ".png" : ".jpg";
            var data = Asset(n, "-" + section + ext);
            string name = "YN" + Convert.ToHexString(SHA256.HashData(data))[..16] + ext;
            images.Add(name, data);
            values[section + ".ImagePath"] = (Root + "\\" + name).Replace("\\", "\\\\");
        }
        return new(boxes, images, Patch(ini, values));
    }

    // Map bytes one-to-one so legacy Korean comments, spacing, CRLF, backup servers
    // and all unowned settings survive unchanged. Never guess a missing section.
    static byte[] Patch(byte[] source, Dictionary<string, string> values)
    {
        if (source.Length is < 1 or > 1048576 || source.Contains((byte)0)) throw new InvalidDataException();
        string text = Encoding.Latin1.GetString(source);
        string current = "";
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var lines = text.Split('\n');
        for (int i = 0; i < lines.Length; i++)
        {
            string line = lines[i].Trim();
            if (i == 0 && line.StartsWith("\u00ef\u00bb\u00bf", StringComparison.Ordinal)) line = line[3..];
            if (line.StartsWith('[') && line.EndsWith(']')) current = line[1..^1].Trim();
            int split = lines[i].IndexOf('=');
            if (split < 1) continue;
            string key = current + "." + lines[i][..split].Trim();
            if (!values.TryGetValue(key, out var value)) continue;
            if (!seen.Add(key)) throw new InvalidDataException();
            string tail = lines[i][(split+1)..];
            if (key.EndsWith(".ImagePath", StringComparison.OrdinalIgnoreCase) &&
                tail.Contains('\\') && !tail.Contains("\\\\", StringComparison.Ordinal)) value = value.Replace("\\\\", "\\");
            lines[i] = lines[i][..(split+1)] + value + (lines[i].EndsWith('\r') ? "\r" : "");
        }
        if (seen.Count != values.Count) throw new InvalidDataException();
        return Encoding.Latin1.GetBytes(string.Join('\n', lines));
    }

    // Reuse only an existing, mutually exclusive pair in its original representation.
    internal static string Current(object? touch, object? pad) => (touch, pad) switch
    {
        (1, 0) or ("1", "0") or ("Y", "N") => "screen",
        (0, 1) or ("0", "1") or ("N", "Y") => "pad",
        _ => "setup"
    };

    internal static string Apply(string mode, Func<string,object?> read, Action<string,object> write,
        Func<Action> install, bool hasPadPort)
    {
        var touch = read(Touch);
        var pad = read(Pad);
        string current = Current(touch, pad);
        if (current == "setup" || mode is not ("screen" or "pad")) return "setup";
        if (mode == "pad" && !hasPadPort) return "noPort";
        Action? restore = mode == "screen" ? install() : null;
        if (current == mode) return mode;
        bool changed = false;
        try
        {
            if (!Equals(read(Touch), touch) || !Equals(read(Pad), pad)) throw new IOException();
            string oldKey = mode == "screen" ? Pad : Touch;
            string newKey = mode == "screen" ? Touch : Pad;
            write(oldKey, mode == "screen" ? touch! : pad!);
            changed = true;
            write(newKey, mode == "screen" ? pad! : touch!);
            if (Current(read(Touch), read(Pad)) != mode) throw new IOException();
            return mode;
        }
        catch
        {
            try
            {
                if (changed)
                {
                    try { if (!Equals(read(Touch), touch)) write(Touch, touch!); }
                    finally { if (!Equals(read(Pad), pad)) write(Pad, pad!); }
                }
            }
            finally { restore?.Invoke(); }
            throw;
        }
    }

    internal static Action Install(string root, Plan plan, byte[] original)
    {
        string file = Path.Combine(root, "NVCAT.ini");
        foreach (var (name, bytes) in plan.Images)
        {
            var dest = Path.Combine(root, name);
            if (!File.Exists(dest)) Atomic(dest, bytes, false);
            if (!File.ReadAllBytes(dest).AsSpan().SequenceEqual(bytes)) throw new IOException();
        }
        if (!File.ReadAllBytes(file).AsSpan().SequenceEqual(original)) throw new IOException();
        if (plan.Content.AsSpan().SequenceEqual(original)) return () => {};
        string backup = file + ".youthnaroo.bak";
        if (!File.Exists(backup)) Atomic(backup, original, false);
        Atomic(file, plan.Content, true);
        void Restore()
        {
            if (File.ReadAllBytes(file).AsSpan().SequenceEqual(plan.Content)) Atomic(file, original, true);
        }
        if (!File.ReadAllBytes(file).AsSpan().SequenceEqual(plan.Content)) throw new IOException();
        return Restore;
    }

    static void Atomic(string path, byte[] bytes, bool replace)
    {
        string tmp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            using (var stream = new FileStream(tmp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                stream.Write(bytes);
                stream.Flush(true);
            }
            if (replace) File.Replace(tmp, path, null);
            else File.Move(tmp, path);
        }
        finally { if (File.Exists(tmp)) File.Delete(tmp); }
    }
}
