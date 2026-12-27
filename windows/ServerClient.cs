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
public sealed partial class ServerClient : IDisposable
{
    readonly ConfigStore cfg;
    readonly RefundStore refunds;
    readonly GuestbookStore guestbook;
    readonly Func<Devices> devices;
    readonly System.Threading.Timer timer;
    readonly DateTime started = DateTime.Now;
    int running;
    string? lastError;

    public static string AdsDir => Path.Combine(KioskSettings.DataDir, "ads");
    public static string WebDir => Path.Combine(KioskSettings.DataDir, "web");
    public static string AppVersion => Application.ProductVersion.Split('+')[0];

    public volatile string Screen = "boot";
    public DateTime? LastSync { get; private set; }
    public string Status { get; private set; } = "연결 안 함";
    public string MediaHost { get; }
    internal RoomPhotoCache RoomPhotos { get; }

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
        RoomPhotos = new(AdsDir, mediaHost);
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
                var folderId = (string?)j?["folder"] ?? "";
                if (!Guid.TryParseExact(folderId,"N",out _)) return ("bundled",null);
                var folder = Path.Combine(WebDir, folderId);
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

    internal Task SendCancellationAsync(string receipt) =>
        Payments?.SyncAsync(Send, cfg.Current.Kiosk.Id, receipt) ?? throw new KioskException("결제 내역을 동기화할 수 없습니다.");

    /* ---- HTTP --------------------------------------------------------- */
    Task<HttpResponseMessage> Send(HttpMethod m, string path, object? body)
    {
        var c = cfg.Current;
        if(!Trusted(c.Server.Url)) throw new KioskException("관리 서버 HTTPS 주소를 확인하세요.");
        var req = new HttpRequestMessage(m, c.Server.Url.TrimEnd('/') + path);
        req.Headers.Add("X-Device-Key", c.Server.DeviceKey ?? "");
        if (body != null) req.Content = JsonContent.Create(body);
        return Http.Client.SendAsync(req);
    }

    /// <summary>관리자 화면의 '서버 연결 확인' — 저장 전 값으로 시험</summary>
    public static async Task<TestResult> TestAsync(KioskConfig c)
    {
        if(!Trusted(c.Server.Url)) return new TestResult(false, "관리 서버 HTTPS 주소를 확인하세요.");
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
            var local = devices();
            if (c.Printer.Enabled && c.Printer.PaperCheck)
            {
                await local.Printer.CheckPaperAsync(CancellationToken.None);
                if (!ReferenceEquals(c, cfg.Current)) return;
            }
            if (string.IsNullOrWhiteSpace(c.Server.Url)) { Status = "연결 안 함 (서버 주소 없음)"; return; }

            if(!Trusted(c.Server.Url)) throw new KioskException("관리 서버 HTTPS 주소를 확인하세요.");
            if (Screen == "home" && local.Payment is NiceVcat vcat)
            {
                await vcat.TestAsync(CancellationToken.None);
                if (!ReferenceEquals(c, cfg.Current)) return;
            }
            var body = new
            {
                kioskId = c.Kiosk.Id, name = c.Kiosk.Name, location = c.Kiosk.Location,
                appVersion = AppVersion, webVersion = CurrentWeb().Version,
                screen = Screen, updateStatus = report, uptimeSec = (int)(DateTime.Now - started).TotalSeconds,
                devices = local.Status(c),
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

            if (Screen == "home" && j["settings"] is JsonObject s)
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
            if (adsVersion != null && adsVersion != CachedAdsVersion())
                try { await SyncAdsAsync(); } catch (Exception ex) { Log.Error("광고 동기화 실패",ex); }
            foreach (var u in (j["updates"] as JsonArray ?? []).OfType<JsonObject>()) await ApplyUpdateAsync(u);

            await refunds.SyncAsync(Send, c.Kiosk.Id);
            await guestbook.SyncAsync(Send);
            if (Payments != null) await Payments.SyncAsync(Send, c.Kiosk.Id);

            if (Screen == "home" && (string?)j["roomPhotoVersion"] is { } v && v != RoomPhotos.Version)
                try { await SyncRoomPhotosAsync(); }
                catch (Exception ex) { Log.Warn("[시설 안내] 사진 동기화 실패 " + ex.GetType().Name); }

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

    internal async Task<JsonNode> ReadGuideAsync()
    {
        using var response = await Send(HttpMethod.Get, "/api/kiosk/room-guide", null);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonObject>() ?? throw new KioskException("공간 운영 정보를 받지 못했습니다.");
    }

    async Task SyncRoomPhotosAsync()
    {
        const string url = "/api/kiosk/room-photos";
        using var list = await Send(HttpMethod.Get, url, null);
        list.EnsureSuccessStatusCode();
        var next = await list.Content.ReadFromJsonAsync<RoomPhotoManifest>() ?? throw new InvalidDataException();
        await RoomPhotos.UpdateAsync(next, async (id, hash) =>
        {
            using var response = await Send(HttpMethod.Get, $"{url}/{id}/{hash}", null);
            response.EnsureSuccessStatusCode();
            return await response.Content.ReadAsByteArrayAsync();
        });
        Push?.Invoke("roomPhotos.changed", RoomPhotos.Sources());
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
    string Abs(string url)
    {
        var origin = new Uri(cfg.Current.Server.Url);
        var file = new Uri(origin,url);
        if(!Trusted(origin.ToString()) || file.GetLeftPart(UriPartial.Authority)!=origin.GetLeftPart(UriPartial.Authority))
            throw new KioskException("관리 서버 외부 파일은 받을 수 없습니다.");
        return file.ToString();
    }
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
    public async Task DownloadToFileAsync(string url, string dest, string? sha256, CancellationToken ct, long maxBytes = long.MaxValue)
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
            while ((n = await src.ReadAsync(buf, ct)) > 0) { if (file.Length+n>maxBytes) throw new InvalidDataException("파일 용량 초과"); await file.WriteAsync(buf.AsMemory(0, n), ct); hash.AppendData(buf, 0, n); }
            got = Convert.ToHexString(hash.GetHashAndReset());
        }
        if (!string.IsNullOrEmpty(sha256) && !got.Equals(sha256, StringComparison.OrdinalIgnoreCase)) { File.Delete(part); throw new KioskException("내려받은 파일이 서버의 파일과 달라요 (sha256). 다시 받아 주세요."); }
        File.Move(part, dest, overwrite: true);
    }
    /// <summary>서버에서 받은 화면을 쓰지 않고 앱에 들어 있던 화면으로</summary>
    public void UseBundledWeb(string bundledRoot)
    {
        var cur = Path.Combine(WebDir, "current.json");
        if (File.Exists(cur)) File.Delete(cur);
        Log.Info("[엔지니어] 기본 화면으로 되돌림");
        WebUpdated?.Invoke(bundledRoot);
    }

    public void Dispose() => timer.Dispose();
}
