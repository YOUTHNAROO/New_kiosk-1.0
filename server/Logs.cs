using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace MapoKiosk.Server;

// ==========================================================================
//  서버 로그 파일 (data\logs\yyyy-MM-dd.log, 30일 보관)
//  중요한 일만 남김: 시작, 로그인 실패(비밀번호 없이 IP만), 시트 전송 오류, 배포, 키오스크 연결 끊김·기기 오류 등.
//  이 서버 코드(MapoKiosk.*)는 정보 이상, 그 밖(ASP.NET 등)은 경고 이상만.
// ==========================================================================
public sealed partial class FileLoggerProvider : ILoggerProvider
{
    public const int RetentionDays = 30;
    readonly string dir;
    readonly object gate = new();
    DateOnly lastCleanup;

    public FileLoggerProvider(string dir)
    {
        this.dir = dir;
        Directory.CreateDirectory(dir);
        Cleanup(DateTime.Now);
    }

    [GeneratedRegex(@"^\d{4}-\d{2}-\d{2}\.log$")]
    public static partial Regex FileNameRegex();

    public ILogger CreateLogger(string categoryName) => new FileLogger(this, categoryName);
    public void Dispose() { }

    internal void Write(string line)
    {
        var now = DateTime.Now;
        var path = Path.Combine(dir, now.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) + ".log");
        lock (gate)
        {
            try
            {
                using var fs = new FileStream(path, FileMode.Append, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete);
                fs.Write(Encoding.UTF8.GetBytes(line));
            }
            catch { /* 로그를 못 써도 서버는 계속 */ }
            if (DateOnly.FromDateTime(now) != lastCleanup) Cleanup(now);
        }
    }

    void Cleanup(DateTime now)
    {
        lastCleanup = DateOnly.FromDateTime(now);
        try
        {
            var cutoff = DateOnly.FromDateTime(now).AddDays(-RetentionDays);
            foreach (var f in Directory.EnumerateFiles(dir, "*.log"))
            {
                var name = Path.GetFileName(f);
                if (FileNameRegex().IsMatch(name) &&
                    DateOnly.TryParseExact(name[..10], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) && d < cutoff)
                    File.Delete(f);
            }
        }
        catch { /* 다음에 다시 */ }
    }

    sealed class FileLogger(FileLoggerProvider owner, string category) : ILogger
    {
        // 실시간 연결 시작·끝 같은 잦은 정보는 파일에 남기지 않음
        readonly bool ours = category.StartsWith("MapoKiosk", StringComparison.Ordinal) && category != "MapoKiosk.Server.EventHub";
        readonly string shortName = category.Contains('.') ? category[(category.LastIndexOf('.') + 1)..] : category;

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel level) =>
            level != LogLevel.None && level >= (ours || category == "Microsoft.Hosting.Lifetime" ? LogLevel.Information : LogLevel.Warning);

        public void Log<TState>(LogLevel level, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            if (!IsEnabled(level)) return;
            var tag = level switch
            {
                LogLevel.Trace => "TRACE", LogLevel.Debug => "DEBUG", LogLevel.Information => "INFO",
                LogLevel.Warning => "WARN", LogLevel.Error => "ERROR", _ => "CRIT",
            };
            var sb = new StringBuilder()
                .Append(DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture))
                .Append(" [").Append(tag).Append("] ").Append(shortName).Append(": ").Append(formatter(state, exception));
            if (exception is not null) sb.Append(Environment.NewLine).Append("    ").Append(exception.GetType().Name).Append(": ").Append(exception.Message);
            owner.Write(sb.Append(Environment.NewLine).ToString());
        }
    }
}

// ---- 키오스크 로그 (data\kiosk-logs.json + data\kiosk-logs\{키오스크}\{파일}) --------

public sealed class KioskLogsData
{
    public List<KioskLogEntry> Items { get; set; } = [];
}

public sealed class KioskLogEntry
{
    public string KioskId { get; set; } = "";
    public string Name { get; set; } = "";
    /// <summary>키오스크가 알려 준 원래 파일 크기</summary>
    public long Size { get; set; }
    /// <summary>키오스크가 알려 준 파일 수정 시각 (ISO)</summary>
    public string? Modified { get; set; }
    public DateTimeOffset ReceivedAt { get; set; }
    /// <summary>서버에 보관한 크기 (2MB까지)</summary>
    public long StoredBytes { get; set; }
    /// <summary>2MB를 넘어서 앞부분을 잘랐는지</summary>
    public bool Truncated { get; set; }
}

public static partial class LogsApi
{
    public const long MaxStoredBytes = 2 * 1024 * 1024;
    public static readonly TimeSpan KioskLogRetention = TimeSpan.FromDays(7);
    const int TailLines = 2000;

    [GeneratedRegex("[^A-Za-z0-9._-]")]
    private static partial Regex UnsafeChars();

    /// <summary>경로에 쓸 수 있게 (영문·숫자·._- 만, 앞의 점 제거)</summary>
    public static string SafeSegment(string? s, string fallback)
    {
        var v = UnsafeChars().Replace((s ?? "").Trim(), "_").TrimStart('.');
        if (v.Length > 100) v = v[..100];
        return v.Length == 0 || v == "." || v == ".." ? fallback : v;
    }

    static string KioskDir(AppPaths p, string kioskId) => Path.Combine(p.KioskLogs, SafeSegment(kioskId, "kiosk"));

    /// <summary>2MB를 넘으면 끝부분만 (UTF-8 글자 중간과 잘린 첫 줄은 버림)</summary>
    static (byte[] Bytes, bool Truncated) Cap(string text)
    {
        var bytes = Encoding.UTF8.GetBytes(text);
        if (bytes.Length <= MaxStoredBytes) return (bytes, false);
        var start = bytes.Length - (int)MaxStoredBytes;
        while (start < bytes.Length && (bytes[start] & 0xC0) == 0x80) start++; // UTF-8 이어지는 바이트 건너뜀
        var nl = Array.IndexOf(bytes, (byte)'\n', start);
        if (nl >= 0 && nl < bytes.Length - 1) start = nl + 1;
        return (bytes[start..], true);
    }

    /// <summary>7일 지난 키오스크 로그 지우기</summary>
    public static int PurgeKioskLogs(Stores s, AppPaths p, DateTimeOffset now)
    {
        var cutoff = now - KioskLogRetention;
        var old = s.KioskLogs.Read(d => d.Items.Where(e => e.ReceivedAt < cutoff).ToList());
        if (old.Count == 0) return 0;
        s.KioskLogs.Mutate(d => d.Items.RemoveAll(e => e.ReceivedAt < cutoff));
        foreach (var e in old) AtomicFile.TryDelete(Path.Combine(KioskDir(p, e.KioskId), SafeSegment(e.Name, "log.txt")));
        return old.Count;
    }

    /// <summary>파일 끝부분만 읽기 (쓰는 중인 파일도 읽을 수 있게 공유 모드로)</summary>
    static string Tail(string path, int lines, long maxBytes)
    {
        using var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        var len = fs.Length;
        var start = Math.Max(0, len - maxBytes);
        fs.Position = start;
        var buf = new byte[len - start];
        fs.ReadExactly(buf);
        var skip = 0;
        if (start > 0)
        {
            while (skip < buf.Length && (buf[skip] & 0xC0) == 0x80) skip++;
            var nl = Array.IndexOf(buf, (byte)'\n', skip);
            if (nl >= 0) skip = nl + 1;
        }
        var text = Encoding.UTF8.GetString(buf, skip, buf.Length - skip);
        var all = text.Split('\n');
        return all.Length <= lines ? text : string.Join('\n', all[^lines..]);
    }

    // ---- 키오스크 → 서버 (X-Device-Key) ----

    public static void MapKiosk(RouteGroupBuilder g)
    {
        g.MapPost("/logs", async (HttpContext ctx, Stores s, AppPaths paths, ILogger<KioskLogEntry> log) =>
        {
            var body = await Http.ReadObject(ctx.Request);
            if (body is null) return Http.Error(400, "요청 본문이 올바른 JSON이 아니에요.");
            var kioskId = J.Clean(J.Str(body["kioskId"]), 64);
            if (kioskId is null) return Http.Error(400, "kioskId가 필요해요.");
            if (body["files"] is not JsonArray files) return Http.Error(400, "files 목록이 필요해요.");
            if (files.Count > 10) return Http.Error(400, "로그 파일은 한 번에 10개까지 보낼 수 있어요.");
            var now = Clock.Now();
            var dir = KioskDir(paths, kioskId);
            Directory.CreateDirectory(dir);
            var stored = new List<KioskLogEntry>();
            foreach (var f in files.OfType<JsonObject>())
            {
                var name = SafeSegment(J.Str(f["name"]), "log.txt");
                var (bytes, truncated) = Cap(J.Str(f["text"]) ?? "");
                AtomicFile.Write(Path.Combine(dir, name), bytes);
                stored.Add(new KioskLogEntry
                {
                    KioskId = kioskId, Name = name, Size = J.Long(f["size"]) ?? bytes.Length, Modified = J.Clean(J.Str(f["modified"]), 64),
                    ReceivedAt = now, StoredBytes = bytes.Length, Truncated = truncated,
                });
            }
            s.KioskLogs.Mutate(d =>
            {
                foreach (var e in stored)
                {
                    d.Items.RemoveAll(x => string.Equals(x.KioskId, e.KioskId, StringComparison.OrdinalIgnoreCase) && x.Name == e.Name);
                    d.Items.Add(e);
                }
            });
            PurgeKioskLogs(s, paths, now);
            log.LogInformation("키오스크 로그를 받았어요: {Kiosk} 파일 {Count}개", kioskId, stored.Count); // 내용은 남기지 않음
            return Results.Json(new { ok = true, stored = stored.Count });
        });
    }

    // ---- 엔지니어 포털 (엔지니어 쿠키) ----

    public static void MapEngineer(RouteGroupBuilder g)
    {
        g.MapPost("/kiosks/{id}/logs/request", (string id, Stores s, ILogger<KioskLogEntry> log) =>
        {
            var now = Clock.Now();
            var cmd = s.Kiosks.Update(d =>
            {
                var k = KioskLogic.Find(d, id);
                if (k is null) return null;
                var same = k.Commands.Find(c => c.Type == "uploadLogs");
                if (same is not null) return new CommandOut(same.Id, same.Type);
                var c = new KioskCommand { Id = $"c-{d.NextCommandId++}", Type = "uploadLogs", CreatedAt = now };
                k.Commands.Add(c);
                return new CommandOut(c.Id, c.Type);
            });
            if (cmd is null) return Http.Error(404, "키오스크를 찾을 수 없어요.");
            log.LogInformation("엔지니어 포털에서 키오스크 로그를 요청했어요: {Kiosk}", id);
            return Results.Json(new { id = cmd.Id, type = cmd.Type, requestedAt = now });
        });

        g.MapGet("/kiosks/{id}/logs", (string id, Stores s) =>
            Results.Json(s.KioskLogs.Read(d => d.Items
                .Where(e => string.Equals(e.KioskId, id, StringComparison.OrdinalIgnoreCase))
                .OrderByDescending(e => e.ReceivedAt).ThenByDescending(e => e.Name, StringComparer.Ordinal)
                .Select(e => new { name = e.Name, size = e.Size, modified = e.Modified, receivedAt = e.ReceivedAt, storedBytes = e.StoredBytes, truncated = e.Truncated })
                .ToList())));

        g.MapGet("/kiosks/{id}/logs/{name}", (string id, string name, HttpContext ctx, Stores s, AppPaths paths) =>
        {
            var entry = s.KioskLogs.Read(d => d.Items.Find(e => string.Equals(e.KioskId, id, StringComparison.OrdinalIgnoreCase) && e.Name == name));
            var path = Path.Combine(KioskDir(paths, id), SafeSegment(name, "log.txt"));
            if (entry is null || !File.Exists(path)) return Http.Error(404, "받은 로그가 없어요. 먼저 '로그 가져오기'를 눌러 주세요.");
            return TextFile(ctx, path, $"{SafeSegment(id, "kiosk")}-{SafeSegment(name, "log.txt")}", tail: false);
        });

        g.MapGet("/server-logs", (AppPaths paths) =>
            Results.Json(new DirectoryInfo(paths.Logs).EnumerateFiles("*.log")
                .Where(f => FileLoggerProvider.FileNameRegex().IsMatch(f.Name))
                .OrderByDescending(f => f.Name, StringComparer.Ordinal)
                .Select(f => new { name = f.Name, size = f.Length, modified = new DateTimeOffset(f.LastWriteTime) })
                .ToList()));

        g.MapGet("/server-logs/{name}", (string name, HttpContext ctx, AppPaths paths) =>
        {
            if (!FileLoggerProvider.FileNameRegex().IsMatch(name)) return Http.Error(400, "로그 파일 이름이 올바르지 않아요.");
            var path = Path.Combine(paths.Logs, name);
            if (!File.Exists(path)) return Http.Error(404, "그 날짜의 서버 로그가 없어요.");
            return TextFile(ctx, path, $"server-{name}", tail: true);
        });
    }

    /// <summary>text/plain으로 보냄. ?download=1 이면 내려받기. 서버 로그는 끝부분(마지막 2000줄)만.</summary>
    static IResult TextFile(HttpContext ctx, string path, string downloadName, bool tail)
    {
        var text = tail ? Tail(path, TailLines, MaxStoredBytes) : Tail(path, int.MaxValue, MaxStoredBytes);
        ctx.Response.Headers.CacheControl = "no-store";
        if (ctx.Request.Query["download"] == "1")
            return Results.File(Encoding.UTF8.GetBytes(text), "text/plain; charset=utf-8", downloadName);
        return Results.Text(text, "text/plain; charset=utf-8");
    }
}

/// <summary>회원관리 시스템·활동단 회원 DB 연결 확인: GET {API 주소}/health + X-Api-Key, 10초</summary>
public static class ConnectionTest
{
    static readonly HttpClient http = new(new SocketsHttpHandler { AllowAutoRedirect = false, PooledConnectionLifetime = TimeSpan.FromMinutes(5) })
    {
        Timeout = TimeSpan.FromSeconds(10),
    };

    public static void MapAdmin(RouteGroupBuilder g)
    {
        g.MapPost("/kiosks/{id}/test-connection", async (string id, HttpContext ctx, Stores s, ILogger<KioskLogEntry> log) =>
        {
            var body = await Http.ReadObject(ctx.Request);
            var kind = J.Str(body?["kind"]);
            if (kind is not ("member" or "groupDb")) return Http.Error(400, "kind는 member(회원관리 시스템) 또는 groupDb(활동단 회원 DB)여야 해요.");
            var found = s.Kiosks.Read(d => KioskLogic.Find(d, id) is { } k
                ? new[] { J.Str(J.At(k.Settings, kind, "apiUrl")), k.PendingSecrets.GetValueOrDefault($"{kind}.apiKey") }
                : null);
            if (found is null) return Http.Error(404, "키오스크를 찾을 수 없어요.");
            var apiUrl = J.Clean(J.Str(body?["apiUrl"]), 500) ?? J.Clean(found[0], 500);
            if (apiUrl is null) return Http.Error(400, "API 주소를 넣어 주세요.");
            if (!Uri.TryCreate(apiUrl, UriKind.Absolute, out var u) || (u.Scheme != Uri.UriSchemeHttp && u.Scheme != Uri.UriSchemeHttps))
                return Http.Error(400, "API 주소는 http:// 또는 https:// 로 시작해야 해요.");
            // 키: 지금 입력한 값 → 아직 키오스크에 전달하지 않은 새 값. 서버는 전달한 뒤에는 비밀값을 보관하지 않음.
            var typed = J.Clean(J.Str(body?["apiKey"]), 500);
            var key = typed ?? found[1];
            var keySource = typed is not null ? "typed" : found[1] is not null ? "pending" : "none";
            var healthUrl = apiUrl.TrimEnd('/') + "/health";
            var sw = Stopwatch.StartNew();
            int? status = null;
            bool ok;
            string message;
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Get, healthUrl);
                if (key is not null) req.Headers.TryAddWithoutValidation("X-Api-Key", key);
                using var res = await http.SendAsync(req, ctx.RequestAborted);
                status = (int)res.StatusCode;
                ok = status == 200;
                message = status switch
                {
                    200 => "연결됐어요.",
                    401 or 403 when keySource == "none" => "인증 키가 필요해요. 서버는 키오스크에 전달한 뒤에는 키를 보관하지 않아서, 인증 키 칸에 키를 넣고 다시 확인해 주세요.",
                    401 or 403 => "인증 키가 맞지 않아요.",
                    404 => "주소는 열렸지만 /health가 없어요. API 주소를 확인해 주세요.",
                    _ => $"연결은 됐지만 정상이 아니에요 (HTTP {status}).",
                };
            }
            catch (TaskCanceledException) when (!ctx.RequestAborted.IsCancellationRequested)
            {
                ok = false;
                message = "10초 안에 답이 없어요. 주소와 네트워크를 확인해 주세요.";
            }
            catch (HttpRequestException ex)
            {
                ok = false;
                message = $"연결하지 못했어요. 주소와 네트워크를 확인해 주세요. ({ex.Message})";
            }
            log.LogInformation("연결 확인 {Kind} ({Kiosk}): {Result}", kind, id, ok ? "정상" : $"실패 {status?.ToString() ?? "연결 안 됨"}"); // 키는 남기지 않음
            return Results.Json(new { ok, status, ms = sw.ElapsedMilliseconds, url = healthUrl, keySource, message });
        });
    }
}
