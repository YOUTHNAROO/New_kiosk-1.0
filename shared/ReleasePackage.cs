using System.IO.Compression;
using System.Text.RegularExpressions;

namespace MapoKiosk;

internal static class ReleasePackage
{
    public const long MaxBytes = 300L * 1024 * 1024;
    public static bool ValidVersion(string value) =>
        value != "bundled" && Regex.IsMatch(value, @"\A[0-9A-Za-z][0-9A-Za-z._-]{0,63}\z");

    static readonly string[] WebFiles = [
        "kiosk.html", "config/youth-center.js", "config/floors.js", "config/floor-guide.js",
        "kit/icons.js", "kit/kiosk-core.js", "kit/kiosk-runtime.js", "kit/kiosk-steps.js",
        "kit/kiosk-admin.js", "kit/kiosk-engineer.js", "kit/native-bridge.js", "kit/kiosk-keyboard.js",
        "kit/scene.bundle.js", "kit/qrcode.js", "kit/components.css", "kit/facility.css",
        "kit/tokens.css", "kit/admin.css", "assets/mapo-logo.png"
    ];

    // 관리 서버와 기기가 같은 규칙을 적용한다. 앱 패키지는 단일 파일 게시물만 허용.
    public static string? Validate(string path, string kind)
    {
        try
        {
            using var zip = ZipFile.OpenRead(path);
            if (zip.Entries.Count is 0 or > 2048 || new FileInfo(path).Length > MaxBytes)
                return "묶음의 크기 또는 파일 수가 잘못되었습니다.";
            var files = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            long remaining = MaxBytes * 2;
            foreach (var entry in zip.Entries)
            {
                string name = entry.FullName.Replace('\\','/');
                if (entry.Length > remaining || ((entry.ExternalAttributes >> 16) & 0xf000) == 0xa000)
                    return "압축 해제 용량이 너무 크거나 링크가 포함되어 있습니다.";
                remaining -= entry.Length;
                if (name.TrimEnd('/').Split('/').Any(s => s.Length == 0 || s.EndsWith('.') || s.EndsWith(' ')
                    || s.Any(c => char.IsControl(c) || "<>:\"|?*".Contains(c)) ||
                    Regex.IsMatch(s, @"^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)", RegexOptions.IgnoreCase)))
                    return "사용할 수 없는 파일 경로가 있습니다.";
                if (name.EndsWith('/')) continue;
                if (!files.Add(name) || entry.Length == 0) return "중복 또는 빈 파일이 있습니다.";
                if (kind == "app" && name != "MapoKiosk.exe") return "앱 ZIP에 MapoKiosk.exe만 넣어 주세요.";
                if (kind == "web" && name != "kiosk.html" && !Regex.IsMatch(name, @"^(assets|kit|config)/[^/]+\.(js|css|jpg|png|webp|woff2|txt)$"))
                    return $"화면에 사용할 수 없는 파일입니다. {name}";
                if (name.EndsWith("mock-adapter.js", StringComparison.OrdinalIgnoreCase)) return "구버전 시연 패키지는 배포할 수 없습니다.";
                if (name == "MapoKiosk.exe")
                {
                    using var stream = entry.Open();
                    if (stream.ReadByte() != 'M' || stream.ReadByte() != 'Z') return "Windows 앱 파일을 확인하세요.";
                }
            }
            string[] required = kind == "web" ? WebFiles : ["MapoKiosk.exe"];
            var missing = required.FirstOrDefault(name => !files.Contains(name));
            if (missing != null) return $"필수 파일이 없습니다. {missing}";
            // 길찾기 추가 전의 화면 패키지는 복구용으로 허용한다.
            if (kind == "web")
            {
                var page = zip.Entries.First(e => e.FullName == "kiosk.html");
                if (page.Length > 2 * 1024 * 1024) return "시작 페이지가 너무 큽니다.";
                using var reader = new StreamReader(page.Open());
                var html = reader.ReadToEnd();
                foreach (var script in new[] { "config/walking.js", "config/guide-data.js", "config/room-info.js" })
                    if (!files.Contains(script) && html.Contains(script, StringComparison.OrdinalIgnoreCase))
                        return "필수 파일이 없습니다. " + script;
            }
            return null;
        }
        catch (InvalidDataException) { return "올바른 ZIP 파일을 선택해 주세요."; }
    }
}
