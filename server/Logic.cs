using System.Globalization;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace MapoKiosk.Server;

public static partial class KioskLogic
{
    public static readonly TimeSpan OnlineWindow = TimeSpan.FromSeconds(90);
    /// <summary>관리 웹에 보여 주지 않는 비밀값 경로</summary>
    public static readonly string[][] SecretPaths =
        [["server", "deviceKey"], ["screen", "adminPin"], ["parking", "apiKey"], ["member", "apiKey"], ["groupDb", "apiKey"], ["member", "platform", "apiKey"], ["member", "platform", "cancelKey"], ["card", "cultureTerminalId"], ["card", "localTerminalId"]];
    static readonly string[] VoucherProviders = ["seoulPay", "zeroPay"];
    static void StripLocalKeys(JsonObject settings)
    {
        foreach (var provider in VoucherProviders)
            if (J.At(settings, "card", provider) is JsonObject part) part.Remove("key");
    }
    public static readonly string[] VanCodes = ["KICC", "NICE", "KIS", "KSNET", "SMARTRO", "KOCES", "JTNET", "DAOU", "ETC"];
    public static readonly string[] CommandTypes = ["reload", "restart", "syncAds"];

    public static KioskRecord? Find(KiosksData d, string id) =>
        d.Items.Find(k => string.Equals(k.KioskId, id, StringComparison.OrdinalIgnoreCase));

    public static bool IsOnline(KioskRecord k, DateTimeOffset now) => k.LastSeen is { } t && now - t <= OnlineWindow;

    public static long Revision(JsonObject? s) => J.Long(s?["revision"]) ?? 0;

    public static KioskSummary Summary(KioskRecord k, DateTimeOffset now) => new(
        k.KioskId, k.Name, k.Location, k.AppVersion, k.WebVersion, k.Screen, k.UptimeSec, k.LastSeen,
        IsOnline(k, now), k.Devices?.DeepClone() as JsonObject, MaskedCopy(k.Settings),
        k.Settings is not null && Revision(k.Settings) > k.ReportedRevision, k.UpdateStatus?.DeepClone() as JsonObject);

    static string Key(string[] path) => string.Join('.', path);

    public static void SetString(JsonObject root, string[] path, string value)
    {
        var o = root;
        for (var i = 0; i < path.Length - 1; i++)
        {
            if (o[path[i]] is not JsonObject child)
            {
                child = new JsonObject();
                o[path[i]] = child;
            }
            o = child;
        }
        o[path[^1]] = value;
    }

    /// <summary>비밀값을 빈 문자열로 바꾼 사본</summary>
    public static JsonObject? MaskedCopy(JsonObject? s)
    {
        if (s is null) return null;
        var c = (JsonObject)s.DeepClone();
        MaskInPlace(c);
        return c;
    }

    public static void MaskInPlace(JsonObject s)
    {
        StripLocalKeys(s);
        foreach (var p in SecretPaths) SetString(s, p, "");
    }

    /// <summary>키오스크에 내려 줄 설정: 관리 웹이 새로 정한 비밀값만 채우고 나머지 비밀값은 빈 문자열</summary>
    public static JsonObject ForKiosk(KioskRecord k)
    {
        var c = (JsonObject)k.Settings!.DeepClone();
        StripLocalKeys(c);
        foreach (var p in SecretPaths)
            SetString(c, p, k.PendingSecrets.TryGetValue(Key(p), out var v) ? v : "");
        return c;
    }

    public static void DeepMerge(JsonObject target, JsonObject source)
    {
        foreach (var (key, value) in source)
        {
            if (value is JsonObject so && target[key] is JsonObject to) DeepMerge(to, so);
            else target[key] = value?.DeepClone();
        }
    }

    [GeneratedRegex("^[0-9]{4}$")]
    private static partial Regex PinRegex();

    // Validate the result of a partial update against the device's current settings.
    public static string? ValidateSignature(KioskRecord kiosk, JsonObject body)
    {
        if (body["card"] is not JsonObject changes) return null;
        var card = kiosk.Settings?["card"]?.DeepClone() as JsonObject ?? new();
        bool padScan = J.Str(card["zeroPayReader"]) == "pad" && J.At(card, "zeroPay", "enabled")?.GetValueKind() == JsonValueKind.True;
        if (!card.ContainsKey("signatureMode")) card["signatureMode"] = padScan ? "pad" : "screen";
        DeepMerge(card, changes);
        if (J.Str(card["mode"]) is "niceDll" or "niceVcat" && J.Str(card["signatureMode"]) != "pad" &&
            J.Str(card["zeroPayReader"]) == "pad" && J.At(card, "zeroPay", "enabled")?.GetValueKind() == JsonValueKind.True)
            return "화면 서명과 제로페이 서명패드 스캔을 함께 사용할 수 없습니다. 서명 방식 또는 스캐너를 변경하세요.";
        return null;
    }

    public static string? ValidateAdminSettings(JsonObject b)
    {
        if (b["wayfinding"] != null)
        {
            var map = b["wayfinding"] as JsonObject;
            int exits = J.Str(map?["floor"]) switch { "B2" or "3F" => 1, "B1" or "2F" => 3, "1F" => 4, _ => 0 };
            // 원본은 1920 × 1080 도면 기준. 벽 교차 여부는 공용 도면 모듈에서 별도 검사한다.
            const int left=0, top=0, width=1920, height=1080;
            bool Point(JsonNode? p) => p is JsonArray { Count: 2 } pair &&
                pair[0] is JsonValue a && a.TryGetValue<int>(out var x) && x>=left && x<=left+width &&
                pair[1] is JsonValue b && b.TryGetValue<int>(out var y) && y>=top && y<=top+height;
            if (exits == 0 || J.Long(map?["revision"]) != 2 || !Point(map?["point"]) ||
                map?["routes"] is not JsonArray routes || routes.Count != exits ||
                routes.Any(r => r is not JsonObject obj || obj["via"] is not JsonArray via || via.Count>40 ||
                    !via.All(Point) || (obj["verified"] is {} flag && flag.GetValueKind() is not (JsonValueKind.True or JsonValueKind.False))))
                return "설치 층과 비상구별 경유점을 확인해 주세요.";
        }
        var pin = J.Str(J.At(b, "screen", "adminPin"));
        if (!string.IsNullOrEmpty(pin) && (!PinRegex().IsMatch(pin) || pin is "0000" or "1357")) return "관리자 PIN은 숫자 4자리로 입력해 주세요.";
        if (J.At(b, "screen", "idleSeconds") is { } idle && J.Long(idle) is not (>= 20 and <= 600))
            return "무입력 복귀 시간은 20–600초 사이로 입력해 주세요.";
        if (J.At(b, "printer", "paperCheck") is { } check && check.GetValueKind() is not (JsonValueKind.True or JsonValueKind.False))
            return "용지 감지 여부를 확인해 주세요.";
        if (J.At(b, "printer", "paperWidth") is { } pw && J.Long(pw) is not (58 or 80))
            return "용지 폭은 58 또는 80(mm)이어야 해요.";
        if (J.At(b, "card", "mode") is { } cm && J.Str(cm) is not ("agent" or "niceVcat" or "niceDll" or "off"))
            return "카드 결제기 연결 방식은 niceDll, niceVcat, agent, off 중 하나여야 해요.";
        if (J.At(b, "screen", "resultSeconds") is { } rs && J.Long(rs) is not (>= 3 and <= 60))
            return "완료 화면은 3–60초로 설정해 주세요.";
        if (J.At(b, "card", "vatPolicy") is { } policy && J.Str(policy) is not ("server" or "item"))
            return "카드 부가세 처리 방식을 확인해 주세요.";
        if (J.At(b, "card", "readerPort") is { } rp && !System.Text.RegularExpressions.Regex.IsMatch(J.Str(rp) ?? "", @"^COM[1-9][0-9]{0,2}$"))
            return "VCAT 담당 포트를 확인해 주세요.";
        if (J.At(b, "card", "readerBaud") is { } rb && J.Long(rb) is not (9600 or 19200 or 38400 or 57600 or 115200))
            return "VCAT 통신 속도를 확인해 주세요.";
        bool nice = J.Str(J.At(b, "card", "mode")) is "niceDll" or "niceVcat";
        if (J.At(b, "card", "cultureSplit") is { } use && !IsBool(use)) return "문화비 결제 사용 여부를 확인해 주세요.";
        if (b["card"] is JsonObject cardChange && cardChange.ContainsKey("signatureMode") &&
            J.Str(cardChange["signatureMode"]) is not ("screen" or "pad"))
            return "서명 방식은 화면 서명 또는 서명패드를 선택하세요.";
        if (J.At(b, "card", "zeroPayReader") is { } zReader &&
            (J.Str(zReader) is not ("agent" or "reader" or "pad") ||
             J.Str(zReader) != "agent" && J.At(b, "card", "zeroPay", "enabled")?.GetValueKind() == JsonValueKind.True &&
             J.Str(J.At(b, "card", "mode")) != "niceDll"))
            return "제로페이 직접 연결은 NICE 원본 DLL 방식에서만 사용할 수 있습니다.";
        if (J.At(b, "card", "localCard") is { } local && !IsBool(local)) return "지역화폐 카드 설정을 확인해 주세요.";
        foreach (var provider in VoucherProviders)
        {
            var item = J.At(b, "card", provider);
            if (item == null) continue;
            if (item is not JsonObject part || part["enabled"] is { } active && !IsBool(active))
                return "모바일 상품권 사용 여부를 확인해 주세요.";
            if (part["key"] is { } key && (key.GetValueKind() != JsonValueKind.String || !string.IsNullOrEmpty(J.Str(key))))
                return "상품권 연결 키는 키오스크에서만 등록할 수 있어요.";
            if (part["port"] is { } port && (port is not JsonValue pv || !pv.TryGetValue<int>(out var pn) || pn is < 1024 or > 65535))
                return "상품권 포트는 1024부터 65535까지의 정수입니다.";
            var deal = part["dealType"];
            if (deal != null && (deal.GetValueKind() != JsonValueKind.String ||
                !System.Text.RegularExpressions.Regex.IsMatch(J.Str(deal) ?? "", @"\A[A-Z0-9]{0,12}\z") ||
                J.Str(deal) is "D1" or "SC" or "ZC" or "CC" or "KC"))
                return "상품권 수납 구분은 짐어스에서 확인한 승인용 코드로 설정해 주세요.";
            var merchant = part["merchant"];
            if (merchant != null && (merchant.GetValueKind() != JsonValueKind.String ||
                !System.Text.RegularExpressions.Regex.IsMatch(J.Str(merchant) ?? "", @"\A[A-Za-z0-9_-]{0,40}\z")) ||
                part["enabled"]?.GetValueKind() == JsonValueKind.True && string.IsNullOrEmpty(J.Str(merchant)))
                return "상품권 가맹점 ID를 확인해 주세요.";
        }
        if (J.Str(J.At(b, "card", "seoulPay", "dealType")) is { Length: > 0 } seoulDeal &&
            seoulDeal == J.Str(J.At(b, "card", "zeroPay", "dealType")))
            return "서울Pay+와 제로페이의 수납 구분을 구별할 수 없습니다.";
        foreach (var (field, erase) in new[] { ("cultureTerminalId", "clearCultureTerminalId"), ("localTerminalId", "clearLocalTerminalId") })
        {
            var tid = J.At(b, "card", field);
            var clear = J.At(b, "card", erase);
            if ((clear != null && !IsBool(clear)) || (tid != null && (tid.GetValueKind() != JsonValueKind.String ||
                J.Str(tid) is { Length: > 0 } value && (value == "0000000000" || (bool?)clear == true ||
                !System.Text.RegularExpressions.Regex.IsMatch(value, @"\A[A-Za-z0-9]{10}\z")))))
                return "단말기 번호는 영문·숫자 10자리예요. 등록과 삭제는 따로 해 주세요.";
        }
        if (J.Str(J.At(b, "card", "localTerminalId")) is { Length: > 0 } regional &&
            regional.Equals(J.Str(J.At(b, "card", "cultureTerminalId")), StringComparison.OrdinalIgnoreCase))
            return "지역화폐와 문화비 단말기 번호를 다르게 설정해 주세요.";
        if (nice && J.Str(J.At(b, "card", "van")) != "NICE")
            return "NICE VCAT의 VAN사는 NICE여야 해요.";
        var ports = new List<string?>();
        if (nice) ports.Add(J.Str(J.At(b, "card", "readerPort")));
        if (J.Str(J.At(b, "printer", "connection")) == "serial" && J.At(b, "printer", "enabled")?.ToString() == "true")
            ports.Add(J.Str(J.At(b, "printer", "port")));
        if (J.Str(J.At(b, "memberCard", "mode")) == "reader" && J.Str(J.At(b, "memberCard", "input")) == "serial")
            ports.Add(J.Str(J.At(b, "memberCard", "port")));
        if (ports.Where(x => !string.IsNullOrEmpty(x)).GroupBy(x => x, StringComparer.OrdinalIgnoreCase).Any(g => g.Count() > 1))
            return "장치별로 다른 COM 포트를 지정해 주세요.";
        if (J.At(b, "parking", "mode") is { } pm && J.Str(pm) is not ("api" or "off"))
            return "주차 연동 방식은 api, off 중 하나여야 해요.";
        foreach (var key in new[] { "program", "event", "visit" })
            if (J.At(b, "parking", "freeMinutes", key) is { } fm && J.Long(fm) is not (>= 0 and <= 1440))
                return "무료 시간은 0–1440분 사이로 입력해 주세요.";
        if (J.At(b, "menus") is JsonObject menus)
            foreach (var (_, v) in menus)
                if (v is not JsonValue mv || mv.GetValueKind() is not (JsonValueKind.True or JsonValueKind.False))
                    return "메뉴 켜기/끄기 값은 true 또는 false여야 해요.";
        if (J.At(b, "member", "mode") is { } mm && J.Str(mm) is not ("api" or "platform" or "off"))
            return "회원 정보 연동 방식은 api, platform, off 중 하나여야 해요.";
        if (J.At(b, "member", "mode") is { } pmm && J.Str(pmm) == "platform")
        {
            if (J.Str(J.At(b, "member", "platform", "url")) is not { Length: > 0 } pu || !(pu.StartsWith("http://") || pu.StartsWith("https://")))
                return "통합플랫폼 주소는 http:// 또는 https:// 로 시작해야 해요.";
            if (!System.Text.RegularExpressions.Regex.IsMatch(J.Str(J.At(b, "member", "platform", "centerId")) ?? "", @"^\d{1,6}$"))
                return "센터 ID는 숫자로 입력해 주세요 (마포 116).";
        }
        if (J.At(b, "member", "platform", "autoCancel") is { } autoCancel)
        {
            if (autoCancel.GetValueKind() is not (JsonValueKind.True or JsonValueKind.False))
                return "자동 수강 취소 여부를 확인하세요.";
            if (autoCancel.GetValue<bool>() && (!Uri.TryCreate(J.Str(J.At(b,"member","platform","cancelUrl")), UriKind.Absolute, out var target) ||
                target.Scheme != Uri.UriSchemeHttps || target.UserInfo != "" || target.Query != "" || target.Fragment != "" || target.AbsolutePath == "/"))
                return "수강 취소 전용 HTTPS 주소를 확인하세요.";
        }
        foreach (var key in new[] { "retakeFrom", "retakeTo" })
            if (J.At(b, "member", "platform", key) is { } day &&
                (day.GetValueKind() != JsonValueKind.Number || J.Long(day) is not (>= 1 and <= 31)))
                return "재수강 표시일은 1–31일 사이로 입력해 주세요.";
        if (J.At(b, "member", "platform", "limitRetake") is { } limit && limit.GetValueKind() is not (JsonValueKind.True or JsonValueKind.False))
            return "재수강 표시 기간 제한 여부를 확인해 주세요.";
        foreach (var sk in new[] { "spaceComma", "spaceRental", "spaceGroup" })
            if (J.Str(J.At(b, "member", "platform", sk)) is { Length: > 0 } sc && !System.Text.RegularExpressions.Regex.IsMatch(sc, @"^\d{1,20}$"))
                return "자유공간 상품 코드는 숫자로 입력해 주세요.";
        if (J.At(b, "printer", "connection") is { } pc && J.Str(pc) is not ("driver" or "serial"))
            return "프린터 연결은 driver 또는 serial 이어야 해요.";
        if (J.Str(J.At(b, "printer", "connection")) == "serial" && !System.Text.RegularExpressions.Regex.IsMatch(J.Str(J.At(b, "printer", "port")) ?? "", @"^COM\d{1,3}$"))
            return "프린터 포트는 COM1처럼 입력해 주세요.";
        if (J.Str(J.At(b, "memberCard", "input")) == "serial" && !System.Text.RegularExpressions.Regex.IsMatch(J.Str(J.At(b, "memberCard", "port")) ?? "", @"^COM\d{1,3}$"))
            return "회원증 리더 포트는 COM2처럼 입력해 주세요.";
        foreach (var bp in new[] { new[] { "printer", "baud" }, new[] { "memberCard", "baud" } })
            if (J.At(b, bp) is { } bv && J.Long(bv) is not (9600 or 19200 or 38400 or 57600 or 115200))
                return "통신 속도(bps)는 9600, 19200, 38400, 57600, 115200 중 하나여야 해요.";
        if (J.At(b, "printer", "feedLines") is { } fl && J.Long(fl) is not (>= 0 and <= 20))
            return "자르기 전에 올릴 줄 수는 0–20이에요.";
        foreach (var bk in new[] { "name", "number", "ceo", "address", "tel" })
            if ((J.Str(J.At(b, "printer", "business", bk)) ?? "").Length > 100) return "영수증 사업장 정보는 100자까지 입력해 주세요.";
        if (J.At(b, "memberCard", "mode") is { } cmode && J.Str(cmode) is not ("reader" or "off"))
            return "회원증 연동 방식은 reader, off 중 하나여야 해요.";
        if (J.At(b, "memberCard", "input") is { } cin && J.Str(cin) is not ("keyboard" or "serial" or "app"))
            return "회원증 입력 방식은 keyboard, serial, app 중 하나여야 해요.";
        // 빈 값은 예전 설정(자유 입력)과 맞추려고 허용
        if (J.At(b, "card", "van") is { } van && J.Str(van) is { Length: > 0 } vs && !VanCodes.Contains(vs))
            return "VAN사는 KICC, NICE, KIS, KSNET, SMARTRO, KOCES, JTNET, DAOU, ETC 중 하나여야 해요.";
        if (J.At(b, "groupDb", "mode") is { } gm && J.Str(gm) is not ("api" or "off"))
            return "활동단 회원 DB 연동 방식은 api, off 중 하나여야 해요.";
        if (J.At(b, "guardian", "enabled") is { } ge && !IsBool(ge))
            return "보호자 연락처 사용 값은 true 또는 false여야 해요.";
        if (J.At(b, "guardian", "underAge") is { } ga && J.Long(ga) is not (>= 1 and <= 24))
            return "보호자 연락처 나이 기준은 1–24세 사이로 입력해 주세요.";
        if (J.At(b, "parking", "memberMinutes") is { } mmin && J.Long(mmin) is not (>= 0 and <= 1440))
            return "회원 차량 무료 시간은 0–1440분 사이로 입력해 주세요.";
        if (J.At(b, "parking", "showImage") is { } si && !IsBool(si))
            return "입차 사진 보여 주기 값은 true 또는 false여야 해요.";
        if (J.At(b, "comma", "maxAge") is { } cmax && J.Long(cmax) is not (>= 9 and <= 29))
            return "콤마 이용 나이 상한은 만 9–29세 사이로 입력해 주세요.";
        if (J.At(b, "comma", "survey") is { } survey && ValidateSurvey(survey) is { } surveyProblem)
            return surveyProblem;
        if (J.At(b, "access", "reasons") is { } reasons && ValidateReasons(reasons) is { } reasonsProblem)
            return reasonsProblem;
        if (J.At(b, "access", "blocks") is { } blocks && ValidateBlocks(blocks) is { } blocksProblem)
            return blocksProblem;
        if (J.At(b, "staffQr", "codes") is { } codes && ValidateStaffCodes(codes) is { } codesProblem)
            return codesProblem;
        return null;
    }

    public static string? ValidateReasons(JsonNode reasons)
    {
        if (reasons is not JsonArray arr) return "이용 제한 사유는 목록이어야 해요.";
        if (arr.Count > 20) return "이용 제한 사유는 20개까지 만들 수 있어요.";
        for (var i = 0; i < arr.Count; i++)
        {
            var s = (arr[i] is JsonValue v && v.GetValueKind() == JsonValueKind.String ? v.GetValue<string>() : null)?.Trim();
            if (s is not { Length: >= 1 and <= 20 }) return $"이용 제한 사유 {i + 1}번은 1–20자로 써 주세요.";
        }
        return null;
    }

    /// <summary>키오스크 현지 시각 yyyy-MM-ddTHH:mm</summary>
    public static bool TryLocalMinute(string? s, out DateTime t) =>
        DateTime.TryParseExact(s, "yyyy-MM-dd'T'HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out t);

    public static string? ValidateBlocks(JsonNode blocks)
    {
        if (blocks is not JsonArray arr) return "이용 제한 목록 형식이 올바르지 않아요.";
        if (arr.Count > 200) return "이용 제한은 200개까지 둘 수 있어요.";
        var ids = new HashSet<string>();
        for (var i = 0; i < arr.Count; i++)
        {
            var n = i + 1;
            if (arr[i] is not JsonObject bl) return $"이용 제한 {n}번의 형식이 올바르지 않아요.";
            var id = J.Str(bl["id"])?.Trim() ?? "";
            if (id.Length is 0 or > 64) return $"이용 제한 {n}번에 id가 없거나 너무 길어요.";
            if (!ids.Add(id)) return $"이용 제한 {n}번의 id '{id}'가 겹쳐요.";
            var target = J.Str(bl["target"]);
            if (target is not ("comma" or "room")) return $"이용 제한 {n}번의 대상은 comma(콤마 전체) 또는 room(활동실)이어야 해요.";
            if (target == "room" && J.Str(bl["roomId"])?.Trim() is not { Length: > 0 and <= 64 })
                return $"이용 제한 {n}번은 활동실이라 활동실 id(roomId)가 필요해요.";
            if ((J.Str(bl["roomName"]) ?? "").Length > 40) return $"이용 제한 {n}번의 활동실 이름은 40자까지예요.";
            if (!TryLocalMinute(J.Str(bl["from"]), out var from))
                return $"이용 제한 {n}번의 시작 시각은 2026-11-14T13:00 모양이어야 해요.";
            var to = J.Str(bl["to"]) ?? "";
            if (to.Length > 0)
            {
                if (!TryLocalMinute(to, out var until)) return $"이용 제한 {n}번의 끝 시각은 2026-11-14T18:00 모양이거나 비어 있어야 해요.";
                if (until <= from) return $"이용 제한 {n}번의 끝 시각이 시작 시각보다 늦어야 해요.";
            }
            if (J.Str(bl["reason"])?.Trim() is not { Length: > 0 and <= 40 }) return $"이용 제한 {n}번의 사유를 골라 주세요.";
            if ((J.Str(bl["by"]) ?? "").Length > 40) return $"이용 제한 {n}번의 '막은 사람'은 40자까지예요.";
        }
        return null;
    }

    [GeneratedRegex("^[0-9a-f]{64}$")]
    private static partial Regex HashRegex();

    public static string? ValidateStaffCodes(JsonNode codes)
    {
        if (codes is not JsonArray arr) return "직원 QR 목록 형식이 올바르지 않아요.";
        if (arr.Count > 100) return "직원 QR은 키오스크마다 100개까지 둘 수 있어요.";
        var ids = new HashSet<string>();
        for (var i = 0; i < arr.Count; i++)
        {
            var n = i + 1;
            if (arr[i] is not JsonObject c) return $"직원 QR {n}번의 형식이 올바르지 않아요.";
            var id = J.Str(c["id"])?.Trim() ?? "";
            if (id.Length is 0 or > 64) return $"직원 QR {n}번에 id가 없거나 너무 길어요.";
            if (!ids.Add(id)) return $"직원 QR {n}번의 id '{id}'가 겹쳐요.";
            if (J.Str(c["name"])?.Trim() is not { Length: >= 1 and <= 20 }) return $"직원 QR {n}번의 이름은 1–20자로 써 주세요.";
            if (!HashRegex().IsMatch(J.Str(c["hash"]) ?? "")) return $"직원 QR {n}번의 hash는 SHA-256 소문자 hex 64자여야 해요.";
            if (c["enabled"] is { } en && !IsBool(en)) return $"직원 QR {n}번의 사용 여부는 true 또는 false여야 해요.";
        }
        return null;
    }

    static readonly string[] StaffCodeKeys = ["id", "name", "hash", "createdAt", "enabled"];

    /// <summary>직원 QR 항목에는 정해진 다섯 값만 남김 — QR 내용(평문)이 실수로 섞여 와도 저장하지 않음</summary>
    public static void SanitizeStaffCodes(JsonObject settings)
    {
        if (J.At(settings, "staffQr", "codes") is not JsonArray arr) return;
        var clean = new JsonArray();
        foreach (var c in arr.OfType<JsonObject>())
        {
            var o = new JsonObject();
            foreach (var key in StaffCodeKeys)
                if (c[key] is { } v) o[key] = v.DeepClone();
            clean.Add(o);
        }
        ((JsonObject)settings["staffQr"]!)["codes"] = clean;
    }

    const string Base32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    static string RandomBase32(int length) =>
        new(RandomNumberGenerator.GetBytes(length).Select(b => Base32[b & 31]).ToArray());

    /// <summary>새 직원 QR: 평문은 돌려주기만 하고 저장하지 않음. 저장할 항목에는 SHA-256만.</summary>
    public static (string Code, JsonObject Entry) NewStaffCode(string name)
    {
        var code = "MAPO-STAFF-" + RandomBase32(24);
        var hash = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(code.Trim())));
        var entry = new JsonObject
        {
            ["id"] = "SQ-" + RandomBase32(10),
            ["name"] = name,
            ["hash"] = hash,
            ["createdAt"] = Clock.Now().ToString("yyyy-MM-dd'T'HH:mm:sszzz", CultureInfo.InvariantCulture),
            ["enabled"] = true,
        };
        return (code, entry);
    }

    static bool IsBool(JsonNode n) => n is JsonValue v && v.GetValueKind() is JsonValueKind.True or JsonValueKind.False;

    [GeneratedRegex("^[a-z0-9_]{1,32}$")]
    private static partial Regex SurveyIdRegex();

    /// <summary>콤마 설문: 10문항까지, 제목 필수, 하나·여러 개 고르기는 보기 2–12개, id는 겹치지 않는 영문 소문자·숫자·_</summary>
    public static string? ValidateSurvey(JsonNode survey)
    {
        if (survey is not JsonArray arr) return "콤마 설문은 문항 목록이어야 해요.";
        if (arr.Count > 10) return "콤마 설문 문항은 10개까지 만들 수 있어요.";
        var ids = new HashSet<string>();
        for (var i = 0; i < arr.Count; i++)
        {
            var n = i + 1;
            if (arr[i] is not JsonObject q) return $"콤마 설문 {n}번 문항의 형식이 올바르지 않아요.";
            var id = J.Str(q["id"]) ?? "";
            if (!SurveyIdRegex().IsMatch(id)) return $"콤마 설문 {n}번 문항의 id는 영문 소문자·숫자·_ 로 써 주세요.";
            if (!ids.Add(id)) return $"콤마 설문 {n}번 문항의 id '{id}'가 다른 문항과 겹쳐요.";
            var title = J.Str(q["title"])?.Trim() ?? "";
            if (title.Length == 0) return $"콤마 설문 {n}번 문항의 제목을 입력해 주세요.";
            if (title.Length > 200) return $"콤마 설문 {n}번 문항의 제목은 200자까지예요.";
            var type = J.Str(q["type"]);
            if (type is not ("single" or "multi" or "text")) return $"콤마 설문 {n}번 문항의 종류는 single, multi, text 중 하나여야 해요.";
            var options = q["options"];
            if (options is not null and not JsonArray) return $"콤마 설문 {n}번 문항의 보기는 목록이어야 해요.";
            var opts = (options as JsonArray)?.ToList() ?? [];
            if (opts.Count > 12) return $"콤마 설문 {n}번 문항의 보기는 12개까지예요.";
            if (opts.Any(o => J.Str(o) is not { Length: > 0 and <= 100 } s || s.Trim().Length == 0))
                return $"콤마 설문 {n}번 문항에 비어 있거나 너무 긴 보기가 있어요. (보기 하나에 100자까지)";
            if (type != "text" && opts.Count < 2) return $"콤마 설문 {n}번 문항은 보기가 2개 이상 있어야 해요.";
            foreach (var flag in new[] { "etc", "optional" })
                if (q[flag] is { } fv && !IsBool(fv)) return $"콤마 설문 {n}번 문항의 {flag} 값은 true 또는 false여야 해요.";
        }
        return null;
    }

    /// <summary>
    /// 관리 웹에서 받은 설정을 서버 사본에 합치고 revision을 지금으로 올림.
    /// 비밀값: 빈 문자열이면 그대로 두고, 값이 있으면 다음 heartbeat 때 그 키오스크에만 전달.
    /// </summary>
    public static void ApplyAdminSettings(KioskRecord k, JsonObject body)
    {
        var merged = k.Settings is null ? new JsonObject() : (JsonObject)k.Settings.DeepClone();
        DeepMerge(merged, body);
        StripLocalKeys(merged);
        if (new[] { "url", "basePath", "centerId", "cancelUrl" }.Any(field =>
                J.Str(J.At(merged, "member","platform",field)) != J.Str(J.At(k.Settings, "member","platform",field))))
            k.PendingSecrets.Remove("member.platform.cancelKey");
        foreach (var p in SecretPaths)
        {
            var v = J.Str(J.At(body, p));
            if (!string.IsNullOrEmpty(v)) k.PendingSecrets[Key(p)] = v;
            SetString(merged, p, "");
        }
        var card = merged["card"]!.AsObject();
        foreach (var (field, erase, flag) in new[] { ("cultureTerminalId", "clearCultureTerminalId", "cultureTerminalRegistered"),
            ("localTerminalId", "clearLocalTerminalId", "localTerminalRegistered") })
        {
            if (!string.IsNullOrEmpty(J.Str(J.At(body, "card", field)))) card[erase] = false;
            if (card[erase]?.GetValueKind() == JsonValueKind.True)
            {
                k.PendingSecrets.Remove("card." + field);
                card[flag] = false;
            }
        }
        SetString(merged, ["kiosk", "id"], k.KioskId);
        SanitizeStaffCodes(merged);
        var rev = Math.Max(Clock.UnixMs(), Math.Max(Revision(k.Settings), k.ReportedRevision) + 1);
        merged["revision"] = rev;
        k.Settings = merged;
    }
}

public static class AdLogic
{
    /// <summary>광고 action 값 (CONTRACT.md 3장). room은 예전 메뉴 id지만 규약상 아직 허용되는 값.</summary>
    public static readonly string[] Actions = ["retake", "refund", "mcard", "parking", "comma", "facility", "room"];

    static readonly Dictionary<string, string> TypesByExt = new(StringComparer.OrdinalIgnoreCase)
    {
        [".jpg"] = "image", [".jpeg"] = "image", [".png"] = "image", [".gif"] = "image", [".webp"] = "image",
        [".mp4"] = "video", [".webm"] = "video",
    };

    public static string? TypeOf(string ext) => TypesByExt.GetValueOrDefault(ext);

    public static bool IsLive(Ad a, DateTimeOffset now) =>
        a.Enabled && (a.StartAt is null || now >= a.StartAt) && (a.EndAt is null || now <= a.EndAt);

    public static bool IsFor(Ad a, string? kioskId) =>
        a.Targets.Count == 0 || (!string.IsNullOrEmpty(kioskId) && a.Targets.Contains(kioskId, StringComparer.OrdinalIgnoreCase));

    /// <summary>이 키오스크에 보일 광고 목록과 그 해시</summary>
    public static AdsResponse ForKiosk(IEnumerable<Ad> all, string? kioskId, DateTimeOffset now)
    {
        var ads = all.Where(a => IsLive(a, now) && IsFor(a, kioskId))
            .OrderBy(a => a.Order)
            .Select(a => new KioskAd(a.Id, a.Type, a.Url, a.Alt, a.Action, a.Duration))
            .ToList();
        var hash = SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(ads, Json.Api));
        return new AdsResponse(Convert.ToHexStringLower(hash)[..8], ads);
    }

    public static void Renumber(AdsData d)
    {
        var i = 1;
        foreach (var a in d.Items.OrderBy(x => x.Order).ToList()) a.Order = i++;
        d.Items.Sort((x, y) => x.Order.CompareTo(y.Order));
    }

    /// <summary>JSON(또는 폼을 바꾼 JSON) 값을 검사한 뒤 광고에 적용. 틀리면 오류 문장, 바꾸지 않음.</summary>
    public static string? Apply(Ad ad, JsonObject b, bool create)
    {
        var alt = ad.Alt;
        var action = ad.Action;
        var duration = ad.Duration;
        var start = ad.StartAt;
        var end = ad.EndAt;
        var enabled = ad.Enabled;
        var targets = ad.Targets;

        if (create || b.ContainsKey("alt"))
        {
            alt = J.Clean(J.Str(b["alt"]), 300) ?? "";
            if (alt.Length == 0) return "광고 설명(대체 문구)을 입력해 주세요.";
        }
        if (b.ContainsKey("action"))
        {
            var a = J.Clean(J.Str(b["action"]));
            if (a is null || a == "null") action = null;
            else if (Actions.Contains(a)) action = a;
            else return "연결 메뉴 값이 올바르지 않아요.";
        }
        if (b.ContainsKey("duration"))
        {
            var d = J.Long(b["duration"]);
            if (d is not (>= 3 and <= 120)) return "노출 시간은 3–120초 사이로 입력해 주세요.";
            duration = (int)(d ?? 8);
        }
        if (b.ContainsKey("startAt") && !TryDate(b["startAt"], endOfDay: false, out start)) return "게시 시작 날짜 형식이 올바르지 않아요.";
        if (b.ContainsKey("endAt") && !TryDate(b["endAt"], endOfDay: true, out end)) return "게시 끝 날짜 형식이 올바르지 않아요.";
        if (start is not null && end is not null && end < start) return "게시 끝 날짜가 시작 날짜보다 빨라요.";
        if (b.ContainsKey("enabled"))
        {
            var e = J.Bool(b["enabled"]);
            if (e is null) return "사용 여부 값이 올바르지 않아요.";
            enabled = e.Value;
        }
        if (b.ContainsKey("targets")) targets = ParseTargets(b["targets"]);

        ad.Alt = alt;
        ad.Action = action;
        ad.Duration = duration;
        ad.StartAt = start;
        ad.EndAt = end;
        ad.Enabled = enabled;
        ad.Targets = targets;
        return null;
    }

    static bool TryDate(JsonNode? n, bool endOfDay, out DateTimeOffset? value)
    {
        value = null;
        var s = J.Clean(J.Str(n), 64);
        if (s is null || s == "null") return true;
        if (!DateTimeOffset.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out var d)) return false;
        // 날짜만 온 끝 날짜는 그날 끝까지
        if (endOfDay && s.Length == 10) d = d.AddDays(1).AddSeconds(-1);
        value = d;
        return true;
    }

    public static List<string> ParseTargets(JsonNode? n)
    {
        IEnumerable<string?> raw = n switch
        {
            JsonArray arr => arr.Select(J.Str),
            JsonValue v => (J.Str(v) ?? "").Split(','),
            _ => [],
        };
        return raw.Select(x => J.Clean(x, 64)).OfType<string>().Distinct(StringComparer.OrdinalIgnoreCase).ToList();
    }
}

public static class ReleaseLogic
{
    /// <summary>r-12 → 12. 같은 초에 올린 릴리스의 순서를 정할 때 씀.</summary>
    public static int Seq(string id) => int.TryParse(id.AsSpan(id.IndexOf('-') + 1), out var n) ? n : 0;

    /// <summary>최신순 (올린 시각, 같으면 나중에 만든 것)</summary>
    public static IEnumerable<Release> NewestFirst(IEnumerable<Release> all) =>
        all.OrderByDescending(r => r.CreatedAt).ThenByDescending(r => Seq(r.Id));

    /// <summary>이 키오스크에 배포된 종류별 최신 릴리스 중 키오스크가 알려 준 버전과 다른 것</summary>
    public static List<UpdateInfo> UpdatesFor(IEnumerable<Release> all, string kioskId, string? appVersion, string? webVersion)
    {
        var list = new List<UpdateInfo>();
        foreach (var kind in new[] { "web", "app" })
        {
            var r = LatestFor(all, kioskId, kind);
            var current = kind == "web" ? webVersion : appVersion;
            if (r is { Paused: false } && !string.Equals(r.Version, current ?? "", StringComparison.Ordinal))
                list.Add(new UpdateInfo(r.Id, r.Kind, r.Version, r.Url, r.Sha256, Generation(r, kioskId)));
        }
        return list;
    }

    // 이전에 전체 배포한 버전을 한 기기에만 다시 배포해도 다른 기기의 순서는 그대로 둔다.
    static long Generation(Release r, string id) => r.Rollouts.Count == 0
        ? r.Deployed && (r.Targets == null || r.Targets.Contains(id,StringComparer.OrdinalIgnoreCase)) ? 0 : -1
        : r.Rollouts.Where(x => x.Targets == null || x.Targets.Contains(id,StringComparer.OrdinalIgnoreCase))
            .Select(x => x.Seq).DefaultIfEmpty(-1).Max();

    public static Release? LatestFor(IEnumerable<Release> all, string kioskId, string kind) =>
        all.Where(r => r.Kind == kind && r.Deployed && Generation(r,kioskId) >= 0)
            .OrderByDescending(r => Generation(r,kioskId))
            .ThenByDescending(r => r.DeployedAt).ThenByDescending(r => r.CreatedAt)
            .ThenByDescending(r => Seq(r.Id)).FirstOrDefault();
}

/// <summary>이미지 파일 머리에서 가로·세로 픽셀 읽기 (PNG, JPEG, GIF, WebP)</summary>
public static class ImageInfo
{
    static readonly byte[] PngSig = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    public static (int Width, int Height)? TryRead(string path)
    {
        try
        {
            using var fs = File.OpenRead(path);
            var head = new byte[32];
            var n = fs.ReadAtLeast(head, head.Length, throwOnEndOfStream: false);
            var b = head.AsSpan(0, n);
            if (n >= 24 && b[..8].SequenceEqual(PngSig))
                return (BE32(b[16..]), BE32(b[20..]));
            if (n >= 10 && b[0] == 'G' && b[1] == 'I' && b[2] == 'F')
                return (b[6] | b[7] << 8, b[8] | b[9] << 8);
            if (n >= 30 && b[..4].SequenceEqual("RIFF"u8) && b[8..12].SequenceEqual("WEBP"u8))
            {
                var chunk = b[12..16];
                if (chunk.SequenceEqual("VP8X"u8)) return (1 + (b[24] | b[25] << 8 | b[26] << 16), 1 + (b[27] | b[28] << 8 | b[29] << 16));
                if (chunk.SequenceEqual("VP8 "u8)) return ((b[26] | b[27] << 8) & 0x3FFF, (b[28] | b[29] << 8) & 0x3FFF);
                if (chunk.SequenceEqual("VP8L"u8))
                {
                    var bits = b[21] | b[22] << 8 | b[23] << 16 | b[24] << 24;
                    return ((bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1);
                }
                return null;
            }
            if (n >= 4 && b[0] == 0xFF && b[1] == 0xD8)
            {
                fs.Position = 2;
                return Jpeg(fs);
            }
        }
        catch { /* 크기를 몰라도 광고는 쓸 수 있음 */ }
        return null;
    }

    static int BE32(ReadOnlySpan<byte> b) => b[0] << 24 | b[1] << 16 | b[2] << 8 | b[3];

    internal static (int, int)? Jpeg(Stream s)
    {
        while (true)
        {
            var c = s.ReadByte();
            if (c < 0) return null;
            if (c != 0xFF) continue;
            int marker;
            do { marker = s.ReadByte(); } while (marker == 0xFF);
            if (marker < 0) return null;
            if (marker is 0x01 or 0xD8 || marker is >= 0xD0 and <= 0xD7) continue;
            if (marker is 0xD9 or 0xDA) return null;
            var len = s.ReadByte() << 8 | s.ReadByte();
            if (len < 2) return null;
            if (marker is >= 0xC0 and <= 0xCF && marker is not (0xC4 or 0xC8 or 0xCC))
            {
                s.ReadByte(); // 정밀도
                var h = s.ReadByte() << 8 | s.ReadByte();
                var w = s.ReadByte() << 8 | s.ReadByte();
                return (w, h);
            }
            s.Seek(len - 2, SeekOrigin.Current);
        }
    }
}
