using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace MapoKiosk;

// A single authorized mobile payment against one Gymus registration. Preserve
// leading zeros. No receipt row or customer details are sent back to the UI.
internal sealed record VoucherProof(string Number, string Member, string Deal, string Approval,
    string Date, string Time, int Amount, int Vat)
{
    internal static bool ValidDeal(string? code) =>
        code is not (null or "D1" or "SC" or "ZC" or "CC" or "KC") &&
        Regex.IsMatch(code, @"\A[A-Z0-9]{1,12}\z");

    internal bool Valid => Regex.IsMatch(Number, @"\A[0-9]{12,18}\z") &&
        DateTime.TryParseExact(Number[..8], "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _) &&
        !string.IsNullOrWhiteSpace(Member) && ValidDeal(Deal) && Amount > 0 && Vat >= 0 && Vat <= Amount &&
        Regex.IsMatch(Approval, @"\A[A-Za-z0-9-]{1,24}\z") && Date.Length == 8 && Time.Length == 6 &&
        DateTime.TryParseExact(Date + Time, "yyyyMMddHHmmss", CultureInfo.InvariantCulture, DateTimeStyles.None, out _);

    static string Text(JsonNode? value) => value is JsonValue v && v.TryGetValue<string>(out var text) ? text.Trim() : "";
    static int Money(JsonNode? value) => value is JsonValue v && int.TryParse(v.ToString(), NumberStyles.None,
        CultureInfo.InvariantCulture, out int result) ? result : -1;

    internal static VoucherProof FromRecord(JsonObject p)
    {
        var v = p["voucher"] as JsonObject;
        return new(Text(p["receiptNo"]), Text(p["memberId"]), Text(v?["dealType"]), Text(p["approvalNo"]),
            Text(v?["approvalDate"]), Text(v?["approvalTime"]), Money(p["amount"]), Money(v?["vat"]));
    }

    internal static bool MatchesSlip(JsonObject receipt, string deal, string approval, string date, string time, int amount)
    {
        if (receipt["ResultData3"] is not JsonArray { Count: 1 } slips || slips[0] is not JsonObject slip ||
            date.Length != 8 || time.Length != 6 || approval.Length == 0 || deal.Length == 0 || amount <= 0) return false;
        string day = Text(slip["approval_date"]);
        return Text(slip["deal_type"]) == deal && Text(slip["approval_no"]) == approval &&
            Money(slip["approval_amount"]) == amount && (day == date[2..] || day == date) &&
            Text(slip["approval_time"]) == time;
    }

    internal bool Matches(JsonObject receipt)
    {
        if (!Valid || !MatchesSlip(receipt, Deal, Approval, Date, Time, Amount) ||
            receipt["ResultData1"] is not JsonArray { Count: > 0 } rows) return false;
        long total = 0, tax = 0;
        foreach (var node in rows)
        {
            if (node is not JsonObject row || Text(row["trs_no"]) != Number || Text(row["member_code"]) != Member) return false;
            int price = Money(row["receive_amount"]), vat = Money(row["vat_amount"]);
            if (price < 0 || vat < 0 || vat > price) return false;
            total += price;
            tax += vat;
        }
        return total == Amount && tax == Vat;
    }
}
