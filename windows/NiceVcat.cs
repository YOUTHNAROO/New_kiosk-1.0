using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace MapoKiosk;

// VCAT owns the serial port and the signature pad. Only its local HTTP interface is used.
// Never log request or response bytes. Do not retry ambiguous financial transactions.
public sealed record NiceSale(string Terminal, int Vat, int Exempt)
{
    public static NiceSale Prepare(JsonObject settings, JsonArray items, JsonArray quotes, int amount, string taxMode)
    {
        static string Value(JsonNode? v) => v is JsonValue ? v.ToString().Trim() : "";
        string tid = Value(settings["Terminal_ID1"]);
        if (Value(settings["Van_Gubun"]) != "04" || !ValidTerminal(tid))
            throw new KioskException("통합플랫폼의 NICE VAN과 일반 단말기 번호를 확인해 주세요.");
        if (items.Count == 0 || items.Count != quotes.Count) throw new KioskException("결제 품목을 확인해 주세요.");
        int vat = 0, exempt = 0;
        for (int i = 0; i < items.Count; i++)
        {
            var q = quotes[i]?["quote"];
            int price = (int)quotes[i]!["amount"]!;
            string deduction = Value(q?["Deduct_Amount"]);
            if (deduction != "" && (!int.TryParse(deduction, out var amt) || amt != 0))
                throw new KioskException("문화비 분리 결제는 안내데스크에서 처리해 주세요.");
            var taxable = Value(items[i]?["raw"]?["Vat_Yn"]);
            if (taxable is not ("Y" or "N")) throw new KioskException("강좌의 과세 구분을 확인해 주세요.");
            if (taxable == "N") exempt = checked(exempt + price);
            var raw = Value(q?["Vat_Amount"] ?? q?["vat_amount"]);
            if (!int.TryParse(raw, NumberStyles.None, CultureInfo.InvariantCulture, out int lineVat))
            {
                if (raw != "" || taxMode != "item")
                    throw new KioskException("부가세 금액을 확인하지 못했어요. 안내데스크에 문의해 주세요.");
                lineVat = taxable == "Y" ? (int)Math.Round(price / 11m, MidpointRounding.AwayFromZero) : 0;
            }
            if (lineVat > price || (taxable == "N" && lineVat != 0)) throw new KioskException("강좌별 부가세를 확인해 주세요.");
            vat = checked(vat + lineVat);
        }
        var sale = new NiceSale(tid, vat, exempt);
        sale.Validate(amount, 0);
        return sale;
    }

    static bool ValidTerminal(string tid) => Regex.IsMatch(tid, @"\A[A-Za-z0-9]{10}\z");
    void Validate(int amount, int months)
    {
        if (!ValidTerminal(Terminal) || amount <= 0 || Vat < 0 || Exempt < 0 || Exempt > amount || Vat > amount - Exempt ||
            (months != 0 && (amount < 50000 || months is < 2 or > 12)))
            throw new KioskException("카드 거래 정보를 확인해 주세요.");
    }

    public string Packet(int amount, int months, string? original = null, string? originalDate = null)
    {
        Validate(amount, months);
        if (original != null && (!Regex.IsMatch(original, @"\A[A-Za-z0-9]{1,12}\z") ||
            !DateTime.TryParseExact(originalDate, "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _)))
            throw new KioskException("원승인 번호와 일자를 확인해 주세요.");
        var fields = new string?[19];
        fields[0] = original == null ? "0200" : "0420";
        fields[1] = "10";
        fields[2] = "C";
        fields[3] = amount.ToString(CultureInfo.InvariantCulture);
        fields[4] = Vat.ToString(CultureInfo.InvariantCulture);
        fields[5] = "0";
        fields[6] = months.ToString("00", CultureInfo.InvariantCulture);
        fields[7] = original;
        fields[8] = original == null ? null : originalDate![2..];
        fields[9] = Terminal;
        fields[13] = Exempt == 0 ? "" : Exempt.ToString(CultureInfo.InvariantCulture);
        string command = "NICEVCAT\a" + string.Join('\u001c', fields) + "\a";
        string frame = FormattableString.Invariant($"{command.Length + 12:0000}VCAT    {command.Length:0000}{command}");
        return Uri.EscapeDataString(frame);
    }

    public PaymentResult ReadReply(string text, int amount, int months, bool cancel)
    {
        static bool Matches(string raw, int value) => int.TryParse(raw.Trim(), NumberStyles.None, CultureInfo.InvariantCulture, out int n) && n == value;
        string[] parts = text.TrimEnd('\r','\n','\a').Split('\u001c');
        string code = cancel ? "0430" : "0210";
        if (parts.Length < 18 || !Regex.IsMatch(parts[0], @"\A(?:[0-9]{4}VCAT    [0-9]{4})?(?:NICEVCAT\a)?"+code+@"\z") || parts[1] != "10" ||
            !Regex.IsMatch(parts[2], @"\A[0-9]{4}\z")) return Unclear();
        if (parts[2] != "0000") return new(false, null, $"NICE 거래가 거절됐어요. 응답 코드 {parts[2]}");
        if (!Matches(parts[3], amount) || !Matches(parts[4], Vat) || !Matches(parts[5], 0) ||
            !Matches(parts[6], months) || parts[14].Trim() != Terminal ||
            !Regex.IsMatch(parts[7].Trim(), @"\A[A-Za-z0-9]{1,12}\z") ||
            !DateTime.TryParseExact(parts[8].Trim(), "yyMMddHHmmss", CultureInfo.InvariantCulture, DateTimeStyles.None, out var approved))
            return Unclear();
        return new(true, parts[7].Trim(), null, new JsonObject
        {
            ["terminalId"] = Terminal, ["responseCode"] = "0000", ["approvalDate"] = approved.ToString("yyyyMMdd", CultureInfo.InvariantCulture),
            ["approvalTime"] = approved.ToString("HHmmss", CultureInfo.InvariantCulture),
            ["purchaseCode"] = parts[11].Trim(), ["acquirer"] = parts[12].Trim(), ["cardName"] = parts[10].Trim(),
            ["cardNo"] = parts[17].Contains('*') ? Receipt.MaskCard(parts[17].Trim()) : ""
        });
    }

    public static PaymentResult Unclear() => new(false, null, "거래 결과를 확인하지 못했어요. 재결제하지 말고 직원에게 문의해 주세요.", Uncertain: true);
}

public sealed class NiceVcat : IPaymentTerminal
{
    static readonly HttpClient Client = new(new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false, UseCookies = false })
        { Timeout = TimeSpan.FromSeconds(130), MaxResponseContentBufferSize = 32768 };
    static readonly SemaphoreSlim Gate = new(1, 1);
    const int Port = 9188;
    public string? LastError { get; private set; } = "연결 확인 전";

    public async Task<TestResult> TestAsync(CancellationToken ct)
    {
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(2500);
            using var client = new TcpClient();
            await client.ConnectAsync(IPAddress.Loopback, Port, timeout.Token);
            LastError = null;
            return new(true, "이 PC의 VCAT 포트가 열려 있어요. 리더·서명패드와 실승인은 별도 확인해 주세요.");
        }
        catch { LastError = "NICE VCAT의 HTTP 사용 설정과 포트 9188을 확인해 주세요."; return new(false, LastError); }
    }

    async Task<PaymentResult> Send(NiceSale sale, int amount, int months, CancellationToken ct, string? original = null, string? date = null)
    {
        var frame = sale.Packet(amount, months, original, date);
        if (!await Gate.WaitAsync(0, ct)) throw new KioskException("카드 거래가 진행 중이에요.");
        try
        {
            using var content = new StringContent(frame, Encoding.ASCII, "application/x-www-form-urlencoded");
            using var reply = await Client.PostAsync("http://127.0.0.1:9188/", content, ct);
            if (!reply.IsSuccessStatusCode) throw new HttpRequestException();
            var bytes = await reply.Content.ReadAsByteArrayAsync(ct);
            Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
            string text;
            try { text = new UTF8Encoding(false, true).GetString(bytes); }
            catch (DecoderFallbackException) { text = Encoding.GetEncoding(949).GetString(bytes); }
            var result = sale.ReadReply(text, amount, months, original != null);
            LastError = result.Uncertain ? result.Message : null;
            return result;
        }
        catch (Exception) { LastError = "NICE 거래 결과 미확인"; return NiceSale.Unclear(); }
        finally { Gate.Release(); }
    }

    public Task<PaymentResult> ApproveAsync(int amount, string item, CancellationToken ct, int installment = 0, NiceSale? sale = null) =>
        Send(sale ?? throw new KioskException("단말기와 과세 정보를 확인해 주세요."), amount, installment, ct);

    public async Task<CancelResult> CancelAsync(string approvalNo, int amount, string approvedAt, CancellationToken ct, JsonObject? record = null)
    {
        if (record?["nice"] is not JsonObject n) throw new KioskException("원승인 단말기에서 취소해 주세요.");
        var sale = new NiceSale((string?)n["terminal"] ?? "", (int?)n["vat"] ?? -1, (int?)n["exempt"] ?? -1);
        var r = await Send(sale, amount, (int?)record["installment"] ?? 0, ct, approvalNo, (string?)n["date"]);
        return new(r.Approved, r.Uncertain ? "취소 결과를 확인하지 못했습니다. 다시 요청하기 전에 단말기에서 거래를 확인하세요." : r.Message, r.Uncertain);
    }
}
