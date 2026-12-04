using System.Globalization;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text.Encodings.Web;
using System.Text.Unicode;
using Microsoft.AspNetCore.Diagnostics;

namespace MapoKiosk.Server;

/// <summary>appsettings.json의 "Kiosk" 구역</summary>
public sealed class KioskOptions
{
    public const string PlaceholderDeviceKey = "dev-device-key-change-me";
    public const string PlaceholderAdminPassword = "change-me-now";
    public const string PlaceholderEngineerPassword = "change-me-engineer";

    public string DeviceKey { get; set; } = "";
    /// <summary>처음 로그인용 비밀번호. 바꾼 뒤에는 data\auth.json의 해시를 씁니다.</summary>
    public string AdminPassword { get; set; } = "";
    /// <summary>엔지니어 포털 처음 로그인용 비밀번호. 바꾼 뒤에는 data\engineer-auth.json의 해시를 씁니다. 비우면 포털에 로그인할 수 없음.</summary>
    public string EngineerPassword { get; set; } = "";
    /// <summary>실행 파일 폴더 기준 상대 경로 또는 절대 경로</summary>
    public string DataFolder { get; set; } = "data";
    public int MaxUploadMB { get; set; } = 300;
}

/// <summary>데이터 폴더 경로. 상대 경로는 실행 파일 폴더 기준.</summary>
public sealed class AppPaths
{
    public string Base { get; }
    public string Data { get; }
    public string Media { get; }
    public string Releases { get; }
    public string Keys { get; }
    public string Seed { get; }
    public string EngineerFiles { get; }
    /// <summary>서버 로그 파일 (yyyy-MM-dd.log)</summary>
    public string Logs { get; }
    /// <summary>키오스크가 올린 로그 (키오스크별 폴더)</summary>
    public string KioskLogs { get; }

    public AppPaths(string baseDir, string? dataFolder)
    {
        Base = baseDir;
        Data = Path.GetFullPath(string.IsNullOrWhiteSpace(dataFolder) ? "data" : dataFolder, baseDir);
        Media = Path.Combine(Data, "media");
        Releases = Path.Combine(Data, "releases");
        Keys = Path.Combine(Data, "keys");
        Seed = Path.Combine(baseDir, "seed");
        EngineerFiles = Path.Combine(Data, "engineer-files");
        Logs = Path.Combine(Data, "logs");
        KioskLogs = Path.Combine(Data, "kiosk-logs");
        foreach (var d in new[] { Data, Media, Releases, Keys, EngineerFiles, Logs, KioskLogs }) Directory.CreateDirectory(d);
    }
}

public static class Json
{
    /// <summary>API 응답·SSE용 (camelCase, 한글 그대로)</summary>
    public static readonly JsonSerializerOptions Api = Apply(new JsonSerializerOptions(JsonSerializerDefaults.Web));
    /// <summary>data 폴더 JSON 파일용 (들여쓰기)</summary>
    public static readonly JsonSerializerOptions Disk = Apply(new JsonSerializerOptions(JsonSerializerDefaults.Web) { WriteIndented = true });

    public static JsonSerializerOptions Apply(JsonSerializerOptions o)
    {
        o.Encoder = JavaScriptEncoder.Create(UnicodeRanges.All);
        return o;
    }
}

public static class Clock
{
    /// <summary>서버 지역 시각(초 단위). 직렬화하면 2026-11-14T10:20:30+09:00 모양.</summary>
    public static DateTimeOffset Now()
    {
        var n = DateTimeOffset.Now;
        return new DateTimeOffset(n.Ticks - n.Ticks % TimeSpan.TicksPerSecond, n.Offset);
    }

    public static long UnixMs() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
}

/// <summary>JsonNode에서 값을 너그럽게 꺼내는 도우미</summary>
public static class J
{
    public static JsonNode? At(JsonNode? node, params string[] path)
    {
        foreach (var seg in path)
        {
            if (node is not JsonObject o) return null;
            node = o[seg];
        }
        return node;
    }

    public static string? Str(JsonNode? n)
    {
        if (n is not JsonValue v) return null;
        return v.GetValueKind() switch
        {
            JsonValueKind.String => v.GetValue<string>(),
            JsonValueKind.Number => v.ToJsonString(),
            JsonValueKind.True => "true",
            JsonValueKind.False => "false",
            _ => null,
        };
    }

    public static long? Long(JsonNode? n)
    {
        if (n is not JsonValue v) return null;
        switch (v.GetValueKind())
        {
            case JsonValueKind.Number:
                if (v.TryGetValue<long>(out var l)) return l;
                if (v.TryGetValue<int>(out var i)) return i;
                if (v.TryGetValue<double>(out var d)) return (long)Math.Round(d);
                if (v.TryGetValue<decimal>(out var m)) return (long)Math.Round(m);
                return long.TryParse(v.ToJsonString(), NumberStyles.Any, CultureInfo.InvariantCulture, out var p1) ? p1 : null;
            case JsonValueKind.String:
                var s = v.GetValue<string>().Trim();
                if (long.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out var p2)) return p2;
                return double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out var p3) ? (long)Math.Round(p3) : null;
            default:
                return null;
        }
    }

    public static bool? Bool(JsonNode? n)
    {
        if (n is not JsonValue v) return null;
        return v.GetValueKind() switch
        {
            JsonValueKind.True => true,
            JsonValueKind.False => false,
            JsonValueKind.Number => Long(v) != 0,
            JsonValueKind.String => v.GetValue<string>().Trim().ToLowerInvariant() switch
            {
                "true" or "on" or "1" or "yes" => true,
                "false" or "off" or "0" or "no" => false,
                _ => null,
            },
            _ => null,
        };
    }

    /// <summary>앞뒤 공백을 지우고, 비었으면 null, 길면 자름</summary>
    public static string? Clean(string? s, int max = 100)
    {
        if (s is null) return null;
        s = s.Trim();
        if (s.Length == 0) return null;
        return s.Length > max ? s[..max] : s;
    }
}

public sealed record ErrorBody(string Error);

public static class Http
{
    public static IResult Error(int status, string message) => Results.Json(new ErrorBody(message), Json.Api, statusCode: status);

    public static Task WriteError(HttpResponse res, int status, string message)
    {
        res.StatusCode = status;
        return res.WriteAsJsonAsync(new ErrorBody(message), Json.Api);
    }

    /// <summary>요청 본문을 JSON 객체로 읽음. 비었거나 형식이 틀리면 null.</summary>
    public static async Task<JsonObject?> ReadObject(HttpRequest req)
    {
        try { return await JsonSerializer.DeserializeAsync<JsonNode>(req.Body, Json.Api, req.HttpContext.RequestAborted) as JsonObject; }
        catch (JsonException) { return null; }
    }

    public static string DefaultMessage(int status) => status switch
    {
        400 => "요청 형식이 올바르지 않아요.",
        401 => "인증이 필요해요.",
        403 => "이 작업을 할 권한이 없어요.",
        404 => "찾을 수 없어요.",
        405 => "지원하지 않는 요청 방식이에요.",
        413 => "파일이 너무 커요.",
        415 => "지원하지 않는 형식이에요.",
        429 => "요청이 너무 많아요. 잠시 뒤 다시 해 주세요.",
        _ when status >= 500 => "서버에서 오류가 났어요. 잠시 뒤 다시 해 주세요.",
        _ => "요청을 처리하지 못했어요.",
    };

    /// <summary>처리하지 못한 예외를 { error } JSON으로 바꿈</summary>
    public static Task HandleException(HttpContext ctx)
    {
        var ex = ctx.Features.Get<IExceptionHandlerFeature>()?.Error;
        var (status, message) = ex switch
        {
            BadHttpRequestException { StatusCode: 413 } => (413, "파일이 너무 커요. appsettings.json의 MaxUploadMB보다 작은 파일을 올려 주세요."),
            BadHttpRequestException b => (b.StatusCode, "요청 형식이 올바르지 않아요."),
            InvalidDataException => (413, "요청 형식이 올바르지 않거나 파일이 너무 커요."),
            _ => (500, DefaultMessage(500)),
        };
        return WriteError(ctx.Response, status, message);
    }
}

/// <summary>임시 파일에 쓴 뒤 바꿔치기 — 쓰다가 꺼져도 원래 파일이 깨지지 않음</summary>
public static class AtomicFile
{
    public static void Write(string path, byte[] bytes)
    {
        var tmp = path + ".tmp";
        using (var fs = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            fs.Write(bytes);
            fs.Flush(flushToDisk: true);
        }
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                if (File.Exists(path)) File.Replace(tmp, path, null, ignoreMetadataErrors: true);
                else File.Move(tmp, path);
                return;
            }
            catch (Exception ex) when ((ex is IOException or UnauthorizedAccessException) && attempt < 6)
            {
                // 백신·백업 프로그램이 잠깐 파일을 잡고 있을 때
                Thread.Sleep(50 * attempt);
            }
        }
    }

    public static void TryDelete(string path)
    {
        try { if (File.Exists(path)) File.Delete(path); } catch { /* 다음에 정리 */ }
    }
}

/// <summary>JSON 파일 하나 = 저장소 하나. 저장소마다 잠금 하나, 바꿀 때마다 원자적으로 저장.</summary>
public sealed class JsonStore<T> where T : class, new()
{
    readonly object gate = new();
    readonly string path;
    readonly ILogger log;
    readonly T data;

    public JsonStore(string path, ILogger log)
    {
        this.path = path;
        this.log = log;
        data = Load();
    }

    T Load()
    {
        if (!File.Exists(path)) return new T();
        try
        {
            return JsonSerializer.Deserialize<T>(File.ReadAllBytes(path), Json.Disk) ?? new T();
        }
        catch (Exception ex) when (ex is JsonException or NotSupportedException)
        {
            var broken = path + ".broken-" + DateTime.Now.ToString("yyyyMMdd-HHmmss", CultureInfo.InvariantCulture);
            try { File.Copy(path, broken, overwrite: true); } catch { /* 무시 */ }
            log.LogError(ex, "{File} 파일을 읽지 못해 빈 목록으로 시작해요. 원래 파일은 {Broken}에 남겨 두었어요.", Path.GetFileName(path), broken);
            return new T();
        }
    }

    public TResult Read<TResult>(Func<T, TResult> read)
    {
        lock (gate) return read(data);
    }

    public TResult Update<TResult>(Func<T, TResult> update)
    {
        lock (gate)
        {
            var result = update(data);
            Save();
            return result;
        }
    }

    public void Mutate(Action<T> update)
    {
        lock (gate)
        {
            update(data);
            Save();
        }
    }

    void Save() => AtomicFile.Write(path, JsonSerializer.SerializeToUtf8Bytes(data, Json.Disk));
}

public static class NetInfo
{
    /// <summary>이 PC의 사설망 IPv4 주소들 (키오스크에 넣을 서버 주소 안내용)</summary>
    public static List<string> LanAddresses()
    {
        var list = new List<string>();
        try
        {
            foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (ni.OperationalStatus != OperationalStatus.Up) continue;
                if (ni.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel) continue;
                foreach (var ua in ni.GetIPProperties().UnicastAddresses)
                {
                    var a = ua.Address;
                    if (a.AddressFamily != AddressFamily.InterNetwork || IPAddress.IsLoopback(a)) continue;
                    var s = a.ToString();
                    if (s.StartsWith("169.254.", StringComparison.Ordinal)) continue;
                    list.Add(s);
                }
            }
        }
        catch { /* 주소를 못 읽어도 서버는 동작 */ }
        return list.Distinct().ToList();
    }
}
