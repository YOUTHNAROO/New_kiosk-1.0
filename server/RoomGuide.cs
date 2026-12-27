using System.Globalization;
using System.Text.RegularExpressions;

namespace MapoKiosk.Server;

// Only public program information goes into this store. No member or payment records.
public sealed class RoomGuide
{
    public sealed record Entry(string Date, string Start, string End, string Title, string Type);
    public sealed record Profile(string Summary, string Equipment, int Capacity, string Open, string Close,
        string Status, string BookingId, Entry[] Events, string[] Approved);
    sealed record Catalog(string Version, string MobileUrl, bool LiftOut, Dictionary<string,Profile> Rooms);
    readonly string path;
    readonly object gate = new();
    volatile Catalog? current = new("0", "", false, new());

    static bool Text(string? s, int n) => s != null && s.Length <= n && !s.Any(char.IsControl);
    static bool Time(string? s) => TimeOnly.TryParseExact(s, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out _);
    static bool Mobile(string? s) => s == "" || (Text(s, 112) && Uri.TryCreate(s, UriKind.Absolute, out var u)
        && u.Scheme == "https" && !u.IsLoopback && u.UserInfo == "" && u.Query == "" && u.Fragment == ""
        && u.AbsoluteUri.Length <= 112 && s!.All(c => c is > ' ' and <= '~' && c != '\\'));

    static string? Validate(Profile p)
    {
        if (!Text(p.Summary, 100) || !Text(p.Equipment, 80) || p.Capacity is < 0 or > 9999 ||
            p.Status is not ("auto" or "busy" or "closed" or "maintenance") ||
            !Text(p.BookingId, 64) || !Regex.IsMatch(p.BookingId, "^[a-zA-Z0-9_-]*$"))
            return "공간 설명, 정원, 운영 상태와 예약실 ID를 확인하세요.";
        if ((p.Open != "" || p.Close != "") && (!Time(p.Open) || !Time(p.Close) || p.Open.CompareTo(p.Close) >= 0))
            return "같은 날의 운영 시작과 종료 시각을 모두 입력하세요.";
        if (p.Approved == null || p.Approved.Length > 100 ||
            p.Approved.Any(a => !Text(a, 32) || !Regex.IsMatch(a, @"^2/(B[12]|[123]F)/[0-9]{1,4}/[0-9]{1,4}$")))
            return "무장애 경로 출발 위치를 확인하세요.";
        if (p.Events == null || p.Events.Length > 120) return "공간마다 일정은 최대 120건까지 등록하세요.";
        foreach (var e in p.Events)
            if (e == null || !DateOnly.TryParseExact(e.Date,"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out _)
                || !Time(e.Start) || !Time(e.End) || e.Start.CompareTo(e.End) >= 0 ||
                !Text(e.Title, 40) || string.IsNullOrWhiteSpace(e.Title) ||
                e.Type is not ("class" or "rental" or "event" or "maintenance" or "closed"))
                return "일정의 날짜, 시작과 종료 시각, 유형, 공개 제목을 확인하세요.";
        foreach (var day in p.Events.GroupBy(x => x.Date))
        {
            string last = "";
            foreach (var e in day.OrderBy(x => x.Start))
            {
                if (e.Start.CompareTo(last) < 0) return "같은 공간에 시간이 겹치는 일정이 있습니다.";
                last = e.End;
            }
        }
        return null;
    }

    public RoomGuide(AppPaths paths, ILogger log)
    {
        path = Path.Combine(paths.Data,"room-guide.json");
        if (!File.Exists(path)) return;
        try
        {
            var data = JsonSerializer.Deserialize<Catalog>(File.ReadAllBytes(path), Json.Disk);
            if (data?.Rooms == null || !Guid.TryParseExact(data.Version,"N",out _) || !Mobile(data.MobileUrl) ||
                data.Rooms.Any(i => !RoomPhotoManifest.Known(i.Key) || i.Value == null || Validate(i.Value) != null))
                throw new InvalidDataException();
            current = data;
        }
        catch (Exception ex) when (ex is IOException or JsonException or UnauthorizedAccessException or InvalidDataException)
        {
            current = null;
            log.LogError("공간 운영 파일 읽기 실패 ({Type})",ex.GetType().Name);
        }
    }

    static IResult Error() => Http.Error(503, "공간 운영 저장 파일을 확인하세요.");
    async Task<IResult> Read(bool admin, SpaceSchedule source, CancellationToken ct)
    {
        var (feed, revision) = await source.Read(ct);
        var data = current;
        if (data == null) return Error();
        var now = DateTimeOffset.UtcNow;
        var today = SpaceSchedule.Date(now);
        var rooms = admin ? data.Rooms : data.Rooms.ToDictionary(i => i.Key, i => i.Value with {
            Events = i.Value.Events.Where(e => e.Date == today).OrderBy(e => e.Start).ToArray()
        });
        var sync = new { feed.State, feed.Date, feed.Count, total = OpenSchedule.Total, feed.CheckedAt,
            revision = admin ? revision : null };
        return Results.Json(new { data.Version, data.MobileUrl, data.LiftOut, rooms, now, sync, automatic = feed.Rooms });
    }

    async Task<IResult> Save(string? id, HttpRequest request)
    {
        if (request.ContentLength is null or > 128000) return Http.Error(413,"공간 데이터 용량을 확인하세요.");
        var body = await Http.ReadObject(request);
        if (body == null) return Http.Error(400,"내용을 확인하세요.");
        lock (gate)
        {
            var data = current;
            if (data == null) return Error();
            if (J.Str(body["version"]) != data.Version) return Http.Error(409,"다른 운영자가 저장했습니다. 새로고침 후 다시 선택하세요.");
            if (id == null)
            {
                var url = J.Str(body["mobileUrl"]);
                if (!Mobile(url) || body["liftOut"] is not JsonValue v || !v.TryGetValue<bool>(out var outage))
                    return Http.Error(400,"공개 지도 HTTPS 주소와 엘리베이터 운행 상태를 확인하세요.");
                data = data with { MobileUrl = url!, LiftOut = outage };
            }
            else
            {
                if (!RoomPhotoManifest.Known(id) || id == "v2-2F-12") return Http.Error(400,"안내 가능한 공간을 선택하세요.");
                var rooms = new Dictionary<string, Profile>(data.Rooms);
                if (J.Str(body["action"]) == "reset") rooms.Remove(id);
                else
                {
                    Profile? p;
                    try { p = body["room"]?.Deserialize<Profile>(Json.Api); }
                    catch (JsonException) { return Http.Error(400,"공간 정보 형식을 확인하세요."); }
                    if (p == null) return Http.Error(400,"공간 정보가 없습니다.");
                    if (Validate(p) is string reason) return Http.Error(400,reason);
                    if (p.BookingId != "" && rooms.Any(i => i.Key != id && i.Value.BookingId == p.BookingId))
                        return Http.Error(400,"다른 공간에 연결된 예약실 ID입니다.");
                    rooms[id] = p;
                }
                data = data with { Rooms = rooms };
            }
            var next = data with { Version = Guid.NewGuid().ToString("N") };
            AtomicFile.Write(path,JsonSerializer.SerializeToUtf8Bytes(next, Json.Disk));
            current = next;
            return Results.Json(next);
        }
    }

    public static void Register(RouteGroupBuilder group, bool admin)
    {
        group.MapGet("/room-guide", (Stores s, SpaceSchedule source, HttpContext c) => {
            c.Response.Headers.CacheControl = "private, no-store";
            return s.Guide.Read(admin, source, c.RequestAborted);
        });
        if (!admin) return;
        group.MapPut("/room-sources", (SpaceSchedule source, HttpRequest r) => source.Configure(r));
        group.MapPut("/room-guide", (Stores s, HttpRequest r) => s.Guide.Save(null,r));
        group.MapPut("/room-guide/{id}", (Stores s, HttpRequest r, string id) => s.Guide.Save(id,r));
    }
}
