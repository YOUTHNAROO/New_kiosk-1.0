// Compile the production client directly. No network transport, live account or device is used.
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using MapoKiosk;

static void Check(bool ok, string what)
{
    if (!ok) throw new Exception("Failed: " + what);
}
static async Task Reject(Func<Task> invoke)
{
    try { await invoke(); }
    catch (KioskException) { return; }
    throw new Exception("Expected rejection");
}
var config = new KioskConfig.PlatformPart();
var ct = CancellationToken.None;
var api = Http.Transport;
async Task<JsonNode?> Period(string stamp)
{
    api.Time = stamp;
    return JsonSerializer.SerializeToNode(await new YouthPlatform(config).InfoAsync(ct))!["retake"];
}
async Task Days(string stamp, bool visible, bool open)
{
    var row = await Period(stamp);
    Check((bool?)row?["visible"] == visible && (bool?)row?["open"] == open, stamp);
}
await Days("20261019195959", false, false);
await Days("20261020065959", true, false);
await Days("20261020070000", true, true);
await Days("20261020195959", true, true);
await Days("20261020200000", true, false);
await Days("20261024090000", true, true);
await Days("20261024180000", true, false);
await Days("20261025100000", true, false);
await Days("20261026000000", false, false);
api.Holiday = 1;
await Days("20261020110000", true, false);
api.Holiday = 0;
api.From = 26; api.To = 7;
await Days("20261102100000", true, true);
await Days("20261110100000", false, false);
config.LimitRetake = true;
config.RetakeFrom = 30; config.RetakeTo = 2;
await Days("20261103100000", false, false);
await Days("20261102100000", true, true);
config.LimitRetake = false;
api.From = 0;
Check(await Period("20261020100000") == null, "invalid term");
api.From = 20; api.To = 25;
Check(await Period("missing") == null, "invalid time");
api.Time = "20261020100000";
var platform = new YouthPlatform(config);
api.Calls.Clear();
await platform.InfoAsync(ct);
await platform.InfoAsync(ct);
Check(api.Count("search_notice") == 2 && api.Count("repayment_term") == 1 && api.Count("system_setting") == 1, "polling");

var member = new JsonObject { ["id"] = "M" };
var items = new JsonArray(new JsonObject { ["id"] = "S-T-1", ["months"] = 1 });
int payments = 0, prints = 0;
Task<JsonObject> Register(int expected = 12000) => platform.RetakePayAsync(member, items, 0, expected,
    (amount, months) => { payments++; return Task.FromResult(new PaymentResult(true, "TEST", null)); },
    (_, _) => { prints++; return Task.FromResult(true); }, ct);
await Reject(() => Register()); // write defaults to off
config.Write = true;
await Reject(() => Register(1));
api.Time = "20261026100000";
await Reject(() => Register());
api.Time = "20261020100000";
api.Fault = "amount";
await Reject(() => Register());
api.Fault = "otherMember";
await Reject(() => Register());
api.Fault = "trs_no";
await Reject(() => Register());
Check(payments == 0 && api.Count("Insert_Save_Data_Multi") == 0, "bad requests must stop before card and insert");
api.Fault = "approval_insert";
var uncertain = await Register();
Check((bool?)uncertain["saved"] == false && payments == 1 && prints == 0 && api.Count("approval_insert") == 1 &&
      api.Count("Update_Save_Data") == 0 && api.Count("company_info") == 0, "no duplicate write or false receipt");
api.Fault = "Update_Save_Data";
Check((bool?)(await Register())["saved"] == false && api.Count("Update_Save_Data") == 1, "empty response");
api.Fault = "";
api.Calls.Clear();
var done = await Register();
Check((bool?)done["saved"] == true && (bool?)done["printed"] == true && prints == 1, "confirmed only");
Check(string.Join(",", api.Calls) == "repayment_member_valid_list,repayment_recalc,repayment_term,center_holiday_check,date_time,trs_no,Insert_Save_Data_Multi,trs_no,trs_no,approval_insert,Update_Save_Data,company_info,CF_Receipt_Print", "payment order");
api.Calls.Clear();
var found = await platform.FindAsync("C", null, null, "MEMBER_REG", ct);
Check((string?)found?["id"] == "M" && string.Join(",", api.Calls) == "membercard_info,member_info", "card lookup");
config.SpaceComma = "S";
api.Calls.Clear();
await platform.EnterAsync("M", "M", "01", ct);
Check(string.Join(",", api.Calls) == "date_time,freespace_get_product,trs_no,wf_day_save_insert_new_v2,Update_Save_Data,wf_freespace_enter_insert", "space entry order");
api.Fault = "entry";
await Reject(() => platform.EnterAsync("M", "M", "01", ct));
var refund = new JsonObject { ["memberCode"] = "M", ["trsNo"] = "T", ["trsSeq"] = "1", ["holder"] = "TEST", ["accountNo"] = "00000000",
    ["reasonCode"] = "R", ["bankCode"] = "B", ["bankName"] = "Test" };
api.Fault = "refund_request_save_data";
await Reject(() => platform.RefundAsync(refund, ct));
Check(api.Count("refund_request_save_data") == 1, "no repeated refund on missing result");
api.Fault = "wrongCenter";
await Reject(() => new YouthPlatform(config).RetakeListAsync("M", ct));
Console.WriteLine("Platform periods, closing times, holiday, polling, quote validation, write gate, approval, receipt, member, entry and refund order OK");

sealed class Handler : HttpMessageHandler
{
    public int From = 20, To = 25, Holiday;
    public string Time = "", Fault = "";
    public List<string> Calls = [];
    public int Count(string name) => Calls.Count(x => x == name);
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var op = request.RequestUri!.Segments.Last();
        Calls.Add(op);
        if (op == Fault && op == "approval_insert") throw new HttpRequestException();
        var result = new { ResultCode = 0 };
        object? row = op switch
        {
            "membercard_info" => new { member_code = "M" },
            "member_info" => new { Member_Code = "M", Member_Name = "TEST" },
            "freespace_get_product" => new { Item_Name = "Test", Sales_Division = "D", Event_Code = "E" },
            "wf_freespace_enter_insert" => new { Enter_No = Fault == "entry" ? "" : "1" },
            "repayment_term" => new { Rerequisition_start_day = From.ToString("00"), Rerequisition_end_day = To.ToString("00") },
            "center_holiday_check" => new { cnt = Holiday.ToString() },
            "date_time" => new { TO_DATE = Time },
            "repayment_member_valid_list" => new { Sales_Code = "S", Trs_No = "T", Trs_Seq = "1", Unit_Price = "12000", Month_Qty = "01", Start_Date = "20261101", End_Date = "20261130" },
            "repayment_recalc" => new { Member_Code = Fault == "otherMember" ? "X" : "M", Sales_Code = "S", Unit_Price = "12000",
                Receive_Amount = Fault == "amount" ? (int?)null : 12000, Month_Qty = "01", Start_Date = "20261101", End_Date = "20261130" },
            "trs_no" => new { State = 1 },
            _ => null
        };
        object payload = op == Fault ? new { } : op == "p"
            ? new { Result = result, ResultData = new[] { new { Token = "test", Center_ID = Fault == "wrongCenter" ? "X" : "C" } } }
            : new { Result = result, ResultData1 = row == null ? Array.Empty<object>() : new[] { row } };
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(payload, options: new JsonSerializerOptions()) });
    }
}

static class Http
{
    public static readonly Handler Transport = new();
    public static readonly HttpClient Client = new(Transport);
    public static string Short(Exception ex) => ex.GetType().Name;
}
static class Log
{
    public static void Error(string what, Exception e) { }
    public static void Info(string what) { }
    public static void Warn(string what) { }
}
static class Receipt { public static string MaskCard(string? card) => ""; }
public sealed class KioskException(string message) : Exception(message);
public sealed record PaymentResult(bool Approved, string? ApprovalNo, string? Message, JsonObject? Detail = null);
public sealed record TestResult(bool Ok, string Message);
public static class KioskConfig
{
    public class PlatformPart
    {
        public string Url = "https://unit.invalid", BasePath = "/test", CenterId = "C", ApiKey = "test", UserId = "test", Ip = "127.0.0.1";
        public string SpaceComma = "", SpaceRental = "", SpaceGroup = "";
        public int TokenMinutes = 30, RetakeFrom = 1, RetakeTo = 31;
        public bool PostJson, Write, LimitRetake;
    }
}
