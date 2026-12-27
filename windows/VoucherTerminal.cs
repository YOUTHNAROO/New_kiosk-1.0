using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace MapoKiosk;

// Center adapter contract, NOT a VAN wire format. The paired POS reads the barcode.
// No voucher codes, credentials, member identifiers or arbitrary agent data enter the WebView.
public sealed class VoucherTerminal(KioskConfig config, string provider, HttpClient? transport = null)
{
    static readonly HttpClient Loopback = new(new HttpClientHandler { AllowAutoRedirect = false, UseProxy = false, UseCookies = false })
        { MaxResponseContentBufferSize = 16384, Timeout = TimeSpan.FromSeconds(145) };
    public static readonly string[] Providers = ["seoulPay", "zeroPay"];
    public string Provider => provider;
    public string DealType => part.DealType;
    public string Label => provider == "seoulPay" ? "서울Pay+" : "제로페이";
    readonly KioskConfig.VoucherPart part = config.Card.Provider(provider);
    readonly string center = config.Member.Platform.CenterId;
    readonly string kiosk = config.Kiosk.Id;
    public static bool ValidKey(string? s) => s is { Length: 64 } && s.All(Uri.IsHexDigit) && s.Any(c => c != '0');
    public bool Paired => ValidKey(part.Key) && part.Port is >= 1024 and <= 65535 &&
        Regex.IsMatch(part.Merchant ?? "", @"\A[A-Za-z0-9_-]{1,40}\z") && center.Length > 0 && kiosk.Length > 0;

    byte[] Mac(string context, byte[] body) => HMACSHA256.HashData(Convert.FromHexString(part.Key),
        Encoding.UTF8.GetBytes(context + "\n").Concat(body).ToArray());

    static string Value(JsonObject? obj, string field) =>
        obj?[field] is JsonValue v && v.TryGetValue<string>(out var text) ? text : "";

    async Task<JsonObject?> Send(string action, string number, int amount, int vat, int exempt,
        string tx, string approvalNo, CancellationToken ct, string approvedAt = "")
    {
        if (!Paired) return null;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(action == "health" ? 3 : action == "approve" ? 140 : 40));
        string nonce = Guid.NewGuid().ToString("N");
        var payload = JsonSerializer.SerializeToUtf8Bytes(new
        {
            action, nonce, provider, timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds(), method = "voucher",
            merchant = part.Merchant, center, kiosk, receiptNo = number, amount, vat, exempt, transactionId = tx, approvalNo, approvedAt
        });
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, $"http://127.0.0.1:{part.Port}/v1/voucher/{action}");
            req.Content = new ByteArrayContent(payload);
            req.Content.Headers.ContentType = new("application/json");
            req.Headers.Add("X-Voucher-MAC", Convert.ToHexString(Mac("request", payload)));
            using var reply = await (transport ?? Loopback).SendAsync(req, timeout.Token);
            if (reply.StatusCode != System.Net.HttpStatusCode.OK || !reply.Headers.TryGetValues("X-Voucher-MAC", out var mac)) return null;
            byte[] raw = await reply.Content.ReadAsByteArrayAsync(timeout.Token);
            if (!CryptographicOperations.FixedTimeEquals(Mac("response", raw), Convert.FromHexString(mac.Single()))) return null;
            var j = JsonNode.Parse(raw)!.AsObject();
            if ((string?)j["provider"] != provider || (string?)j["nonce"] != nonce || (string?)j["method"] != "voucher" || (string?)j["action"] != action ||
                (string?)j["merchant"] != part.Merchant || (string?)j["center"] != center || (string?)j["kiosk"] != kiosk ||
                (string?)j["receiptNo"] != number || (int?)j["amount"] != amount || (int?)j["vat"] != vat || (int?)j["exempt"] != exempt ||
                tx != "" && ((string?)j["transactionId"] != tx || (string?)j["approvalNo"] != approvalNo ||
                    approvedAt != "" && Value(j, "approvedAt") != approvedAt)) return null;
            return j;
        }
        catch (Exception) { return null; } // A missing or unverifiable response is never a decline.
    }

    public async Task<TestResult> CheckAsync(CancellationToken ct)
    {
        if (!VoucherProof.ValidDeal(DealType) || config.Card.SeoulPay.DealType == config.Card.ZeroPay.DealType)
            return new(false, Label + "의 통합플랫폼 수납 구분을 확인해 주세요.");
        var j = await Send("health", "", 0, 0, 0, "", "", ct);
        bool ready = j?["status"]?.ToString() == "ready" && Value(j, "dealType") == DealType && j["scanner"]?.GetValueKind() == JsonValueKind.True &&
            j["platform"]?.GetValueKind() == JsonValueKind.True && j["cancel"]?.GetValueKind() == JsonValueKind.True;
        return new(ready, ready ? "상품권 스캐너·승인·취소·플랫폼 연결 확인" : "상품권 가맹점과 기기 연결 키, 스캐너 및 에이전트를 확인해 주세요.");
    }

    public async Task<PaymentResult> ApproveAsync(string number, int amount, NiceSale sale, CancellationToken ct)
    {
        if (!VoucherProof.ValidDeal(DealType) || !part.Enabled || sale.Culture || number.Length == 0 || amount <= 0) throw new KioskException("상품권 결제 조건을 확인해 주세요.");
        var j = await Send("approve", number, amount, sale.Vat, sale.Exempt, "", "", ct);
        if (j?["status"]?.ToString() == "declined") return new(false, null, "상품권 결제가 거절됐어요. 잔액과 사용처를 확인해 주세요.");
        var approval = Value(j, "approvalNo");
        var tx = Value(j, "transactionId");
        var time = Value(j, "approvedAt");
        if (j?["status"]?.ToString() != "approved" || Value(j, "dealType") != DealType || !Regex.IsMatch(approval, @"\A[A-Za-z0-9-]{1,24}\z") ||
            !Regex.IsMatch(tx, @"\A[A-Za-z0-9_-]{1,64}\z") ||
            !DateTime.TryParseExact(time, "yyyyMMddHHmmss", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
            return NiceSale.Unclear();
        return new(true, approval, null, new JsonObject { ["transactionId"] = tx,
            ["approvalDate"] = time[..8], ["approvalTime"] = time[8..] });
    }

    public JsonObject Metadata(PaymentResult answer, NiceSale sale) => new()
    {
        ["dealType"] = DealType, ["approvalDate"] = (string)answer.Detail!["approvalDate"]!,
        ["approvalTime"] = (string)answer.Detail!["approvalTime"]!,
        ["provider"] = provider, ["transactionId"] = (string)answer.Detail!["transactionId"]!, ["merchant"] = part.Merchant,
        ["center"] = center, ["kiosk"] = kiosk, ["vat"] = sale.Vat, ["exempt"] = sale.Exempt
    };

    // The authorized adapter posts the voucher using its supported platform method.
    // It must never post a synthetic credit-card approval or create a second enrollment.
    public async Task<bool> FinalizeAsync(string number, int amount, NiceSale sale, PaymentResult paid, CancellationToken ct)
    {
        var reply = await Send("finalize", number, amount, sale.Vat, sale.Exempt,
            (string)paid.Detail!["transactionId"]!, paid.ApprovalNo!, ct, Value(paid.Detail, "approvalDate") + Value(paid.Detail, "approvalTime"));
        return reply?["status"]?.ToString() == "posted" && Value(reply, "dealType") == DealType;
    }

    public bool Owns(JsonObject info) => Paired && (string?)info["provider"] == provider && (string?)info["merchant"] == part.Merchant &&
        (string?)info["center"] == center && (string?)info["kiosk"] == kiosk && !string.IsNullOrEmpty((string?)info["transactionId"]);

    public async Task<bool> CanCancelAsync(JsonObject info, CancellationToken ct)
    {
        if (!Owns(info)) return false;
        // An offline scanner or unavailable registration API should not prevent a reversal.
        var j = await Send("health", "", 0, 0, 0, "", "", ct);
        return j?["cancel"]?.GetValueKind() == JsonValueKind.True && j["status"]?.ToString() is "ready" or "cancelOnly";
    }

    public async Task<CancelResult> CancelAsync(JsonObject record, CancellationToken ct)
    {
        if (record["voucher"] is not JsonObject info || !Owns(info))
            throw new KioskException("원승인 가맹점과 상품권 연결을 확인해 주세요.");
        var j = await Send("cancel", (string)record["receiptNo"]!, (int)record["amount"]!, (int)info["vat"]!,
            (int)info["exempt"]!, (string)info["transactionId"]!, (string)record["approvalNo"]!, ct,
            Value(info, "approvalDate") + Value(info, "approvalTime"));
        return j?["status"]?.ToString() switch
        {
            "cancelled" => new(true, null),
            "declined" => new(false, "상품권 승인 취소가 거절되었습니다."),
            _ => new(false, "취소 결과 미확인. 가맹점에서 상태를 확인해 주세요.", true)
        };
    }
}
