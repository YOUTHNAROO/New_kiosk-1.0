using System.Diagnostics;
using System.IO.Compression;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace MapoKiosk;

/// <summary>
/// 관리 서버와 30초마다 주고받기 (CONTRACT.md 3장).
/// 상태 보고 → 설정·명령·광고·업데이트 받기 → 환불 신청 동기화.
/// </summary>
public sealed class ServerClient : IDisposable
{
    readonly ConfigStore cfg;
    readonly RefundStore refunds;
    readonly GuestbookStore guestbook;
    readonly Func<Devices> devices;
    readonly System.Threading.Timer timer;
    readonly DateTime started = DateTime.Now;
    readonly HashSet<string> failedUpdates = [];
    int running;
    string? lastError;

    public static string AdsDir => Path.Combine(KioskSettings.DataDir, "ads");
    public static string WebDir => Path.Combine(KioskSettings.DataDir, "web");
    public static string AppVersion => Application.ProductVersion.Split('+')[0];

    public string Screen { get; set; } = "home";
    public DateTime? LastSync { get; private set; }
    public string Status { get; private set; } = "연결 안 함";
    public string MediaHost { get; }

    /// <summary>화면(JS)으로 보낼 알림: ads.changed</summary>
    public event Action<string, object?>? Push;
    /// <summary>reload · restart · exit-for-update</summary>
    public event Action<string>? Command;
    /// <summary>새 화면 버전 폴더가 준비됨</summary>
    public event Action<string>? WebUpdated;

    public ServerClient(ConfigStore cfg, RefundStore refunds, GuestbookStore guestbook, Func<Devices> devices, string mediaHost)
    {
        this.cfg = cfg; this.refunds = refunds; this.guestbook = guestbook; this.devices = devices; MediaHost = mediaHost;
        Directory.CreateDirectory(AdsDir);
        timer = new System.Threading.Timer(_ => _ = TickAsync(), null, TimeSpan.FromSeconds(3), TimeSpan.FromSeconds(30));
    }

    /// <summary>설정이 바뀌었을 때 등 곧바로 한 번 더</summary>
    /// <summary>결제 기록 (관리 웹 '결제 현황'으로 보냄) — MainForm 이 넣어 줌</summary>
    public PaymentStore? Payments { get; set; }
    public void Kick() => timer.Change(TimeSpan.FromSeconds(1), TimeSpan.FromSeconds(30));

    /* ---- 화면 버전 ---------------------------------------------------- */
    public static (string Version, string? Folder) CurrentWeb()
    {
        try
        {
            var f = Path.Combine(WebDir, "current.json");
            if (File.Exists(f))
            {
                var j = JsonNode.Parse(File.ReadAllText(f));
                var folder = Path.Combine(WebDir, (string?)j?["folder"] ?? "");
                if (File.Exists(Path.Combine(folder, "kiosk.html"))) return ((string?)j?["version"] ?? "bundled", folder);
            }
        }
        catch (Exception ex) { Log.Error("current.json 읽기 실패", ex); }
        return ("bundled", null);
    }

    /* ---- 광고 캐시 ---------------------------------------------------- */
    public JsonArray CachedAds()
    {
        try
        {
            var f = Path.Combine(AdsDir, "ads.json");
            if (File.Exists(f)) return (JsonNode.Parse(File.ReadAllText(f))?["ads"] as JsonArray) ?? [];
        }
        catch (Exception ex) { Log.Error("ads.json 읽기 실패", ex); }
        return [];
    }
    string? CachedAdsVersion()
    {
        try { var f = Path.Combine(AdsDir, "ads.json"); return File.Exists(f) ? (string?)JsonNode.Parse(File.ReadAllText(f))?["version"] : null; }
        catch { return null; }
    }

    /* ---- HTTP --------------------------------------------------------- */
    Task<HttpResponseMessage> Send(HttpMethod m, string path, object? body)
    {
        var c = cfg.Current;
        var req = new HttpRequestMessage(m, c.Server.Url.TrimEnd('/') + path);
        req.Headers.Add("X-Device-Key", c.Server.DeviceKey ?? "");
        if (body != null) req.Content = JsonContent.Create(body);
        return Http.Client.SendAsync(req);
    }

    /// <summary>관리자 화면의 '서버 연결 확인' — 저장 전 값으로 시험</summary>
    public static async Task<TestResult> TestAsync(KioskConfig c)
    {
        if (string.IsNullOrWhiteSpace(c.Server.Url)) return new TestResult(false, "관리 서버 주소가 비어 있어요.");
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, c.Server.Url.TrimEnd('/') + "/api/kiosk/ads?kioskId=" + Uri.EscapeDataString(c.Kiosk.Id));
            req.Headers.Add("X-Device-Key", c.Server.DeviceKey ?? "");
            using var res = await Http.Client.SendAsync(req);
            if (res.StatusCode == System.Net.HttpStatusCode.Unauthorized) return new TestResult(false, "서버에 닿았지만 기기 인증 키가 맞지 않아요.");
            if (!res.IsSuccessStatusCode) return new TestResult(false, $"서버가 오류로 응답했어요 (HTTP {(int)res.StatusCode}).");
            var j = await res.Content.ReadFromJsonAsync<JsonObject>();
            return new TestResult(true, $"관리 서버에 연결됐어요. 이 키오스크 광고 {(j?["ads"] as JsonArray)?.Count ?? 0}개.");
        }
        catch (Exception ex) { return new TestResult(false, $"서버에 연결하지 못했어요: {Http.Short(ex)}"); }
    }

    /* ---- 30초마다 ----------------------------------------------------- */
    async Task TickAsync()
    {
        if (Interlocked.Exchange(ref running, 1) == 1) return;
        try
        {
            var c = cfg.Current;
            if (string.IsNullOrWhiteSpace(c.Server.Url)) { Status = "연결 안 함 (서버 주소 없음)"; return; }

            var body = new
            {
                kioskId = c.Kiosk.Id, name = c.Kiosk.Name, location = c.Kiosk.Location,
                appVersion = AppVersion, webVersion = CurrentWeb().Version,
                screen = Screen, uptimeSec = (int)(DateTime.Now - started).TotalSeconds,
                devices = devices().Status(c),
                settings = c.Masked(),
            };
            using var req = new HttpRequestMessage(HttpMethod.Post, c.Server.Url.TrimEnd('/') + "/api/kiosk/heartbeat")
            {
                Content = JsonContent.Create(body, options: KioskConfig.Json),
            };
            req.Headers.Add("X-Device-Key", c.Server.DeviceKey ?? "");
            using var res = await Http.Client.SendAsync(req);
            if (res.StatusCode == System.Net.HttpStatusCode.Unauthorized) throw new KioskException("기기 인증 키가 맞지 않아요");
            res.EnsureSuccessStatusCode();
            var j = await res.Content.ReadFromJsonAsync<JsonObject>() ?? [];

            if (j["settings"] is JsonObject s)
            {
                var incoming = s.Deserialize<KioskConfig>(KioskConfig.Json);
                if (incoming != null) cfg.ApplyFromServer(incoming);
            }
            foreach (var cmd in (j["commands"] as JsonArray ?? []).OfType<JsonObject>())
            {
                var type = (string?)cmd["type"] ?? "";
                Log.Info($"[관리 웹 명령] {type}");
                if (type == "syncAds") await SyncAdsAsync();
                else if (type == "uploadLogs") await UploadLogsAsync();
                else Command?.Invoke(type);
            }
            var adsVersion = (string?)j["adsVersion"];
            if (adsVersion != null && adsVersion != CachedAdsVersion()) await SyncAdsAsync();
            foreach (var u in (j["updates"] as JsonArray ?? []).OfType<JsonObject>()) await ApplyUpdateAsync(u);

            await refunds.SyncAsync(Send, c.Kiosk.Id);
            await guestbook.SyncAsync(Send);
            if (Payments != null) await Payments.SyncAsync(Send, c.Kiosk.Id);

            LastSync = DateTime.Now;
            Status = $"연결됨 ({c.Server.Url})";
            if (lastError != null) { Log.Info("관리 서버 연결 회복"); lastError = null; }
        }
        catch (Exception ex)
        {
            var msg = ex is KioskException ? ex.Message : Http.Short(ex);
            Status = $"연결 안 됨: {msg}";
            if (msg != lastError) { Log.Warn($"관리 서버 연결 실패: {msg}"); lastError = msg; } // 같은 오류는 한 번만 기록
        }
        finally { running = 0; }
    }

    /* ---- 광고 받기: 파일을 이 PC에 내려받아 두고 화면은 로컬 파일로 보여 줌 ---- */
    async Task SyncAdsAsync()
    {
        var c = cfg.Current;
        using var res = await Send(HttpMethod.Get, "/api/kiosk/ads?kioskId=" + Uri.EscapeDataString(c.Kiosk.Id), null);
        res.EnsureSuccessStatusCode();
        var j = await res.Content.ReadFromJsonAsync<JsonObject>() ?? [];
        var list = new JsonArray();
        var keep = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "ads.json" };
        foreach (var ad in (j["ads"] as JsonArray ?? []).OfType<JsonObject>())
        {
            var url = (string?)ad["url"];
            if (string.IsNullOrEmpty(url)) continue;
            var abs = new Uri(new Uri(c.Server.Url.TrimEnd('/') + "/"), url);
            var id = Regex.Replace((string?)ad["id"] ?? "ad", "[^A-Za-z0-9-]", "");
            var hash = Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(abs.ToString())))[..8].ToLowerInvariant();
            var file = $"{id}-{hash}{Path.GetExtension(abs.AbsolutePath)}";
            var path = Path.Combine(AdsDir, file);
            keep.Add(file);
            if (!File.Exists(path))
            {
                var bytes = await Http.Client.GetByteArrayAsync(abs);
                await File.WriteAllBytesAsync(path + ".tmp", bytes);
                File.Move(path + ".tmp", path, overwrite: true);
            }
            list.Add(new JsonObject
            {
                ["type"] = (string?)ad["type"] ?? "image",
                ["src"] = $"https://{MediaHost}/{file}",
                ["alt"] = (string?)ad["alt"] ?? "",
                ["action"] = (string?)ad["action"],
                ["duration"] = (int?)ad["duration"] ?? 8,
            });
        }
        foreach (var f in Directory.GetFiles(AdsDir)) if (!keep.Contains(Path.GetFileName(f))) try { File.Delete(f); } catch { }
        var cache = new JsonObject { ["version"] = (string?)j["version"] ?? "", ["ads"] = list };
        await File.WriteAllTextAsync(Path.Combine(AdsDir, "ads.json"), cache.ToJsonString());
        Log.Info($"[광고] {list.Count}개 받음 (버전 {(string?)j["version"]})");
        Push?.Invoke("ads.changed", list);
    }

    /* ---- 엔지니어 포털 '키오스크 로그': 서버가 uploadLogs 명령을 주면 최근 로그를 올림 ---- */
    async Task UploadLogsAsync()
    {
        try
        {
            var files = new DirectoryInfo(Log.Folder).GetFiles("*.log").OrderByDescending(f => f.LastWriteTime).Take(3)
                .Select(f => new { name = f.Name, size = f.Length, modified = f.LastWriteTime.ToString("o"), text = EngineerTools.Tail(f.Name, 2000) }).ToList();
            using var res = await Send(HttpMethod.Post, "/api/kiosk/logs", new { kioskId = cfg.Current.Kiosk.Id, files });
            res.EnsureSuccessStatusCode();
            Log.Info($"[엔지니어 포털] 로그 {files.Count}개 올림");
        }
        catch (Exception ex) { Log.Warn($"[엔지니어 포털] 로그를 올리지 못함: {Http.Short(ex)}"); }
    }

    /* ---- 엔지니어 설정 ------------------------------------------------- */
    string Abs(string url) => url.StartsWith("http", StringComparison.OrdinalIgnoreCase) ? url : cfg.Current.Server.Url.TrimEnd('/') + url;
    void NeedServer() { if (string.IsNullOrWhiteSpace(cfg.Current.Server.Url)) throw new KioskException("관리 서버 주소가 비어 있어요. 엔지니어 설정 > 관리 서버에서 먼저 적어 주세요."); }
    static void Check(HttpResponseMessage res)
    {
        if (res.StatusCode == System.Net.HttpStatusCode.Unauthorized) throw new KioskException("관리 서버의 기기 인증 키가 맞지 않아요.");
        if (res.StatusCode == System.Net.HttpStatusCode.NotFound) throw new KioskException("관리 서버에 없어요. 서버가 이 기능을 지원하는 버전인지 확인해 주세요.");
        res.EnsureSuccessStatusCode();
    }
    public async Task<JsonNode?> GetJsonAsync(string path)
    {
        NeedServer();
        try { using var res = await Send(HttpMethod.Get, path, null); Check(res); return await res.Content.ReadFromJsonAsync<JsonNode>(); }
        catch (KioskException) { throw; }
        catch (Exception ex) { throw new KioskException($"관리 서버에 연결하지 못했어요: {Http.Short(ex)}"); }
    }
    /// <summary>파일을 dest 로 내려받고 sha256 확인 (받는 동안은 .part)</summary>
    public async Task DownloadToFileAsync(string url, string dest, string? sha256, CancellationToken ct)
    {
        NeedServer();
        using var req = new HttpRequestMessage(HttpMethod.Get, Abs(url));
        req.Headers.Add("X-Device-Key", cfg.Current.Server.DeviceKey ?? "");
        using var res = await Http.Big.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
        Check(res);
        Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
        var part = dest + ".part";
        string got;
        await using (var src = await res.Content.ReadAsStreamAsync(ct))
        await using (var file = File.Create(part))
        using (var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256))
        {
            var buf = new byte[81920];
            int n;
            while ((n = await src.ReadAsync(buf, ct)) > 0) { await file.WriteAsync(buf.AsMemory(0, n), ct); hash.AppendData(buf, 0, n); }
            got = Convert.ToHexString(hash.GetHashAndReset());
        }
        if (!string.IsNullOrEmpty(sha256) && !got.Equals(sha256, StringComparison.OrdinalIgnoreCase)) { File.Delete(part); throw new KioskException("내려받은 파일이 서버의 파일과 달라요 (sha256). 다시 받아 주세요."); }
        File.Move(part, dest, overwrite: true);
    }
    async Task<byte[]> GetBytesAsync(string url)
    {
        using var cts = new CancellationTokenSource(TimeSpan.FromMinutes(15));
        using var req = new HttpRequestMessage(HttpMethod.Get, Abs(url));
        req.Headers.Add("X-Device-Key", cfg.Current.Server.DeviceKey ?? "");
        using var res = await Http.Big.SendAsync(req, cts.Token);
        Check(res);
        return await res.Content.ReadAsByteArrayAsync(cts.Token);
    }
    /// <summary>엔지니어가 고른 배포 버전 설치 (같은 버전 다시 설치·예전 버전으로 되돌리기 포함)</summary>
    public async Task<string> InstallReleaseAsync(JsonObject u)
    {
        failedUpdates.Remove((string?)u["id"] ?? "");
        return await ApplyUpdateAsync(u, force: true);
    }
    /// <summary>서버에서 받은 화면을 쓰지 않고 앱에 들어 있던 화면으로</summary>
    public void UseBundledWeb(string bundledRoot)
    {
        var cur = Path.Combine(WebDir, "current.json");
        if (File.Exists(cur)) File.Delete(cur);
        Log.Info("[엔지니어] 기본 화면으로 되돌림");
        WebUpdated?.Invoke(bundledRoot);
    }

    /* ---- 업데이트 ----------------------------------------------------- */
    async Task<string> ApplyUpdateAsync(JsonObject u, bool force = false)
    {
        var id = (string?)u["id"] ?? "";
        var kind = (string?)u["kind"] ?? "";
        var version = (string?)u["version"] ?? "";
        if (!force)
        {
            if (failedUpdates.Contains(id)) return "";
            if (kind == "web" && version == CurrentWeb().Version) return "";
            if (kind == "app" && version == AppVersion) return "";
        }
        try
        {
            Log.Info($"[업데이트] {kind} {version} 내려받는 중{(force ? " (엔지니어 설치)" : "")}");
            var bytes = await GetBytesAsync((string?)u["url"] ?? $"/api/kiosk/releases/{id}/download");
            var sha = (string?)u["sha256"];
            if (!string.IsNullOrEmpty(sha) && !Convert.ToHexString(SHA256.HashData(bytes)).Equals(sha, StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("파일 해시가 맞지 않아요");

            var safe = Regex.Replace(version, "[^A-Za-z0-9._-]", "_");
            if (kind == "web")
            {
                var folder = Path.Combine(WebDir, safe);
                if (Directory.Exists(folder)) Directory.Delete(folder, true);
                using (var zip = new ZipArchive(new MemoryStream(bytes))) zip.ExtractToDirectory(folder);
                if (!File.Exists(Path.Combine(folder, "kiosk.html"))) throw new InvalidDataException("zip에 kiosk.html이 없어요");
                File.WriteAllText(Path.Combine(WebDir, "current.json"), new JsonObject { ["version"] = version, ["folder"] = safe }.ToJsonString());
                Log.Info($"[업데이트] 화면 {version} 준비됨");
                WebUpdated?.Invoke(folder);
                return $"화면 {version}을(를) 받았어요. 엔지니어 설정을 닫고 처음 화면으로 돌아가면 적용돼요.";
            }
            else if (kind == "app")
            {
                var folder = Path.Combine(KioskSettings.DataDir, "update", safe);
                if (Directory.Exists(folder)) Directory.Delete(folder, true);
                using (var zip = new ZipArchive(new MemoryStream(bytes))) zip.ExtractToDirectory(folder);
                if (!File.Exists(Path.Combine(folder, "MapoKiosk.exe"))) throw new InvalidDataException("zip에 MapoKiosk.exe가 없어요");
                StartUpdater(folder, version);
                if (force) _ = Task.Delay(1500).ContinueWith(_ => Command?.Invoke("exit-for-update")); // 화면에 답을 먼저 보냄
                else Command?.Invoke("exit-for-update");
                return $"앱 {version}을(를) 받았어요. 곧 앱이 꺼졌다가 새 버전으로 다시 켜져요.";
            }
            throw new InvalidDataException($"알 수 없는 종류예요: {kind}");
        }
        catch (Exception ex)
        {
            failedUpdates.Add(id); // 같은 업데이트를 30초마다 다시 시도하지 않음 (앱을 다시 켜면 재시도)
            Log.Error($"[업데이트] {kind} {version} 실패", ex);
            if (force) throw new KioskException(ex is KioskException ? ex.Message : $"설치하지 못했어요: {ex.Message}");
            return "";
        }
    }

    /// <summary>앱이 끝나기를 기다렸다가 새 파일을 설치 폴더에 복사하고 다시 실행하는 배치 파일</summary>
    static void StartUpdater(string src, string version)
    {
        var install = AppContext.BaseDirectory.TrimEnd('\\');
        var exe = Environment.ProcessPath!;
        var args = string.Join(" ", Environment.GetCommandLineArgs().Skip(1).Where(a => a != "--restarted").Select(a => $"\"{a}\""));
        var log = Path.Combine(Log.Folder, "update.log");
        var bat = Path.Combine(KioskSettings.DataDir, "update", "apply-update.cmd");
        File.WriteAllText(bat,
            "@echo off\r\nchcp 65001 >nul\r\n" +
            $":wait\r\ntasklist /FI \"PID eq {Environment.ProcessId}\" | find \"{Environment.ProcessId}\" >nul && (timeout /t 1 /nobreak >nul & goto wait)\r\n" +
            $"echo %date% %time% 앱 업데이트 {version} >> \"{log}\"\r\n" +
            $"robocopy \"{src}\" \"{install}\" /E /XF appsettings.json /R:3 /W:2 >> \"{log}\"\r\n" +
            $"start \"\" \"{exe}\" {args}\r\n", new System.Text.UTF8Encoding(false));
        Process.Start(new ProcessStartInfo("cmd.exe", $"/c \"{bat}\"") { CreateNoWindow = true, UseShellExecute = false, WindowStyle = ProcessWindowStyle.Hidden });
        Log.Info($"[업데이트] 앱 {version} 설치를 위해 종료합니다");
    }

    public void Dispose() => timer.Dispose();
}
