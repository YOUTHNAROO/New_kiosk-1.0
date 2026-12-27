using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Unicode;

namespace MapoKiosk.StaffNotifier;

/// <summary>실행 파일 옆 appsettings.json 의 설정값</summary>
public sealed class StaffSettings
{
    public string ServerUrl { get; set; } = "http://localhost:5300";
    public string DeviceKey { get; set; } = "";
    public string StaffName { get; set; } = "안내데스크";
    public int RepeatSoundSeconds { get; set; } = 5;
    public int StopSoundAfterSeconds { get; set; } = 60;

    public static string FilePath => Path.Combine(AppContext.BaseDirectory, "appsettings.json");
    public static string DataDir { get; } = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MapoKioskStaff");

    static readonly JsonSerializerOptions WriteOptions = new()
    {
        WriteIndented = true,
        Encoder = JavaScriptEncoder.Create(UnicodeRanges.All),
    };

    /// <summary>ServerUrl 끝의 / 를 뗀 값 (예: http://192.168.0.10:5300)</summary>
    public string BaseUrl => ServerUrl.Trim().TrimEnd('/');

    public bool TryGetServerUri(out Uri uri)
    {
        if (Uri.TryCreate(BaseUrl, UriKind.Absolute, out var u) && string.IsNullOrEmpty(u.UserInfo) && (u.Scheme == Uri.UriSchemeHttp && u.IsLoopback || u.Scheme == Uri.UriSchemeHttps))
        {
            uri = u;
            return true;
        }
        uri = null!;
        return false;
    }

    public bool SameAs(StaffSettings o) =>
        ServerUrl == o.ServerUrl && DeviceKey == o.DeviceKey && StaffName == o.StaffName &&
        RepeatSoundSeconds == o.RepeatSoundSeconds && StopSoundAfterSeconds == o.StopSoundAfterSeconds;

    /// <summary>설정 파일을 읽어요. 파일이 없으면 기본값으로 만들고, 읽을 수 없으면 null + error.</summary>
    public static StaffSettings? TryLoad(out string? error)
    {
        error = null;
        var s = new StaffSettings();
        try
        {
            if (!File.Exists(FilePath))
            {
                s.TrySave();
                Log.Info($"설정 파일이 없어서 기본값으로 만들었어요: {FilePath}");
                return s;
            }

            var text = File.ReadAllText(FilePath);
            using var doc = JsonDocument.Parse(text, new JsonDocumentOptions
            {
                AllowTrailingCommas = true,
                CommentHandling = JsonCommentHandling.Skip,
            });
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object) throw new FormatException("맨 바깥이 { } 가 아니에요");

            s.ServerUrl = Json.Str(root, nameof(ServerUrl)) ?? s.ServerUrl;
            s.DeviceKey = Json.Str(root, nameof(DeviceKey)) ?? s.DeviceKey;
            s.StaffName = Json.Str(root, nameof(StaffName)) ?? s.StaffName;
            s.RepeatSoundSeconds = Json.Int(root, nameof(RepeatSoundSeconds)) ?? s.RepeatSoundSeconds;
            s.StopSoundAfterSeconds = Json.Int(root, nameof(StopSoundAfterSeconds)) ?? s.StopSoundAfterSeconds;
        }
        catch (Exception ex)
        {
            error = ex.Message;
            Log.Error($"설정 파일을 읽지 못했어요 ({FilePath})", ex);
            return null;
        }

        s.Normalize();
        return s;
    }

    void Normalize()
    {
        var d = new StaffSettings();
        ServerUrl = string.IsNullOrWhiteSpace(ServerUrl) ? d.ServerUrl : ServerUrl.Trim();
        DeviceKey = (DeviceKey ?? "").Trim();
        StaffName = string.IsNullOrWhiteSpace(StaffName) ? d.StaffName : StaffName.Trim();
        RepeatSoundSeconds = Math.Clamp(RepeatSoundSeconds, 0, 3600);
        StopSoundAfterSeconds = Math.Clamp(StopSoundAfterSeconds, 0, 24 * 3600);
    }

    public bool TrySave()
    {
        try
        {
            File.WriteAllText(FilePath, JsonSerializer.Serialize(this, WriteOptions) + Environment.NewLine);
            return true;
        }
        catch (Exception ex)
        {
            Log.Warn($"설정 파일을 저장하지 못했어요 ({FilePath}): {ex.Message}");
            return false;
        }
    }
}

/// <summary>명령줄 옵션. --server &lt;주소&gt; 는 설정 파일의 ServerUrl 보다 우선해요(시험용).</summary>
public sealed class CommandLine
{
    public string? Server { get; private set; }
    public bool Exit { get; private set; }

    public static CommandLine Parse(string[] args)
    {
        var c = new CommandLine();
        for (int i = 0; i < args.Length; i++)
        {
            var a = args[i];
            if (a.Equals("--server", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) c.Server = args[++i];
            else if (a.StartsWith("--server=", StringComparison.OrdinalIgnoreCase)) c.Server = a["--server=".Length..];
            else if (a.Equals("--exit", StringComparison.OrdinalIgnoreCase)) c.Exit = true;
        }
        return c;
    }

    public void ApplyTo(StaffSettings s)
    {
        if (!string.IsNullOrWhiteSpace(Server)) s.ServerUrl = Server.Trim();
    }
}

/// <summary>모양이 조금 달라도 죽지 않게 값을 꺼내는 JSON 도우미</summary>
static class Json
{
    public static bool TryGet(JsonElement obj, string name, out JsonElement value)
    {
        if (obj.ValueKind == JsonValueKind.Object)
        {
            foreach (var p in obj.EnumerateObject())
                if (string.Equals(p.Name, name, StringComparison.OrdinalIgnoreCase)) { value = p.Value; return true; }
        }
        value = default;
        return false;
    }

    public static string? Str(JsonElement obj, string name)
    {
        if (!TryGet(obj, name, out var v)) return null;
        var s = v.ValueKind switch
        {
            JsonValueKind.String => v.GetString(),
            JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False => v.GetRawText(),
            _ => null,
        };
        return string.IsNullOrWhiteSpace(s) ? null : s;
    }

    public static int? Int(JsonElement obj, string name)
    {
        if (!TryGet(obj, name, out var v)) return null;
        if (v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var n)) return n;
        if (v.ValueKind == JsonValueKind.String && int.TryParse(v.GetString(), out n)) return n;
        return null;
    }

    public static DateTimeOffset? Time(JsonElement obj, string name)
    {
        var s = Str(obj, name);
        if (s != null && DateTimeOffset.TryParse(s, System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.AssumeLocal | System.Globalization.DateTimeStyles.AllowWhiteSpaces, out var t))
            return t;
        return null;
    }
}
