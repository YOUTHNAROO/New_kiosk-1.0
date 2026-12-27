using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace MapoKiosk;

/// <summary>실행 파일 옆 appsettings.json 값. 명령줄 --dev 는 창 모드·개발자 도구를 켭니다.</summary>
public sealed class KioskSettings
{
    /// <summary>web 폴더 안에서 처음 열 페이지</summary>
    public string StartPage { get; set; } = "kiosk.html";
    /// <summary>web 폴더를 연결할 가상 주소 (외부 인터넷 주소와 겹치지 않는 .example 사용)</summary>
    public string HostName { get; set; } = "mapo-kiosk.example";
    /// <summary>true: 테두리 없는 전체 화면, 창 닫기 막음</summary>
    public bool Kiosk { get; set; } = true;
    public bool TopMost { get; set; } = true;
    public bool HideCursor { get; set; }
    /// <summary>화면 꺼짐·절전 막기</summary>
    public bool KeepScreenOn { get; set; } = true;
    public bool DevTools { get; set; }
    /// <summary>매일 이 시각(0–23)에 화면을 새로 불러 메모리를 정리. -1이면 끔</summary>
    public int DailyReloadHour { get; set; } = 4;
    /// <summary>처음 설치할 때 쓰는 관리자 PIN (숫자 4자리). 그 뒤로는 키오스크 관리자 화면·관리 웹에서 바꿉니다.</summary>
    public string ServerUrl { get; set; } = "";
    public string DeviceKey { get; set; } = "";
    public string AdminPin { get; set; } = "";
    /// <summary>엔지니어 설정에 들어가는 고정 엔지니어 QR의 SHA-256 (소문자 hex). 원래 코드는 '엔지니어/엔지니어-QR.html'</summary>
    public string EngineerQrHash { get; set; } = "";
    /// <summary>화면 파일 폴더. 비우면 실행 파일 옆 web 폴더</summary>
    public string? WebRoot { get; set; }

    public bool Dev { get; private set; }

    public static string BaseDir => AppContext.BaseDirectory;
    public static string DataDir => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MapoKiosk");

    public string ResolvedWebRoot => string.IsNullOrWhiteSpace(WebRoot) ? Path.Combine(BaseDir, "web") : Path.GetFullPath(WebRoot, BaseDir);

    static string FilePath => Path.Combine(BaseDir, "appsettings.json");
    static readonly string[] Editable = ["kiosk", "topMost", "hideCursor", "keepScreenOn", "devTools", "dailyReloadHour", "startPage"];

    /// <summary>엔지니어 설정 '앱 동작' — 파일에 적힌 값 (명령줄 --dev 로 바뀐 값이 아님)</summary>
    public static JsonObject ReadEditable()
    {
        var d = new KioskSettings();
        var o = new JsonObject { ["kiosk"] = d.Kiosk, ["topMost"] = d.TopMost, ["hideCursor"] = d.HideCursor, ["keepScreenOn"] = d.KeepScreenOn, ["devTools"] = d.DevTools, ["dailyReloadHour"] = d.DailyReloadHour, ["startPage"] = d.StartPage };
        try
        {
            if (File.Exists(FilePath) && JsonNode.Parse(File.ReadAllText(FilePath), documentOptions: new JsonDocumentOptions { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true }) is JsonObject f)
                foreach (var (k, v) in f) { var key = Editable.FirstOrDefault(e => e.Equals(k, StringComparison.OrdinalIgnoreCase)); if (key != null && v != null) o[key] = v.DeepClone(); }
        }
        catch (Exception ex) { Log.Warn($"appsettings.json 읽기 실패: {ex.Message}"); }
        return o;
    }

    /// <summary>엔지니어 설정 '앱 동작' 저장 — 다른 값(AdminPin·EngineerQrHash 등)은 그대로 둠. 앱을 다시 시작해야 적용</summary>
    public static void SaveEditable(JsonObject v)
    {
        var hour = (int?)v["dailyReloadHour"] ?? 4;
        if (hour is < -1 or > 23) throw new KioskException("매일 새로고침 시각은 끔(-1) 또는 0–23시예요.");
        var page = ((string?)v["startPage"] ?? "kiosk.html").Trim();
        if (!Regex.IsMatch(page, @"^[a-zA-Z0-9_-]+\.html$") || page.Contains("..")) throw new KioskException("시작 페이지는 web 폴더 안의 .html 파일 이름이에요 (예: kiosk.html).");
        JsonObject f = [];
        try { if (File.Exists(FilePath) && JsonNode.Parse(File.ReadAllText(FilePath), documentOptions: new JsonDocumentOptions { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true }) is JsonObject o) f = o; }
        catch (Exception ex) { Log.Warn($"appsettings.json 을 새로 만듭니다: {ex.Message}"); }
        void Put(string pascal, JsonNode? val) { foreach (var k in f.Select(x => x.Key).Where(k => k.Equals(pascal, StringComparison.OrdinalIgnoreCase)).ToList()) f.Remove(k); f[pascal] = val; }
        Put("Kiosk", (bool?)v["kiosk"] ?? true); Put("TopMost", (bool?)v["topMost"] ?? true); Put("HideCursor", (bool?)v["hideCursor"] ?? false);
        Put("KeepScreenOn", (bool?)v["keepScreenOn"] ?? true); Put("DevTools", (bool?)v["devTools"] ?? false); Put("DailyReloadHour", hour); Put("StartPage", page);
        File.WriteAllText(FilePath, f.ToJsonString(new JsonSerializerOptions { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }));
        Log.Info("[엔지니어] appsettings.json 저장 (앱 동작)");
    }

    public static KioskSettings Load(string[] args)
    {
        var path = Path.Combine(BaseDir, "appsettings.json");
        KioskSettings s;
        try
        {
            s = File.Exists(path)
                ? JsonSerializer.Deserialize<KioskSettings>(File.ReadAllText(path), new JsonSerializerOptions { PropertyNameCaseInsensitive = true, ReadCommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true }) ?? new KioskSettings()
                : new KioskSettings();
        }
        catch (Exception ex)
        {
            Log.Error("appsettings.json을 읽지 못해 기본값으로 실행합니다", ex);
            s = new KioskSettings();
        }

        for (int i = 0; i < args.Length; i++)
        {
            switch (args[i])
            {
                case "--dev":
                    s.Dev = true; s.Kiosk = false; s.TopMost = false; s.DevTools = true; s.HideCursor = false;
                    break;
                case "--web" when i + 1 < args.Length:
                    s.WebRoot = args[++i];
                    break;
            }
        }
        return s;
    }
}
