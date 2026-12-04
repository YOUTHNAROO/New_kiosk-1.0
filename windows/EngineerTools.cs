using System.Diagnostics;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace MapoKiosk;

/* --------------------------------------------------------------------------
   엔지니어 설정 도우미 — PC·네트워크 정보, 로그 읽기, 엔지니어 파일, 전원.
   화면(kiosk-engineer.js)이 'engineer.*' 명령으로 부르고, KioskBridge 가 엔지니어 인증을 확인한 뒤에만 실행합니다.
   -------------------------------------------------------------------------- */
public static class EngineerTools
{
    public static string FilesDir => Path.Combine(KioskSettings.DataDir, "engineer-files");
    public static string ExportsDir => Path.Combine(FilesDir, "exports");
    static readonly DateTime Started = Process.GetCurrentProcess().StartTime;

    static string Dur(TimeSpan t) => t.TotalDays >= 1 ? $"{(int)t.TotalDays}일 {t.Hours}시간" : t.TotalHours >= 1 ? $"{(int)t.TotalHours}시간 {t.Minutes}분" : $"{t.Minutes}분";
    static string Size(long n) => n >= 1L << 30 ? $"{n / (double)(1L << 30):0.0}GB" : n >= 1 << 20 ? $"{n / (double)(1 << 20):0.0}MB" : $"{n / 1024}KB";

    public static object Info(string? webviewVersion)
    {
        var net = new List<object>();
        try
        {
            foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (ni.OperationalStatus != OperationalStatus.Up || ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                var ip = ni.GetIPProperties().UnicastAddresses.FirstOrDefault(u => u.Address.AddressFamily == AddressFamily.InterNetwork)?.Address.ToString();
                if (ip == null) continue;
                var mac = string.Join("-", ni.GetPhysicalAddress().GetAddressBytes().Select(b => b.ToString("X2")));
                net.Add(new { name = ni.Name, ip, mac });
            }
        }
        catch (Exception ex) { Log.Warn($"네트워크 정보를 읽지 못함: {ex.Message}"); }
        string disk = "-";
        try { var d = new DriveInfo(Path.GetPathRoot(KioskSettings.DataDir)!); disk = $"{Size(d.AvailableFreeSpace)} / {Size(d.TotalSize)} ({d.Name})"; } catch { }
        var scr = Screen.PrimaryScreen;
        var p = Process.GetCurrentProcess();
        return new
        {
            app = ServerClient.AppVersion,
            web = ServerClient.CurrentWeb().Version,
            machine = Environment.MachineName,
            os = $"{RuntimeInformation.OSDescription} ({RuntimeInformation.OSArchitecture})",
            dotnet = RuntimeInformation.FrameworkDescription,
            webview = webviewVersion ?? "-",
            uptime = Dur(TimeSpan.FromMilliseconds(Environment.TickCount64)),
            started = $"{Started:M.d HH:mm} ({Dur(DateTime.Now - Started)} 전)",
            network = net,
            screen = scr == null ? "-" : $"{scr.Bounds.Width} × {scr.Bounds.Height}, 화면 {Screen.AllScreens.Length}개",
            memory = $"앱 {Size(p.WorkingSet64)}",
            disk,
            dataDir = KioskSettings.DataDir,
            logDir = Log.Folder,
            baseDir = KioskSettings.BaseDir,
        };
    }

    /* ---- 로그 ---- */
    public static object LogFiles()
    {
        if (!Directory.Exists(Log.Folder)) return Array.Empty<object>();
        return new DirectoryInfo(Log.Folder).GetFiles("*.log").OrderByDescending(f => f.LastWriteTime)
            .Select(f => new { name = f.Name, size = f.Length, modified = f.LastWriteTime.ToString("M.d HH:mm") }).ToList();
    }

    public static string Tail(string? file, int lines)
    {
        var name = Path.GetFileName(file ?? "");
        if (!Regex.IsMatch(name, @"^[\w.-]+\.log$")) throw new KioskException("로그 파일 이름이 올바르지 않아요.");
        var path = Path.Combine(Log.Folder, name);
        if (!File.Exists(path)) throw new KioskException("로그 파일이 없어요.");
        using var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        const int max = 512 * 1024; // 끝에서 512KB만 읽음
        if (fs.Length > max) fs.Seek(-max, SeekOrigin.End);
        using var r = new StreamReader(fs, Encoding.UTF8);
        var all = r.ReadToEnd().Split('\n');
        return string.Join('\n', all.Skip(Math.Max(0, all.Length - Math.Clamp(lines, 10, 2000)))).TrimEnd();
    }

    /* ---- 엔지니어 파일 ---- */
    public static string SafeFile(string? name)
    {
        var n = Path.GetFileName(name ?? "");
        n = Regex.Replace(n, @"[^\w.\-() 가-힣]", "_").Trim();
        if (string.IsNullOrEmpty(n) || n is "." or "..") throw new KioskException("파일 이름이 올바르지 않아요.");
        return Path.Combine(FilesDir, n);
    }

    public static JsonObject LocalStatus(string? fileName, string? sha)
    {
        var path = SafeFile(fileName);
        if (!File.Exists(path)) return new JsonObject { ["exists"] = false, ["file"] = Path.GetFileName(path) };
        var ok = true;
        if (!string.IsNullOrEmpty(sha))
        {
            using var fs = File.OpenRead(path);
            ok = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(fs)).Equals(sha, StringComparison.OrdinalIgnoreCase);
        }
        return new JsonObject { ["exists"] = true, ["ok"] = ok, ["file"] = Path.GetFileName(path), ["size"] = new FileInfo(path).Length };
    }

    public static void OpenFile(string? name)
    {
        var path = SafeFile(name);
        if (!File.Exists(path)) throw new KioskException("파일이 없어요. 먼저 내려받아 주세요.");
        Log.Info($"[엔지니어] 파일 열기: {Path.GetFileName(path)}");
        Process.Start(new ProcessStartInfo(path) { UseShellExecute = true, WorkingDirectory = FilesDir });
    }

    public static void DeleteFile(string? name)
    {
        var path = SafeFile(name);
        if (File.Exists(path)) File.Delete(path);
        Log.Info($"[엔지니어] 파일 지움: {Path.GetFileName(path)}");
    }

    public static void OpenFolder(string? which)
    {
        var dir = which switch { "logs" => Log.Folder, "data" => KioskSettings.DataDir, "app" => KioskSettings.BaseDir, _ => FilesDir };
        Directory.CreateDirectory(dir);
        Process.Start(new ProcessStartInfo("explorer.exe", $"\"{dir}\"") { UseShellExecute = true });
    }

    public static string ExportSettings(KioskConfig masked)
    {
        Directory.CreateDirectory(ExportsDir);
        var path = Path.Combine(ExportsDir, $"settings-{Regex.Replace(masked.Kiosk.Id, "[^A-Za-z0-9-]", "")}-{DateTime.Now:yyyyMMdd-HHmmss}.json");
        File.WriteAllText(path, System.Text.Json.JsonSerializer.Serialize(masked, KioskConfig.Json));
        Log.Info($"[엔지니어] 설정 내보냄: {path}");
        return path;
    }

    /* ---- PC 전원 ---- */
    public static void PcPower(bool restart)
    {
        Log.Info($"[엔지니어] PC {(restart ? "다시 시작" : "끄기")} (10초 뒤)");
        Process.Start(new ProcessStartInfo("shutdown.exe", $"{(restart ? "/r" : "/s")} /t 10 /c \"키오스크 엔지니어 설정에서 요청\"") { UseShellExecute = false, CreateNoWindow = true });
    }
}
