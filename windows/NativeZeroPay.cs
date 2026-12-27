using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace MapoKiosk;

// Raw scan data and VAN frames never cross this process boundary.
internal sealed class NativeZeroPay(Func<string, CancellationToken, Task<byte[]>> call)
{
    internal const string Source = "niceZeroPay";

    internal async Task<bool> ProbeAsync(CancellationToken ct)
    {
        try { return (await call("ZRP?", ct)).AsSpan().SequenceEqual("READY"u8); }
        catch { return false; }
    }

    static string Reference()
    {
        var digits = new char[20];
        for (int i = 0; i < digits.Length; i++) digits[i] = (char)('0' + RandomNumberGenerator.GetInt32(10));
        return new string(digits);
    }

    internal async Task<PaymentResult> RequestAsync(string reader, NiceSale sale, int amount, CancellationToken ct,
        string original = "", string originalDay = "")
    {
        sale.Validate(amount, 0);
        if (sale.Culture || sale.Exempt > 999999999 || reader is not ("reader" or "pad") ||
            (original != "" || originalDay != "") &&
            (!Regex.IsMatch(original, @"\A[A-Za-z0-9]{12}\z") || !originalDay.StartsWith("20", StringComparison.Ordinal) ||
             !DateTime.TryParseExact(originalDay, "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _)))
            throw new KioskException("제로페이 원승인 정보와 단말기 설정을 확인해 주세요.");
        string transaction = Reference();
        string date = originalDay.Length == 8 ? originalDay[2..] : "";
        string command = FormattableString.Invariant($"ZRP|{(reader == "reader" ? 1 : 2)}|{amount}|{sale.Vat}|{sale.Exempt}|{sale.Terminal}|{transaction}|{date}|{original}");
        try
        {
            string text = Encoding.ASCII.GetString(await call(command, ct));
            if (text == "NOSCAN") return new(false, null, "결제 코드를 읽지 못해 거래를 보내지 않았습니다.");
            if (text == "DECLINED") return new(false, null, "제로페이 거래가 거절됐습니다. 가맹점 내역을 확인하세요.");
            var a = text.Split('|');
            if (a.Length != 4 || a[0] != "OK" || a[3] != transaction || !Regex.IsMatch(a[1], @"\A[A-Za-z0-9]{12}\z") ||
                !DateTime.TryParseExact("20" + a[2], "yyyyMMddHHmmss", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
                return NiceSale.Unclear();
            return new(true, a[1], null, new JsonObject {
                ["transactionId"] = transaction, ["approvalDate"] = "20" + a[2][..6], ["approvalTime"] = a[2][6..] });
        }
        catch { return NiceSale.Unclear(); }
    }

    internal async Task<CancelResult> RefundAsync(JsonObject record, JsonObject original, CancellationToken ct)
    {
        if ((string?)record["paymentMethod"] != "zeroPay" || (string?)record["status"] != "approved" ||
            (string?)original["source"] != Source || (string?)original["provider"] != "zeroPay" ||
            string.IsNullOrWhiteSpace((string?)record["approvalNo"]) || string.IsNullOrWhiteSpace((string?)original["approvalDate"]))
            throw new KioskException("제로페이 원승인 내역을 확인해 주세요.");
        var sale = new NiceSale((string)original["terminal"]!, (int)original["vat"]!, (int)original["exempt"]!);
        var answer = await RequestAsync((string)original["reader"]!, sale, (int)record["amount"]!, ct,
            (string)record["approvalNo"]!, (string)original["approvalDate"]!);
        return new(answer.Approved, answer.Uncertain ? "제로페이 취소 미확인. 재요청하지 말고 NICE 거래 내역을 확인하세요." : answer.Message, answer.Uncertain)
        {
            NativeReceipt = answer.Approved ? new JsonObject {
                ["approvalNo"] = answer.ApprovalNo, ["date"] = (string?)answer.Detail?["approvalDate"],
                ["time"] = (string?)answer.Detail?["approvalTime"], ["transactionId"] = (string?)answer.Detail?["transactionId"]
            } : null
        };
    }
}
