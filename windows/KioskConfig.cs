using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace MapoKiosk;

/* --------------------------------------------------------------------------
   키오스크 설정 (CONTRACT.md 2장 KioskSettings 와 같은 모양)
   키오스크 관리자 화면·관리 웹에서 바꾸는 값. %LOCALAPPDATA%\MapoKiosk\kiosk-settings.json
   -------------------------------------------------------------------------- */
public sealed class KioskConfig
{
    public System.Text.Json.Nodes.JsonObject? Wayfinding { get; set; }
    public long Revision { get; set; }
    public KioskPart Kiosk { get; set; } = new();
    public ServerPart Server { get; set; } = new();
    public ScreenPart Screen { get; set; } = new();
    public PrinterPart Printer { get; set; } = new();
    public CardPart Card { get; set; } = new();
    public ParkingPart Parking { get; set; } = new();
    public StaffCallPart StaffCall { get; set; } = new();
    /// <summary>메뉴 id별 켜기·끄기 (키가 없으면 켜짐)</summary>
    public Dictionary<string, bool> Menus { get; set; } = new() { ["retake"] = true, ["refund"] = true, ["mcard"] = true, ["parking"] = true, ["comma"] = true, ["facility"] = true };
    public MemberPart Member { get; set; } = new();
    public MemberCardPart MemberCard { get; set; } = new();
    public GroupDbPart GroupDb { get; set; } = new();
    public GuardianPart Guardian { get; set; } = new();
    public CommaPart Comma { get; set; } = new();
    public StaffQrPart StaffQr { get; set; } = new();
    public AccessPart Access { get; set; } = new();

    /// <summary>회원 정보 연동: api(우리 규격 회원관리 API) · platform(서울시 청소년시설 통합플랫폼 — 기존 짐어스 키오스크와 같은 DB) · off</summary>
    public sealed class MemberPart
    {
        public string Mode { get; set; } = "off";
        public string ApiUrl { get; set; } = "";
        public string ApiKey { get; set; } = "";
        public PlatformPart Platform { get; set; } = new();
    }
    /// <summary>통합플랫폼 키오스크 API. 값은 기존 키오스크 Gymus.ini 의 [SERVER](BASE64로 저장됨)·센터 ID와 같음</summary>
    public sealed class PlatformPart
    {
        public string Url { get; set; } = "http://platform.youth.seoul.kr";
        public string BasePath { get; set; } = "/be.asp/ty.youth";
        public string CenterId { get; set; } = "116";
        public string ApiKey { get; set; } = "";
        /// <summary>저장 기록에 남는 사용자 ID (기존: KIOSK)</summary>
        public string UserId { get; set; } = "KIOSK";
        /// <summary>기록에 남길 키오스크 IP. 비우면 이 PC의 IP</summary>
        public string Ip { get; set; } = "";
        /// <summary>결제·환불 신청·입장 기록을 플랫폼에 저장 (끄면 읽기만 — 회원·강좌·공지 확인)</summary>
        public bool Write { get; set; }
        public bool AutoCancel { get; set; }
        public string CancelUrl { get; set; } = "";
        public string CancelKey { get; set; } = "";
        [JsonIgnore] public string Origin => Url.TrimEnd('/') + "/" + BasePath.Trim('/');
        /// <summary>저장 요청을 JSON 으로 (기본: 폼 전송)</summary>
        public bool PostJson { get; set; }
        public int TokenMinutes { get; set; } = 30;
        public bool LimitRetake { get; set; }
        public int RetakeFrom { get; set; } = 1;
        public int RetakeTo { get; set; } = 31;
        /// <summary>자유공간 이용 상품 코드 (기존: 콤마 90000000878 · 공간대여 90000000879 · 청소년활동단 90000000880)</summary>
        public string SpaceComma { get; set; } = "90000000878";
        public string SpaceRental { get; set; } = "90000000879";
        public string SpaceGroup { get; set; } = "90000000880";
    }
    /// <summary>회원증(회원카드·활동단 회원증·모바일 회원증 QR) 연동: reader · off
    /// 리더 종류 keyboard(키보드 입력식 USB) · serial(COM 포트 — 기존 짐어스 키오스크는 COM2 · 9600bps) · app(SDK)</summary>
    public sealed class MemberCardPart { public string Mode { get; set; } = "off"; public string Input { get; set; } = "keyboard"; public string Port { get; set; } = "COM2"; public int Baud { get; set; } = 9600; }
    /// <summary>활동단 회원 DB (활동단 회원증 확인): api · off</summary>
    public sealed class GroupDbPart { public string Mode { get; set; } = "off"; public string ApiUrl { get; set; } = ""; public string ApiKey { get; set; } = ""; }
    /// <summary>콤마 회원가입: 만 UnderAge 세 미만이면 보호자 연락처를 받음</summary>
    public sealed class GuardianPart { public bool Enabled { get; set; } = true; public int UnderAge { get; set; } = 15; }
    /// <summary>직원 QR: QR 내용은 저장하지 않고 SHA-256 값(소문자 hex)만</summary>
    public sealed class StaffQrPart { public List<StaffCode> Codes { get; set; } = []; }
    public sealed class StaffCode
    {
        public string Id { get; set; } = "";
        public string Name { get; set; } = "";
        public string Hash { get; set; } = "";
        public string CreatedAt { get; set; } = "";
        public bool Enabled { get; set; } = true;
    }
    /// <summary>콤마·활동실 이용 제한: 사유 목록 + 막아 둔 시간</summary>
    public sealed class AccessPart
    {
        public List<string> Reasons { get; set; } = ["교실 공사중", "대관중", "사용중지", "시설 점검", "행사 준비"];
        public List<AccessBlock> Blocks { get; set; } = [];
    }
    /// <summary>target: comma · room / from·to: "yyyy-MM-ddTHH:mm" (키오스크 현지 시각), to 가 비면 다시 풀 때까지</summary>
    public sealed class AccessBlock
    {
        public string Id { get; set; } = "";
        public string Target { get; set; } = "comma";
        public string RoomId { get; set; } = "";
        public string RoomName { get; set; } = "";
        public string From { get; set; } = "";
        public string To { get; set; } = "";
        public string Reason { get; set; } = "";
        public string By { get; set; } = "";
        public string CreatedAt { get; set; } = "";
    }
    /// <summary>콤마 설문 (관리자 화면·관리 웹에서 편집)</summary>
    /// <summary>MaxAge: 콤마 이용 나이 상한 (만 나이, 이하). 넘으면 새로 가입하지 않고 기존 회원도 콤마에 입장하지 않음</summary>
    public sealed class CommaPart
    {
        public List<SurveyQuestion> Survey { get; set; } = DefaultSurvey();
        public int MaxAge { get; set; } = 24;
    }
    /// <summary>type: single · multi · text / etc: '기타' 직접 쓰기 / optional: 건너뛰기 허용</summary>
    public sealed class SurveyQuestion
    {
        public string Id { get; set; } = "";
        public string Title { get; set; } = "";
        public string Type { get; set; } = "single";
        public List<string> Options { get; set; } = [];
        public bool Etc { get; set; }
        public bool Optional { get; set; } = true;
    }
    /// <summary>구글 폼 '청소년자유공간 콤마 4분기 방명록'과 같은 질문</summary>
    public static List<SurveyQuestion> DefaultSurvey() =>
    [
        new() { Id = "want", Title = "콤마에서 시간을 보낼 때, 가장 하고 싶은 것은 무엇인가요?", Type = "multi", Options = ["혼자쉬기", "친구랑 수다", "보드게임", "오락기기", "음악듣기", "공부/자기계발"], Etc = true },
        new() { Id = "wish", Title = "콤마에 있었으면 하는 시설이나 물품은?", Type = "single", Options = ["빈백/소파", "조용한 자리", "보드게임 더", "감성조명"], Etc = true },
        new() { Id = "day", Title = "콤마DAY에서 뭐 하고 싶나요?", Type = "single", Options = ["만들기", "힐링/쉬기", "게임/대회", "친구랑 활동"], Etc = true },
        new() { Id = "rental", Title = "오늘 빌릴 보드게임이 있나요?", Type = "text" },
    ];

    public sealed class KioskPart { public string Id { get; set; } = "KIOSK-01"; public string Name { get; set; } = "1층 로비 키오스크"; public string Location { get; set; } = "1층 로비"; }
    public sealed class ServerPart { public string Url { get; set; } = ""; public string DeviceKey { get; set; } = ""; }
    public sealed class ScreenPart { public int IdleSeconds { get; set; } = 90; public int ResultSeconds { get; set; } = 15; public string AdminPin { get; set; } = ""; }
    /// <summary>영수증 프린터. Connection: driver(윈도우 프린터) · serial(COM 포트로 ESC/POS — 기존 짐어스 키오스크는 COM1 · 115200bps)</summary>
    public sealed class PrinterPart
    {
        public bool Enabled { get; set; } = true;
        public string Connection { get; set; } = "driver";
        public string Name { get; set; } = "";
        public string Port { get; set; } = "COM1";
        public int Baud { get; set; } = 115200;
        /// <summary>시리얼 출력 뒤 자르기 전에 올릴 줄 수</summary>
        public int FeedLines { get; set; } = 4;
        public bool PaperCheck { get; set; } = true;
        public int PaperWidth { get; set; } = 80;
        public string Footer { get; set; } = "시립마포청소년센터";
        /// <summary>영수증 맨 위에 센터 로고 (데이터 폴더의 receipt-logo.png 가 있으면 그 그림)</summary>
        public bool Logo { get; set; } = true;
        /// <summary>영수증 위 사업장 정보 (통합플랫폼 연동이면 플랫폼의 company_info 를 먼저 씀)</summary>
        public BusinessPart Business { get; set; } = new();
    }
    public sealed class BusinessPart
    {
        public string Name { get; set; } = "시립마포청소년센터";
        public string Number { get; set; } = "105-82-16725";
        public string Ceo { get; set; } = "하중래";
        public string Address { get; set; } = "서울 마포구 월드컵로 212 (성산동 370)";
        public string Tel { get; set; } = "02-3153-5900";
    }
    public sealed class VoucherPart
    {
        public bool Enabled { get; set; }
        public string Merchant { get; set; } = "";
        public string DealType { get; set; } = "";
        public int Port { get; set; } = 8091;
        public string Key { get; set; } = "";
        public bool Paired { get; set; }
    }

    public sealed class CardPart
    {
        public string Mode { get; set; } = "off";
        public string AgentUrl { get; set; } = "http://127.0.0.1:8090";
        /// <summary>KICC · NICE · KIS · KSNET · SMARTRO · KOCES · JTNET · DAOU · ETC</summary>
        public string Van { get; set; } = "KICC";
        public string VanOther { get; set; } = "";
        public string TerminalId { get; set; } = "";
        // 실제 시리얼 포트 소유자는 NICE VCAT이다.
        public string ReaderPort { get; set; } = "COM5";
        public int ReaderBaud { get; set; } = 9600;
        // Prior versions could already use the pad to scan vouchers. Preserve that device on upgrade.
        string? signatureMode;
        public string SignatureMode
        {
            get => signatureMode ?? (ZeroPay?.Enabled == true && ZeroPayReader == "pad" ? "pad" : "screen");
            set => signatureMode = value ?? "";
        }
        public string VatPolicy { get; set; } = "server";
        public bool CultureSplit { get; set; }
        public string CultureTerminalId { get; set; } = "";
        public bool CultureTerminalRegistered { get; set; }
        public bool ClearCultureTerminalId { get; set; }
        public bool LocalCard { get; set; }
        public string LocalTerminalId { get; set; } = "";
        public bool LocalTerminalRegistered { get; set; }
        public bool ClearLocalTerminalId { get; set; }
        public VoucherPart SeoulPay { get; set; } = new();
        public string ZeroPayReader { get; set; } = "agent";
        public VoucherPart ZeroPay { get; set; } = new() { Port = 8092 };
        public VoucherPart Provider(string id) => id switch
        {
            "seoulPay" => SeoulPay,
            "zeroPay" => ZeroPay,
            _ => throw new KioskException("상품권 결제사를 확인해 주세요.")
        };
        [JsonIgnore] public string LocalDll { get; set; } = "";
        [JsonIgnore] public bool IsNice => Mode is "niceVcat" or "niceDll";
    }
    public sealed class ParkingPart
    {
        public string Mode { get; set; } = "off";
        public string ApiUrl { get; set; } = "";
        public string ApiKey { get; set; } = "";
        /// <summary>회원증으로 등록할 때 무료 시간 (분)</summary>
        public int MemberMinutes { get; set; } = 120;
        /// <summary>주차관제 시스템이 주는 입차 사진을 화면에 보여 줌</summary>
        public bool ShowImage { get; set; } = true;
        /// <summary>예전 설정 (방문 목적별) — 읽기만 하고 쓰지 않음</summary>
        public Dictionary<string, int>? FreeMinutes { get; set; }
        public string FeeText { get; set; } = "무료 시간이 지나면 10분마다 500원이 붙어요.";
    }
    public sealed class StaffCallPart { public bool Enabled { get; set; } = true; public string Url { get; set; } = ""; public string Message { get; set; } = "키오스크에서 직원을 호출했어요"; }

    public static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        NumberHandling = JsonNumberHandling.AllowReadingFromString,
        WriteIndented = true,
    };

    public KioskConfig Clone() => JsonSerializer.Deserialize<KioskConfig>(JsonSerializer.Serialize(this, Json), Json)!;

    // 화면에는 키 대신 설정 유무만 전달한다. 수신 설정의 값은 신뢰하지 않고 매번 계산한다.
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? ServerConfigured { get; private set; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? CancelConfigured { get; private set; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? PlatformConfigured { get; private set; }

    /// <summary>비밀값(기기 인증 키·관리자 PIN·주차 API 키)을 빈 문자열로 바꾼 사본 — 화면·서버로 보낼 때</summary>
    public KioskConfig Masked()
    {
        var c = Clone();
        foreach (string id in VoucherTerminal.Providers)
        {
            var part = c.Card.Provider(id);
            part.Paired = VoucherTerminal.ValidKey(part.Key);
            part.Key = "";
        }
        c.Card.LocalTerminalRegistered = NiceSale.ValidTerminal(Card.LocalTerminalId ?? "");
        c.Card.LocalTerminalId = "";
        c.Card.CultureTerminalRegistered = NiceSale.ValidTerminal(Card.CultureTerminalId ?? "");
        c.Card.CultureTerminalId = "";
        c.ServerConfigured = ServerClient.Trusted(Server.Url) && Server.DeviceKey?.Trim().Length >= 24;
        c.CancelConfigured = !string.IsNullOrWhiteSpace(Member.Platform?.CancelKey);
        c.Member.Platform.CancelKey = "";
        c.PlatformConfigured = !string.IsNullOrWhiteSpace(Member.Platform?.ApiKey);
        c.Server.DeviceKey = ""; c.Screen.AdminPin = ""; c.Parking.ApiKey = ""; c.Member.ApiKey = ""; c.GroupDb.ApiKey = ""; if (c.Member.Platform != null) c.Member.Platform.ApiKey = "";
        return c;
    }

    /// <summary>들어온 값의 비밀값이 비어 있으면 지금 값을 그대로 둠</summary>
    public void KeepSecretsFrom(KioskConfig current)
    {
        var pf = Member.Platform;
        bool sameCenter = pf != null && current.Member.Platform is { } old && pf.Url == old.Url && pf.BasePath == old.BasePath && pf.CenterId == old.CenterId;
        if (string.IsNullOrEmpty(Card.CultureTerminalId))
        {
            Card.CultureTerminalId = sameCenter && !Card.ClearCultureTerminalId ? current.Card.CultureTerminalId : "";
            Card.ClearCultureTerminalId = false;
        }
        if (string.IsNullOrEmpty(Card.LocalTerminalId))
        {
            Card.LocalTerminalId = sameCenter && !Card.ClearLocalTerminalId ? current.Card.LocalTerminalId : "";
            Card.ClearLocalTerminalId = false;
        }
        Card.LocalTerminalRegistered = false;
        Card.CultureTerminalRegistered = false;
        foreach (string id in VoucherTerminal.Providers)
        {
            var part = Card.Provider(id);
            var previousPart = current.Card.Provider(id);
            part.Paired = false;
            if (string.IsNullOrEmpty(part.Key))
                part.Key = sameCenter && part.Merchant == previousPart.Merchant && part.Port == previousPart.Port ? previousPart.Key : "";
        }
        if (string.IsNullOrEmpty(Card.LocalDll)) Card.LocalDll = current.Card.LocalDll;
        if (string.IsNullOrEmpty(Server.DeviceKey)) Server.DeviceKey = current.Server.DeviceKey;
        if (string.IsNullOrEmpty(Screen.AdminPin)) Screen.AdminPin = current.Screen.AdminPin;
        if (string.IsNullOrEmpty(Parking.ApiKey)) Parking.ApiKey = current.Parking.ApiKey;
        if (string.IsNullOrEmpty(Member.ApiKey)) Member.ApiKey = current.Member.ApiKey;
        if (string.IsNullOrEmpty(GroupDb.ApiKey)) GroupDb.ApiKey = current.GroupDb.ApiKey;
        Member.Platform ??= new();
        if (string.IsNullOrEmpty(Member.Platform.CancelKey) && sameCenter && Member.Platform.CancelUrl == current.Member.Platform.CancelUrl)
            Member.Platform.CancelKey = current.Member.Platform.CancelKey;
        if (string.IsNullOrEmpty(Member.Platform.ApiKey) && current.Member.Platform is { } previous &&
            Member.Platform.Url == previous.Url && Member.Platform.BasePath == previous.BasePath && Member.Platform.CenterId == previous.CenterId)
            Member.Platform.ApiKey = previous.ApiKey;
    }

    /// <summary>결제 대행사 이름 (결제 에이전트에 보낼 값)</summary>
    public string VanName => Card.Van == "ETC" ? Card.VanOther : Card.Van;

    /// <summary>staffCall.url 이 비어 있으면 관리 서버로</summary>
    public string StaffCallUrl => !string.IsNullOrWhiteSpace(StaffCall.Url) ? StaffCall.Url.Trim()
        : string.IsNullOrWhiteSpace(Server.Url) ? "" : Server.Url.TrimEnd('/') + "/api/kiosk/staff-calls";

    public static readonly int[] Bauds = [9600, 19200, 38400, 57600, 115200];

    public string? Validate()
    {
        static bool Url(string v) => string.IsNullOrWhiteSpace(v) || Regex.IsMatch(v, @"^https?://\S+$", RegexOptions.IgnoreCase);
        if (!Regex.IsMatch(Kiosk.Id ?? "", "^[A-Za-z0-9-]{2,32}$")) return "키오스크 ID는 영문·숫자·-로 2–32자예요.";
        if (string.IsNullOrWhiteSpace(Kiosk.Location)) return "설치 위치를 적어 주세요.";
        if (Screen.IdleSeconds is < 20 or > 600) return "처음 화면으로 돌아가는 시간은 20–600초로 정해 주세요.";
        if (!string.IsNullOrEmpty(Screen.AdminPin) && (Screen.AdminPin is "0000" or "1357" || !Regex.IsMatch(Screen.AdminPin, @"^[0-9]{4}$"))) return "관리자 PIN은 0000과 1357을 제외한 숫자 4자리예요.";
        if (Screen.ResultSeconds is < 3 or > 60) return "완료 화면은 3~60초로 설정해 주세요.";
        if (Card.Mode is not ("agent" or "niceVcat" or "niceDll" or "off") || Parking.Mode is not ("api" or "off") ||
            GroupDb.Mode is not ("api" or "off") || MemberCard.Mode is not ("reader" or "off"))
            return "지원하지 않는 기기 연동 방식이에요.";
        if (!string.IsNullOrWhiteSpace(Server.Url) && !ServerClient.Trusted(Server.Url))
            return "관리 서버는 HTTPS 주소를 사용해 주세요. 같은 PC에서만 HTTP를 쓸 수 있어요.";
        if (!Url(Server.Url) || !Url(StaffCall.Url)) return "주소는 http:// 로 시작해야 해요.";
        foreach (string id in VoucherTerminal.Providers)
        {
            var part = Card.Provider(id);
            if (!string.IsNullOrEmpty(part.DealType) && !VoucherProof.ValidDeal(part.DealType))
                return "상품권 수납 구분은 플랫폼에서 확인한 승인용 코드로 설정해 주세요.";
            if (part.Port is < 1024 or > 65535 || !Regex.IsMatch(part.Merchant ?? "", @"\A[A-Za-z0-9_-]{0,40}\z") ||
                (part.Enabled && string.IsNullOrEmpty(part.Merchant)))
                return "모바일 상품권 가맹점 ID와 연결 포트를 확인해 주세요.";
            if (!string.IsNullOrEmpty(part.Key) && !VoucherTerminal.ValidKey(part.Key))
                return "상품권 연결 키는 64자리 16진수입니다.";
        }
        if (Card.SignatureMode is not ("screen" or "pad")) return "서명 방식을 확인해 주세요.";
        if (Card.IsNice && Card.SignatureMode == "screen" && Card.ZeroPay.Enabled && Card.ZeroPayReader == "pad")
            return "화면 서명과 제로페이 서명패드 스캔을 함께 사용할 수 없습니다. 서명 방식 또는 스캐너를 변경하세요.";
        if (Card.ZeroPayReader is not ("agent" or "reader" or "pad") ||
            Card.ZeroPay.Enabled && Card.ZeroPayReader != "agent" && Card.Mode != "niceDll")
            return "제로페이 직접 연결은 NICE 원본 DLL 방식에서만 사용할 수 있습니다.";
        if (!string.IsNullOrEmpty(Card.SeoulPay.DealType) && Card.SeoulPay.DealType == Card.ZeroPay.DealType)
            return "서울Pay+와 제로페이의 수납 구분을 구별할 수 없습니다.";
        if (Card.ClearLocalTerminalId || !string.IsNullOrEmpty(Card.LocalTerminalId) &&
            (!NiceSale.ValidTerminal(Card.LocalTerminalId) || Card.LocalTerminalId.Equals(Card.CultureTerminalId, StringComparison.OrdinalIgnoreCase)))
            return "지역화폐 카드 번호는 문화비와 다른 단말기 번호로 등록해 주세요. 영문·숫자 10자리입니다.";
        if (Card.ClearCultureTerminalId || (!string.IsNullOrEmpty(Card.CultureTerminalId) && !NiceSale.ValidTerminal(Card.CultureTerminalId)))
            return "문화비 번호는 영문·숫자 10자리예요. 삭제와 등록은 따로 해 주세요.";
        if (Card.IsNice && (Card.VatPolicy is not ("server" or "item") || Card.Van != "NICE" || !Regex.IsMatch(Card.ReaderPort ?? "", @"^COM[1-9][0-9]{0,2}$") || !Bauds.Contains(Card.ReaderBaud)))
            return "NICE VCAT와 연결할 카드 리더 설정을 확인해 주세요.";
        var ports = new List<string>();
        if (MemberCard.Mode == "reader" && MemberCard.Input == "serial") ports.Add(MemberCard.Port);
        if (Printer.Enabled && Printer.Connection == "serial") ports.Add(Printer.Port);
        if (Card.IsNice) ports.Add(Card.ReaderPort!);
        if (ports.Distinct(StringComparer.OrdinalIgnoreCase).Count() != ports.Count) return "장치별로 다른 COM 포트를 지정해 주세요.";
        if (Card.Mode == "agent" && (string.IsNullOrWhiteSpace(Card.AgentUrl) || !Url(Card.AgentUrl))) return "결제 에이전트 주소를 http:// 로 적어 주세요.";
        if (Parking.Mode == "api" && (string.IsNullOrWhiteSpace(Parking.ApiUrl) || !Url(Parking.ApiUrl))) return "주차관제 API 주소를 http:// 로 적어 주세요.";
        if (Printer.PaperWidth is not (58 or 80)) return "용지 폭은 58mm 또는 80mm예요.";
        if (Printer.Connection is not ("driver" or "serial")) return "프린터 연결 방식이 올바르지 않아요.";
        if (Printer.Connection == "serial" && !Regex.IsMatch(Printer.Port ?? "", @"^COM\d{1,3}$")) return "프린터 포트는 COM1처럼 적어 주세요.";
        if (!Bauds.Contains(Printer.Baud) || !Bauds.Contains(MemberCard.Baud)) return "통신 속도(bps)가 올바르지 않아요.";
        if (Printer.FeedLines is < 0 or > 20) return "자르기 전에 올릴 줄 수는 0–20이에요.";
        Printer.Business ??= new();
        if (new[] { Printer.Business.Name, Printer.Business.Number, Printer.Business.Ceo, Printer.Business.Address, Printer.Business.Tel }.Any(v => (v ?? "").Length > 100)) return "영수증 사업장 정보는 100자까지 적어 주세요.";
        if (MemberCard.Input is not ("keyboard" or "serial" or "app")) return "회원증 리더 종류가 올바르지 않아요.";
        if (MemberCard.Input == "serial" && !Regex.IsMatch(MemberCard.Port ?? "", @"^COM\d{1,3}$")) return "회원증 리더 포트는 COM2처럼 적어 주세요.";
        if (Member.Mode == "api" && (string.IsNullOrWhiteSpace(Member.ApiUrl) || !Url(Member.ApiUrl))) return "회원관리 API 주소를 http:// 또는 https:// 로 적어 주세요.";
        if (Member.Mode is not ("api" or "platform" or "off")) return "회원 정보 연동 방식이 올바르지 않아요.";
        var pf = Member.Platform ??= new();
        if (Member.Mode == "platform")
        {
            if (string.IsNullOrWhiteSpace(pf.Url) || !Url(pf.Url)) return "통합플랫폼 주소를 http:// 또는 https:// 로 적어 주세요.";
            if (!Regex.IsMatch(pf.CenterId ?? "", @"^\d{1,6}$")) return "센터 ID는 숫자로 적어 주세요 (마포 116).";
            if (!Regex.IsMatch(pf.BasePath ?? "", @"^/[\w./-]*$")) return "API 경로는 /be.asp/ty.youth 처럼 /로 시작해요.";
        }
        if (pf.AutoCancel && (!EnrollmentCancel.ValidUrl(pf.CancelUrl) || string.IsNullOrWhiteSpace(pf.CancelKey) ||
            pf.CancelKey.Any(char.IsWhiteSpace) || pf.CancelKey == pf.ApiKey))
            return "수강 취소 전용 HTTPS 주소와 별도 인증 키를 확인하세요.";
        if (pf.RetakeFrom is < 1 or > 31 || pf.RetakeTo is < 1 or > 31)
            return "재수강 표시일은 1–31일 사이로 입력해 주세요.";
        if (pf.TokenMinutes is < 1 or > 1440) return "로그인 유지 시간은 1–1440분이에요.";
        foreach (var sc in new[] { pf.SpaceComma, pf.SpaceRental, pf.SpaceGroup })
            if (!string.IsNullOrEmpty(sc) && !Regex.IsMatch(sc, @"^\d{1,20}$")) return "자유공간 상품 코드는 숫자예요.";
        if (Menus.Count > 0 && Menus.Values.All(v => !v)) return "메뉴를 하나 이상 켜 주세요.";
        if (Parking.MemberMinutes is < 10 or > 1440) return "회원 무료 주차 시간은 10–1440분으로 적어 주세요.";
        if (GroupDb.Mode == "api" && (string.IsNullOrWhiteSpace(GroupDb.ApiUrl) || !Url(GroupDb.ApiUrl))) return "활동단 회원 DB API 주소를 http:// 또는 https:// 로 적어 주세요.";
        if (Guardian.Enabled && Guardian.UnderAge is < 1 or > 24) return "보호자 연락처를 받는 나이는 1–24세로 적어 주세요.";
        var reasons = Access.Reasons ?? [];
        if (reasons.Count > 20) return "이용 제한 사유는 20개까지 만들 수 있어요.";
        if (reasons.Any(r => string.IsNullOrWhiteSpace(r) || r.Length > 20)) return "이용 제한 사유는 1–20자로 적어 주세요.";
        foreach (var b in Access.Blocks ?? [])
        {
            if (b.Target is not ("comma" or "room")) return "이용 제한 대상이 올바르지 않아요.";
            if (b.Target == "room" && string.IsNullOrWhiteSpace(b.RoomId)) return "막을 활동실을 골라 주세요.";
            if (!DateTime.TryParse(b.From, out var from)) return "이용 제한 시작 시각이 올바르지 않아요.";
            if (!string.IsNullOrEmpty(b.To) && (!DateTime.TryParse(b.To, out var to) || to <= from)) return "이용 제한의 끝이 시작보다 뒤여야 해요.";
            if (string.IsNullOrWhiteSpace(b.Reason)) return "이용 제한 사유를 골라 주세요.";
        }
        if ((Access.Blocks?.Count ?? 0) > 200) return "이용 제한이 너무 많아요. 끝난 것을 지워 주세요.";
        var codes = StaffQr.Codes ?? [];
        if (codes.Count > 100) return "직원 QR은 100개까지 등록할 수 있어요.";
        if (codes.Any(x => string.IsNullOrWhiteSpace(x.Name) || x.Name.Length > 20)) return "직원 이름은 1–20자로 적어 주세요.";
        if (codes.Any(x => !Regex.IsMatch(x.Hash ?? "", "^[0-9a-f]{64}$"))) return "직원 QR 확인값이 올바르지 않아요.";
        if (Comma.MaxAge is < 9 or > 29) return "콤마 이용 나이 상한은 만 9–29세로 적어 주세요.";
        var survey = Comma.Survey ?? [];
        if (survey.Count > 10) return "콤마 설문은 10개까지 만들 수 있어요.";
        var ids = new HashSet<string>();
        for (var i = 0; i < survey.Count; i++)
        {
            var q = survey[i];
            if (string.IsNullOrWhiteSpace(q.Title)) return $"콤마 설문 {i + 1}번 질문의 내용을 적어 주세요.";
            if (q.Type is not ("single" or "multi" or "text")) return $"콤마 설문 {i + 1}번 질문의 답하는 방식이 올바르지 않아요.";
            if (q.Type != "text" && (q.Options?.Count ?? 0) + (q.Etc ? 1 : 0) < 2) return $"콤마 설문 {i + 1}번 질문에 보기를 2개 이상 적어 주세요.";
            if ((q.Options?.Count ?? 0) > 12) return $"콤마 설문 {i + 1}번 질문의 보기는 12개까지예요.";
            if (string.IsNullOrWhiteSpace(q.Id)) q.Id = "q" + (i + 1);
            if (!ids.Add(q.Id)) return $"콤마 설문 {i + 1}번 질문의 id가 다른 질문과 같아요.";
        }
        return null;
    }
}

/// <summary>설정 파일 읽기·쓰기. 바뀌면 Changed 이벤트</summary>
public sealed class ConfigStore
{
    readonly object gate = new();
    public static string FilePath => Path.Combine(KioskSettings.DataDir, "kiosk-settings.json");
    public KioskConfig Current { get; private set; }
    public event Action<KioskConfig, string>? Changed; // (설정, 바꾼 쪽: "local" | "server")

    public ConfigStore(KioskSettings app)
    {
        KioskConfig? loaded = null;
        string? protectedKey = null;
        try
        {
            if (File.Exists(FilePath))
            {
                var disk = JsonNode.Parse(File.ReadAllText(FilePath));
                loaded = disk?.Deserialize<KioskConfig>(KioskConfig.Json);
                protectedKey = (string?)disk?["localPlatformKey"];
                if (loaded != null)
                {
                    loaded.Member.Platform ??= new();
                    loaded.Member.Platform.CancelKey = LocalPlatformKey.Restore((string?)disk?["localCancelKey"] ?? "");
                    if (loaded.Member.Platform.CancelKey.Length == 0) loaded.Member.Platform.AutoCancel = false;
                    string stored = (string?)disk?["localRegionalTerminal"] ?? "";
                    loaded.Card.LocalTerminalId = LocalPlatformKey.Restore(stored);
                    if (stored.Length > 0 && loaded.Card.LocalTerminalId.Length == 0) loaded.Card.LocalCard = false;
                    foreach (string id in VoucherTerminal.Providers)
                        loaded.Card.Provider(id).Key = LocalPlatformKey.Restore((string?)disk?["localKey_" + id] ?? "");
                    loaded.Card.CultureTerminalId = LocalPlatformKey.Restore((string?)disk?["localCultureTerminal"] ?? "");
                    loaded.Card.LocalDll = (string?)disk?["localNiceDll"] ?? "";
                }
            }
        }
        catch (Exception ex) { Log.Error("kiosk-settings.json을 읽지 못해 기본값으로 시작합니다", ex); }
        if (loaded == null)
        {
            loaded = new KioskConfig();
            var id = "KIOSK-" + Regex.Replace(Environment.MachineName.ToUpperInvariant(), "[^A-Z0-9-]", "");
            loaded.Kiosk.Id = id.Length > 32 ? id[..32] : id;
            loaded.Screen.AdminPin = app.AdminPin;   // 처음 설치: appsettings.json 의 AdminPin 을 시작 PIN 으로
            loaded.Revision = 0;
            Write(loaded);
        }
        if (string.IsNullOrWhiteSpace(loaded.Card.Van)) loaded.Card.Van = "KICC"; // 예전 설정(빈 값) 보정
        if (loaded.Member.Mode is not ("platform" or "api")) loaded.Member.Mode = "off";
        if (loaded.MemberCard.Mode != "reader") loaded.MemberCard.Mode = "off";
        if (loaded.GroupDb.Mode != "api") loaded.GroupDb.Mode = "off";
        loaded.Member.Platform ??= new();
        if (!string.IsNullOrEmpty(protectedKey))
        {
            loaded.Member.Platform.ApiKey = LocalPlatformKey.Restore(protectedKey);
            if (loaded.Member.Platform.ApiKey.Length == 0) loaded.Member.Platform.Write = false;
        }
        if (loaded.Card.Mode is not ("agent" or "niceVcat" or "niceDll")) loaded.Card.Mode = "off";
        if (loaded.Parking.Mode != "api") loaded.Parking.Mode = "off";
        if (loaded.Screen.AdminPin is "" or "1357" or "0000") loaded.Screen.AdminPin = app.AdminPin;
        if (ServerClient.Trusted(app.ServerUrl) && app.DeviceKey.Length >= 24)
        {
            loaded.Server.Url = app.ServerUrl;
            loaded.Server.DeviceKey = app.DeviceKey;
        }
        if (loaded.Screen.AdminPin is "1357" or "0000" || !Regex.IsMatch(loaded.Screen.AdminPin,@"^[0-9]{4}$")) loaded.Screen.AdminPin="";
        Current = loaded;
    }

    /// <summary>키오스크 관리자 화면에서 저장</summary>
    public KioskConfig SaveLocal(KioskConfig incoming)
    {
        lock (gate)
        {
            incoming.KeepSecretsFrom(Current);
            var err = incoming.Validate();
            if (err != null) throw new KioskException(err);
            incoming.Revision = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            Write(incoming);
            Current = incoming;
        }
        Log.Info("설정 저장 (키오스크 관리자 화면)");
        Changed?.Invoke(Current, "local");
        return Current;
    }

    /// <summary>관리 서버가 더 새로운 설정을 내려줬을 때</summary>
    public bool ApplyFromServer(KioskConfig incoming)
    {
        lock (gate)
        {
            if (incoming.Revision <= Current.Revision) return false;
            // Agent pairing is local. Never accept these keys from the control server.
            foreach (string id in VoucherTerminal.Providers) incoming.Card.Provider(id).Key = "";
            incoming.KeepSecretsFrom(Current);
            incoming.Kiosk.Id = Current.Kiosk.Id;          // ID와 서버 주소는 키오스크에서만 바꿈
            incoming.Server.Url = Current.Server.Url;
            if (incoming.Validate() is { } err) { Log.Warn($"서버 설정을 적용하지 않음: {err}"); return false; }
            Write(incoming);
            Current = incoming;
        }
        Log.Info($"설정 적용 (관리 웹, revision {Current.Revision})");
        Changed?.Invoke(Current, "server");
        return true;
    }

    static void Write(KioskConfig c)
    {
        Directory.CreateDirectory(KioskSettings.DataDir);
        var tmp = FilePath + ".tmp";
        var disk = c.Clone();
        disk.Member.Platform.CancelKey = "";
        disk.Member.Platform.ApiKey = "";
        disk.Card.LocalTerminalId = "";
        disk.Card.CultureTerminalId = "";
        foreach (string id in VoucherTerminal.Providers) disk.Card.Provider(id).Key = "";
        var json = JsonSerializer.SerializeToNode(disk, KioskConfig.Json)!.AsObject();
        json["localRegionalTerminal"] = LocalPlatformKey.Protect(c.Card.LocalTerminalId ?? "");
        foreach (string id in VoucherTerminal.Providers)
            json["localKey_" + id] = LocalPlatformKey.Protect(c.Card.Provider(id).Key ?? "");
        json["localCultureTerminal"] = LocalPlatformKey.Protect(c.Card.CultureTerminalId ?? "");
        json["localNiceDll"] = c.Card.LocalDll;
        json["localCancelKey"] = LocalPlatformKey.Protect(c.Member.Platform.CancelKey ?? "");
        json["localPlatformKey"] = LocalPlatformKey.Protect(c.Member.Platform.ApiKey ?? "");
        File.WriteAllText(tmp, json.ToJsonString(KioskConfig.Json));
        File.Move(tmp, FilePath, overwrite: true);
    }
}
