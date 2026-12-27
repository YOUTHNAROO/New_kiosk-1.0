using System.Globalization;

namespace MapoKiosk.Server;

// Open_Schedule /v1/schedule, schema v1. Keys refer to revision 2 of the centre map.
public static class OpenSchedule
{
    static readonly (string Floor, string Name, string Key)[] Rooms =
    [
        ("b1", "건강나루", "v2-B1-6"), ("b1", "소리나루", "v2-B1-7"), ("b1", "피아노나루", "v2-B1-8"),
        ("f1-program", "창의나루", "v2-1F-1"), ("f1-program", "생각나루", "v2-1F-2"),
        ("f1-program", "상상나루", "v2-1F-3"), ("f1-program", "세미나실", "v2-1F-4"),
        ("f1-program", "나루지기", "v2-1F-6"), ("f1-program", "사랑나루", "v2-1F-7"),
        ("f1-program", "키움나루", "v2-1F-8"), ("f1-program", "멀티미디어", "v2-1F-11"),
        ("f1-comma", "콤마", "v2-1F-9"), ("f1-comma", "콤마 스튜디오", "v2-1F-9"),
        ("after-school", "신나루", "v2-1F-22"), ("after-school", "빛나루", "v2-1F-23"),
        ("happy-school", "링키", "v2-1F-24"), ("happy-school", "행복나루", "v2-1F-25"),
        ("happy-school", "동행나루", "v2-1F-26"),
        ("f2-media", "스튜디오M", "v2-2F-7"), ("f2-media", "스튜디오H", "v2-2F-7"),
        ("f2-media", "미디어나루", "v2-2F-14"), ("f2-media", "방송나루", "v2-2F-16"),
        ("f3", "체육관", "v2-3F-0")
    ];
    public sealed record Day(string Date, int Count, Dictionary<string,Room> Spaces);
    public sealed record Room(bool Complete, int Parts, List<Interval> Events);
    public sealed record Interval(string Date, string Start, string End, string Title, string Type, string Part);
    public static int Total => Rooms.Length;
    static string Hour(int h) => h.ToString("00", CultureInfo.InvariantCulture) + ":00";
    static bool IsTrue(JsonNode? value) => value?.GetValueKind() == JsonValueKind.True;

    // v2/migration_staff_schedule.sql places an approved activity in lessonName.
    // Fixed schedules may use a team name in the very same field. Emit only
    // known activity labels from v2/activity.js, never source free text.
    static readonly string[] Activities =
    [
        "방과후아카데미", "행복동행학교", "배드민턴", "농구", "축구", "배구", "탁구", "체육", "풋살",
        "요가", "필라테스", "스트레칭", "발레", "댄스", "피아노", "바이올린", "기타교실", "보컬",
        "합주", "음악", "미술", "그림", "도예", "공예", "만들기", "진로", "코딩", "로봇", "회의", "간담회", "워크숍"
    ];
    static string? Activity(JsonObject booking)
    {
        var name = J.Str(booking["lessonName"]);
        if (name is not { Length: > 0 and <= 256 }) return null;
        var label = name.Split('(', 2)[0].Trim().Normalize();
        return Activities.FirstOrDefault(a => a == label);
    }
    static (string Type, string Label)? Label(JsonObject slot)
    {
        var booking = slot["booking"] as JsonObject;
        var status = J.Str(slot["status"]);
        if (status == "available")
        {
            if (!IsTrue(slot["available"]) || slot["booking"] != null || slot["block"] != null ||
                J.Long(slot["pendingCount"]) != 0) throw new InvalidDataException();
            return null;
        }
        if (slot["available"]?.GetValueKind() != JsonValueKind.False) throw new InvalidDataException();
        return status switch
        {
            "holiday" => ("closed", "휴관"),
            "blocked" => ("blocked", "이용 제한"),
            "pending" => ("pending", "승인 대기"),
            "occupied" when booking is not null => J.Str(booking["status"]) switch
            {
                "tentative" or "pending" => ("pending", "승인 대기"),
                "approved" when IsTrue(booking["strikethrough"]) => ("pending", "승인 대기"),
                "approved" when IsTrue(booking["isDeptBlock"]) => ("blocked", "전용 시간"),
                "approved" when IsTrue(booking["checkedIn"]) => ("busy", Activity(booking) ?? "입실 확인"),
                "approved" when IsTrue(booking["isFixed"]) => ("class", Activity(booking) ?? "정규 수업"),
                "approved" => ("booked", Activity(booking) ?? "활동실 예약"),
                _ => throw new InvalidDataException()
            },
            _ => throw new InvalidDataException()
        };
    }

    static List<Interval> ReadRoom(JsonArray slots, string date, string part)
    {
        if (slots.Count != 13) throw new InvalidDataException();
        List<Interval> rows = [];
        for (int i = 0; i < slots.Count; i++)
        {
            var start = Hour(i + 9);
            var end = Hour(i + 10);
            if (slots[i] is not JsonObject slot || J.Str(slot["hour"]) != start || J.Str(slot["endHour"]) != end)
                throw new InvalidDataException();
            if (Label(slot) is not { } label) continue;
            if (rows.LastOrDefault() is { } last && last.End == start && last.Type == label.Type && last.Title == label.Label)
                rows[^1] = last with { End = end };
            else rows.Add(new(date, start, end, label.Label, label.Type, part));
        }
        return rows;
    }

    public static Day Parse(JsonObject? body, string date)
    {
        if (body == null || !IsTrue(body["ok"]) || J.Str(J.At(body, "meta", "date")) != date ||
            body["rooms"] is not JsonArray rooms) throw new InvalidDataException();
        var byName = rooms.OfType<JsonObject>().ToLookup(r => (J.Str(r["floorId"]), J.Str(r["room"])));
        var spaces = new Dictionary<string,Room>();
        int count = 0;
        foreach (var group in Rooms.GroupBy(r => r.Key))
        {
            List<Interval> rows = [];
            bool complete = true;
            foreach (var (floor, name, _) in group)
            {
                var matches = byName[(floor, name)];
                if (matches.Count() != 1 || matches.First()["slots"] is not JsonArray slots)
                {
                    complete = false;
                    continue;
                }
                try
                {
                    rows.AddRange(ReadRoom(slots, date, name));
                    count++;
                }
                catch (InvalidDataException) { complete = false; }
            }
            spaces[group.Key] = new(complete, group.Count(), rows);
        }
        if (count == 0) throw new InvalidDataException();
        return new(date, count, spaces);
    }

    public static Dictionary<string,Room> Missing() => Rooms.GroupBy(r => r.Key)
        .ToDictionary(g => g.Key, g => new Room(false, g.Count(), []));
}
