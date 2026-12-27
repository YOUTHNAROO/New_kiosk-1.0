using System.Globalization;
using System.Text.Json.Nodes;

namespace MapoKiosk;

public sealed record CardCharge(int Amount, NiceSale? Sale);
public sealed record NicePlan(CardCharge[] Charges)
{
    public int Vat => Charges.Sum(c => c.Sale?.Vat ?? 0);
    public int Exempt => Charges.Sum(c => c.Sale?.Exempt ?? 0);
    public JsonObject Summary() => new()
    {
        ["regular"] = Charges.Where(c => c.Sale?.Culture != true).Sum(c => c.Amount),
        ["culture"] = Charges.Where(c => c.Sale?.Culture == true).Sum(c => c.Amount),
        ["vat"] = Vat, ["exempt"] = Exempt,
        ["cultureVat"] = Charges.Where(c => c.Sale?.Culture == true).Sum(c => c.Sale!.Vat),
        ["cultureExempt"] = Charges.Where(c => c.Sale?.Culture == true).Sum(c => c.Sale!.Exempt)
    };

    public static string CultureTerminal(string platform, string registered)
    {
        if (platform == "") return registered;
        return registered == "" || platform.Equals(registered, StringComparison.OrdinalIgnoreCase) ? platform : "";
    }

    public static NicePlan Prepare(JsonObject? settings, JsonArray items, JsonArray quotes, int amount, string? taxMode, bool allowCulture, string registered = "")
    {
        static string Value(JsonNode? v) => v is JsonValue ? v.ToString().Trim() : "";
        static int Money(JsonNode? v, int maximum)
        {
            if (!int.TryParse(Value(v), NumberStyles.None, CultureInfo.InvariantCulture, out int n) || n > maximum)
                throw new KioskException("강좌 금액이나 과세·문화비 구분을 확인해 주세요.");
            return n;
        }
        if (items.Count == 0 || items.Count != quotes.Count || amount <= 0 || amount != quotes.Sum(q => (int)q!["amount"]!))
            throw new KioskException("결제 금액을 다시 확인해 주세요.");
        int culture = 0, cultureVat = 0, cultureExempt = 0, vat = 0, exempt = 0;
        for (int i = 0; i < items.Count; i++)
        {
            var q = quotes[i]!["quote"]!;
            int price = (int)quotes[i]!["amount"]!;
            if (price < 0) throw new KioskException("수강료를 확인해 주세요.");
            var raw = items[i]!["raw"]!;
            var part = q["Deduct_Amount"];
            if ((part == null || Value(part) == "") && raw["Deduct_Price"] != null && Money(raw["Deduct_Price"], int.MaxValue) != 0)
                throw new KioskException("문화비 재계산 금액을 확인하지 못했어요.");
            int share = part == null || (part is JsonValue && Value(part) == "") ? 0 : Money(part, price);
            culture = checked(culture + share);
            if (taxMode == null) continue;
            string flag = Value(raw["Vat_Yn"]);
            if (flag is not ("Y" or "N")) throw new KioskException("강좌의 과세 구분을 확인해 주세요.");
            var v = q["Vat_Amount"] ?? q["vat_amount"];
            if (v == null && taxMode != "item")
                throw new KioskException("부가세 금액을 확인하지 못했어요. 안내데스크에 문의해 주세요.");
            int lineVat = v != null ? Money(v, price) : flag == "N" ? 0 : (int)Math.Round(price / 11m, MidpointRounding.AwayFromZero);
            if (flag == "N" && lineVat != 0) throw new KioskException("면세 강좌의 부가세가 일치하지 않아요.");
            // Allocate each line once, with the remainder assigned to the regular leg.
            int allocated = price == 0 ? 0 : (int)Math.Round((decimal)lineVat * share / price, MidpointRounding.AwayFromZero);
            vat = checked(vat + lineVat);
            cultureVat = checked(cultureVat + allocated);
            if (flag == "N") { exempt = checked(exempt + price); cultureExempt = checked(cultureExempt + share); }
        }
        if (culture > 0 && (!allowCulture || taxMode == null || Value(settings?["Deduct_Use_Yn"]) != "Y"))
            throw new KioskException("문화비 결제 설정을 확인해 주세요. 안내데스크에서 신청해 주세요.");
        if (taxMode == null) return new([new(amount, null)]);
        string normal = Value(settings?["Terminal_ID1"]), special = CultureTerminal(Value(settings?["Terminal_Culture"]), registered);
        if (Value(settings?["Van_Gubun"]) != "04" || (amount > culture && !NiceSale.ValidTerminal(normal)))
            throw new KioskException("통합플랫폼의 NICE VAN과 일반 단말기 번호를 확인해 주세요.");
        if (culture > 0 && (!NiceSale.ValidTerminal(special) || special.Equals(normal, StringComparison.OrdinalIgnoreCase)))
            throw new KioskException("문화비 전용 단말기 등록을 확인해 주세요. 안내데스크에서 신청해 주세요.");
        List<CardCharge> charges = [];
        if (amount > culture) charges.Add(new(amount - culture, new(normal, vat - cultureVat, exempt - cultureExempt)));
        if (culture > 0) charges.Add(new(culture, new(special, cultureVat, cultureExempt, true)));
        foreach (var charge in charges) charge.Sale!.Validate(charge.Amount, 0);
        return new(charges.ToArray());
    }
}
