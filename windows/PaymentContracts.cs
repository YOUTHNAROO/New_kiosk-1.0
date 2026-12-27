using System.Text.Json.Nodes;

namespace MapoKiosk;

public sealed record PaymentResult(bool Approved, string? ApprovalNo, string? Message, JsonObject? Detail = null, bool Uncertain = false);
public sealed record TestResult(bool Ok, string Message);

public sealed record CancelResult(bool Cancelled, string? Message, bool Uncertain = false);


public interface IPaymentTerminal
{
    string? LastError { get; }
    /// <summary>installment: 할부 개월 (0·1 = 일시불)</summary>
    Task<PaymentResult> ApproveAsync(int amount, string item, CancellationToken ct, int installment = 0, NiceSale? sale = null);
    Task<TestResult> TestAsync(CancellationToken ct);
    /// <summary>승인 취소 (키오스크 관리자 화면의 결제 취소)</summary>
    Task<CancelResult> CancelAsync(string approvalNo, int amount, string approvedAt, CancellationToken ct, JsonObject? record = null);
}
