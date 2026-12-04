using System.Text.Json;

namespace MapoKiosk.StaffNotifier;

/// <summary>SSE staffCall 이벤트 하나 (CONTRACT.md 4장)</summary>
public sealed class StaffCall
{
    public required string Id { get; init; }
    public string? KioskId { get; init; }
    public string? KioskName { get; init; }
    public string? Location { get; init; }
    public string? Screen { get; init; }
    public string? Service { get; init; }
    public string? Message { get; init; }
    public DateTimeOffset? CreatedAt { get; init; }
    public string? AckBy { get; init; }
    public DateTime ReceivedAt { get; init; } = DateTime.Now;
    public bool IsTest { get; init; }

    /// <summary>크게 보여 줄 장소 (예: 1층 로비)</summary>
    public string Place => First(Location, KioskName) ?? "키오스크";

    /// <summary>키오스크 이름 (예: 1층 로비 키오스크)</summary>
    public string KioskTitle => First(KioskName, Location) ?? "키오스크";

    /// <summary>방문객이 보던 화면 (예: 주차 등록 · 이용 중)</summary>
    public string WhereText => Labels.Where(Service, Screen);

    public string MessageText => First(Message) ?? "키오스크에서 직원을 호출했어요";

    /// <summary>호출 시각(이 PC 시간대). 서버 시각이 없으면 받은 시각.</summary>
    public DateTime CalledAt => CreatedAt?.ToLocalTime().DateTime ?? ReceivedAt;

    /// <summary>"방금 전" 계산 기준. 서버·PC 시계 차이 때문에, 서버 시각이 2분 넘게 이를 때만 서버 시각을 써요.</summary>
    public DateTime AgoBase => CreatedAt.HasValue && ReceivedAt - CalledAt > TimeSpan.FromMinutes(2) ? CalledAt : ReceivedAt;

    public string TimeText => $"{Labels.Clock(CalledAt)} · {Labels.Ago(AgoBase)}";

    static string? First(params string?[] values) => values.FirstOrDefault(v => !string.IsNullOrWhiteSpace(v))?.Trim();

    /// <summary>JSON을 읽어요. 모양이 잘못되면 예외 (부르는 쪽에서 로그만 남기고 넘어가요).</summary>
    public static StaffCall Parse(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        if (root.ValueKind != JsonValueKind.Object) throw new FormatException("JSON 객체가 아니에요");
        var id = Json.Str(root, "id");
        if (string.IsNullOrWhiteSpace(id)) throw new FormatException("id 가 없어요");
        return new StaffCall
        {
            Id = id.Trim(),
            KioskId = Json.Str(root, "kioskId"),
            KioskName = Json.Str(root, "kioskName"),
            Location = Json.Str(root, "location"),
            Screen = Json.Str(root, "screen"),
            Service = Json.Str(root, "service"),
            Message = Json.Str(root, "message"),
            CreatedAt = Json.Time(root, "createdAt"),
            AckBy = Json.Str(root, "ackBy"),
        };
    }

    public static StaffCall CreateTest() => new()
    {
        Id = "test-" + DateTime.Now.ToString("HHmmssfff"),
        IsTest = true,
        KioskId = "TEST",
        KioskName = "1층 로비 키오스크",
        Location = "1층 로비",
        Screen = "step",
        Service = "parking",
        Message = "테스트 알림이에요. 실제 호출이 아니에요.",
        CreatedAt = DateTimeOffset.Now,
    };
}

/// <summary>SSE staffCallAck 이벤트</summary>
public sealed class StaffCallAck
{
    public required string Id { get; init; }
    public string? AckBy { get; init; }
    public DateTimeOffset? AckAt { get; init; }

    public static StaffCallAck Parse(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        if (root.ValueKind != JsonValueKind.Object) throw new FormatException("JSON 객체가 아니에요");
        var id = Json.Str(root, "id");
        if (string.IsNullOrWhiteSpace(id)) throw new FormatException("id 가 없어요");
        return new StaffCallAck { Id = id.Trim(), AckBy = Json.Str(root, "ackBy"), AckAt = Json.Time(root, "ackAt") };
    }
}

/// <summary>화면에 보여 줄 한국어 이름·시각</summary>
public static class Labels
{
    /// <summary>키오스크 메뉴 id → 이름. 모르는 id는 그대로 보여 줘요.</summary>
    public static string ServiceName(string? service)
    {
        var key = service?.Trim();
        if (string.IsNullOrEmpty(key) || key.Equals("null", StringComparison.OrdinalIgnoreCase)) return "처음 화면";
        return key.ToLowerInvariant() switch
        {
            "retake" => "재수강 신청",
            "refund" => "환불 신청",
            "mcard" => "모바일카드 발급",
            "parking" => "주차 등록",
            "facility" => "시설 안내",
            "comma" => "콤마 이용",
            "room" => "활동실 예약",
            _ => key,
        };
    }

    /// <summary>키오스크 화면 id → 이름. 모르는 id는 그대로, 없으면 null.</summary>
    public static string? ScreenName(string? screen)
    {
        var key = screen?.Trim();
        if (string.IsNullOrEmpty(key) || key.Equals("null", StringComparison.OrdinalIgnoreCase)) return null;
        return key.ToLowerInvariant() switch
        {
            "home" => "처음 화면",
            "step" => "이용 중",
            "result" => "완료 화면",
            "admin" => "관리자 화면",
            _ => key,
        };
    }

    /// <summary>예: "주차 등록 · 이용 중", 메뉴가 없으면 "처음 화면"</summary>
    public static string Where(string? service, string? screen)
    {
        var scr = ScreenName(screen);
        var noService = string.IsNullOrWhiteSpace(service) || service.Trim().Equals("null", StringComparison.OrdinalIgnoreCase);
        if (noService) return scr ?? "처음 화면";
        var svc = ServiceName(service);
        return scr == null ? svc : $"{svc} · {scr}";
    }

    /// <summary>예: "오전 10:20", 오늘이 아니면 "11월 13일 오후 3:05"</summary>
    public static string Clock(DateTime t)
    {
        int h = t.Hour;
        var s = $"{(h < 12 ? "오전" : "오후")} {(h % 12 == 0 ? 12 : h % 12)}:{t.Minute:00}";
        return t.Date == DateTime.Today ? s : $"{t.Month}월 {t.Day}일 {s}";
    }

    public static string Ago(DateTime since)
    {
        var d = DateTime.Now - since;
        if (d.TotalSeconds < 60) return "방금 전";
        if (d.TotalMinutes < 60) return $"{(int)d.TotalMinutes}분 전";
        if (d.TotalHours < 24) return $"{(int)d.TotalHours}시간 전";
        return $"{(int)d.TotalDays}일 전";
    }

    /// <summary>"안내데스크 김OO" → "안내데스크 김OO님이"</summary>
    public static string Who(string? by)
    {
        var name = by?.Trim();
        if (string.IsNullOrEmpty(name)) return "다른 직원이";
        return name.EndsWith('님') ? name + "이" : name + "님이";
    }
}
