using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.RegularExpressions;

namespace MapoKiosk.Server;

// w_sysm_05: only the same-day, already reversed, all-card branch.
// No VAN calls, refund registration, account changes or direct database writes.
internal sealed class GymusSales(CancelOptions cfg, HttpClient client, CancelOrder order, CancellationToken ct)
{
    const string Sales = "sysm/w_sysm_05/";
    string Center => order.CenterId;
    string Receipt => order.ReceiptNo;
    string Date => order.Date;
    static string Text(JsonObject row, string key) =>
        row[key] is JsonValue v ? v.ToString().Trim() : "";
    static string Required(JsonObject row, string key) =>
        Text(row, key) is { Length: > 0 } value ? value : throw new CancelHold("missing_field");
    static int Number(JsonObject row, string key) =>
        int.TryParse(Required(row, key), NumberStyles.None, CultureInfo.InvariantCulture, out var n)
            ? n : throw new CancelHold("invalid_number");
    // The manager classifies 01–50 as cards but handles mobile codes 46/47 separately.
    static bool PhysicalCard(string method) => method is not ("46" or "47") &&
        Regex.IsMatch(method, @"\A(?:0[1-9]|[1-4][0-9]|50)\z");
    static string Seq(JsonObject row, string key) => Number(row, key) > 0 ? Required(row, key) : throw new CancelHold("invalid_sequence");
    static JsonObject Single(JsonObject[] rows) => rows.Length == 1 ? rows[0] : throw new CancelHold("unexpected_count");
    static void Require(bool ok, string reason) { if (!ok) throw new CancelHold(reason); }

    async Task<JsonObject[]> Call(string path, Dictionary<string, string> data, bool write = false, bool member = false)
    {
        var url = cfg.ApiRoot + (member ? "kiosk_golf.pc/global/" : "Manage.pc/") + path;
        var form = new FormUrlEncodedContent(data);
        using var msg = new HttpRequestMessage(write ? HttpMethod.Post : HttpMethod.Get,
            write ? url : url + "?" + await form.ReadAsStringAsync(ct));
        if (write) msg.Content = form;
        else form.Dispose();
        if (member) msg.Headers.Authorization = new AuthenticationHeaderValue("Bearer", cfg.MemberReadToken);
        else
        {
            msg.Headers.Add("IUS_JWT", cfg.ManagerToken);
            if (cfg.CompanyType.Length > 0) msg.Headers.Add("Company_Type", cfg.CompanyType);
            if (cfg.DbPhpFile.Length > 0) msg.Headers.Add("DB_PHP_FILE", cfg.DbPhpFile);
            msg.Headers.Add("G_Version", "V20230712PT");
        }
        using var response = await client.SendAsync(msg, ct);
        Require(response.StatusCode == HttpStatusCode.OK, "provider_http");
        var json = await response.Content.ReadFromJsonAsync<JsonObject>(cancellationToken: ct);
        Require(json?["Result"] is JsonObject result && Text(result, "ResultCode") == "0", "provider_result");
        if (write) return [];
        if (json?["ResultData1"] is not JsonArray rows || rows.Any(x => x is not JsonObject))
            throw new CancelHold("missing_rows");
        return rows.Cast<JsonObject>().Select(r => JsonNode.Parse(r.ToJsonString(),
            new JsonNodeOptions { PropertyNameCaseInsensitive = true })!.AsObject()).ToArray();
    }

    Task<JsonObject[]> Sale() => Call(Sales + "search", new()
    {
        ["ag_center_id"] = Center, ["ag_date"] = Date, ["ag_trs_no"] = Receipt,
        ["ag_admin_yn"] = "N", ["ag_member_code"] = order.MemberId
    });
    Task<JsonObject[]> Details() => Call(Sales + "search_detail", new() { ["ag_center_id"] = Center, ["ag_trs_no"] = Receipt });
    Task<JsonObject[]> Payments(bool recheck) => Call("common/CF_GetPayment", new()
    {
        ["as_center_id"] = Center, ["as_trs_no"] = Receipt, ["as_recheck_yn"] = recheck ? "Y" : "N"
    });
    async Task<JsonObject[]> Enrollments()
    {
        var rows = await Call("Member_Current_List", new() { ["center_id"] = Center, ["member_code"] = order.MemberId }, member: true);
        Require(rows.All(x => Required(x, "Trs_No").Length >= 12 &&
            (!x.ContainsKey("Member_Code") || Text(x, "Member_Code") == order.MemberId)), "member_mismatch");
        return rows.Where(x => Text(x, "Trs_No") == Receipt).ToArray();
    }
    async Task CheckOpen()
    {
        var day = Single(await Call("common/CF_Daily_Close_Check", new()
            { ["center_id"] = Center, ["close_date"] = Date, ["user_id"] = cfg.UserId }));
        Require(Number(day, "cnt") == 0, "day_closed");
    }
    async Task<string> Next(string prefix)
    {
        // Despite using GET this reserves a new sequence, so call only in Live and never retry.
        var row = Single(await Call("common/CF_Nextval", new() { ["as_center_id"] = Center, ["as_col"] = prefix + Date }));
        return Seq(row, "State");
    }
    async Task<JsonObject> Approval(JsonObject payment, bool cancelled = false)
    {
        var row = Single(await Call(Sales + "Get_Approval_Data", new()
        {
            ["ag_center_id"] = Center, ["ag_sales_date"] = Date, ["ag_sales_seq"] = Seq(payment, "Sales_Seq"), ["ag_gubun"] = "1"
        }));
        Require(Text(row, "Approval_No") == Required(payment, "Approval_No") &&
            (Text(row, "Approval_Date") == Date || Text(row, "Approval_Date") == Date[2..]) &&
            Text(row, "CANCEL_YN") == (cancelled ? "Y" : "N") && Text(row, "Manual_Yn") == "N", "approval_mismatch");
        return row;
    }

    internal sealed record Plan(JsonObject[] Courses, JsonObject[] Payments, JsonObject[] Cards);
    internal async Task<Plan> Prepare()
    {
        await CheckOpen();
        var sale = Single(await Sale());
        Require(Text(sale, "Trs_No") == Receipt && Text(sale, "Sales_Date") == Date &&
            Text(sale, "Member_Code") == order.MemberId && Text(sale, "Ins_ID") == cfg.SourceUserId &&
            Text(sale, "State") == "001" && Number(sale, "Total_Amount") == order.Amount &&
            Text(sale, "Linked_Trs_No") is "" or "0", "sale_mismatch");
        var courses = await Details();
        var enrollments = await Enrollments();
        Require(courses.Length is > 0 and <= 30 && courses.Length == enrollments.Length &&
            courses.Select(x => Seq(x, "Trs_Seq")).Distinct().Count() == courses.Length &&
            courses.Sum(x => (long)Number(x, "Receive_Amount")) == order.Amount, "course_count");
        foreach (var row in courses)
        {
            Require(Text(row, "Trs_No") == Receipt && Text(row, "Sales_Date") == Date &&
                Text(row, "Member_Code") == order.MemberId && Text(row, "Sales_Division") == "003" &&
                Text(row, "Trs_Type") == cfg.NormalTrsType && Text(row, "Transition_State") == cfg.NormalTransition &&
                Text(row, "Locker_No") is "" or "0" && Text(row, "GolfBox_No") is "" or "0" &&
                Text(row, "Mileage_Yn") == "N" && Text(row, "Coupon_Use_Count") is "" or "0" &&
                Required(row, "Sales_Code").Length <= 64 && Number(row, "Receive_Amount") > 0,
                "course_changed");
            var current = Single(enrollments.Where(x => Text(x, "Trs_Seq") == Text(row, "Trs_Seq")).ToArray());
            Require(Text(current, "Refund_Request_Yn") == "N" &&
                Number(current, "Receive_Amount") == Number(row, "Receive_Amount") &&
                (!current.ContainsKey("Sales_Code") || Text(current, "Sales_Code") == Text(row, "Sales_Code")), "member_changed");
            var divide = await Call("memb/w_memb_01_pop_01/get_divide", new()
                { ["center_id"] = Center, ["member_code"] = order.MemberId, ["member_seq"] = Seq(row, "Member_Seq") });
            Require(divide.All(x => Required(x, "State") == "001" && Number(x, "Refund_Amount") == 0), "prior_refund");
        }
        var payments = await Payments(false);
        Require(payments.Length == order.Approvals.Length &&
            payments.Select(p => Seq(p, "Sales_Seq")).Distinct().Count() == payments.Length &&
            payments.Select(p => Seq(p, "Payment_Seq")).Distinct().Count() == payments.Length &&
            payments.Select(p => Required(p, "Approval_No")).Distinct().Count() == payments.Length, "payment_count");
        var cards = new List<JsonObject>();
        foreach (var p in payments)
        {
            var a = order.Approvals.SingleOrDefault(x => x.ApprovalNo == Text(p, "Approval_No"));
            Require(a != null && Text(p, "Trs_No") == Receipt && Text(p, "Sales_Date") == Date &&
                PhysicalCard(Text(p, "Payment_Method")) && Text(p, "State") == "001" &&
                Text(p, "Payment_Type") == "001" && Text(p, "Deduct_Yn") == (a.Culture ? "Y" : "N") &&
                Number(p, "Receive_Amount") == a.Amount && (long)Number(p, "Supply_Amount") + Number(p, "Vat_Amount") == a.Amount &&
                Required(p, "Payment_Index").Length <= 32 && Required(p, "Card_Name").Length <= 128 &&
                Required(p, "Card_No").Contains('*') && !Regex.IsMatch(Text(p, "Card_No"), "[0-9]{12}"), "payment_mismatch");
            cards.Add(await Approval(p));
        }
        return new(courses, payments, cards.ToArray());
    }

    JsonObject Fields(string gubun) => new()
    {
        ["gubun"] = gubun, ["center_id"] = Center, ["user_id"] = cfg.UserId, ["ip"] = cfg.Ip
    };
    JsonObject Transaction(string gubun)
    {
        var row = Fields(gubun);
        row["trs_no"] = Receipt;
        return row;
    }
    async Task ReversePayment(JsonObject p, JsonObject card, Action<string> save)
    {
        string paymentSeq = await Next("PA"), salesSeq = await Next("CARD");
        Require(paymentSeq != Text(p, "Payment_Seq") && salesSeq != Text(p, "Sales_Seq"), "bad_sequence");
        var reversal = Transaction("F");
        reversal["sales_seq"] = salesSeq;
        reversal["approval_no"] = Required(card, "Approval_No");
        reversal["approval_date"] = Required(card, "Approval_Date");
        reversal["new_sales_date"] = Date;
        var original = Fields("C");
        original["sales_date"] = Date;
        original["sales_seq"] = Seq(p, "Sales_Seq");
        var cancel = Transaction("C");
        cancel["payment_seq"] = Seq(p, "Payment_Seq");
        cancel["cancel_yn"] = "Y";
        var negative = Transaction("I2");
        negative["payment_seq"] = paymentSeq;
        negative["sales_seq"] = salesSeq;
        negative["sales_date"] = Date;
        negative["cancel_yn"] = "Y";
        foreach (var k in new[] { "payment_method", "payment_index", "card_no", "card_name", "approval_no", "payment_type", "state" })
            negative[k] = Required(p, k);
        foreach (var k in new[] { "receive_amount", "supply_amount", "vat_amount" })
            negative[k] = (-Number(p, k)).ToString(CultureInfo.InvariantCulture);
        save("payment_sent");
        await Call(Sales + "Cancel_Update", new()
        {
            ["tb_cardapproval"] = new JsonArray(reversal, original).ToJsonString(),
            ["tb_unpaid_issue"] = new JsonArray(Transaction("C")).ToJsonString(),
            ["tb_payment"] = new JsonArray(cancel, negative).ToJsonString()
        }, true);
    }

    internal async Task Execute(Plan plan, Action<string> save)
    {
        for (int i = 0; i < plan.Payments.Length; i++)
        {
            await ReversePayment(plan.Payments[i], plan.Cards[i], save);
            // An empty payment grid can also mean a query returned no rows. Confirm the
            // change against the same original approval before touching the enrollment.
            await Approval(plan.Payments[i], cancelled: true);
            var left = await Payments(true);
            var expected = plan.Payments.Skip(i + 1).ToArray();
            Require(left.Length == expected.Length && expected.All(x => left.Count(y =>
                new[] { "Trs_No", "Sales_Date", "Sales_Seq", "Payment_Seq", "Approval_No", "Receive_Amount", "Supply_Amount",
                    "Vat_Amount", "Payment_Method", "Payment_Index", "State", "Deduct_Yn" }.All(k => Text(y, k) == Text(x, k))) == 1), "payment_remaining");
        }
        await CheckOpen();
        var current = await Details();
        Require(current.Length == plan.Courses.Length && plan.Courses.All(row =>
            current.Any(x => JsonNode.DeepEquals(x, row))), "course_changed");
        var master = Transaction("C");
        master["remark"] = "키오스크 카드 전액 취소";
        var header = Transaction("C");
        header["tag"] = "T";
        var transactions = new JsonArray(header);
        var programs = new JsonArray();
        var divides = new JsonArray();
        foreach (var course in plan.Courses)
        {
            var line = Transaction("P");
            foreach (var field in new[] { "trs_seq", "linked_trs_no", "linked_trs_seq", "sales_division", "sales_code",
                "locker_no", "location_code", "receive_amount" }) line[field] = Text(course, field);
            transactions.Add(line);
            var program = Transaction("U2");
            program["member_code"] = order.MemberId;
            program["sales_code"] = Required(course, "Sales_Code");
            program["trs_seq"] = Seq(course, "Trs_Seq");
            programs.Add(program);
            var divide = Transaction("U2");
            divide["trs_seq"] = Seq(course, "Trs_Seq");
            divide["state"] = "002";
            divides.Add(divide);
        }
        save("final_sent");
        await Call(Sales + "Last_Cancel_Update", new()
        {
            ["tb_transaction_m"] = new JsonArray(master).ToJsonString(), ["tb_transaction"] = transactions.ToJsonString(),
            ["tb_basket_program"] = programs.ToJsonString(), ["tb_transaction_divide"] = divides.ToJsonString()
        }, true);
    }

    internal async Task Confirm()
    {
        Require((await Payments(true)).Length == 0 && (await Sale()).Length == 0 &&
            (await Details()).Length == 0 && (await Enrollments()).Length == 0, "still_registered");
    }
}
