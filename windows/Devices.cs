using System.Drawing.Printing;
using System.Media;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace MapoKiosk;

/* --------------------------------------------------------------------------
   주변기기 연결부 — 키오스크 관리자 화면의 설정(KioskConfig)대로 만들어집니다.
   · 카드 결제기: 시연 / 결제 에이전트(HTTP) / 사용 안 함
   · 영수증 프린터: 윈도우에 설치된 프린터(드라이버) 또는 COM 포트 ESC/POS(시리얼, SerialDevices.cs)
   · 주차관제: 시연 / HTTP API / 사용 안 함
   · 직원 호출: 관리 서버(또는 지정 주소)로 HTTP 전송
   · 회원 정보: 회원관리 시스템 · 활동단 회원 DB HTTP API (회원증 확인·콤마 가입·간편비밀번호)
   결제 에이전트·주차관제 API의 요청 모양은 windows/README.md 7장에 적어 두었습니다.
   업체 규격이 다르면 해당 클래스만 고치면 됩니다.
   -------------------------------------------------------------------------- */

/// <summary>Detail: 통합플랫폼 승인 기록(approval_insert)에 쓰는 카드 정보 { cardNo(가린 번호), cardName, acquirer, purchaseCode, terminalId, responseCode, approvalDate, approvalTime }</summary>
public sealed record PaymentResult(bool Approved, string? ApprovalNo, string? Message, bool Demo, JsonObject? Detail = null);
public sealed record TestResult(bool Ok, string Message);
/// <summary>입차 차량. Image: 입차 사진 (data URL — 화면이 바로 띄울 수 있게 앱이 받아서 바꿔 줌)</summary>
public sealed record Vehicle(string Id, string Plate, string InAt, string? Desc, string? Image = null);
public sealed record CancelResult(bool Cancelled, string? Message);

public static class Http
{
    public static readonly HttpClient Client = new() { Timeout = TimeSpan.FromSeconds(15) };
    /// <summary>카드를 꽂고 승인받을 때까지 기다려야 하는 결제용</summary>
    public static readonly HttpClient Long = new() { Timeout = TimeSpan.FromSeconds(150) };
    /// <summary>업데이트·엔지니어 파일처럼 큰 파일 (시간 제한은 부르는 쪽의 취소 토큰으로)</summary>
    public static readonly HttpClient Big = new() { Timeout = Timeout.InfiniteTimeSpan };
    public static string Short(Exception ex) => ex is TaskCanceledException ? "응답 시간 초과" : ex.InnerException?.Message ?? ex.Message;
}

public sealed class Devices
{
    public required IPaymentTerminal Payment { get; init; }
    public required ReceiptPrinter Printer { get; init; }
    public required IParkingSystem Parking { get; init; }
    public required StaffCaller Staff { get; init; }
    public required MemberApi Member { get; init; }
    /// <summary>활동단 회원 DB (활동단 회원증 확인)</summary>
    public required MemberApi Group { get; init; }
    /// <summary>서울시 청소년시설 통합플랫폼(짐어스) — 회원 연동 방식이 'platform'일 때</summary>
    public required YouthPlatform Platform { get; init; }

    public static Devices Create(KioskConfig c) => new()
    {
        Payment = c.Card.Mode switch { "agent" => new AgentPaymentTerminal(c.Card, c.VanName), "off" => new OffPaymentTerminal(), _ => new DemoPaymentTerminal() },
        Printer = new ReceiptPrinter(c),
        Parking = c.Parking.Mode switch { "api" => new ApiParking(c.Parking), "off" => new OffParking(), _ => new DemoParking(c.Parking.ShowImage) },
        Staff = new StaffCaller(c),
        Member = MemberApi.For(c.Member),
        Group = MemberApi.For(c.GroupDb),
        Platform = new YouthPlatform(c.Member.Platform ?? new()),
    };

    /// <summary>관리 서버에 보고할 상태: ok · demo · off · error</summary>
    public Dictionary<string, string> Status(KioskConfig c) => new()
    {
        ["printer"] = !c.Printer.Enabled ? "off" : Printer.LastError != null ? "error" : "ok",
        ["card"] = c.Card.Mode switch { "demo" => "demo", "off" => "off", _ => Payment.LastError != null ? "error" : "ok" },
        ["parking"] = c.Parking.Mode switch { "demo" => "demo", "off" => "off", _ => Parking.LastError != null ? "error" : "ok" },
    };
}

/* ---- 카드 결제기 ---------------------------------------------------------- */
public interface IPaymentTerminal
{
    string? LastError { get; }
    /// <summary>installment: 할부 개월 (0·1 = 일시불)</summary>
    Task<PaymentResult> ApproveAsync(int amount, string item, CancellationToken ct, int installment = 0);
    Task<TestResult> TestAsync(CancellationToken ct);
    /// <summary>승인 취소 (키오스크 관리자 화면의 결제 취소)</summary>
    Task<CancelResult> CancelAsync(string approvalNo, int amount, string approvedAt, CancellationToken ct);
}

public sealed class DemoPaymentTerminal : IPaymentTerminal
{
    public string? LastError => null;
    public async Task<PaymentResult> ApproveAsync(int amount, string item, CancellationToken ct, int installment = 0)
    {
        await Task.Delay(1500, ct);
        var no = Random.Shared.Next(10_000_000, 99_999_999).ToString();
        Log.Info($"[시연 결제] {item} {amount:N0}원 승인 {no}{(installment > 1 ? $" (할부 {installment}개월)" : "")}");
        var now = DateTime.Now;
        return new PaymentResult(true, no, null, true, new JsonObject { ["cardNo"] = "123456******1234", ["cardName"] = "시연카드", ["acquirer"] = "시연카드사", ["purchaseCode"] = "00",
            ["terminalId"] = "DEMO", ["responseCode"] = "0000", ["approvalDate"] = now.ToString("yyyyMMdd"), ["approvalTime"] = now.ToString("HHmmss") });
    }
    public Task<TestResult> TestAsync(CancellationToken ct) => Task.FromResult(new TestResult(true, "시연 모드예요. 결제는 항상 승인돼요."));
    public async Task<CancelResult> CancelAsync(string approvalNo, int amount, string approvedAt, CancellationToken ct)
    {
        await Task.Delay(1200, ct);
        Log.Info($"[시연 결제 취소] {approvalNo} {amount:N0}원");
        return new CancelResult(true, "시연: 결제를 취소했어요.");
    }
}

public sealed class OffPaymentTerminal : IPaymentTerminal
{
    public string? LastError => null;
    public Task<PaymentResult> ApproveAsync(int amount, string item, CancellationToken ct, int installment = 0) =>
        Task.FromResult(new PaymentResult(false, null, "지금은 카드 결제를 할 수 없어요. 결제 방법에서 '안내데스크에서 결제'를 골라 주세요.", false));
    public Task<TestResult> TestAsync(CancellationToken ct) => Task.FromResult(new TestResult(false, "카드 결제기를 '사용 안 함'으로 해 두었어요."));
    public Task<CancelResult> CancelAsync(string approvalNo, int amount, string approvedAt, CancellationToken ct) =>
        Task.FromResult(new CancelResult(false, "카드 결제기를 '사용 안 함'으로 해 두어서 여기서 취소할 수 없어요. 결제 대행사 가맹점 화면에서 취소해 주세요."));
}

/// <summary>VAN사 결제 에이전트(로컬 HTTP): POST {agentUrl}/approve, GET {agentUrl}/health</summary>
public sealed class AgentPaymentTerminal(KioskConfig.CardPart c, string van) : IPaymentTerminal
{
    public string? LastError { get; private set; }
    string Base => c.AgentUrl.TrimEnd('/');

    public async Task<PaymentResult> ApproveAsync(int amount, string item, CancellationToken ct, int installment = 0)
    {
        try
        {
            using var res = await Http.Long.PostAsJsonAsync(Base + "/approve", new { amount, item, terminalId = c.TerminalId, van, installment }, ct);
            var j = await res.Content.ReadFromJsonAsync<JsonObject>(ct);
            LastError = null;
            var ok = res.IsSuccessStatusCode && ((bool?)j?["approved"] ?? false);
            Log.Info($"[결제] {item} {amount:N0}원 → {(ok ? "승인 " + (string?)j?["approvalNo"] : "거절 " + (string?)j?["message"])}");
            // 결제 에이전트가 카드 정보를 주면 통합플랫폼 승인 기록에 씀 (cardNo 는 가린 번호만)
            return new PaymentResult(ok, (string?)j?["approvalNo"], ok ? null : (string?)j?["message"] ?? "카드 결제가 승인되지 않았어요.", false, ok ? j?.DeepClone() as JsonObject : null);
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            LastError = Http.Short(ex);
            Log.Error("결제 에이전트 연결 실패", ex);
            return new PaymentResult(false, null, "결제기와 연결되지 않았어요. 안내데스크에서 결제해 주세요.", false);
        }
    }

    /// <summary>POST {agentUrl}/cancel → { cancelled, message }</summary>
    public async Task<CancelResult> CancelAsync(string approvalNo, int amount, string approvedAt, CancellationToken ct)
    {
        try
        {
            using var res = await Http.Long.PostAsJsonAsync(Base + "/cancel", new { approvalNo, amount, approvedAt, terminalId = c.TerminalId, van }, ct);
            var j = await res.Content.ReadFromJsonAsync<JsonObject>(ct);
            var ok = res.IsSuccessStatusCode && ((bool?)j?["cancelled"] ?? false);
            Log.Info($"[결제 취소] {approvalNo} {amount:N0}원 → {(ok ? "취소됨" : "실패 " + (string?)j?["message"])}");
            return new CancelResult(ok, ok ? null : (string?)j?["message"] ?? "결제를 취소하지 못했어요.");
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            LastError = Http.Short(ex);
            Log.Error("결제 취소 중 결제 에이전트 연결 실패", ex);
            return new CancelResult(false, "결제기와 연결되지 않았어요. 결제 대행사 가맹점 화면에서 취소해 주세요.");
        }
    }

    public async Task<TestResult> TestAsync(CancellationToken ct)
    {
        try
        {
            using var res = await Http.Client.GetAsync(Base + "/health", ct);
            LastError = res.IsSuccessStatusCode ? null : $"HTTP {(int)res.StatusCode}";
            return res.IsSuccessStatusCode ? new TestResult(true, $"결제 에이전트가 응답했어요. ({van} {c.TerminalId})".Replace("( )", ""))
                : new TestResult(false, $"결제 에이전트가 오류로 응답했어요 (HTTP {(int)res.StatusCode}).");
        }
        catch (Exception ex) { LastError = Http.Short(ex); return new TestResult(false, $"결제 에이전트에 연결하지 못했어요: {Http.Short(ex)}"); }
    }
}

/* ---- 영수증 프린터 -------------------------------------------------------- */
/// <summary>영수증 출력 — 윈도우 프린터(드라이버) 또는 COM 포트(ESC/POS). 모양은 Receipt.cs (기존 키오스크 영수증과 같은 내용)</summary>
public sealed class ReceiptPrinter(KioskConfig c)
{
    KioskConfig.PrinterPart p => c.Printer;
    public string? LastError { get; private set; }

    public static List<string> Installed()
    {
        try { return PrinterSettings.InstalledPrinters.Cast<string>().ToList(); }
        catch (Exception ex) { Log.Error("프린터 목록 읽기 실패", ex); return []; }
    }

    /// <summary>예전 방식(문자열 줄) — 첫 줄은 제목</summary>
    public Task<bool> PrintAsync(IReadOnlyList<string> body, CancellationToken ct) => PrintAsync(Receipt.FromLines(body, c), ct);

    /// <summary>영수증 JSON (Receipt.cs 머리말) — business 는 통합플랫폼 사업장 정보(없으면 설정)</summary>
    public Task<bool> PrintAsync(JsonObject receipt, JsonObject? business, CancellationToken ct) => PrintAsync(Receipt.Build(receipt, c, business), ct);

    public Task<bool> PrintAsync(List<RLine> lines, CancellationToken ct) => Task.Run(() =>
    {
        SaveCopy(lines.Select(l => l.Logo != null ? "[로고]" : l.Text).ToList());
        if (!p.Enabled) return false;
        if (p.Connection == "serial")
        {
            try { SerialReceipt.Print(p, lines); LastError = null; Log.Info($"[영수증] {p.Port} 출력 (시리얼)"); return true; }
            catch (Exception ex)
            {
                LastError = ex is IOException or UnauthorizedAccessException ? $"{p.Port} 포트를 열지 못했어요 (포트가 없거나 다른 프로그램이 쓰는 중이에요)" : ex.Message;
                Log.Error($"영수증 출력 실패 ({p.Port})", ex);
                return false;
            }
        }
        try
        {
            using var doc = new PrintDocument();
            if (!string.IsNullOrWhiteSpace(p.Name)) doc.PrinterSettings.PrinterName = p.Name;
            if (!doc.PrinterSettings.IsValid) throw new InvalidOperationException($"프린터를 찾지 못했어요: {p.Name}");
            var widthHundredthsInch = p.PaperWidth == 58 ? 228 : 315;
            doc.DefaultPageSettings.Margins = new Margins(8, 8, 10, 10);
            var logoHeight = lines.Sum(l => l.Logo is { } lg ? lg.Height * 100 / 203 : 0); // 로고 높이 (1/100인치)
            doc.DefaultPageSettings.PaperSize = new PaperSize("Receipt", widthHundredthsInch, 80 + lines.Count * 18 + logoHeight);
            doc.DocumentName = "키오스크 영수증";
            doc.PrintController = new StandardPrintController(); // 인쇄 중 진행 창을 띄우지 않음
            doc.PrintPage += (_, e) =>
            {
                var g = e.Graphics!;
                g.PageUnit = GraphicsUnit.Display; // 1/100인치
                Receipt.Draw(g, lines, Receipt.Cols(p.PaperWidth), e.MarginBounds.Left, e.MarginBounds.Top, e.MarginBounds.Width);
                e.HasMorePages = false;
            };
            doc.Print();
            LastError = null;
            Log.Info($"[영수증] {doc.PrinterSettings.PrinterName} 출력");
            return true;
        }
        catch (Exception ex) { LastError = ex.Message; Log.Error("영수증 출력 실패", ex); return false; }
    }, ct);

    public async Task<TestResult> TestAsync(CancellationToken ct)
    {
        if (!p.Enabled) return new TestResult(false, "영수증 출력이 꺼져 있어요.");
        var sample = Receipt.Sample();
        sample["title"] = "테스트 영수증";
        var ok = await PrintAsync(sample, null, ct);
        var where = p.Connection == "serial" ? $"{p.Port} ({p.Baud}bps)" : string.IsNullOrWhiteSpace(p.Name) ? "기본 프린터" : p.Name;
        return ok ? new TestResult(true, $"'{where}'로 테스트 영수증을 보냈어요.")
            : new TestResult(false, $"출력하지 못했어요: {LastError}");
    }

    static void SaveCopy(List<string> lines)
    {
        try
        {
            var dir = Path.Combine(KioskSettings.DataDir, "receipts");
            Directory.CreateDirectory(dir);
            File.WriteAllLines(Path.Combine(dir, $"{DateTime.Now:yyyyMMdd-HHmmss-fff}.txt"), lines);
        }
        catch { }
    }
}

/* ---- 주차관제 ------------------------------------------------------------- */
public interface IParkingSystem
{
    string? LastError { get; }
    Task<List<Vehicle>> FindAsync(string last4, CancellationToken ct);
    Task<string> RegisterAsync(Vehicle v, string purposeId, int minutes, CancellationToken ct); // 무료 종료 시각 "HH:mm"
    Task<TestResult> TestAsync(CancellationToken ct);
}

public sealed class DemoParking(bool showImage = true) : IParkingSystem
{
    public string? LastError => null;
    public async Task<List<Vehicle>> FindAsync(string last4, CancellationToken ct)
    {
        await Task.Delay(500, ct);
        if (last4 == "0000") return [];
        string? Photo(string plate, string inAt, string color) => showImage ? EntryPhoto(plate, inAt, color) : null;
        return [new("v1", $"12가 {last4}", "13:42", "흰색 승용차", Photo($"12가 {last4}", "13:42", "#E9ECF1")),
                new("v2", $"305나 {last4}", "15:08", "회색 SUV", Photo($"305나 {last4}", "15:08", "#8A909C"))];
    }

    /// <summary>시연 입차 사진 (SVG) — '시연 사진' 표시가 들어 있음</summary>
    static string EntryPhoto(string plate, string inAt, string color)
    {
        var day = DateTime.Now.ToString("yyyy-MM-dd");
        var svg = $"""
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" font-family="Noto Sans KR, sans-serif">
            <defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#46506A"/><stop offset="1" stop-color="#232838"/></linearGradient></defs>
            <rect width="640" height="400" fill="url(#s)"/><path d="M0 300H640V400H0z" fill="#2B303E"/>
            <path d="M30 400L230 300M610 400L410 300" stroke="#E8C547" stroke-width="6" opacity=".55"/>
            <path d="M205 182L247 112H393L435 182z" fill="{color}"/><path d="M224 177L257 124H383L416 177z" fill="#A9C1D6"/>
            <rect x="148" y="172" width="344" height="146" rx="40" fill="{color}"/>
            <rect x="168" y="212" width="74" height="28" rx="12" fill="#FFF6C8"/><rect x="398" y="212" width="74" height="28" rx="12" fill="#FFF6C8"/>
            <rect x="262" y="216" width="116" height="24" rx="6" fill="#2A2E38"/>
            <rect x="246" y="260" width="148" height="42" rx="6" fill="#FFFFFF" stroke="#111" stroke-width="3"/>
            <text x="320" y="290" font-size="25" font-weight="800" text-anchor="middle" fill="#111">{plate}</text>
            <rect x="164" y="306" width="52" height="34" rx="8" fill="#111"/><rect x="424" y="306" width="52" height="34" rx="8" fill="#111"/>
            <rect width="640" height="46" fill="#000" opacity=".5"/>
            <text x="18" y="31" font-size="21" fill="#FFF">입차 {day} {inAt} · 정문 카메라</text>
            <text x="622" y="31" font-size="21" font-weight="700" text-anchor="end" fill="#FFD34D">시연 사진</text></svg>
            """;
        return "data:image/svg+xml;base64," + Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(svg));
    }
    public async Task<string> RegisterAsync(Vehicle v, string purposeId, int minutes, CancellationToken ct)
    {
        await Task.Delay(600, ct);
        var t = TimeSpan.Parse(v.InAt).Add(TimeSpan.FromMinutes(minutes));
        Log.Info($"[시연 주차] {v.Plate} {purposeId} {minutes}분");
        return $"{(int)t.TotalHours % 24:00}:{t.Minutes:00}";
    }
    public Task<TestResult> TestAsync(CancellationToken ct) => Task.FromResult(new TestResult(true, "시연 모드예요. 입차 기록은 예시로 보여 줘요."));
}

public sealed class OffParking : IParkingSystem
{
    const string Msg = "지금은 키오스크에서 주차 등록을 할 수 없어요. 1층 안내데스크로 와 주세요.";
    public string? LastError => null;
    public Task<List<Vehicle>> FindAsync(string last4, CancellationToken ct) => throw new KioskException(Msg);
    public Task<string> RegisterAsync(Vehicle v, string purposeId, int minutes, CancellationToken ct) => throw new KioskException(Msg);
    public Task<TestResult> TestAsync(CancellationToken ct) => Task.FromResult(new TestResult(false, "주차 등록을 '사용 안 함'으로 해 두었어요."));
}

/// <summary>주차관제 HTTP API: GET {apiUrl}/vehicles?last4=, POST {apiUrl}/discounts, GET {apiUrl}/health (헤더 X-Api-Key)</summary>
public sealed class ApiParking(KioskConfig.ParkingPart p) : IParkingSystem
{
    public string? LastError { get; private set; }
    string Base => p.ApiUrl.TrimEnd('/');

    HttpRequestMessage Req(HttpMethod m, string path, object? body = null)
    {
        var r = new HttpRequestMessage(m, Base + path);
        if (!string.IsNullOrEmpty(p.ApiKey)) r.Headers.Add("X-Api-Key", p.ApiKey);
        if (body != null) r.Content = JsonContent.Create(body);
        return r;
    }

    async Task<T> Run<T>(Func<Task<T>> f)
    {
        try { var v = await f(); LastError = null; return v; }
        catch (KioskException) { throw; }
        catch (Exception ex) { LastError = Http.Short(ex); Log.Error("주차관제 API 오류", ex); throw new KioskException("주차관제 시스템과 연결되지 않았어요. 1층 안내데스크로 와 주세요."); }
    }

    /* GET /vehicles?last4=3456 → [{ id, plate, inAt, desc, imageUrl | image }]
       입차 사진: imageUrl(절대 주소 또는 API 주소 기준 상대 경로) 이면 앱이 받아서 data URL 로 바꿈,
       image 가 base64 · data URL 이면 그대로. 사진을 못 받아도 차량 목록은 그대로 보여 줌 */
    public Task<List<Vehicle>> FindAsync(string last4, CancellationToken ct) => Run(async () =>
    {
        using var res = await Http.Client.SendAsync(Req(HttpMethod.Get, "/vehicles?last4=" + Uri.EscapeDataString(last4)), ct);
        res.EnsureSuccessStatusCode();
        var arr = await res.Content.ReadFromJsonAsync<JsonArray>(ct) ?? [];
        var items = arr.OfType<JsonObject>().ToList();
        var photos = await Task.WhenAll(items.Select(o => p.ShowImage ? PhotoAsync(o, ct) : Task.FromResult<string?>(null)));
        return items.Select((o, i) => new Vehicle((string?)o["id"] ?? "", (string?)o["plate"] ?? "", (string?)o["inAt"] ?? "", (string?)o["desc"], photos[i])).ToList();
    });

    const int MaxPhotoBytes = 3 * 1024 * 1024;
    async Task<string?> PhotoAsync(JsonObject o, CancellationToken ct)
    {
        try
        {
            var inline = (string?)o["image"];
            if (!string.IsNullOrWhiteSpace(inline))
                return inline.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase) ? inline : "data:image/jpeg;base64," + inline.Trim();
            var url = (string?)o["imageUrl"];
            if (string.IsNullOrWhiteSpace(url)) return null;
            var abs = Uri.TryCreate(url, UriKind.Absolute, out var u) ? u : new Uri(new Uri(Base + "/"), url.TrimStart('/'));
            if (abs.Scheme is not ("http" or "https")) return null;
            using var req = new HttpRequestMessage(HttpMethod.Get, abs);
            // API 인증 키는 주차관제 API 와 같은 서버로만 보냄
            if (!string.IsNullOrEmpty(p.ApiKey) && Uri.TryCreate(Base, UriKind.Absolute, out var b) && b.Authority.Equals(abs.Authority, StringComparison.OrdinalIgnoreCase))
                req.Headers.Add("X-Api-Key", p.ApiKey);
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(TimeSpan.FromSeconds(6));
            using var res = await Http.Client.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, cts.Token);
            var type = res.Content.Headers.ContentType?.MediaType ?? "";
            if (!res.IsSuccessStatusCode || !type.StartsWith("image/", StringComparison.OrdinalIgnoreCase)) { Log.Warn($"입차 사진을 받지 못함 (HTTP {(int)res.StatusCode}, {type})"); return null; }
            if (res.Content.Headers.ContentLength > MaxPhotoBytes) { Log.Warn("입차 사진이 너무 커서 건너뜀"); return null; }
            var bytes = await res.Content.ReadAsByteArrayAsync(cts.Token);
            if (bytes.Length > MaxPhotoBytes) { Log.Warn("입차 사진이 너무 커서 건너뜀"); return null; }
            return $"data:{type};base64,{Convert.ToBase64String(bytes)}";
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            Log.Warn($"입차 사진을 받지 못함: {Http.Short(ex)}");
            return null;
        }
    }

    public Task<string> RegisterAsync(Vehicle v, string purposeId, int minutes, CancellationToken ct) => Run(async () =>
    {
        using var res = await Http.Client.SendAsync(Req(HttpMethod.Post, "/discounts", new { vehicleId = v.Id, plate = v.Plate, minutes, purpose = purposeId }), ct);
        res.EnsureSuccessStatusCode();
        var j = await res.Content.ReadFromJsonAsync<JsonObject>(ct);
        return (string?)j?["until"] ?? "";
    });

    public async Task<TestResult> TestAsync(CancellationToken ct)
    {
        try
        {
            using var res = await Http.Client.SendAsync(Req(HttpMethod.Get, "/health"), ct);
            LastError = res.IsSuccessStatusCode ? null : $"HTTP {(int)res.StatusCode}";
            return res.IsSuccessStatusCode ? new TestResult(true, "주차관제 시스템이 응답했어요.")
                : new TestResult(false, res.StatusCode == System.Net.HttpStatusCode.Unauthorized ? "API 인증 키가 맞지 않아요." : $"주차관제 시스템이 오류로 응답했어요 (HTTP {(int)res.StatusCode}).");
        }
        catch (Exception ex) { LastError = Http.Short(ex); return new TestResult(false, $"주차관제 시스템에 연결하지 못했어요: {Http.Short(ex)}"); }
    }
}

/* ---- 직원 호출 ------------------------------------------------------------ */
public sealed class StaffCaller(KioskConfig c)
{
    public async Task CallAsync(string screen, string? service, string? message, CancellationToken ct)
    {
        if (!c.StaffCall.Enabled) throw new KioskException("지금은 직원 호출을 쓰지 않아요. 1층 안내데스크로 와 주세요.");
        var url = c.StaffCallUrl;
        if (url.Length == 0)
        {
            Log.Warn($"[직원 호출] 보낼 곳이 없음 (화면 {screen})");
            SystemSounds.Exclamation.Play();
            throw new KioskException("직원 호출을 받을 곳이 정해지지 않았어요. 1층 안내데스크로 와 주세요.");
        }
        using var req = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = JsonContent.Create(new { kioskId = c.Kiosk.Id, kioskName = c.Kiosk.Name, location = c.Kiosk.Location, screen, service, message = message ?? c.StaffCall.Message }),
        };
        if (!string.IsNullOrEmpty(c.Server.DeviceKey)) req.Headers.Add("X-Device-Key", c.Server.DeviceKey);
        try
        {
            using var res = await Http.Client.SendAsync(req, ct);
            res.EnsureSuccessStatusCode();
            Log.Info($"[직원 호출] 보냄 → {url} (화면 {screen}, 메뉴 {service ?? "-"})");
        }
        catch (Exception ex)
        {
            Log.Error($"직원 호출 전송 실패 → {url}", ex);
            throw new KioskException("직원을 부르지 못했어요. 1층 안내데스크로 와 주세요.");
        }
    }

    public async Task<TestResult> TestAsync(CancellationToken ct)
    {
        try { await CallAsync("admin", null, "[테스트] " + c.StaffCall.Message, ct); return new TestResult(true, "직원 PC로 테스트 호출을 보냈어요. 알림이 떴는지 확인해 주세요."); }
        catch (KioskException ex) { return new TestResult(false, ex.Message); }
    }
}

/* ---- 회원 정보 연동 (회원관리 시스템 · 활동단 회원 DB HTTP API) -------------
   두 시스템 모두 같은 모양 (windows/README.md 7장):
   GET  {apiUrl}/members?phone=01012345678      → 회원 JSON | 404
   GET  {apiUrl}/cards/{카드번호}                → 회원 JSON (cardType: group · comma) | 404 · 410
   POST {apiUrl}/members                         → { id }            (콤마 키오스크 회원가입)
   POST {apiUrl}/members/{id}/verify-pin { pin } → 200 { ok } | 401 · 403 { message }
   PUT  {apiUrl}/members/{id}/pin { pin }        → 200               (간편비밀번호 만들기)
   POST {apiUrl}/members/{id}/mobile-pass        → { sentTo }        (콤마 모바일패스 문자)
   GET  {apiUrl}/health                          → 200
   헤더 X-Api-Key. 회원 JSON: { id, name, gender, birth(YYYYMMDD), phone, grade, status, expiresAt,
     cardType, groups: [{ id, name, status }], vehicle, guestbookToday }
   회원증이 있는지·활성인지는 여기(윈도우 앱)에서 확인 — 없거나 만료·정지면 이유를 화면에 보이지 않고 같은 안내만 */
public sealed class MemberApi(string mode, string apiUrl, string apiKey, string label)
{
    public const string CardHelp = "사용할 수 없는 회원증이에요. 1층 안내데스크에 문의해 주세요.";
    const string Trouble = "회원 정보를 확인하지 못했어요. 1층 안내데스크로 와 주세요.";
    public static MemberApi For(KioskConfig.MemberPart m) => new(m.Mode, m.ApiUrl, m.ApiKey, "회원관리 시스템");
    public static MemberApi For(KioskConfig.GroupDbPart g) => new(g.Mode, g.ApiUrl, g.ApiKey, "활동단 회원 DB");

    string Base => apiUrl.TrimEnd('/');
    static string Esc(string? v) => Uri.EscapeDataString(v ?? "");

    HttpRequestMessage Req(HttpMethod method, string path, object? body = null)
    {
        var r = new HttpRequestMessage(method, Base + path);
        if (!string.IsNullOrEmpty(apiKey)) r.Headers.Add("X-Api-Key", apiKey);
        if (body != null) r.Content = JsonContent.Create(body);
        return r;
    }

    /// <summary>404·410 → null, 400·401·403·409·422 → 서버가 준 message 로 안내, 그 밖의 오류 → 안내데스크</summary>
    async Task<JsonObject?> Send(HttpMethod method, string path, object? body, CancellationToken ct)
    {
        if (mode != "api") throw new KioskException($"{label} 연동이 꺼져 있어요.");
        try
        {
            using var res = await Http.Client.SendAsync(Req(method, path, body), ct);
            var code = (int)res.StatusCode;
            if (code is 404 or 410) return null;
            if (code is 400 or 401 or 403 or 409 or 422)
            {
                JsonObject? err = null;
                try { err = await res.Content.ReadFromJsonAsync<JsonObject>(ct); } catch { /* 본문 없음 */ }
                return new JsonObject { ["ok"] = false, ["status"] = code, ["message"] = (string?)err?["message"] };
            }
            res.EnsureSuccessStatusCode();
            var text = await res.Content.ReadAsStringAsync(ct);
            return string.IsNullOrWhiteSpace(text) ? new JsonObject() : JsonNode.Parse(text) as JsonObject ?? new JsonObject();
        }
        catch (KioskException) { throw; }
        catch (Exception ex)
        {
            Log.Error($"{label} API 오류 ({method})", ex); // 주소에 휴대폰 번호가 들어 있어 경로는 남기지 않음
            throw new KioskException(Trouble);
        }
    }

    /// <summary>status 가 active 가 아니거나 만료일이 지났으면 쓸 수 없음 (status 가 없으면 만료일만 봄)</summary>
    static bool IsActive(JsonObject o)
    {
        var st = (string?)o["status"];
        if (!string.IsNullOrEmpty(st) && !st.Equals("active", StringComparison.OrdinalIgnoreCase)) return false;
        if (o["active"] is JsonValue av && av.TryGetValue<bool>(out var act) && !act) return false;
        foreach (var k in new[] { "expiresAt", "validUntil" })
            if (DateTimeOffset.TryParse((string?)o[k], out var until) && until < DateTimeOffset.Now) return false;
        return true;
    }

    public async Task<JsonObject?> FindAsync(string? phone, string? cardId, bool groupDb, CancellationToken ct)
    {
        var byCard = !string.IsNullOrEmpty(cardId);
        var m = await Send(HttpMethod.Get, byCard ? "/cards/" + Esc(cardId) : "/members?phone=" + Esc(phone), null, ct);
        if (m == null) return null;
        if (m["ok"] is JsonValue okv && okv.TryGetValue<bool>(out var ok) && !ok) throw new KioskException(byCard ? CardHelp : Trouble);
        if (!IsActive(m))
        {
            Log.Info($"쓸 수 없는 {(byCard ? "회원증" : "회원")} 확인 ({label}, status={(string?)m["status"] ?? "-"})"); // 개인정보는 남기지 않음
            throw new KioskException(byCard ? CardHelp : "이 번호로는 지금 이용할 수 없어요. 1층 안내데스크에 문의해 주세요.");
        }
        // 활동단: 한 사람이 여러 활동단 → groups 배열 (활성인 소속만)
        if (m["groups"] is not JsonArray && m["group"] is JsonObject one) m["groups"] = new JsonArray(one.DeepClone());
        if (m["groups"] is JsonArray gs)
        {
            var live = new JsonArray();
            foreach (var g in gs) if (g is JsonObject go && IsActive(go)) live.Add(go.DeepClone());
            m["groups"] = live;
            if (groupDb && live.Count == 0) { Log.Info($"활성 활동단이 없는 회원증 ({label})"); throw new KioskException(CardHelp); }
        }
        if (groupDb) m["cardType"] = "group";
        // 화면으로 보내지 않는 값: 간편비밀번호, 보호자 연락처('내 정보 확인'에 보이지 않음)
        foreach (var k in new[] { "pin", "pinHash", "guardianPhone", "group" }) m.Remove(k);
        return m;
    }

    public async Task<object> VerifyPinAsync(string memberId, string? phone, string pin, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(memberId) || pin.Length != 6 || !pin.All(char.IsDigit)) return new { ok = false, message = "간편비밀번호 6자리를 눌러 주세요." };
        var r = await Send(HttpMethod.Post, $"/members/{Esc(memberId)}/verify-pin", new { pin, phone }, ct);
        if (r == null) return new { ok = false, message = Trouble };
        var ok = r["ok"] is not JsonValue v || !v.TryGetValue<bool>(out var b) || b;
        string? msg = ok ? null : (string?)r["message"] ?? "간편비밀번호가 맞지 않아요.";
        return new { ok, message = msg };
    }

    public async Task<object> RegisterAsync(JsonObject info, CancellationToken ct)
    {
        var r = await Send(HttpMethod.Post, "/members", info.DeepClone(), ct);
        if (r == null || (r["ok"] is JsonValue v && v.TryGetValue<bool>(out var ok) && !ok))
            throw new KioskException((string?)r?["message"] ?? "가입하지 못했어요. 1층 안내데스크에 문의해 주세요.");
        var id = (string?)r["id"] ?? throw new KioskException("가입하지 못했어요. 1층 안내데스크에 문의해 주세요.");
        Log.Info($"콤마 회원가입 ({label}): {id}");
        return new { id };
    }

    public async Task<object> SetPinAsync(string memberId, string pin, CancellationToken ct)
    {
        if (pin.Length != 6 || !pin.All(char.IsDigit)) throw new KioskException("간편비밀번호는 숫자 6자리예요.");
        var r = await Send(HttpMethod.Put, $"/members/{Esc(memberId)}/pin", new { pin }, ct);
        if (r == null || (r["ok"] is JsonValue v && v.TryGetValue<bool>(out var ok) && !ok))
            throw new KioskException((string?)r?["message"] ?? "간편비밀번호를 저장하지 못했어요. 1층 안내데스크에 문의해 주세요.");
        return new { ok = true };
    }

    public async Task<object> SendPassAsync(string memberId, string? phone, CancellationToken ct)
    {
        var r = await Send(HttpMethod.Post, $"/members/{Esc(memberId)}/mobile-pass", new { phone }, ct);
        if (r == null || (r["ok"] is JsonValue v && v.TryGetValue<bool>(out var ok) && !ok))
            throw new KioskException((string?)r?["message"] ?? "모바일패스를 보내지 못했어요. 1층 안내데스크에서 받을 수 있어요.");
        var sentTo = (string?)r["sentTo"] ?? (phone is { Length: >= 4 } p ? $"010-••••-{p[^4..]}" : "");
        return new { ok = true, sentTo };
    }

    /// <summary>키오스크에서 카드 결제를 취소했을 때 회원관리 시스템에 알림 → 수강 신청·결제 상태를 그쪽에서 정리
    /// POST {apiUrl}/payments/cancel { approvalNo, amount, approvedAt, cancelledAt, item, receiptNo, memberId, programId, kioskId }</summary>
    public async Task CancelPaymentAsync(JsonObject p, string kioskId, CancellationToken ct)
    {
        var body = new
        {
            approvalNo = (string?)p["approvalNo"], amount = (int?)p["amount"] ?? 0, approvedAt = (string?)p["approvedAt"], cancelledAt = (string?)p["cancelledAt"] ?? DateTimeOffset.Now.ToString("o"),
            item = (string?)p["item"], receiptNo = (string?)p["receiptNo"], memberId = (string?)p["memberId"], programId = (string?)p["programId"], kioskId,
        };
        var r = await Send(HttpMethod.Post, "/payments/cancel", body, ct);
        if (r == null) throw new KioskException("회원관리 시스템에서 그 결제를 찾지 못했어요.");
        if (r["ok"] is JsonValue v && v.TryGetValue<bool>(out var ok) && !ok) throw new KioskException((string?)r["message"] ?? "회원관리 시스템이 취소를 받지 않았어요.");
        Log.Info($"[결제 취소] 회원관리 시스템에 알림: 승인번호 {body.approvalNo}");
    }

    public async Task<TestResult> TestAsync(CancellationToken ct)
    {
        if (mode == "demo") return new TestResult(true, $"시연 모드예요. 예시 회원으로 확인해요.");
        if (mode == "off") return new TestResult(false, $"{label} 연동을 '사용 안 함'으로 해 두었어요.");
        try
        {
            using var res = await Http.Client.SendAsync(Req(HttpMethod.Get, "/health"), ct);
            return res.IsSuccessStatusCode ? new TestResult(true, $"{label}이(가) 응답했어요.")
                : new TestResult(false, res.StatusCode == System.Net.HttpStatusCode.Unauthorized ? "API 인증 키가 맞지 않아요." : $"{label}이(가) 오류로 응답했어요 (HTTP {(int)res.StatusCode}).");
        }
        catch (Exception ex) { return new TestResult(false, $"{label}에 연결하지 못했어요: {Http.Short(ex)}"); }
    }
}
