using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;

namespace MapoKiosk.Server;

// One read-only subscription per management server. Never put raw booking
// responses or the access key in the catalogue, settings, diagnostics or logs.
public sealed class SpaceSchedule : IDisposable
{
    const string Endpoint = "https://cxgozixnyphebskuhyjk.supabase.co/functions/v1/kiosk-api/v1/schedule?date=";
    readonly SemaphoreSlim gate = new(1, 1);
    readonly IDataProtector protector;
    readonly string path;
    readonly HttpClient client;
    readonly TimeProvider clock;
    string? key;
    string revision = Guid.NewGuid().ToString("N");
    Snapshot? cached;

    public sealed record Snapshot(string Date, string State, int Count, DateTimeOffset CheckedAt,
        Dictionary<string,OpenSchedule.Room> Rooms);

    public SpaceSchedule(AppPaths paths, IDataProtectionProvider protection, HttpMessageHandler? transport = null, TimeProvider? time = null)
    {
        clock = time ?? TimeProvider.System;
        path = Path.Combine(paths.Data, "space-read.key");
        protector = protection.CreateProtector("OpenSchedule.read.v1");
        client = new HttpClient(transport ?? new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
        {
            Timeout = TimeSpan.FromSeconds(5), MaxResponseContentBufferSize = 4 * 1024 * 1024
        };
        if (!File.Exists(path)) return;
        try { key = protector.Unprotect(File.ReadAllText(path)); }
        catch (Exception e) when (e is IOException or CryptographicException or UnauthorizedAccessException or FormatException)
        {
            key = ""; // fail closed until an administrator reconnects the source
        }
    }

    public static string Date(DateTimeOffset now) => now.ToOffset(TimeSpan.FromHours(9))
        .ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    async Task<Snapshot> Download(string readKey, string date)
    {
        Snapshot Fail(string reason) => new(date, reason, 0, clock.GetUtcNow(), OpenSchedule.Missing());
        if (readKey == "") return Fail("key");
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, Endpoint + date);
            req.Headers.Add("X-API-Key", readKey);
            using var res = await client.SendAsync(req);
            if (res.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.Unauthorized) return Fail("key");
            if (!res.IsSuccessStatusCode) return Fail("offline");
            var day = OpenSchedule.Parse(JsonNode.Parse(await res.Content.ReadAsByteArrayAsync()) as JsonObject, date);
            return new(date, day.Count == OpenSchedule.Total ? "ready" : "partial", day.Count, clock.GetUtcNow(), day.Spaces);
        }
        catch (Exception e) when (e is JsonException or InvalidDataException or InvalidOperationException or ArgumentException)
        { return Fail("format"); }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or IOException)
        { return Fail("offline"); }
    }

    public async Task<(Snapshot Feed, string Revision)> Read(CancellationToken ct)
    {
        await gate.WaitAsync(ct);
        try
        {
            var now = clock.GetUtcNow();
            string today = Date(now);
            if (key == null) return (new(today, "off", 0, now, new()), revision);
            if (cached is not { } last || last.Date != today || now < last.CheckedAt || (now - last.CheckedAt).TotalSeconds >= 20)
            {
                cached = await Download(key, today);
                if (Date(cached.CheckedAt) != today) cached = await Download(key, Date(cached.CheckedAt));
            }
            return (cached, revision);
        }
        finally { gate.Release(); }
    }

    public async Task<IResult> Configure(HttpRequest req)
    {
        if (!req.IsHttps && !(req.HttpContext.Connection.RemoteIpAddress is { } ip && IPAddress.IsLoopback(ip)))
            return Http.Error(400, "키 변경은 관리 서버 PC의 localhost 또는 HTTPS에서 진행하세요.");
        if (req.ContentLength is null or > 2048) return Http.Error(400, "연결 설정을 확인하세요.");
        var body = await Http.ReadObject(req);
        if (body is null) return Http.Error(400, "연결 설정을 확인하세요.");
        await gate.WaitAsync(req.HttpContext.RequestAborted);
        try
        {
            if (J.Str(body["revision"]) != revision) return Http.Error(409, "연결 설정이 바뀌었습니다. 새로고침하세요.");
            if (J.Str(body["action"]) == "disconnect")
            {
                File.Delete(path);
                key = null;
                cached = null;
            }
            else
            {
                var value = J.Str(body["key"])?.Trim();
                if (value is not { Length: >= 16 and <= 256 } || !value.All(c => c is >= '!' and <= '~'))
                    return Http.Error(400, "공간예약시스템에서 발급한 조회 키를 입력하세요.");
                var check = await Download(value, Date(clock.GetUtcNow()));
                if (check.Count == 0)
                    return Http.Error(400, check.State switch {
                        "key" => "키와 read 권한을 확인하세요.",
                        "format" => "시간표 규격 또는 공간명을 확인하세요.",
                        _ => "공간예약시스템에 연결할 수 없습니다. 기존 설정을 유지합니다."
                    });
                AtomicFile.Write(path, System.Text.Encoding.UTF8.GetBytes(protector.Protect(value)));
                key = value;
                cached = check;
            }
            revision = Guid.NewGuid().ToString("N");
            return Results.Json(new { connected = key != null });
        }
        finally { gate.Release(); }
    }

    public void Dispose() { client.Dispose(); gate.Dispose(); }
}
