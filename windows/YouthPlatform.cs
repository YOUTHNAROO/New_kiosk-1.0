using System.Globalization;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Net.NetworkInformation;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace MapoKiosk;

/* --------------------------------------------------------------------------
   서울시 청소년시설 통합플랫폼(짐어스) 키오스크 API — 기존 키오스크(G_KioskBrowser.exe)가 쓰던 것과 같은 DB
   주소: {url}{basePath}/api/kiosk_golf.pc/...  (마포: http://platform.youth.seoul.kr + /be.asp/ty.youth)
   응답: { "Result": { "ResultCode": 0, "ResultMsg": "..." }, "ResultData1": [ ... ] }

   기존 프로그램의 로그(REST_*.txt)와 실행 파일에서 확인한 순서·필드 이름을 그대로 따릅니다.
   · 로그인     POST login/p { api_key, user_mac, user_ip } → ResultData[0].Token
   · 회원       membercard_info(카드) · member_search_phone · freespace_member_search_phone → member_info
   · 재등록     repayment_member_valid_list → repayment_recalc → 접수 일정·date_time → trs_no(T) → Insert_Save_Data_Multi
                → 카드 승인 → trs_no(CARD·PA) → approval_insert → Update_Save_Data → company_info → CF_Receipt_Print
   · 환불 신청  Member_Current_List · Refund_Reason_List · common_code_list(H26 은행) → refund_request_save_data
   · 자유공간   freespace_get_product → wf_day_save_insert_new_v2(0원) → Update_Save_Data(U1) → wf_freespace_enter_insert
   · 화면       search_notice(공지) · center_holiday_check(휴관일) · repayment_term(재등록 기간) · system_setting

   저장하는 호출(결제·환불 신청·입장 기록)은 설정 '플랫폼에 저장'(platform.write)을 켰을 때만 보냅니다.
   기존 프로그램이 로그에 남기지 않은 부분(토큰을 보내는 헤더, 일부 POST 본문 형식)은 운영 전에
   업체(짐어스) 규격이나 시험 DB로 확인해야 합니다 — windows/README.md '통합플랫폼 연동' 참고.
   -------------------------------------------------------------------------- */
public sealed class YouthPlatform(KioskConfig.PlatformPart p, string? niceTax = null, bool cultureSplit = false, string registeredCulture = "")
{
    const string Trouble = "통합플랫폼에 연결하지 못했어요. 1층 안내데스크로 와 주세요.";
    public string? LastError { get; private set; }
    public bool CanWrite => p.Write;
    string? token;
    DateTime tokenAt;
    readonly SemaphoreSlim loginGate = new(1, 1);

    string Api => p.Url.TrimEnd('/') + "/" + p.BasePath.Trim('/') + "/api/kiosk_golf.pc/";
    string Center => p.CenterId;
    readonly SemaphoreSlim infoGate = new(1, 1);
    readonly SemaphoreSlim paymentGate = new(1, 1);
    static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

    /* ---- 통신 ------------------------------------------------------------ */
    static (string ip, string mac) LocalAddress()
    {
        try
        {
            foreach (var n in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (n.OperationalStatus != OperationalStatus.Up || n.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                var ip = n.GetIPProperties().UnicastAddresses.FirstOrDefault(a => a.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork)?.Address.ToString();
                if (ip == null) continue;
                var mac = string.Join("-", n.GetPhysicalAddress().GetAddressBytes().Select(b => b.ToString("X2")));
                return (ip, mac);
            }
        }
        catch { }
        return ("127.0.0.1", "");
    }
    string Ip => string.IsNullOrWhiteSpace(p.Ip) ? LocalAddress().ip : p.Ip;

    async Task LoginAsync(CancellationToken ct)
    {
        if (token != null && DateTime.Now - tokenAt < TimeSpan.FromMinutes(p.TokenMinutes)) return;
        await loginGate.WaitAsync(ct);
        try
        {
            if (token != null && DateTime.Now - tokenAt < TimeSpan.FromMinutes(p.TokenMinutes)) return;
            if (string.IsNullOrWhiteSpace(p.ApiKey)) throw new KioskException("통합플랫폼 API 키가 없어요. 엔지니어 설정에서 넣어 주세요.");
            var (ip, mac) = LocalAddress();
            using var res = await Http.Client.PostAsJsonAsync(Api + "login/p", new { api_key = p.ApiKey, user_mac = mac, user_ip = string.IsNullOrWhiteSpace(p.Ip) ? ip : p.Ip }, ct);
            var j = await ReadAsync(res, ct);
            var row = (j["ResultData"] as JsonArray)?.FirstOrDefault() as JsonObject;
            if (string.IsNullOrWhiteSpace(S(row?["Token"])) || S(row?["Center_ID"]) != Center)
                throw new KioskException("통합플랫폼 로그인 정보와 센터 ID를 확인해 주세요.");
            token = S(row?["Token"]);
            tokenAt = DateTime.Now;
        }
        finally { loginGate.Release(); }
    }

    static async Task<JsonObject> ReadAsync(HttpResponseMessage res, CancellationToken ct)
    {
        var text = await res.Content.ReadAsStringAsync(ct);
        if (!res.IsSuccessStatusCode) throw new HttpRequestException($"HTTP {(int)res.StatusCode}");
        var j = JsonNode.Parse(string.IsNullOrWhiteSpace(text) ? "{}" : text) as JsonObject ?? [];
        j.Remove("sql"); // 서버가 SQL 문을 함께 돌려주는 경우가 있어 남기지 않음
        // 결과 코드가 없는 응답으로 등록·환불·입장 성공을 알리지 않는다.
        var resultCode = Num((j["Result"] as JsonObject)?["ResultCode"]);
        if (resultCode is null or < int.MinValue or > int.MaxValue)
            throw new KioskException("통합플랫폼 처리 결과를 확인하지 못했어요. 안내데스크에 문의해 주세요.");
        var code = (int)resultCode.Value;
        if (code != 0)
        {
            var msg = (string?)j["Result"]?["ResultMsg"];
            throw new PlatformException(code, string.IsNullOrWhiteSpace(msg) || msg == "null" ? "통합플랫폼이 요청을 받지 않았어요." : msg);
        }
        return j;
    }

    HttpRequestMessage Req(HttpMethod m, string url, HttpContent? body = null)
    {
        var r = new HttpRequestMessage(m, url) { Content = body };
        if (token != null) r.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return r;
    }

    /// <summary>조회만 통신 오류 시 재시도한다. 일련번호 발급과 저장은 중복 실행하지 않는다.</summary>
    async Task<JsonObject> Call(HttpMethod m, string path, IDictionary<string, string?>? query, HttpContent? body, CancellationToken ct)
    {
        var url = Api + path + (query is { Count: > 0 } ? "?" + string.Join("&", query.Select(kv => $"{kv.Key}={Uri.EscapeDataString(kv.Value ?? "")}")) : "");
        bool safeRead = m == HttpMethod.Get && path is not ("global/trs_no" or "global/jjim_cancel" or "global/kiosk_member_cancel");
        for (var attempt = 0; ; attempt++)
        {
            try
            {
                await LoginAsync(ct);
                using var res = await Http.Client.SendAsync(Req(m, url, body == null ? null : await Clone(body)), ct);
                if ((int)res.StatusCode is 401 or 403)
                {
                    token = null;
                    if (safeRead && attempt == 0) continue;
                }
                var j = await ReadAsync(res, ct);
                LastError = null;
                return j;
            }
            catch (PlatformException) { throw; }
            catch (KioskException) { throw; }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                if (attempt == 0 && safeRead) { token = null; continue; }
                LastError = Http.Short(ex);
                Log.Error($"[통합플랫폼] {path} 실패", ex); // 주소에 휴대폰 번호가 있을 수 있어 경로만 남김
                throw new KioskException(Trouble);
            }
        }
    }

    static async Task<HttpContent> Clone(HttpContent c)
    {
        var bytes = await c.ReadAsByteArrayAsync();
        var copy = new ByteArrayContent(bytes);
        foreach (var h in c.Headers) copy.Headers.TryAddWithoutValidation(h.Key, h.Value);
        return copy;
    }

    Task<JsonObject> Get(string path, IDictionary<string, string?> q, CancellationToken ct) => Call(HttpMethod.Get, "global/" + path, q, null, ct);
    /// <summary>필드 묶음 POST — 기존 프로그램(Delphi REST)의 기본 방식인 폼 전송</summary>
    Task<JsonObject> PostForm(string path, IDictionary<string, string?> f, CancellationToken ct) =>
        Call(HttpMethod.Post, "global/" + path, null, p.PostJson ? JsonContent.Create(f) : new FormUrlEncodedContent(f.Select(kv => new KeyValuePair<string, string>(kv.Key, kv.Value ?? ""))), ct);
    /// <summary>{ "wf_save_insert": [...] } 처럼 JSON 본문을 그대로 보내는 호출 (로그의 jsonBody=)</summary>
    Task<JsonObject> PostJson(string path, JsonObject body, CancellationToken ct) =>
        Call(HttpMethod.Post, "global/" + path, null, new StringContent(body.ToJsonString(), System.Text.Encoding.UTF8, "application/json"), ct);

    static JsonArray Rows(JsonObject j, string key = "ResultData1") => j[key] as JsonArray ?? [];
    static string S(JsonNode? n) => n is JsonValue v ? (v.TryGetValue<string>(out var s) ? s : v.ToJsonString().Trim('"')) : "";
    static long? Num(JsonNode? n) => n is JsonValue v && long.TryParse(v.ToJsonString().Trim('"'), out var x) ? x : null;
    static int I(JsonNode? n) => (int)(Num(n) ?? 0);

    void RequireWrite()
    {
        if (!p.Write) throw new KioskException("통합플랫폼에 저장하는 기능이 꺼져 있어요. 1층 안내데스크로 와 주세요.");
    }

    /* ---- 화면 정보: 공지 · 휴관일 · 재등록 기간 ------------------------------ */
    sealed record Schedule(DateTime Now, int Start, int End, bool Holiday, bool Allowed, string NewStart, string NewEnd)
    {
        public static bool Includes(int day, int first, int last) => first <= last ? day >= first && day <= last : day >= first || day <= last;
        public bool Visible => Allowed && Includes(Now.Day, Start, End);
        public bool Open => Visible && !Holiday && Now.DayOfWeek switch
        {
            DayOfWeek.Sunday => false,
            DayOfWeek.Saturday => Now.Hour is >= 9 and < 18,
            _ => Now.Hour is >= 7 and < 20
        };
    }
    Schedule? schedule;
    long syncedAt;
    bool? deductUse;

    async Task<DateTime> ServerTime(CancellationToken ct)
    {
        var date = Rows(await Get("date_time", new Dictionary<string, string?>(), ct)).FirstOrDefault();
        if (!DateTime.TryParseExact(S(date?["TO_DATE"]), "yyyyMMddHHmmss", Inv, DateTimeStyles.None, out var now))
            throw new KioskException("통합플랫폼 시각을 확인하지 못했어요.");
        return now;
    }

    async Task<Schedule> ReadSchedule(CancellationToken ct)
    {
        var term = Rows(await Get("repayment_term", new Dictionary<string, string?> { ["as_center_id"] = Center }, ct)).FirstOrDefault() as JsonObject;
        var hol = Rows(await Get("center_holiday_check", new Dictionary<string, string?> { ["center_id"] = Center }, ct)).FirstOrDefault() as JsonObject;
        var start = Num(term?["Rerequisition_start_day"]);
        var end = Num(term?["Rerequisition_end_day"]);
        var count = Num(hol?["cnt"]);
        if (start is not (>= 1 and <= 31) || end is not (>= 1 and <= 31) || count is not >= 0)
            throw new KioskException("통합플랫폼의 재접수 기간과 휴관 여부를 확인하지 못했어요.");
        var now = await ServerTime(ct);
        var allowed = !p.LimitRetake || Schedule.Includes(now.Day, p.RetakeFrom, p.RetakeTo);
        return new Schedule(now, (int)start.Value, (int)end.Value, count > 0, allowed,
            S(term?["Kiosk_New_Start_Date"]), S(term?["Kiosk_New_End_Date"]));
    }

    public async Task<object> InfoAsync(CancellationToken ct)
    {
        await infoGate.WaitAsync(ct);
        try
        {
            var notices = new List<string>();
            try
            {
                notices = Rows(await Get("search_notice", new Dictionary<string, string?> { ["center_id"] = Center }, ct))
                    .Select(n => S(n?["Content"]) is { Length: > 0 } c ? c : S(n?["title"])).Where(x => x.Length > 0).Take(10).ToList();
            }
            catch (Exception ex) when (ex is KioskException or PlatformException) { Log.Warn("[통합플랫폼] 공지 조회 실패"); }
            if (deductUse == null)
            {
                try
                {
                    var sys = Rows(await Get("system_setting", new Dictionary<string, string?> { ["Center_ID"] = Center }, ct)).FirstOrDefault();
                    deductUse = S(sys?["Deduct_Use_Yn"]) == "Y";
                }
                catch (Exception ex) when (ex is KioskException or PlatformException) { Log.Warn("[통합플랫폼] 설정 조회 실패"); }
            }
            // 공지와 독립적으로 3분마다 갱신하고 날짜가 바뀌면 즉시 다시 확인한다.
            var elapsed = TimeSpan.FromMilliseconds(Environment.TickCount64 - syncedAt);
            if (schedule == null || elapsed.TotalMinutes >= 3 || (schedule.Now + elapsed).Date != schedule.Now.Date)
            {
                schedule = null;
                try { schedule = await ReadSchedule(ct); syncedAt = Environment.TickCount64; elapsed = TimeSpan.Zero; }
                catch (Exception ex) when (ex is KioskException or PlatformException) { Log.Warn("[통합플랫폼] 재접수 일정 확인 실패"); }
            }
            var current = schedule == null ? null : schedule with { Now = schedule.Now + elapsed };
            return new
            {
                retake = current == null ? null : new { startDay = current.Start, endDay = current.End, newStart = current.NewStart, newEnd = current.NewEnd,
                    visible = current.Visible, open = current.Open, validSeconds = Math.Min(75, 3600 - current.Now.Minute * 60 - current.Now.Second) },
                serverTime = current?.Now.ToString("yyyy-MM-ddTHH:mm:ss", Inv),
                holiday = current?.Holiday ?? false, notices, deductUse, write = p.Write,
            };
        }
        finally { infoGate.Release(); }
    }

    /* ---- 회원 --------------------------------------------------------------- */
    static string Gender(string sex) => sex switch { "M" or "1" or "남" => "남자", "F" or "2" or "여" => "여자", _ => sex };
    static string MaskName(string n) => n.Length switch { 0 => "", 1 => n, 2 => n[0] + "*", _ => n[0] + new string('*', n.Length - 2) + n[^1] };

    /// <summary>회원 한 명 (member_info). menu: MEMBER_REG(재등록) · MEMBER_REFUND(환불) · MEMBER_FREESPACE(자유공간)</summary>
    public async Task<JsonObject?> MemberAsync(string code, string menu, CancellationToken ct)
    {
        var r = Rows(await Get("member_info", new Dictionary<string, string?> { ["as_Center_ID"] = Center, ["as_Member_Code"] = code, ["as_SelectMenuType"] = menu }, ct)).FirstOrDefault() as JsonObject;
        if (r == null) return null;
        var birth = S(r["Birth_Date"]);
        var phone = new string(S(r["Cellular"]).Where(char.IsDigit).ToArray());
        return new JsonObject
        {
            ["id"] = S(r["Member_Code"]) is { Length: > 0 } id ? id : code,
            ["name"] = S(r["Member_Name"]),
            ["gender"] = Gender(S(r["Sex"])),
            ["birth"] = birth.Length == 8 && birth.All(char.IsDigit) ? birth : "",
            ["phone"] = phone,
            ["status"] = "active",
            ["discount"] = S(r["Discount_Name"]),
            ["addDiscount"] = S(r["Add_Discount_Name"]),
            ["houseArea"] = S(r["House_Area_Gubun"]),
            ["source"] = "platform",
            ["groups"] = new JsonArray(),
        };
    }

    /// <summary>회원카드·QR·회원번호·휴대폰으로 찾기. 휴대폰에 여러 명이면 { candidates:[{id,name(가림),phoneMasked}] }</summary>
    public async Task<JsonObject?> FindAsync(string? cardId, string? phone, string? memberNo, string menu, CancellationToken ct)
    {
        if (!string.IsNullOrEmpty(memberNo)) return await MemberAsync(memberNo, menu, ct);
        if (!string.IsNullOrEmpty(cardId))
        {
            var row = Rows(await Get("membercard_info", new Dictionary<string, string?> { ["as_Center_ID"] = Center, ["as_Member_Card_No"] = cardId }, ct)).FirstOrDefault();
            var code = S(row?["member_code"]);
            // 기존 프로그램: 카드 번호로 못 찾으면 '회원번호'로 다시 봄 (QR코드 아님 → 회원번호 처리)
            return await MemberAsync(code.Length > 0 ? code : cardId, menu, ct);
        }
        if (string.IsNullOrEmpty(phone)) return null;
        var list = Rows(await Get(menu == "MEMBER_FREESPACE" ? "freespace_member_search_phone" : "member_search_phone", new Dictionary<string, string?> { ["as_center_id"] = Center, ["as_phone"] = phone }, ct));
        if (list.Count == 0) return null;
        if (list.Count == 1) return await MemberAsync(S(list[0]?["Member_Code"]), menu, ct);
        var cands = new JsonArray();
        foreach (var x in list.Take(10))
            cands.Add(new JsonObject { ["id"] = S(x?["Member_Code"]), ["name"] = MaskName(S(x?["Member_Name"])), ["phoneMasked"] = S(x?["Phone_Masked"]), ["birthYear"] = S(x?["Birth_Date"]) is { Length: >= 4 } b ? b[..4] : "" });
        return new JsonObject { ["candidates"] = cands };
    }

    /* ---- 재등록 -------------------------------------------------------------- */
    static string Ymd(string d) => d.Length == 8 ? $"{d[2..4]}.{d[4..6]}.{d[6..]}" : d;
    static string Hm(string t) => t.Length == 4 ? $"{t[..2]}:{t[2..]}" : t;

    /// <summary>재등록할 수 있는 강좌 (다음 달 기간으로 옴). raw 는 결제할 때 그대로 돌려받음</summary>
    public async Task<JsonArray> RetakeListAsync(string memberCode, CancellationToken ct)
    {
        var out_ = new JsonArray();
        foreach (var n in Rows(await Get("repayment_member_valid_list", new Dictionary<string, string?> { ["as_center_id"] = Center, ["as_member_code"] = memberCode }, ct)))
        {
            if (n is not JsonObject r) continue;
            var name = S(r["Kiosk_Display_Text"]) is { Length: > 0 } k ? k : S(r["Sales_Item_Name"]);
            out_.Add(new JsonObject
            {
                ["id"] = $"{S(r["Sales_Code"])}-{S(r["Trs_No"])}-{S(r["Trs_Seq"])}",
                ["name"] = name,
                ["event"] = S(r["Event_Name"]),
                ["period"] = $"{Ymd(S(r["Start_Date"]))}–{Ymd(S(r["End_Date"]))}",
                ["when"] = string.Join(" ", new[] { S(r["Week_Name"]), S(r["Start_Time"]) is { Length: 4 } st ? $"{Hm(st)}–{Hm(S(r["End_Time"]))}" : "" }.Where(x => x.Length > 0)),
                ["unitPrice"] = I(r["Unit_Price"]),
                ["fee"] = I(r["Receive_Amount"]) > 0 ? I(r["Receive_Amount"]) : I(r["Unit_Price"]),
                ["months"] = Math.Max(1, I(r["Month_Qty"])),
                ["discount"] = S(r["Discount_Name"]),
                ["raw"] = r.DeepClone(),
            });
        }
        return out_;
    }

    static string EndOf(string start, int months)
    {
        if (!DateTime.TryParseExact(start, "yyyyMMdd", Inv, DateTimeStyles.None, out var s)) return start;
        return new DateTime(s.Year, s.Month, 1).AddMonths(months).AddDays(-1).ToString("yyyyMMdd");
    }

    /// <summary>개월 수를 바꿔 금액 다시 계산 (repayment_recalc). 금액은 늘 플랫폼이 계산한 값을 씀</summary>
    public async Task<JsonArray> RetakeQuoteAsync(string memberCode, JsonArray items, CancellationToken ct)
    {
        var quotes = await CalculateAsync(memberCode, items, ct);
        var plan = await PrepareSaleAsync(items, quotes, quotes.Sum(q => (int?)q?["amount"] ?? 0), ct);
        quotes[0]!["paymentPlan"] = plan.Summary();
        return quotes;
    }

    async Task<NicePlan> PrepareSaleAsync(JsonArray items, JsonArray quotes, int total, CancellationToken ct, PaymentRoute? route = null)
    {
        var sys = niceTax == null ? null : Rows(await Get("system_setting", new Dictionary<string, string?> { ["Center_ID"] = Center }, ct)).FirstOrDefault() as JsonObject;
        var plan = NicePlan.Prepare(sys, items, quotes, total, niceTax, cultureSplit, registeredCulture);
        if (route is { Method: "local", LocalTerminal.Length: > 0 } && plan.Charges is [{ Sale: { Culture: false } sale }])
        {
            string local = route.LocalTerminal;
            if (!NiceSale.ValidTerminal(local) || local.Equals(S(sys?["Terminal_Culture"]).Trim(), StringComparison.OrdinalIgnoreCase) ||
                local.Equals(registeredCulture, StringComparison.OrdinalIgnoreCase))
                throw new KioskException("지역화폐 단말기 번호를 확인해 주세요.");
            return new([new(total, sale with { Terminal = local })]);
        }
        return plan;
    }

    async Task<JsonArray> CalculateAsync(string memberCode, JsonArray items, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(memberCode) || items.Count == 0) throw new KioskException("회원과 강좌를 확인해 주세요.");
        var req = new JsonArray();
        foreach (var it in items)
        {
            var r = it?["raw"] as JsonObject ?? throw new KioskException("강좌 정보가 없어요. 처음부터 다시 해 주세요.");
            if (Num(it?["months"]) is not (1 or 3 or 6 or 12) || string.IsNullOrWhiteSpace(S(r["Sales_Code"])))
                throw new KioskException("강좌와 신청 개월 수를 확인해 주세요.");
            var months = I(it?["months"]);
            var start = S(r["Start_Date"]);
            req.Add(new JsonObject
            {
                ["as_sales_code"] = S(r["Sales_Code"]), ["as_unit_price"] = S(r["Unit_Price"]), ["as_month_qty"] = months.ToString("00"),
                ["as_start_date"] = start, ["as_end_date"] = months == Math.Max(1, I(r["Month_Qty"])) ? S(r["End_Date"]) : EndOf(start, months), ["as_deduct_price"] = S(r["Deduct_Price"]) is { Length: > 0 } d ? d : "0",
            });
        }
        var j = await Get("repayment_recalc", new Dictionary<string, string?>
        {
            ["as_center_id"] = Center, ["as_member_code"] = memberCode, ["repayment_recalc"] = new JsonObject { ["repayment_recalc"] = req }.ToJsonString(),
        }, ct);
        var rows = Rows(j);
        if (rows.Count != items.Count) throw new KioskException("신청한 강좌와 금액 계산 결과가 달라요.");
        var out_ = new JsonArray();
        for (var i = 0; i < items.Count; i++)
        {
            var q = rows.Count > i ? rows[i] as JsonObject : null;
            if (q == null || S(q["Member_Code"]) != memberCode || S(q["Sales_Code"]) != S(req[i]?["as_sales_code"]) ||
                Num(q["Month_Qty"]) != Num(req[i]?["as_month_qty"]) || Num(q["Receive_Amount"]) is not (>= 0 and <= int.MaxValue) ||
                Num(q["Unit_Price"]) is not (>= 0 and <= int.MaxValue) || S(q["Start_Date"]) != S(req[i]?["as_start_date"]) ||
                !DateTime.TryParseExact(S(q["Start_Date"]), "yyyyMMdd", Inv, DateTimeStyles.None, out var from) ||
                !DateTime.TryParseExact(S(q["End_Date"]), "yyyyMMdd", Inv, DateTimeStyles.None, out var to) || from > to)
                throw new KioskException("강좌와 수강료를 확인하지 못했어요. 1층 안내데스크로 와 주세요.");
            out_.Add(new JsonObject
            {
                ["id"] = (string?)items[i]?["id"], ["months"] = I(q["Month_Qty"]),
                ["unitPrice"] = I(q["Unit_Price"]), ["discount"] = I(q["Discount_Amount"]), ["addDiscount"] = I(q["Add_Discount_Amount"]),
                ["deduct"] = I(q["Deduct_Amount"]), ["amount"] = I(q["Receive_Amount"]),
                ["start"] = S(q["Start_Date"]), ["end"] = S(q["End_Date"]),
                ["quote"] = q.DeepClone(),
            });
        }
        return out_;
    }

    async Task<int> SeqAsync(string prefix, string day, CancellationToken ct)
    {
        var row = Rows(await Get("trs_no", new Dictionary<string, string?> { ["as_Center_ID"] = Center, ["as_Date"] = prefix + day }, ct)).FirstOrDefault();
        if (Num(row?["State"]) is not (> 0 and <= int.MaxValue)) throw new KioskException("거래번호를 확인하지 못했어요.");
        return I(row?["State"]);
    }

    /// <summary>재등록 결제 — 기존 키오스크와 같은 순서. pay: 카드 승인 함수(금액, 할부) → 결과</summary>
    public async Task<JsonObject> RetakePayAsync(JsonObject member, JsonArray items, int installment, int expectedTotal, Func<int, int, NiceSale?, Task<PaymentResult>> pay, Func<JsonObject, JsonObject?, Task<bool>> print, CancellationToken ct, JsonObject? confirmedPlan = null, Func<Task<bool>>? reverseFirst = null, Action<string, int, int>? progress = null, PaymentRoute? route = null)
    {
        RequireWrite();
        if (!await paymentGate.WaitAsync(0, ct)) throw new KioskException("이미 접수를 처리하고 있어요.");
        try { return await RegisterAsync(member, items, installment, expectedTotal, pay, print, ct, confirmedPlan, reverseFirst, progress, route); }
        finally { paymentGate.Release(); }
    }

    async Task<JsonObject> RegisterAsync(JsonObject member, JsonArray selected, int installment, int expectedTotal, Func<int, int, NiceSale?, Task<PaymentResult>> pay, Func<JsonObject, JsonObject?, Task<bool>> print, CancellationToken ct, JsonObject? confirmedPlan = null, Func<Task<bool>>? reverseFirst = null, Action<string, int, int>? progress = null, PaymentRoute? route = null)
    {
        var code = S(member["id"]);
        if (string.IsNullOrWhiteSpace(code) || selected.Count == 0) throw new KioskException("회원과 강좌를 확인해 주세요.");
        // 화면에서 받은 가격·할인·반 정보는 저장에 사용하지 않는다.
        var eligible = await RetakeListAsync(code, ct);
        var items = new JsonArray();
        var ids = new HashSet<string>();
        foreach (var pick in selected)
        {
            var id = S(pick?["id"]);
            var matches = eligible.OfType<JsonObject>().Where(x => S(x["id"]) == id).ToArray();
            if (!ids.Add(id) || matches.Length != 1) throw new KioskException("재수강 가능한 강좌가 바뀌었어요. 다시 확인해 주세요.");
            var item = matches[0];
            item["months"] = I(pick?["months"]);
            items.Add(item.DeepClone());
        }
        var quotes = await CalculateAsync(code, items, ct); // 화면이 보낸 금액이 아니라 다시 계산한 금액으로 결제
        var total = quotes.Sum(q => (int?)q?["amount"] ?? 0);
        if (quotes.Count != items.Count || total < 0 || total != expectedTotal)
            throw new KioskException("수강료가 변경되었어요. 금액을 다시 확인해 주세요.");
        if (total == 0) throw new KioskException("전액 감면 강좌는 1층 안내데스크에서 신청해 주세요.");
        if (installment != 0 && (total < 50000 || installment is < 2 or > 12)) throw new KioskException("할부 개월 수를 확인해 주세요.");
        var plan = await PrepareSaleAsync(items, quotes, total, ct, route);
        bool regional = route != null && route.Method != "card";
        if (regional && (confirmedPlan == null || installment != 0 || plan.Charges.Length != 1 ||
            plan.Charges[0].Sale is not { Culture: false } || (route!.Method == "local" ? route.Voucher != null : route.Voucher?.Provider != route.Method)))
            throw new KioskException("이 거래에는 지역화폐를 사용할 수 없어요. 다른 결제 방법을 선택해 주세요.");
        if ((confirmedPlan != null || plan.Charges.Any(c => c.Sale?.Culture == true)) &&
            !JsonNode.DeepEquals(confirmedPlan, plan.Summary()))
            throw new KioskException("결제 금액 구성이 바뀌었어요. 수강료를 다시 확인해 주세요.");
        if (plan.Charges.Length > 1 && installment != 0)
            throw new KioskException("분리 결제는 일시불로 진행해 주세요.");
        var scheduleNow = await ReadSchedule(ct);
        if (!scheduleNow.Open) throw new KioskException("지금은 재접수 가능한 날짜 또는 시간이 아니에요.");
        var day = scheduleNow.Now.ToString("yyyyMMdd", Inv);
        var started = Environment.TickCount64;
        var trsNo = day + (await SeqAsync("T", day, ct)).ToString("0000");
        var lines = new JsonArray();
        for (var i = 0; i < items.Count; i++)
        {
            var r = (JsonObject)items[i]!["raw"]!; var q = (JsonObject)quotes[i]!["quote"]!;
            lines.Add(new JsonObject
            {
                ["center_id"] = Center, ["trs_no"] = trsNo, ["member_code"] = code, ["sales_date"] = day,
                ["sales_division"] = S(r["Sales_Division"]), ["sales_code"] = S(r["Sales_Code"]),
                ["discount_code"] = S(q["Discount_Code"]) is { Length: > 0 } dc ? dc : "00001", ["discount_amount"] = S(q["Discount_Amount"]),
                ["location_code"] = S(r["Location_Code"]), ["locker_no"] = S(r["Locker_No"]), ["sales_item_name"] = S(r["Sales_Item_Name"]),
                ["month_qty"] = S(q["Month_Qty"]), ["qty"] = "1", ["unit_price"] = S(q["Unit_Price"]), ["amount"] = S(q["Receive_Amount"]),
                ["linked_trs_no"] = S(r["Linked_Trs_No"]), ["linked_trs_seq"] = S(r["Linked_Trs_Seq"]) is "0" ? "" : S(r["Linked_Trs_Seq"]),
                ["start_date"] = S(q["Start_Date"]), ["end_date"] = S(q["End_Date"]), ["vat_yn"] = S(r["Vat_Yn"]), ["remark"] = "",
                ["location_name"] = "", ["user_id"] = p.UserId, ["ip"] = Ip, ["deduct_price"] = S(q["Deduct_Amount"]) is { Length: > 0 } dd ? dd : "0",
            });
        }
        await PostJson("Insert_Save_Data_Multi", new JsonObject { ["wf_save_insert"] = lines }, ct);
        Log.Info($"[통합플랫폼] 재등록 접수 {trsNo} ({items.Count}건, {total:N0}원)");

        var approvals = new List<(CardCharge charge, PaymentResult payment)>();
        JsonObject Incomplete(bool unknown, bool reversed = false)
        {
            Log.Warn($"[통합플랫폼] 미완료 거래 {trsNo} 대조 필요");
            return new JsonObject { ["receiptNo"] = trsNo, ["saved"] = false, ["printed"] = false,
                ["paymentUnknown"] = unknown, ["partial"] = approvals.Count > 0 && !reversed, ["reversed"] = reversed };
        }
        foreach (var charge in plan.Charges)
        {
            PaymentResult answer;
            try
            {
                progress?.Invoke(trsNo, approvals.Count + 1, plan.Charges.Length);
                answer = await pay(charge.Amount, installment, charge.Sale);
            }
            catch { return Incomplete(true); }
            if (answer.Uncertain || (answer.Approved && string.IsNullOrWhiteSpace(answer.ApprovalNo))) return Incomplete(true);
            if (!answer.Approved)
            {
                if (approvals.Count != 0)
                {
                    // Never reverse on transport errors. A confirmed second decline can undo the first exactly once.
                    bool reversed = false;
                    try { reversed = reverseFirst != null && await reverseFirst(); } catch { }
                    if (reversed) await CancelPendingAsync(CancellationToken.None);
                    return Incomplete(false, reversed);
                }
                await CancelPendingAsync(CancellationToken.None);
                throw new KioskException(answer.Message ?? "카드 결제가 승인되지 않았어요.");
            }
            approvals.Add((charge, answer));
        }
        var posted = new List<(int sales, int pay, Dictionary<string, string?> fields)>();
        var cards = new JsonArray();
        try
        {
            if (route?.Voucher is { } voucher)
            {
                var (leg, payment) = approvals.Single();
                if (!await voucher.FinalizeAsync(trsNo, total, leg.Sale!, payment, ct))
                    throw new KioskException("상품권 수납 결과를 확인하지 못했습니다.");
                cards.Add(new JsonObject
                {
                    ["approvalNo"] = payment.ApprovalNo, ["amount"] = total,
                    ["approvedAt"] = Stamp((string?)payment.Detail?["approvalDate"], (string?)payment.Detail?["approvalTime"])
                });
            }
            else
            {
                // One approval record per TID under the same registration. Finalize each course once.
                foreach (var (charge, paid) in approvals)
                {
                    var d = paid.Detail ?? [];
                    var salesSeq = await SeqAsync("CARD", day, ct);
                    var paySeq = await SeqAsync("PA", day, ct);
                    var now = scheduleNow.Now.AddMilliseconds(Environment.TickCount64 - started);
                    var appr = new Dictionary<string, string?>
                    {
                        ["gubun"] = "D1", ["center_id"] = Center, ["sales_date"] = day, ["sales_seq"] = salesSeq.ToString(), ["trs_no"] = trsNo,
                        ["card_no"] = (string?)d["cardNo"] ?? "", ["installment"] = installment.ToString("00"), ["approval_amount"] = charge.Amount.ToString(Inv),
                        ["deal_type"] = "1", ["process_flag"] = "I", ["approval_no"] = paid.ApprovalNo ?? "", ["card_name"] = (string?)d["cardName"] ?? "",
                        ["purchase_code"] = (string?)d["purchaseCode"] ?? "", ["card_affiliate"] = (string?)d["acquirer"] ?? "", ["terminal_id"] = (string?)d["terminalId"] ?? "",
                        ["manual_yn"] = "N", ["cancel_yn"] = "N", ["response_code"] = (string?)d["responseCode"] ?? "0000", ["notice"] = (string?)d["notice"] ?? "",
                        ["approval_date"] = (string?)d["approvalDate"] ?? now.ToString("yyyyMMdd"), ["approval_time"] = (string?)d["approvalTime"] ?? now.ToString("HHmmss"),
                        ["state"] = "001", ["user_id"] = p.UserId, ["ip"] = Ip,
                    };
                    await PostForm("approval_insert", appr, ct);
                    posted.Add((salesSeq, paySeq, appr));
                    cards.Add(new JsonObject
                    {
                        ["name"] = appr["card_name"], ["no"] = Receipt.MaskCard(appr["card_no"]), ["installment"] = installment,
                        ["approvalNo"] = paid.ApprovalNo, ["approvedAt"] = Stamp(appr["approval_date"], appr["approval_time"]),
                        ["terminalId"] = appr["terminal_id"], ["amount"] = charge.Amount, ["vat"] = charge.Sale?.Vat,
                        ["exempt"] = charge.Sale?.Exempt, ["culture"] = charge.Sale?.Culture ?? false
                    });
                }
                for (var i = 0; i < items.Count; i++)
                {
                    var r = (JsonObject)items[i]!["raw"]!; var q = (JsonObject)quotes[i]!["quote"]!;
                    // A fully cultural line is linked to its own approval. Mixed lines retain deduct_price from the insert.
                    int part = posted.Count > 1 && I(q["Deduct_Amount"]) > 0 && I(q["Receive_Amount"]) == I(q["Deduct_Amount"]) ? 1 : 0;
                    var (salesSeq, paySeq, appr) = posted[part];
                    var upd = new Dictionary<string, string?>
                    {
                        ["gubun"] = "U1", ["center_id"] = Center, ["trs_no"] = trsNo, ["floor"] = "", ["start_date"] = S(q["Start_Date"]), ["start_time"] = "",
                        ["end_date"] = S(q["End_Date"]), ["end_time"] = "", ["golfbox_no"] = "", ["use_time"] = "0", ["member_code"] = code,
                        ["sales_division"] = S(r["Sales_Division"]), ["event_code"] = S(r["Event_Code"]), ["sales_code"] = S(r["Sales_Code"]),
                        ["user_id"] = p.UserId, ["ip"] = Ip, ["golf_yn"] = "N", ["sales_seq"] = salesSeq.ToString(), ["payment_seq"] = paySeq.ToString(),
                        ["approval_amount"] = appr["approval_amount"], ["card_no"] = appr["card_no"], ["approval_no"] = appr["approval_no"], ["card_name"] = appr["card_name"],
                        ["purchase_code"] = appr["purchase_code"], ["card_affiliate"] = appr["card_affiliate"], ["terminal_id"] = appr["terminal_id"],
                        ["response_code"] = appr["response_code"], ["notice"] = appr["notice"], ["approval_date"] = appr["approval_date"], ["approval_time"] = appr["approval_time"],
                        ["location_code"] = S(r["Location_Code"]), ["locker_no"] = S(r["Locker_No"]), ["linked_trs_no"] = S(r["Linked_Trs_No"]),
                        ["linked_trs_seq"] = S(r["Linked_Trs_Seq"]), ["new_yn"] = "N", ["locker_items"] = "",
                    };
                    await PostForm("Update_Save_Data", upd, ct);
                }
            }
        }
        catch (Exception)
        {
            Log.Warn($"[통합플랫폼] 승인 후 등록 미확인. 재결제 금지, 거래번호 {trsNo}");
            return new JsonObject { ["receiptNo"] = trsNo, ["approvalNo"] = approvals[0].payment.ApprovalNo, ["amount"] = total, ["saved"] = false, ["printed"] = false };
        }

        // 영수증: 기존 키오스크처럼 플랫폼의 사업장 정보(company_info)와 영수증 내용(CF_Receipt_Print)으로
        var receipt = new JsonObject
        {
            ["title"] = "수강 등록 영수증", ["receiptNo"] = trsNo,
            ["member"] = new JsonObject { ["name"] = (string?)member["name"], ["id"] = code },
            ["total"] = total,
            ["card"] = cards[0]!.DeepClone(),
        };
        if (regional) receipt["paymentMethod"] = route!.Method;
        if (cards.Count > 1) receipt["cards"] = cards;
        if (niceTax != null)
        {
            receipt["vat"] = plan.Vat;
            receipt["taxFree"] = plan.Exempt;
            receipt["supply"] = total - plan.Exempt - plan.Vat;
        }
        // 화면에서 계산한 품목 (플랫폼 영수증 내용을 못 받으면 이것으로)
        var lines2 = new JsonArray();
        for (var i = 0; i < items.Count; i++)
        {
            var q = (JsonObject)quotes[i]!;
            lines2.Add(new JsonObject { ["name"] = (string?)items[i]?["name"], ["detail"] = $"{Ymd((string?)q["start"] ?? "")}~{Ymd((string?)q["end"] ?? "")}", ["qty"] = $"{(int?)q["months"]}개월", ["amount"] = (int?)q["amount"] });
        }
        receipt["items"] = lines2;
        receipt["discount"] = quotes.Sum(q => ((int?)q?["discount"] ?? 0) + ((int?)q?["addDiscount"] ?? 0));
        JsonObject? business = null;
        try
        {
            var ci = Rows(await Get("company_info", new Dictionary<string, string?> { ["as_center_id"] = Center }, ct)).FirstOrDefault() as JsonObject;
            if (ci != null) business = new JsonObject { ["name"] = S(ci["ls_Corp_Name"]), ["ceo"] = S(ci["ls_president"]), ["number"] = S(ci["ls_Corp_Code"]), ["address"] = S(ci["ls_address"]), ["tel"] = S(ci["ls_Telephone"]) };
        }
        catch (Exception ex) { Log.Error("[통합플랫폼] 사업장 정보를 받지 못해 설정 값으로 출력", ex); }
        bool needsReconciliation = regional || plan.Charges.Any(c => c.Sale?.Culture == true);
        try
        {
            var rc = await Get("CF_Receipt_Print", new Dictionary<string, string?> { ["as_center_id"] = Center, ["as_sales_date"] = day, ["as_trs_no"] = trsNo }, ct);
            var rows = Rows(rc).OfType<JsonObject>().ToList();
            if (rows.Count > 0)
            {
                if (niceTax != null)
                {
                    bool matches = rows.All(x => S(x["trs_no"]) == trsNo && Num(x["receive_amount"]) >= 0 && Num(x["vat_amount"]) >= 0)
                        && rows.Sum(x => I(x["receive_amount"])) == total && rows.Sum(x => I(x["vat_amount"])) == plan.Vat;
                    if (route?.Voucher is { } method)
                    {
                        var paid = approvals.Single().payment;
                        var proof = new VoucherProof(trsNo, code, method.DealType, paid.ApprovalNo!,
                            S(paid.Detail?["approvalDate"]), S(paid.Detail?["approvalTime"]), total, plan.Vat);
                        matches &= proof.Matches(rc);
                    }
                    if (!matches || (needsReconciliation && route?.Voucher == null && rows.Sum(x => I(x["card_amount"])) != total))
                    {
                        needsReconciliation = true;
                        throw new KioskException("승인 금액과 플랫폼 전표 대조 필요");
                    }
                    needsReconciliation = false;
                }
                // 수량: 강좌 수가 같으면 고른 개월 수로 (플랫폼 qty 는 0으로 오기도 함)
                receipt["items"] = new JsonArray(rows.Select((x, i) => (JsonNode?)new JsonObject
                {
                    ["name"] = S(x["print_desc1"]), ["detail"] = S(x["print_desc2"]).Replace(" ~ ", "~"),
                    ["qty"] = rows.Count == quotes.Count ? $"{(int?)quotes[i]?["months"] ?? 1}개월" : I(x["qty"]) > 0 ? I(x["qty"]).ToString() : "1",
                    ["amount"] = I(x["receive_amount"]) > 0 ? I(x["receive_amount"]) : I(x["amt"]),
                }).ToArray());
                if (niceTax == null)
                {
                    receipt["supply"] = rows.Sum(x => I(x["supply_amount"]));
                    receipt["vat"] = rows.Sum(x => I(x["vat_amount"]));
                    var taxFree = rows.Where(x => I(x["vat_amount"]) == 0).Sum(x => I(x["receive_amount"]));
                    if (taxFree > 0) { receipt["taxFree"] = taxFree; receipt["supply"] = rows.Where(x => I(x["vat_amount"]) > 0).Sum(x => I(x["supply_amount"])); }
                }
                var disc = rows.Sum(x => I(x["discount_amount"]) + I(x["add_discount_amount"]));
                if (disc > 0) receipt["discount"] = disc;
            }
        }
        catch (Exception ex) { Log.Error("[통합플랫폼] 영수증 조회 또는 금액 대조 실패", ex); }
        if (needsReconciliation)
        {
            Log.Warn($"[통합플랫폼] 승인 후 전표 금액 확인 필요. 거래번호 {trsNo}");
            return new JsonObject { ["receiptNo"] = trsNo, ["saved"] = false, ["printed"] = false, ["reconcile"] = true };
        }
        if (business != null) receipt["business"] = business.DeepClone();
        var printed = false;
        try { printed = await print(receipt, business); }
        catch (Exception ex) { Log.Error("[통합플랫폼] 등록 완료 후 출력 실패", ex); }

        return new JsonObject { ["receiptNo"] = trsNo, ["approvalNo"] = approvals[0].payment.ApprovalNo, ["amount"] = total, ["saved"] = true, ["printed"] = printed, ["receipt"] = receipt };
    }

    // Recovery is GET-only. An ambiguous posting must never be repeated to see whether it worked.
    public async Task<bool> ConfirmVoucherAsync(JsonObject record, CancellationToken ct)
    {
        if (record["voucher"] is not JsonObject info || S(info["center"]) != Center ||
            !VoucherTerminal.Providers.Contains(S(info["provider"])) || S(info["provider"]) != S(record["paymentMethod"]) ||
            S(record["status"]) != "approved" || (bool?)record["cancelPending"] == true) return false;
        var proof = VoucherProof.FromRecord(record);
        if (!proof.Valid) return false;
        var rc = await Get("CF_Receipt_Print", new Dictionary<string, string?> {
            ["as_center_id"] = Center, ["as_sales_date"] = proof.Number[..8], ["as_trs_no"] = proof.Number }, ct);
        return proof.Matches(rc);
    }

    /// <summary>yyyyMMdd + HHmmss → yyyy-MM-dd HH:mm:ss</summary>
    static string Stamp(string? d, string? tm)
    {
        d = new string((d ?? "").Where(char.IsDigit).ToArray()); tm = new string((tm ?? "").Where(char.IsDigit).ToArray()).PadRight(6, '0');
        return d.Length == 8 ? $"{d[..4]}-{d[4..6]}-{d[6..]} {tm[..2]}:{tm[2..4]}:{tm[4..6]}" : $"{d} {tm}".Trim();
    }

    /// <summary>결제를 못 마치고 돌아갈 때 이 키오스크가 잡아 둔 것(찜·임시 접수)을 풂 — 기존 프로그램이 처음 화면으로 갈 때마다 부르던 것</summary>
    public async Task CancelPendingAsync(CancellationToken ct)
    {
        if (!p.Write) return;
        foreach (var path in new[] { "jjim_cancel", "kiosk_member_cancel" })
        {
            try { await Get(path, new Dictionary<string, string?> { ["as_Center_ID"] = Center, ["as_ip"] = Ip }, ct); }
            catch (Exception ex) { Log.Error($"[통합플랫폼] {path} 실패", ex); }
        }
    }

    /* ---- 환불 신청 ------------------------------------------------------------ */
    public async Task<JsonArray> EnrollmentsAsync(string memberCode, CancellationToken ct)
    {
        var day = (await ServerTime(ct)).ToString("yyyyMMdd", Inv);
        var j = await Get("Member_Current_List", new Dictionary<string, string?> { ["center_id"] = Center, ["member_code"] = memberCode }, ct);
        var out_ = new JsonArray();
        foreach (var n in Rows(j))
        {
            if (n is not JsonObject r) continue;
            var trs = S(r["Trs_No"]);
            out_.Add(new JsonObject
            {
                ["id"] = $"{trs}-{S(r["Trs_Seq"])}", ["trsNo"] = trs, ["trsSeq"] = S(r["Trs_Seq"]),
                ["name"] = S(r["Sales_Item_Name"]), ["period"] = $"{Ymd(S(r["Start_Date"]))}–{Ymd(S(r["End_Date"]))}",
                ["when"] = string.Join(" ", new[] { S(r["Week_Name"]), S(r["Start_Time"]) is { Length: 4 } st ? Hm(st) : "" }.Where(x => x.Length > 0)),
                ["months"] = I(r["Month_Qty"]), ["fee"] = I(r["Receive_Amount"]),
                ["requested"] = S(r["Refund_Request_Yn"]) == "Y",
                // 결제 당일 취소는 안내데스크에서만 (거래번호 앞 8자리 = 결제일)
                ["paidToday"] = trs.Length >= 8 && trs[..8] == day,
            });
        }
        return out_;
    }

    public async Task<object> RefundCodesAsync(CancellationToken ct)
    {
        static JsonArray Codes(JsonObject j) => new(Rows(j).Select(x => (JsonNode?)new JsonObject { ["id"] = S(x?["Detail_Code"]), ["title"] = S(x?["Detail_Name"]) }).ToArray());
        var reasons = Codes(await Get("Refund_Reason_List", new Dictionary<string, string?>(), ct));
        var banks = Codes(await Get("common_code_list", new Dictionary<string, string?> { ["as_common_code"] = "H26" }, ct));
        return new { reasons, banks };
    }

    public async Task<object> RefundAsync(JsonObject a, CancellationToken ct)
    {
        RequireWrite();
        string V(string k) => (string?)a[k] ?? "";
        var account = new string(V("accountNo").Where(char.IsDigit).ToArray());
        if (account.Length is < 8 or > 16) throw new KioskException("계좌번호를 다시 확인해 주세요.");
        if (V("holder").Trim().Length is < 1 or > 20) throw new KioskException("예금주 이름을 적어 주세요.");
        await PostForm("refund_request_save_data", new Dictionary<string, string?>
        {
            ["center_id"] = Center, ["member_code"] = V("memberCode"), ["trs_no"] = V("trsNo"), ["trs_seq"] = V("trsSeq"),
            ["reason"] = V("reasonCode"), ["bank_code"] = V("bankCode"), ["bank_name"] = V("bankName"),
            ["account_no"] = account, ["account_holder"] = V("holder").Trim(), ["user_id"] = p.UserId,
        }, ct);
        Log.Info($"[통합플랫폼] 환불 신청 저장: 거래 {V("trsNo")}-{V("trsSeq")}"); // 계좌는 남기지 않음
        return new { ok = true };
    }

    /* ---- 자유공간 입장 기록 (01 콤마 · 02 공간대여(링키·동행나루) · 03 청소년활동단) --------------- */
    public async Task<object> EnterAsync(string memberCode, string gender, string space, CancellationToken ct)
    {
        RequireWrite();
        if (string.IsNullOrWhiteSpace(memberCode) || space is not ("01" or "02" or "03")) throw new KioskException("회원과 이용 공간을 확인해 주세요.");
        var day = (await ServerTime(ct)).ToString("yyyyMMdd", Inv);
        var salesCode = space switch { "02" => p.SpaceRental, "03" => p.SpaceGroup, _ => p.SpaceComma };
        if (string.IsNullOrWhiteSpace(salesCode)) throw new KioskException("자유공간 상품 코드가 설정되어 있지 않아요.");
        var prod = Rows(await Get("freespace_get_product", new Dictionary<string, string?> { ["as_center_id"] = Center, ["as_sales_code"] = salesCode }, ct)).FirstOrDefault() as JsonObject
            ?? throw new KioskException("자유공간 이용 상품을 찾지 못했어요. 1층 안내데스크로 와 주세요.");
        var trsNo = day + (await SeqAsync("T", day, ct)).ToString("0000");
        await PostJson("wf_day_save_insert_new_v2", new JsonObject
        {
            ["wf_day_save_insert"] = new JsonArray(new JsonObject
            {
                ["center_id"] = Center, ["trs_no"] = trsNo, ["member_code"] = memberCode, ["sales_date"] = day, ["sales_code"] = salesCode,
                ["sales_item_name"] = S(prod["Item_Name"]), ["amount"] = "0", ["count"] = "1", ["remark"] = "", ["user_id"] = p.UserId, ["ip"] = Ip,
                ["deduct_price"] = "0", ["supply_amount"] = "0", ["vat_amount"] = "0",
            }),
        }, ct);
        await PostForm("Update_Save_Data", new Dictionary<string, string?>
        {
            ["gubun"] = "U1", ["center_id"] = Center, ["trs_no"] = trsNo, ["floor"] = "", ["start_date"] = "", ["start_time"] = "", ["end_date"] = "", ["end_time"] = "",
            ["golfbox_no"] = "", ["use_time"] = "0", ["member_code"] = memberCode, ["sales_division"] = S(prod["Sales_Division"]), ["event_code"] = S(prod["Event_Code"]),
            ["sales_code"] = salesCode, ["user_id"] = p.UserId, ["ip"] = Ip, ["golf_yn"] = "N", ["sales_seq"] = "", ["payment_seq"] = "", ["approval_amount"] = "0",
            ["card_no"] = "", ["approval_no"] = "", ["card_name"] = "", ["purchase_code"] = "", ["card_affiliate"] = "", ["terminal_id"] = "", ["response_code"] = "",
            ["notice"] = "", ["approval_date"] = "", ["approval_time"] = "", ["break_yn"] = "N",
        }, ct);
        var sex = gender switch { "남자" => "M", "여자" => "F", _ => gender };
        var e = Rows(await PostForm("wf_freespace_enter_insert", new Dictionary<string, string?>
        {
            ["as_center_id"] = Center, ["as_member_code"] = memberCode, ["as_event_code"] = S(prod["Event_Code"]), ["as_sales_code"] = salesCode,
            ["as_sex"] = sex, ["as_trs_no"] = trsNo, ["as_trs_seq"] = "1", ["as_remark"] = "", ["as_user_id"] = p.UserId, ["as_ip"] = Ip,
        }, ct)).FirstOrDefault();
        var no = S(e?["Enter_No"]);
        if (string.IsNullOrWhiteSpace(no)) throw new KioskException("입장번호를 확인하지 못했어요. 직원에게 문의해 주세요.");
        Log.Info($"[통합플랫폼] 자유공간 입장 기록 {space} → {no}");
        return new { enterNo = no, trsNo };
    }

    /* ---- 엔지니어 점검: 로그인 + 읽기만 ------------------------------------------- */
    public async Task<TestResult> TestAsync(CancellationToken ct)
    {
        try
        {
            token = null;
            var name = S((Rows(await Get("center/name", new Dictionary<string, string?> { ["Center_ID"] = Center }, ct)).FirstOrDefault())?["Corp_Name"]);
            var sys = Rows(await Get("system_setting", new Dictionary<string, string?> { ["Center_ID"] = Center }, ct)).FirstOrDefault();
            var regular = S(sys?["Terminal_ID1"]);
            var remote = S(sys?["Terminal_Culture"]).Trim();
            var culture = NicePlan.CultureTerminal(remote, registeredCulture);
            var source = remote.Length > 0 ? "플랫폼" : "기기";
            bool ready = NiceSale.ValidTerminal(culture) && !culture.Equals(regular, StringComparison.OrdinalIgnoreCase) && S(sys?["Deduct_Use_Yn"]) == "Y";
            var status = $"VAN {S(sys?["Van_Gubun"])} · 일반 {(NiceSale.ValidTerminal(regular) ? "등록" : "미등록")} · 문화비 {(ready ? source + " 등록" : remote != "" && culture == "" ? "등록 번호 불일치" : "설정 필요")}";
            return new TestResult(niceTax == null || (S(sys?["Van_Gubun"]) == "04" && NiceSale.ValidTerminal(regular) && (!cultureSplit || ready)),
                $"통합플랫폼 로그인 완료 · {(name.Length > 0 ? name : "센터 " + Center)} · {status}{(p.Write ? "" : " · 읽기 전용")}");
        }
        catch (PlatformException ex) { return new TestResult(false, $"통합플랫폼이 거절했어요: {ex.Message}"); }
        catch (KioskException ex) { return new TestResult(false, LastError != null ? $"통합플랫폼에 연결하지 못했어요: {LastError}" : ex.Message); }
    }
}

/// <summary>통합플랫폼이 ResultCode ≠ 0 으로 돌려준 오류 (메시지를 화면에 그대로 보여도 되는 것)</summary>
public sealed class PlatformException(int code, string message) : Exception(message)
{
    public int Code { get; } = code;
}
