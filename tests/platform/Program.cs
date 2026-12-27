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
SignatureChecks.Run();
await RoomPhotoChecks.Run();
var config = new KioskConfig.PlatformPart { ApiKey = "unit", Url = "https://unit.invalid", CenterId = "C", Ip = "127.0.0.1" };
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
    (amount, months, sale) => { payments++; return Task.FromResult(new PaymentResult(true, "TEST", null)); },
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
api.Fault = "";
var missing = await platform.RetakePayAsync(member, items, 0, 12000, (_, _, _) => Task.FromResult(NiceSale.Unclear()),
    (_, _) => throw new Exception("unconfirmed receipt"), ct);
Check((bool?)missing["paymentUnknown"] == true && (bool?)missing["saved"] == false, "unknown status");
api.Fault = "unauthorizedInsert";
api.Calls.Clear();
await Reject(() => Register());
Check(api.Count("Insert_Save_Data_Multi") == 1, "no insert replay on authorization failure");
api.Fault = "";
var localTerminal = new YouthPlatform(config, "item");
Task<JsonObject> WithVcat(YouthPlatform client) => client.RetakePayAsync(member, items, 0, 12000,
    (_, _, s) => Task.FromResult(s is { Terminal: "TESTTEST01", Vat: 1091 } ? new PaymentResult(true, "TEST", null) : NiceSale.Unclear()),
    (_, _) => Task.FromResult(true), ct);
api.Calls.Clear();
await Reject(() => WithVcat(new YouthPlatform(config, "server")));
api.Fault = "wrongVan";
await Reject(() => WithVcat(localTerminal));
Check(api.Count("Insert_Save_Data_Multi") == 0 && api.Count("system_setting") == 2, "tax and VAN check before insert");
api.Fault = "";
Check((bool?)(await WithVcat(localTerminal))["saved"] == true && api.Count("system_setting") == 3, "live terminal lookup each sale");
var selected = await localTerminal.RetakeListAsync("M", ct);
selected[0]!["months"] = 1;
await Reject(() => new YouthPlatform(config, "server").RetakeQuoteAsync("M", selected, ct));
Check((await localTerminal.RetakeQuoteAsync("M", selected, ct)).Count == 1, "VCAT preflight with item policy");
var splitClient = new YouthPlatform(config, "item", true);
api.Deduction = 4000;
api.Calls.Clear();
await Reject(() => localTerminal.RetakeQuoteAsync("M", selected, ct));
api.Special = "";
await Reject(() => splitClient.RetakeQuoteAsync("M", selected, ct));
api.Special = "TESTTEST01";
await Reject(() => splitClient.RetakeQuoteAsync("M", selected, ct));
api.Special = "TESTTEST02";
var preview = (await splitClient.RetakeQuoteAsync("M", selected, ct))[0]!["paymentPlan"]!.AsObject();
Check((int)preview["regular"]! == 8000 && (int)preview["culture"]! == 4000 && (int)preview["vat"]! == 1091, "preflight allocation");
int undo = 0, sent = 0, issued = 0;
Task<JsonObject> Split(string failure, JsonObject? summary)
{
    api.Calls.Clear();
    api.Approvals.Clear();
    sent = undo = issued = 0;
    return splitClient.RetakePayAsync(member, items, 0, 12000, (amount, _, sale) =>
    {
        ++sent;
        if (sent == 2 && failure == "timeout") return Task.FromResult(NiceSale.Unclear());
        if (sent == 2 && failure != "") return Task.FromResult(new PaymentResult(false, null, "declined"));
        return Task.FromResult(new PaymentResult(true, "A" + sent, null, new JsonObject { ["terminalId"] = sale!.Terminal }));
    }, (receipt, _) => { if (receipt["cards"] is JsonArray list && list.Count == 2) issued++; return Task.FromResult(true); },
        ct, summary, () => { undo++; return Task.FromResult(failure != "cancelUnclear"); });
}
await Reject(() => Split("", null));
api.Deduction = 5000;
await Reject(() => Split("", preview));
Check(sent == 0 && api.Count("Insert_Save_Data_Multi") == 0, "changed split rejected before insert");
api.Deduction = 4000;
var confirmed = await Split("", preview);
Check((bool?)confirmed["saved"] == true && issued == 1 && sent == 2 && undo == 0 &&
    api.Count("Insert_Save_Data_Multi") == 1 && api.Count("approval_insert") == 2 && api.Count("Update_Save_Data") == 1 &&
    api.Approvals[0].Contains("approval_amount=8000") && api.Approvals[0].Contains("terminal_id=TESTTEST01") &&
    api.Approvals[1].Contains("approval_amount=4000") && api.Approvals[1].Contains("terminal_id=TESTTEST02"), "two approvals under one registration");
api.Fault = "mismatch";
var mismatch = await Split("", preview);
Check((bool?)mismatch["reconcile"] == true && sent == 2 && issued == 0 && undo == 0, "unbalanced split receipt requires staff review");
api.Fault = "";
var declined = await Split("decline", preview);
Check((bool?)declined["reversed"] == true && undo == 1 && sent == 2 && issued == 0 &&
    api.Count("approval_insert") == 0 && api.Count("kiosk_member_cancel") == 1, "confirmed reversal only");
var pending = await Split("cancelUnclear", preview);
Check((bool?)pending["partial"] == true && undo == 1 && issued == 0 && api.Count("kiosk_member_cancel") == 0, "reversal failure");
var timed = await Split("timeout", preview);
Check((bool?)timed["paymentUnknown"] == true && (bool?)timed["partial"] == true && issued == 0 && sent == 2 && undo == 0 &&
    api.Count("approval_insert") == 0 && api.Count("kiosk_member_cancel") == 0, "second timeout never triggers reversal");
api.Deduction = 12000;
var full = (await splitClient.RetakeQuoteAsync("M", selected, ct))[0]!["paymentPlan"]!.AsObject();
Check((bool?)(await Split("", full))["saved"] == true && sent == 1 && api.Approvals.Single().Contains("terminal_id=TESTTEST02"), "culture-only charge");
api.Deduction = 0;
var pc = new KioskConfig();
pc.Card.Mode = "niceDll";
pc.Member.Platform = config;
await Reject(() => Task.FromResult(PaymentRoute.Choose(pc, "seoulPay", 0)));
await Reject(() => Task.FromResult(PaymentRoute.Choose(pc, "local", 0)));
await Reject(() => Task.FromResult(PaymentRoute.Choose(pc, "cash", 0)));
pc.Card.LocalCard = pc.Card.SeoulPay.Enabled = true;
pc.Card.SeoulPay.Merchant = "unit";
pc.Card.SeoulPay.DealType = "TESTA";
pc.Card.ZeroPay.DealType = "TESTB";
await Reject(() => Task.FromResult(PaymentRoute.Choose(pc, "seoulPay", 0)));
pc.Card.SeoulPay.Key = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32));
Check(!JsonSerializer.Serialize(pc.Masked()).Contains(pc.Card.SeoulPay.Key) && pc.Masked().Card.SeoulPay.Paired, "local pairing status only");
var changed = pc.Masked();
changed.Card.SeoulPay.Port++;
changed.KeepSecretsFrom(pc);
Check(changed.Card.SeoulPay.Key == "", "changed endpoint invalidates key");
foreach (var m in new[] { "local", "seoulPay", "zeroPay" })
    await Reject(() => Task.FromResult(PaymentRoute.Choose(pc, m, 2)));
var terminalApi = new VoucherHandler(pc.Card.SeoulPay.Key);
using var voucherHttp = new HttpClient(terminalApi);
var terminal = new VoucherTerminal(pc, "seoulPay", voucherHttp);
var method = PaymentRoute.Choose(pc, "seoulPay", 0) with { Voucher = terminal };
pc.Card.LocalTerminalId = "TESTTEST03";
var physical = PaymentRoute.Choose(pc, "local", 0);
Check((await terminal.CheckAsync(ct)).Ok, "paired capabilities");
foreach (string bad in new[] {"", "D1", "SC", "ZC", "A ", "1/2"})
{
    pc.Card.SeoulPay.DealType = bad;
    await Reject(() => Task.FromResult(PaymentRoute.Choose(pc, "seoulPay", 0)));
    Check(!(await terminal.CheckAsync(ct)).Ok, "no approval without distinct voucher codes");
}
pc.Card.SeoulPay.DealType = "TESTA";
var side = new NiceSale("TESTTEST01", 1091, 0);
foreach (string failure in new[]{"numeric", "deal", "mac", "provider", "nonce", "amount", "merchant", "method", "vat", "tx", "timeout", "missing"})
{
    terminalApi.Fault = failure;
    int attempts = terminalApi.Actions.Count;
    var result = await terminal.ApproveAsync("TEST", 12000, side, ct);
    Check(result.Uncertain && !result.Approved && terminalApi.Actions.Count == attempts + 1, "reject unverified voucher " + failure);
}
terminalApi.Fault = "declined";
Check(await terminal.ApproveAsync("TEST", 12000, side, ct) is { Approved: false, Uncertain: false }, "verified decline");
terminalApi.Fault = "mac";
Check(!(await terminal.CheckAsync(ct)).Ok, "health requires authenticated response");
terminalApi.Fault = "";
var one = (await splitClient.RetakeQuoteAsync("M", selected, ct))[0]!["paymentPlan"]!.AsObject();
string number = "";
JsonObject record = new();
async Task<JsonObject> Regional(PaymentRoute route, JsonObject plan)
{
    api.Calls.Clear();
    terminalApi.Actions.Clear();
    return await splitClient.RetakePayAsync(member, items, 0, 12000, async (amount, _, sale) =>
    {
        if (route.Method == "local") return new PaymentResult(true, "CASE", null, new JsonObject { ["terminalId"] = sale!.Terminal });
        var paid = await route.Voucher!.ApproveAsync(number, amount, sale!, ct);
        if (paid.Approved) record = new JsonObject { ["status"] = "approved", ["memberId"] = "M", ["paymentMethod"] = route.Method,
            ["platformSaved"] = false, ["amount"] = amount, ["receiptNo"] = number, ["approvalNo"] = paid.ApprovalNo,
            ["voucher"] = route.Voucher.Metadata(paid, sale!) };
        return paid;
    }, (r, _) => Task.FromResult((string?)r["paymentMethod"] == route.Method && !r.ToJsonString().Contains("PRIVATE")),
        ct, plan, progress: (id, _, _) => number = id, route: route);
}
api.Deduction = 4000;
await Reject(() => Regional(method, preview));
await Reject(() => Regional(physical, preview));
Check(api.Count("Insert_Save_Data_Multi") == 0 && terminalApi.Actions.Count == 0, "regional never suppresses culture");
api.Deduction = 0;
api.Fault = "regional";
Check((bool?)(await Regional(physical, one))["printed"] == true && api.Count("approval_insert") == 1 &&
    api.Count("Update_Save_Data") == 1 && terminalApi.Actions.Count == 0 && api.Approvals.Last().Contains("terminal_id=TESTTEST03"), "physical card registered under separate TID");
await Reject(() => Regional(physical with { LocalTerminal = "testtest02" }, one));
Check(api.Count("Insert_Save_Data_Multi") == 0, "local TID cannot be a culture TID");
api.Fault = "voucher";
Check((bool?)(await Regional(method, one))["printed"] == true && api.Count("approval_insert") == 0 &&
    api.Count("Update_Save_Data") == 0 && string.Join(",",terminalApi.Actions) == "approve,finalize", "voucher without card posting");
api.Calls.Clear();
terminalApi.Actions.Clear();
Check(await splitClient.ConfirmVoucherAsync(record, ct) && api.Calls.SequenceEqual(["CF_Receipt_Print"]) && terminalApi.Actions.Count == 0, "read-only recovery");
foreach (var field in new[]{"member_code","trs_no","receive_amount","vat_amount","approval_date","approval_time","approval_no","approval_amount","deal_type","twice","missing","noitems"})
{
    api.SlipFault = field;
    Check(!await splitClient.ConfirmVoucherAsync(record, ct), "mismatched platform " + field);
}
api.SlipFault = "";
api.Deal = "D1";
Check((bool?)(await Regional(method, one))["reconcile"] == true, "card receipt rejected for voucher");
api.Deal = "TESTA";
terminalApi.Fault = "cancelOnly";
Check(!(await terminal.CheckAsync(ct)).Ok && await terminal.CanCancelAsync(record["voucher"]!.AsObject(), ct), "separate cancellation readiness");
terminalApi.Fault = "";
Check((await terminal.CancelAsync(record, ct)).Cancelled, "voucher cancellation");
pc.Card.ZeroPay.Enabled = true;
pc.Card.ZeroPay.Key = pc.Card.SeoulPay.Key;
pc.Card.ZeroPay.Merchant = pc.Card.SeoulPay.Merchant;
var zero = new VoucherTerminal(pc, "zeroPay", voucherHttp);
await Reject(() => zero.CancelAsync(record, ct));
api.Deal = "TESTB";
var zeroRoute = PaymentRoute.Choose(pc, "zeroPay", 0) with { Voucher = zero };
Check((bool?)(await Regional(zeroRoute, one))["printed"] == true && (string?)record["voucher"]?["provider"] == "zeroPay" &&
    (await zero.CancelAsync(record, ct)).Cancelled, "separate ZeroPay approval and cancellation");
await Reject(() => terminal.CancelAsync(record, ct));
// The actual x86 reader/transaction code runs here against byte buffers only.
const string originalZero = "000012345678";
const string scanMarker = "ONLY_IN_SCANNER";
string zeroFault = "";
int scans = 0, vanCalls = 0;
var directPackets = new List<string[]>();
var native = new NativeZeroPay((cmd, _) =>
{
    if (cmd == "ZRP?") return Task.FromResult("READY"u8.ToArray());
    Check(ZeroPayFrame.Parse(cmd, out var frame), "allowlisted ZeroPay command");
    byte[]? code = null, req = null, resp = null;
    var result = frame.Execute((type, buf) => {
        scans++; code = buf;
        Check(type.SequenceEqual("2\0"u8.ToArray()), "signature pad selected");
        System.Text.Encoding.ASCII.GetBytes(zeroFault == "badScan" ? "INJECT\x1c" : scanMarker).CopyTo(buf, 0);
        return zeroFault == "noScan" ? -6 : 1;
    }, (packet, buffer) => {
        vanCalls++; req = packet; resp = buffer;
        var fields = System.Text.Encoding.ASCII.GetString(packet, 0, Array.IndexOf(packet, (byte)0)).Split('\x1c');
        directPackets.Add(fields);
        Check(fields.Length == 26 && fields[25] == "" && fields[2] == "L" && fields[6] == "00" && fields[7] == "" &&
            fields[9] == "TESTTEST01" && fields[12] == scanMarker && fields[16].Length == 20 && fields[19] == "ZRP", "dedicated sample layout");
        bool refund = fields[1] == "P3";
        Check(refund ? fields[0] == "0520" && fields[8] == "261020" && fields[21] == originalZero :
            fields[0] == "0300" && fields[1] == "P1" && fields[8] == "" && fields[21] == "", "original and refund fields");
        var reply = new string[31];
        reply[0] = refund ? "0530" : "0310"; reply[1] = fields[1]; reply[2] = "0000";
        reply[3] = fields[3]; reply[4] = fields[4]; reply[5] = "0"; reply[6] = "00";
        reply[7] = originalZero; reply[8] = "261020105556"; reply[14] = fields[9];
        reply[16] = scanMarker; reply[17] = scanMarker; reply[19] = fields[16]; reply[29] = fields[3];
        if (int.TryParse(zeroFault, out int index)) reply[index] = "bad";
        if (zeroFault == "decline") reply[2] = "1234";
        System.Text.Encoding.ASCII.GetBytes(string.Join('\x1c', reply)).CopyTo(buffer, 0);
        return zeroFault == "ambiguous" ? -8 : 1;
    });
    Check(!result.Contains(scanMarker) && new[]{code,req,resp}.All(b=>b == null || b.All(v=>v==0)), "no raw data in IPC or buffers");
    return Task.FromResult(System.Text.Encoding.ASCII.GetBytes(result));
});
pc.Card.ZeroPayReader = "pad";
var zrp = new VoucherTerminal(pc, "zeroPay", voucherHttp) { Direct = native };
var dllRoute = zeroRoute with { Voucher = zrp };
Check(!zrp.Owns(record["voucher"]!.AsObject()), "cannot cancel legacy approvals through DLL");
terminalApi.Fault = "legacy";
Check(!(await zrp.CheckAsync(ct)).Ok && !(await zrp.ApproveAsync("TEST",12000,side,ct)).Approved && scans == 0,
    "no DLL authorization with unverified posting capability");
terminalApi.Fault = "";
Check((await zrp.CheckAsync(ct)).Ok && !(await zrp.ApproveAsync("TEST",12000,side with { Terminal = "TESTTEST09" },ct)).Approved && scans == 0,
    "no DLL authorization with wrong Gymus terminal");
api.VoucherNumber = originalZero;
Check((await zrp.CheckAsync(ct)).Ok && (bool?)(await Regional(dllRoute, one))["saved"] == true &&
    api.Count("Insert_Save_Data_Multi") == 1 && api.Count("CF_Receipt_Print") == 1 &&
    api.Count("approval_insert") == 0 && api.Count("Update_Save_Data") == 0 &&
    terminalApi.Actions.SequenceEqual(["finalize"]) && vanCalls == 1 && !record.ToJsonString().Contains(scanMarker), "Gymus verifies native ZeroPay without secondary payment");
Check(!(await zrp.ApproveAsync("TEST", 12000, side, ct)).Approved && vanCalls == 1, "preflight consumed once");
Check(await zrp.CanCancelAsync(record["voucher"]!.AsObject(), ct), "native refund readiness");
var refunded = await zrp.CancelAsync(record, ct);
Check(refunded.Cancelled && (string?)refunded.NativeReceipt?["approvalNo"] == originalZero &&
    terminalApi.Actions.SequenceEqual(["finalize"]) && vanCalls == 2 && directPackets[0][16] != directPackets[1][16], "one original-linked DLL refund");
Check((await zrp.CheckAsync(ct)).Ok, "native preflight");
api.SlipFault = "member_code";
Check((bool?)(await Regional(dllRoute, one))["reconcile"] == true, "wrong member keeps native voucher unposted");
api.SlipFault = "";
api.Calls.Clear();
Check(await splitClient.ConfirmVoucherAsync(record,ct) && api.Calls.SequenceEqual(["CF_Receipt_Print"]) && vanCalls == 3, "native recovery never repeats payment");
pc.Card.ZeroPayReader = "agent";
Check(!zero.Owns(record["voucher"]!.AsObject()), "never forward native refund to external agent");
api.VoucherNumber = "A1";
foreach (var bad in new[]{"badScan", "noScan", "decline", "ambiguous", "0","1","2","3","4","5","6","7","8","14","19","29"})
{
    int before = vanCalls;
    zeroFault = bad;
    var outcome = await native.RequestAsync("pad",side,12000,ct);
    Check(!outcome.Approved && outcome.Uncertain == (bad is not ("badScan" or "noScan" or "decline")) &&
        vanCalls - before == (bad is "badScan" or "noScan" ? 0 : 1), "native fault " + bad);
}
zeroFault = "";
Check((await native.RequestAsync("pad", side with {Exempt = 1000},12000,ct)).Approved &&
    directPackets.Last()[13] == "1000" && directPackets.Last()[4] == "1091", "native exempt and VAT");
await Reject(()=>native.RequestAsync("pad",side,12000,ct,originalZero,""));
await Reject(()=>native.RequestAsync("pad",side with {Culture = true},12000,ct));
foreach(var invalid in new[]{"ZRP|1|0|0|0", "ZRP|3|12000|0|0|TESTTEST01|12345678901234567890||",
    "ZRP|1|100|99|10|TESTTEST01|12345678901234567890||", "ZRP|1|100|0|0|TESTTEST01|12345678901234567890|261020|1234",
    "ZRP|1|100|0|0|TESTTEST01|12345678901234567890|261020|", "ZRP|1|100|0|0|TESTTEST01|12345678901234567890||\x1c"})
    Check(!ZeroPayFrame.Parse(invalid, out _), "reject malformed native operation");
Console.WriteLine("ZeroPay reader, dedicated purchase and refund, reconciliation, wrong member, no barcode leakage or second approval OK");
api.Deal = "TESTA";
await Regional(method, one);
terminalApi.Fault = "wrongDate";
Check((await terminal.CancelAsync(record, ct)).Uncertain, "wrong original approval date");
terminalApi.Fault = "amount";
Check((await terminal.CancelAsync(record, ct)).Uncertain, "wrong cancel reply");
terminalApi.Fault = "finalize";
Check((bool?)(await Regional(method, one))["saved"] == false && terminalApi.Actions.Count == 2, "posting failure stops once");
terminalApi.Fault = "timeout";
Check((bool?)(await Regional(method, one))["paymentUnknown"] == true && terminalApi.Actions.Count == 1 &&
    api.Count("kiosk_member_cancel") == 0, "uncertain voucher remains pending");
terminalApi.Fault = "";
api.Fault = "";
Check((bool?)(await Regional(method, one))["reconcile"] == true, "missing platform receipt");
Console.WriteLine("Regional eligibility, signed voucher, cancellation, no card posting or retries, receipt reconciliation OK");
api.Fault = "wrongCenter";
await Reject(() => new YouthPlatform(config).RetakeListAsync("M", ct));
Console.WriteLine("Platform periods, closing times, holiday, polling, quote validation, write gate, approval, receipt, member, entry and refund order OK");

const string ini = """
[SERVER]
IP=aHR0cDovL3BsYXRmb3JtLnlvdXRoLnNlb3VsLmty
BASE_URI=/be.asp/ty.youth
API_KEY=dW5pdA==
[LAST_CONNECT]
CenterID=116
[RECEIPT_PRINTER]
USE_YN=Y
TYPE=SERIAL
PORT=1
BAUDRATE=115200
[MEMBER_CONFIRM]
USE_YN=Y
KIND=BARCODE
TYPE=SERIAL
PORT=2
BAUDRATE=9600
[CREDIT_CARD]
USE_YN=Y
TYPE=V
PORT=5
BAUDRATE=9600
[KIOSK_GOLF_CONFIG]
RECEIPT_PRINTER_USE_YN=Y
SECOND_AUTO_FORM_CLOSE=20
SECOND_AUTO_GOODBYEFORM_CLOSE=3
""";
var local = new KioskConfig();
local.Kiosk.Location = "B1";
local.Member.Platform.Write = true;
var merged = GymusSettings.Import(System.Text.Encoding.UTF8.GetBytes(ini), local);
Check(merged.Kiosk.Location == "B1" && local.Member.Platform.Write && !merged.Member.Platform.Write &&
      merged.Member.Platform.ApiKey == "unit" && merged.Masked().Member.Platform.ApiKey == "" && merged.Masked().PlatformConfigured == true, "import and masking");
Check(merged.Card.Mode == "niceDll" && merged.Card.Van == "NICE" && merged.Card.ReaderPort == "COM5" && merged.Printer.Port == "COM1" &&
      merged.MemberCard.Port == "COM2" && merged.MemberCard.Mode == "reader" && merged.Screen.IdleSeconds == 20 && merged.Screen.ResultSeconds == 3, "ports and timing");
var remote = merged.Masked();
remote.Member.Platform.Url = "https://invalid.example";
remote.KeepSecretsFrom(merged);
Check(remote.Member.Platform.ApiKey == "", "credential not transferred to a different server");
foreach (var malformed in new[] { ini.Replace("PORT=2", "PORT=1"), ini.Replace("116", "123"), ini.Replace("dW5pdA==", "!"), ini.Replace("SERIAL", "USB") })
    await Reject(() => Task.FromResult(GymusSettings.Import(System.Text.Encoding.UTF8.GetBytes(malformed), local)));
var sale = new NiceSale("TESTTEST01", 1000, 0);
Check(NativeFrame.Valid(sale.NativePacket(11000, 0)) && NativeFrame.Valid(sale.NativePacket(11000, 0, "TEST", "20261227")) &&
    !NativeFrame.Valid(sale.NativePacket(11000, 0).Replace("0200", "9999")), "x86 command and cancellation validation");
Check(sale.NativePacket(11000, 0).Split('\u001c').Length == 11 && !sale.NativePacket(11000, 0).Contains("NICEVCAT"), "raw DLL frame");
var frame = Uri.UnescapeDataString(sale.Packet(11000, 0));
Check(int.Parse(frame[..4]) == frame.Length-4 && int.Parse(frame[12..16]) == frame.Length-16 && frame[16..].StartsWith("NICEVCAT\a0200"), "VCAT header");
var cancel = Uri.UnescapeDataString(sale.Packet(11000, 0, "TEST", "20261227")).Split('\u001c');
Check(cancel[0].EndsWith("0420") && cancel[7] == "TEST" && cancel[8] == "261227" && cancel[9] == "TESTTEST01", "original approval for cancellation");
var fields = new[] { "0210","10","0000","000000011000","000000001000","0","00","TEST","261227101100","01","TEST","01","TEST","","TESTTEST01","","","" };
string Reply() => string.Join('\u001c', fields);
Check(sale.ReadReply(Reply(), 11000, 0, false).Approved, "VCAT approval");
Check(sale.ReadReply(Reply(), 11001, 0, false).Uncertain, "wrong amount");
fields[0] = "0430";
Check(sale.ReadReply(Reply(), 11000, 0, true).Approved && sale.ReadReply(Reply(), 11000, 0, false).Uncertain, "cancellation response");
fields[0] = "0210";
fields[2] = "8326";
Check(!sale.ReadReply(Reply(), 11000, 0, false).Approved && !sale.ReadReply(Reply(), 11000, 0, false).Uncertain, "explicit rejection");
Check(sale.ReadReply("",11000,0,false).Uncertain, "missing response");
var setting = new JsonObject { ["Van_Gubun"] = "04", ["Terminal_ID1"] = "TESTTEST01" };
var lines = new JsonArray(new JsonObject { ["raw"] = new JsonObject { ["Vat_Yn"] = "Y" } });
var bill = new JsonArray(new JsonObject { ["quote"] = new JsonObject(), ["amount"] = 11000 });
await Reject(() => Task.FromResult(NicePlan.Prepare(setting, lines, bill, 11000,"server",false)));
Check(NicePlan.Prepare(setting, lines, bill, 11000,"item",false).Vat == 1000, "configured tax");
bill[0]!["quote"]!["Vat_Amount"] = 1000;
Check(NicePlan.Prepare(setting, lines, bill, 11000,"server",false).Vat == 1000, "explicit tax");
bill[0]!["quote"]!["Deduct_Amount"] = 1000;
await Reject(() => Task.FromResult(NicePlan.Prepare(setting, lines, bill, 11000,"server",false)));
setting["Deduct_Use_Yn"] = "Y";
setting["Terminal_Culture"] = "TESTTEST02";
lines.Add(new JsonObject { ["raw"] = new JsonObject { ["Vat_Yn"] = "N" } });
bill.Add(new JsonObject { ["amount"] = 3300, ["quote"] = new JsonObject { ["Deduct_Amount"] = 3300, ["Vat_Amount"] = 0 } });
setting["Terminal_Culture"] = "";
Check(NicePlan.Prepare(setting, lines, bill, 14300, "server", true, "TESTTEST02").Charges.Last().Sale?.Terminal == "TESTTEST02", "fallback to registered TID");
await Reject(() => Task.FromResult(NicePlan.Prepare(setting, lines, bill, 14300, "server", true, "testtest01")));
setting["Terminal_Culture"] = "TESTTEST02";
await Reject(() => Task.FromResult(NicePlan.Prepare(setting, lines, bill, 14300, "server", true, "TESTTEST03")));
var mixed = NicePlan.Prepare(setting,lines,bill,14300,"server",true);
Check(mixed.Charges.Length == 2 && mixed.Vat == 1000 && mixed.Exempt == 3300 && mixed.Charges[1].Amount == 4300 &&
    mixed.Charges[1].Sale is { Culture: true, Vat: 91, Exempt: 3300 } &&
    mixed.Charges.All(x => NativeFrame.Valid(x.Sale!.NativePacket(x.Amount,0))), "tax and exempt shares preserved");
foreach (var bad in new[] { "-1", "3301", "0.1", "foo" })
{
    bill[1]!["quote"]!["Deduct_Amount"] = bad;
    await Reject(() => Task.FromResult(NicePlan.Prepare(setting,lines,bill,14300,"item",true)));
}
Console.WriteLine("Native packet, tax allocation, split and single approvals, stale quote, reversal and uncertain recovery OK");
var scratch = Directory.CreateTempSubdirectory("kiosk-check-");
try
{
    KioskSettings.DataDir = scratch.FullName;
    var store = new ConfigStore(new KioskSettings());
    merged.Card.LocalDll = @"C:\Gymus\NVCAT.dll";
    merged.Card.CultureTerminalId = "TESTTEST02";
    merged.Card.LocalTerminalId = "TESTTEST03";
    merged.Card.SeoulPay.Key = pc.Card.SeoulPay.Key;
    merged.Card.ZeroPay.Key = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32));
    store.SaveLocal(merged);
    var disk = JsonNode.Parse(File.ReadAllText(ConfigStore.FilePath))!;
    Check((string?)disk["member"]?["platform"]?["apiKey"] == "" && (string?)disk["localPlatformKey"] == "protected", "isolated local key slot");
    var restored = new ConfigStore(new KioskSettings()).Current;
    Check(restored.Card.LocalDll == merged.Card.LocalDll && !JsonSerializer.Serialize(restored.Masked()).Contains("NVCAT.dll") && restored.Member.Platform.ApiKey == "unit" && !JsonSerializer.Serialize(restored.Masked()).Contains("protected"), "restored key remains local");
    Check(restored.Card.SeoulPay.Key == merged.Card.SeoulPay.Key && restored.Card.ZeroPay.Key == merged.Card.ZeroPay.Key &&
        !disk.ToJsonString().Contains(merged.Card.ZeroPay.Key) && !disk.ToJsonString().Contains(merged.Card.SeoulPay.Key) &&
        restored.Card.LocalTerminalId == "TESTTEST03" && !disk.ToJsonString().Contains("TESTTEST03"), "independent protected payment slots");
    Check(restored.Card.Mode == "niceDll" && !disk.ToJsonString().Contains("TESTTEST02") &&
        restored.Card.CultureTerminalId == "TESTTEST02" && restored.Masked().Card is { CultureTerminalRegistered: true, CultureTerminalId: "" }, "NICE mode, protected TID and masked status after restart");
    var update = restored.Masked();
    update.Revision++;
    update.Card.ZeroPay.Key = pc.Card.SeoulPay.Key;
    Check(store.ApplyFromServer(update) && store.Current.Card.CultureTerminalId == "TESTTEST02", "blank retains TID");
    Check(store.Current.Card.ZeroPay.Key == merged.Card.ZeroPay.Key, "remote cannot replace agent key");
    update = store.Current.Masked();
    update.Card.ClearCultureTerminalId = true;
    store.SaveLocal(update);
    Check(new ConfigStore(new KioskSettings()).Current.Card is { CultureTerminalId: "", ClearCultureTerminalId: false }, "explicit erase");
    var ledger = new PaymentStore();
    var savedVoucher = ledger.Add("A1", 12000, "lesson", "voucher", metadata: record);
    string voucherId = (string)savedVoucher["id"]!;
    var snapshot = ledger.Get(voucherId)!;
    Check((bool?)ledger.List()[0]?["canVerifyVoucher"] == true, "recovery available only for unverified payment");
    Check(ledger.ConfirmVoucher(voucherId, snapshot) && (bool?)new PaymentStore().Get(voucherId)!["platformSaved"] == true, "verified recovery survives restart");
    Check(ledger.List()[0]?["canVerifyVoucher"] == null, "no recheck after successful verification");
    Check(!ledger.ConfirmVoucher(voucherId, snapshot), "cannot reapply recovery");
    ledger.Set(voucherId, new JsonObject { ["platformSaved"] = false });
    Check(ledger.BeginCancellation(voucherId) && !ledger.ConfirmVoucher(voucherId, snapshot), "cancellation wins over concurrent recovery");
    Check(!ledger.List().ToJsonString().Contains("PRIVATE"), "voucher reference not sent to webview");
    var row = ledger.Add("TEST", 11000, "lesson", "card");
    string id = (string)row["id"]!;
    ledger.Set(id, new JsonObject { ["nice"] = new JsonObject { ["terminal"] = "TESTTEST01" },
        ["voucher"] = new JsonObject { ["transactionId"] = "TESTTEST01" },
        ["receipt"] = new JsonObject { ["card"] = new JsonObject { ["terminalId"] = "TESTTEST01" } } });
    Check(!ledger.List().ToJsonString().Contains("TESTTEST01") && ledger.BeginCancellation(id), "private cancellation metadata");
    Check(!new PaymentStore().BeginCancellation(id), "pending cancel survives restart");
    await ledger.SyncAsync((_, _, data) =>
    {
        Check(!JsonSerializer.Serialize(data).Contains("TESTTEST01"), "terminal info excluded from sync");
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK));
    }, "unit");
    ledger.MarkCancelled(id);
    Check((bool?)ledger.Get(id)?["cancelPending"] == false && !ledger.BeginCancellation(id), "final cancel cannot be repeated");
}
finally { scratch.Delete(true); }
Console.WriteLine("Local configuration storage, private sync and cancellation lock OK");
Console.WriteLine("Gymus settings, secret isolation, ports, VCAT packet, tax, decline, cancellation and unknown state OK");

sealed class Handler : HttpMessageHandler
{
    public List<string> Approvals = [];
    public string Special = "";
    public int Deduction;
    public string Deal = "TESTA";
    public string VoucherNumber = "A1";
    public string SlipFault = "";
    public int From = 20, To = 25, Holiday;
    public string Time = "", Fault = "";
    public List<string> Calls = [];
    public int Count(string name) => Calls.Count(x => x == name);
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var op = request.RequestUri!.Segments.Last();
        Calls.Add(op);
        if (op == "approval_insert") Approvals.Add(request.Content!.ReadAsStringAsync(ct).GetAwaiter().GetResult());
        if (Fault == "unauthorizedInsert" && op == "Insert_Save_Data_Multi")
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.Unauthorized));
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
            "system_setting" => new { Van_Gubun = Fault == "wrongVan" ? "00" : "04", Terminal_ID1 = "TESTTEST01", Deduct_Use_Yn = "Y", Terminal_Culture = Special },
            "repayment_member_valid_list" => new { Vat_Yn = "Y", Sales_Code = "S", Trs_No = "T", Trs_Seq = "1", Unit_Price = "12000", Month_Qty = "01", Start_Date = "20261101", End_Date = "20261130" },
            "repayment_recalc" => new { Member_Code = Fault == "otherMember" ? "X" : "M", Sales_Code = "S", Unit_Price = "12000",
                Deduct_Amount = Deduction, Receive_Amount = Fault == "amount" ? (int?)null : 12000, Month_Qty = "01", Start_Date = "20261101", End_Date = "20261130" },
            "trs_no" => new { State = 1 },
            "CF_Receipt_Print" when Deduction > 0 || Fault is "regional" or "voucher" => new { trs_no = "202610200001", receive_amount = 12000, card_amount = Fault == "voucher" ? 0 : Fault == "mismatch" ? 8000 : 12000, vat_amount = 1091 },
            _ => null
        };
        object payload = op == Fault ? new { } : op == "p"
            ? new { Result = result, ResultData = new[] { new { Token = "test", Center_ID = Fault == "wrongCenter" ? "X" : "C" } } }
            : new { Result = result, ResultData1 = row == null ? Array.Empty<object>() : new[] { row } };
        if (op == "CF_Receipt_Print" && Fault == "voucher")
        {
            var line = new JsonObject { ["trs_no"] = "202610200001", ["member_code"] = "M", ["receive_amount"] = "12000", ["vat_amount"] = "1091" };
            var slip = new JsonObject { ["deal_type"] = Deal, ["approval_no"] = VoucherNumber, ["approval_amount"] = "12000",
                ["approval_date"] = "261020", ["approval_time"] = "105556" };
            if (line.ContainsKey(SlipFault)) line[SlipFault] = "0";
            if (slip.ContainsKey(SlipFault)) slip[SlipFault] = "0";
            payload = new { Result = result, ResultData1 = SlipFault == "noitems" ? Array.Empty<JsonObject>() : [line],
                ResultData3 = SlipFault == "missing" ? Array.Empty<JsonObject>() : SlipFault == "twice" ? [slip,slip] : new[] { slip } };
        }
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
// Isolate Windows storage from the cross-platform contract checks.
public class KioskSettings
{
    public static string DataDir { get; set; } = "";
    public string AdminPin = "", ServerUrl = "", DeviceKey = "";
}
static class LocalPlatformKey
{
    static readonly Dictionary<string, string> Slots = [];
    public static string Protect(string value)
    {
        if (value == "") return "";
        string name = value == "unit" ? "protected" : Guid.NewGuid().ToString("N");
        Slots[name] = value;
        return name;
    }
    public static string Restore(string value) => Slots.GetValueOrDefault(value) ?? "";
}
static class ServerClient
{
    public static bool Trusted(string? url) => url?.StartsWith("https://") == true;
}

sealed class VoucherHandler(string key) : HttpMessageHandler
{
    public List<string> Actions = [];
    public string Fault = "";
    string Mac(string direction, string body) => Convert.ToHexString(System.Security.Cryptography.HMACSHA256.HashData(
        Convert.FromHexString(key), System.Text.Encoding.UTF8.GetBytes(direction + "\n" + body)));
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct)
    {
        var action = req.RequestUri!.Segments.Last();
        Actions.Add(action);
        var body = await req.Content!.ReadAsStringAsync(ct);
        if (req.RequestUri.Host != "127.0.0.1" || req.Headers.GetValues("X-Voucher-MAC").Single() != Mac("request", body) ||
            body.Contains(key) || body.Contains("member")) throw new Exception("invalid request");
        if (Fault == "timeout") throw new TaskCanceledException();
        var j = JsonNode.Parse(body)!.AsObject();
        if (action is "finalize" or "cancel" && (string?)j["approvedAt"] != "20261020105556") throw new Exception("missing original approval time");
        j["status"] = action switch { "health" => "ready", "approve" => "approved", "finalize" => "posted", _ => "cancelled" };
        j["dealType"] = (string?)j["provider"] == "seoulPay" ? "TESTA" : "TESTB";
        if (Fault == "deal") j["dealType"] = "D1";
        if (Fault == "cancelOnly") j["status"] = "cancelOnly";
        j["scanner"] = Fault != "cancelOnly"; j["platform"] = true; j["cancel"] = true;
        if ((string?)j["approvalSource"] == "niceZeroPay")
        {
            if (action is not ("health" or "finalize")) throw new Exception("unexpected second VAN transaction");
            j["postingOnly"] = Fault != "legacy"; j["terminalId"] = "TESTTEST01";
        }
        else { j["approvalNo"] = "A1"; j["transactionId"] = "PRIVATE"; }
        j["approvedAt"] = "20261020105556";
        if (Fault is "provider" or "method" or "nonce" or "merchant") j[Fault] = "unexpected";
        if (Fault is "amount" or "vat") j[Fault] = 42;
        if (Fault == "numeric") j["approvalNo"] = 1234;
        if (Fault == "wrongDate") j["approvedAt"] = "20261020105557";
        if (Fault == "tx") j.Remove("transactionId");
        if (Fault == "missing") j.Remove("approvalNo");
        if (Fault == "declined" || Fault == action) j["status"] = "declined";
        string response = j.ToJsonString();
        var reply = new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(response) };
        reply.Headers.Add("X-Voucher-MAC", Mac("response", Fault == "mac" ? "unrelated" : response));
        return reply;
    }
}
