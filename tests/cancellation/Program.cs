using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using MapoKiosk.Server;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

static void Check(bool ok, string why)
{
    if (!ok) throw new InvalidOperationException(why);
}

var visit = new GuestbookEntry
{
    Consent = true, KioskId = "QA-1", LocalId = "CM-001", Name = "검사", Birth = "20110303", Age = 15,
    Answers = new JsonObject { ["want"] = new JsonArray("휴식", "대화"), ["wish"] = "공간", ["day"] = "활동", ["rental"] = "보드게임" },
    GuardianPhone = "private-guardian", MemberId = "private-member"
};
var batch = GuestbookLogic.ForGoogle([visit, new GuestbookEntry { Consent = false }]);
Check(batch.Rows.Count == 1 && batch.Rows[0].Length == 11 && batch.Rows[0].All(x => x is string)
    && !JsonSerializer.Serialize(batch).Contains("private-") && (string)batch.Rows[0][6] == "휴식, 대화", "form projection");
var ack = new JsonObject { ["version"] = 3, ["ok"] = true, ["appended"] = 0, ["skipped"] = 1, ["ids"] = new JsonArray("QA-1/CM-001") };
Check(GoogleSheets.VerifyAck(ack, batch).Ok, "stored receipt");
ack["ids"] = new JsonArray("wrong");
Check(!GoogleSheets.VerifyAck(ack, batch).Ok, "missing receipt");
Console.WriteLine("Google form projection, consent, personal data minimization and response ID check OK");

var now = DateTimeOffset.Parse("2026-12-27T14:00:00+09:00");
var root = Directory.CreateTempSubdirectory().FullName;
using var services = new ServiceCollection().AddLogging().BuildServiceProvider();
try
{
    foreach (var scenario in new[] { "single", "split", "check", "badkey", "off", "changed", "wrong", "closed", "refund",
        "partial", "unknown", "remaining", "not_reversed", "split_first", "split_second",
        "close_after", "course_after", "bad_vat", "voucher", "noncard", "final_timeout", "first_timeout", "member", "no_array", "late", "concurrent" })
    {
        var dir = Path.Combine(root, scenario);
        var first = new CardReversal("A01", 900, now.AddMinutes(-15), now.AddMinutes(-2), false);
        var order = new CancelOrder("enroll-" + Guid.NewGuid().ToString("N"), "KIOSK-01", "116", "202612270023", "M0003", 900, [first]);
        if (scenario is "split" or "split_first" or "split_second")
            order = order with { Approvals = [first with { Amount = 400 }, first with { ApprovalNo = "B02", Amount = 500, Culture = true }] };
        var options = new CancelOptions
        {
            Mode = scenario == "off" ? "Off" : scenario == "check" ? "Check" : "Live",
            ApiRoot = "https://test.invalid/api/", CenterId = "116", UserId = "service", SourceUserId = "KIOSK",
            Ip = "127.0.0.1", ManagerToken = Guid.NewGuid().ToString("N"), MemberReadToken = Guid.NewGuid().ToString("N"),
            NormalTransition = "001", NormalTrsType = "N", Devices = { [order.KioskId] = Guid.NewGuid().ToString("N") }
        };
        var payments = order.Approvals.Select(a => new PaymentRow
        {
            Platform = true, PlatformSaved = true, KioskId = order.KioskId, ReceiptNo = order.ReceiptNo, ApprovalNo = a.ApprovalNo,
            MemberId = order.MemberId, Amount = a.Amount, ApprovedAt = a.ApprovedAt, CancelledAt = a.CancelledAt,
            Status = scenario == "partial" ? "approved" : "cancelled"
        }).ToArray();
        var handler = new Provider(order, scenario);
        using var http = new HttpClient(handler);
        GymusCancellation Start() => new(options, dir, http, o => o.Matches(payments),
            () => scenario == "late" ? now.AddDays(1) : now);
        var service = Start();
        async Task<int> Post()
        {
            var ctx = new DefaultHttpContext { RequestServices = services };
            var r = ctx.Request;
            r.Scheme = "https";
            r.ContentType = "application/json";
            r.Headers.Authorization = "Bearer " + (scenario == "badkey" ? "other" : options.Devices[order.KioskId]);
            r.Headers["Idempotency-Key"] = order.RequestId;
            var json = JsonSerializer.SerializeToUtf8Bytes(order, JsonSerializerOptions.Web);
            r.ContentLength = json.Length;
            r.Body = new MemoryStream(json);
            ctx.Response.Body = new MemoryStream();
            await (await service.Handle(ctx, NullLogger.Instance)).ExecuteAsync(ctx);
            if (ctx.Response.StatusCode == 200)
            {
                ctx.Response.Body.Position = 0;
                var response = JsonNode.Parse(ctx.Response.Body)!;
                Check((bool)response["ok"]! && (string)response["status"]! == "cancelled" &&
                    (string)response["requestId"]! == order.RequestId && (string)response["memberId"]! == order.MemberId &&
                    (int)response["amount"]! == order.Amount, "client contract");
            }
            return ctx.Response.StatusCode;
        }
        var pending = Post();
        if (scenario == "concurrent") Check(await Post() == 200, "concurrent");
        var code = await pending;
        if (scenario is "single" or "split" or "concurrent")
        {
            Check(code == 200 && handler.Final == 1 && handler.Reversed == order.Approvals.Length, scenario + " " + code);
            service = Start();
            var reads = handler.Calls;
            Check(await Post() == 200 && handler.Calls == reads, "restart");
            Check((await service.Run(order with { MemberId = "M0004" })).Status == "request_conflict", "changed request");
            Check((await service.Run(order with { RequestId = "enroll-" + Guid.NewGuid().ToString("N") })).Status == "receipt_conflict", "new request");
        }
        else
        {
            Check(code != 200, scenario);
            int writes = handler.Writes;
            if (scenario is "final_timeout" or "first_timeout" or "member" or "remaining" or "not_reversed" or "no_array"
                or "split_first" or "split_second" or "close_after" or "course_after")
            {
                if (scenario is "not_reversed" or "split_first" or "split_second" or "close_after" or "course_after")
                    Check(writes == (scenario == "split_second" ? 2 : 1) && handler.Reversed == writes && handler.Final == 0,
                        "hold enrollment and stop at the affected payment " + scenario);
                service = Start();
                var second = await Post();
                Check((second == 200) == (scenario == "final_timeout") && handler.Writes == writes && writes > 0, "no replay " + scenario);
            }
            else Check(writes == 0 && handler.Sequences == 0, "no writes " + scenario);
            if (scenario is "badkey" or "off" or "late" or "partial") Check(handler.Calls == 0, scenario);
        }
    }
    await FlowChecks.Run(Path.Combine(root, "flow"));
    foreach (var path in Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories).Where(x => !x.StartsWith(Path.Combine(root, "flow"))))
    {
        var text = File.ReadAllText(path);
        Check(!new[] { "A01", "M0003", "202612270023", "test.invalid" }.Any(x => text.Contains('"' + x + '"')), "journal privacy");
    }
    Console.WriteLine("Gymus API single, split, VAT, approval readback, close, course changes, timeouts, restart, member readback OK");
}
finally { Directory.Delete(root, true); }

sealed class Provider(CancelOrder order, string scenario) : HttpMessageHandler
{
    public int Reversed, Final, Sequences, Calls, Writes;
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct)
    {
        Calls++;
        if (scenario == "concurrent" && Calls == 1) await Task.Delay(60, ct);
        var url = req.RequestUri!;
        var action = url.Segments.Last();
        var member = action == "Member_Current_List";
        if (url.Host != "test.invalid" || req.Headers.Contains("IUS_JWT") == member ||
            (req.Headers.Authorization?.Scheme == "Bearer") != member) throw new Exception();
        var query = QueryHelpers.ParseQuery(url.Query);
        object[] rows = [];
        string day = order.Date, receipt = order.ReceiptNo, memberId = order.MemberId;
        var course = new
        {
            Trs_No = receipt, Trs_Seq = "1", Member_Code = memberId, Member_Seq = "1", Sales_Date = day,
            Receive_Amount = 900, Sales_Division = "003", Sales_Code = "P48", Trs_Type = "N", Mileage_Yn = "N",
            Transition_State = scenario == "changed" || (scenario == "course_after" && Reversed > 0) ? "005" : "001", Refund_Request_Yn = "N"
        };
        if (req.Method == HttpMethod.Post)
        {
            Writes++;
            var form = QueryHelpers.ParseQuery(await req.Content!.ReadAsStringAsync(ct));
            JsonArray Table(string name) => JsonNode.Parse(form[name].ToString())!.AsArray();
            if (action == "Cancel_Update")
            {
                var pay = Table("tb_payment");
                var card = Table("tb_cardapproval");
                var orig = order.Approvals[Reversed];
                int vat = orig.Culture ? 0 : 36;
                if ((string)pay[0]!["cancel_yn"]! != "Y" || (string)pay[1]!["receive_amount"]! != (-orig.Amount).ToString() ||
                    (string)pay[1]!["supply_amount"]! != (vat - orig.Amount).ToString() ||
                    (string)pay[1]!["vat_amount"]! != (-vat).ToString() ||
                    (string)card[0]!["approval_no"]! != orig.ApprovalNo || (string)card[1]!["gubun"]! != "C" ||
                    (string)Table("tb_unpaid_issue")[0]!["trs_no"]! != receipt) throw new Exception();
                Reversed++;
                if (scenario == "first_timeout") throw new TaskCanceledException();
            }
            else if (action == "Last_Cancel_Update" && Reversed == order.Approvals.Length &&
                (string)Table("tb_basket_program")[0]!["sales_code"]! == course.Sales_Code &&
                (string)Table("tb_transaction")[0]!["tag"]! == "T" && Table("tb_transaction").Count == 2)
            {
                Final++;
                if (scenario == "final_timeout") throw new TaskCanceledException();
            }
            else throw new Exception();
        }
        else switch (action)
        {
            case "CF_Daily_Close_Check": rows = [new { cnt = scenario == "closed" || (scenario == "close_after" && Reversed > 0) ? 1 : 0 }]; break;
            case "search":
                if (Final == 0) rows = [new { Trs_No = receipt, Sales_Date = day, Member_Code = memberId,
                    Ins_ID = "KIOSK", State = "001", Total_Amount = 900 }];
                break;
            case "search_detail": if (Final == 0) rows = [course]; break;
            case "Member_Current_List": if (Final == 0 || scenario == "member") rows = [course]; break;
            case "get_divide": if (scenario == "refund") rows = [new { State = "001", Refund_Amount = 1 }]; break;
            case "CF_GetPayment":
                rows = order.Approvals.Select((a, i) => (object)new { Approval_No = a.ApprovalNo, Sales_Seq = i+1, Payment_Seq = i+5,
                    Trs_No = receipt, Sales_Date = day, State = "001", Payment_Method = scenario switch { "voucher" => "46", "noncard" => "60", "split" => "14", _ => "01" }, Payment_Type = "001", Payment_Index = "1",
                    Card_No = "****", Card_Name = "CARD", Receive_Amount = a.Amount, Supply_Amount = a.Amount - (a.Culture ? 0 : 36),
                    Vat_Amount = a.Culture ? 0 : scenario == "bad_vat" ? 35 : 36,
                    Deduct_Yn = a.Culture ? "Y" : "N" }).Skip(scenario == "remaining" ? 0 : Reversed).ToArray();
                break;
            case "Get_Approval_Data":
                rows = [new { Approval_No = scenario == "wrong" ? "X" : order.Approvals[int.Parse(query["ag_sales_seq"].ToString())-1].ApprovalNo,
                    Approval_Date = day, CANCEL_YN = scenario is not ("not_reversed" or "split_first") &&
                        !(scenario == "split_second" && Reversed == 2) &&
                        int.Parse(query["ag_sales_seq"].ToString()) <= Reversed ? "Y" : "N", Manual_Yn = "N" }];
                break;
            case "CF_Nextval": rows = [new { State = 65 + ++Sequences }]; break;
            default: throw new Exception();
        }
        return new(HttpStatusCode.OK) { Content = JsonContent.Create(new
        {
            Result = new { ResultCode = scenario == "unknown" ? -1 : 0 },
            ResultData1 = scenario == "no_array" && Final > 0 ? null : rows
        }) };
    }
}
