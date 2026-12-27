using System.Text.Json.Nodes;

namespace MapoKiosk;

public sealed record PaymentResult(bool Approved, string? ApprovalNo, string? Message, JsonObject? Detail = null, bool Uncertain = false);
public sealed record TestResult(bool Ok, string Message);

public sealed record CancelResult(bool Cancelled, string? Message, bool Uncertain = false)
{
    internal JsonObject? NativeReceipt { get; init; }
}


public sealed record PaymentRoute(string Method, string Label, VoucherTerminal? Voucher = null, string LocalTerminal = "")
{
    public static PaymentRoute Choose(KioskConfig c, string method, int installment)
    {
        if (method == "card" && c.Card.Mode is "niceDll" or "niceVcat" or "agent") return new(method, "신용·체크카드");
        if (installment == 0 && c.Card.IsNice)
        {
            if (method == "local" && c.Card.LocalCard) return new(method, "지역화폐 카드", LocalTerminal: c.Card.LocalTerminalId);
            if (VoucherTerminal.Providers.Contains(method) && c.Card.Provider(method).Enabled && VoucherProof.ValidDeal(c.Card.Provider(method).DealType) && new VoucherTerminal(c, method) is { Paired: true } v)
                return new(method, v.Label, v);
        }
        throw new KioskException("사용 가능한 결제 수단인지 확인해 주세요. 지역화폐는 일시불만 가능합니다.");
    }
}

public interface IPaymentTerminal
{
    string? LastError { get; }
    /// <summary>installment: 할부 개월 (0·1 = 일시불)</summary>
    Task<PaymentResult> ApproveAsync(int amount, string item, CancellationToken ct, int installment = 0, NiceSale? sale = null);
    Task<TestResult> TestAsync(CancellationToken ct);
    /// <summary>승인 취소 (키오스크 관리자 화면의 결제 취소)</summary>
    Task<CancelResult> CancelAsync(string approvalNo, int amount, string approvedAt, CancellationToken ct, JsonObject? record = null);
}
