using System.Text.Json.Nodes;

namespace MapoKiosk.Server;

/* --------------------------------------------------------------------------
   결제 현황 — 키오스크에서 승인·취소된 카드·상품권 결제 기록 (키오스크 payments.json 의 사본)
   키오스크 → POST /api/kiosk/payments (기기 키, 같은 kioskId+localId 면 고쳐 씀)
   관리 웹  → GET  /api/payments?from=yyyy-MM-dd&to=yyyy-MM-dd&kioskId=
   카드 취소는 결제기가 있는 키오스크(관리자 화면 > 결제 내역)에서 함. 회원 이름은 가려서 저장.
   -------------------------------------------------------------------------- */
public sealed class PaymentsData
{
    public List<PaymentRow> Items { get; set; } = [];
}

public sealed class PaymentRow
{
    public string KioskId { get; set; } = "";
    public string? KioskName { get; set; }
    public string LocalId { get; set; } = "";
    public string? ApprovalNo { get; set; }
    public long Amount { get; set; }
    public string? Item { get; set; }
    public string? Method { get; set; }
    public string? CardName { get; set; }
    public int Installment { get; set; }
    public DateTimeOffset? ApprovedAt { get; set; }
    public string Status { get; set; } = "approved";
    public DateTimeOffset? CancelledAt { get; set; }
    public bool Demo { get; set; }
    public string? MemberId { get; set; }
    public string? MemberName { get; set; }
    public string? ReceiptNo { get; set; }
    /// <summary>통합플랫폼(짐어스) 결제 — 취소하면 짐어스 관리 프로그램에서도 등록을 취소해야 함</summary>
    public bool Platform { get; set; }
    public bool CancelPending { get; set; }
    public bool? PlatformSaved { get; set; }
    /// <summary>결제 취소를 회원 시스템에 알린 결과: done · failed · off · manual(통합플랫폼은 직접 취소)</summary>
    public string? MemberSync { get; set; }
    public string? MemberSyncMessage { get; set; }
    public DateTimeOffset ReceivedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }

    public PaymentRow Copy() => (PaymentRow)MemberwiseClone();
}

public static class PaymentsApi
{
    static string? MaskName(string? n)
    {
        n = n?.Trim();
        if (string.IsNullOrEmpty(n)) return null;
        if (n.Contains('*')) return n;
        return n.Length switch { 1 => n, 2 => n[0] + "*", _ => n[0] + new string('*', n.Length - 2) + n[^1] };
    }
    static DateTimeOffset? Time(JsonNode? n) => DateTimeOffset.TryParse(J.Str(n), System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeLocal, out var t) ? t : null;

    /// <summary>키오스크 → 서버 (기기 키)</summary>
    public static void MapKiosk(RouteGroupBuilder g)
    {
        g.MapPost("/payments", async (HttpContext ctx, Stores s, EventHub hub) =>
        {
            var b = await Http.ReadObject(ctx.Request);
            if (b is null) return Http.Error(400, "요청 본문이 올바른 JSON이 아니에요.");
            if (b["demo"] is JsonValue flag && flag.TryGetValue<bool>(out var old) && old) return Http.Error(400, "실거래만 받을 수 있어요.");
            var kioskId = J.Clean(J.Str(b["kioskId"]), 64);
            var localId = J.Clean(J.Str(b["localId"]), 100);
            if (kioskId is null || localId is null) return Http.Error(400, "kioskId와 localId가 필요해요.");
            var kioskName = s.Kiosks.Read(d => KioskLogic.Find(d, kioskId)?.Name);
            var now = Clock.Now();
            var status = J.Str(b["status"]) == "cancelled" ? "cancelled" : "approved";
            var row = s.Payments.Update(d =>
            {
                var r = d.Items.Find(x => x.LocalId == localId && string.Equals(x.KioskId, kioskId, StringComparison.OrdinalIgnoreCase));
                if (r is null) { r = new PaymentRow { KioskId = kioskId, LocalId = localId, ReceivedAt = now }; d.Items.Add(r); }
                r.KioskName = kioskName;
                r.ApprovalNo = J.Clean(J.Str(b["approvalNo"]), 40);
                r.Amount = J.Long(b["amount"]) ?? 0;
                r.Item = J.Clean(J.Str(b["item"]), 200);
                r.Method = J.Clean(J.Str(b["method"]), 50);
                r.CardName = J.Clean(J.Str(b["cardName"]), 50);
                r.Installment = (int)(J.Long(b["installment"]) ?? 0);
                r.ApprovedAt = Time(b["approvedAt"]);
                r.Status = status;
                r.CancelledAt = Time(b["cancelledAt"]);
                r.MemberId = J.Clean(J.Str(b["memberId"]), 64);
                r.MemberName = MaskName(J.Clean(J.Str(b["memberName"]), 50));
                r.ReceiptNo = J.Clean(J.Str(b["receiptNo"]), 64);
                r.Platform = b["platform"] is JsonValue pv && pv.TryGetValue<bool>(out var pf) && pf;
                r.CancelPending = status == "approved" && b["cancelPending"] is JsonValue cv && cv.TryGetValue<bool>(out var cp) && cp;
                r.PlatformSaved = b["platformSaved"] is JsonValue sv && sv.TryGetValue<bool>(out var ps) ? ps : null;
                r.MemberSync = J.Clean(J.Str(b["memberSync"]), 20);
                r.MemberSyncMessage = J.Clean(J.Str(b["memberSyncMessage"]), 300);
                r.UpdatedAt = now;
                // 1년이 지난 기록은 지움 (키오스크도 1년만 보관)
                d.Items.RemoveAll(x => (x.ApprovedAt ?? x.ReceivedAt) < now.AddYears(-1));
                return r.Copy();
            });
            hub.Publish("payment", row, adminOnly: true);
            return Results.Json(new { ok = true });
        });
    }

    /// <summary>관리 웹 (쿠키)</summary>
    public static void MapAdmin(RouteGroupBuilder g)
    {
        g.MapGet("/payments", (HttpContext ctx, Stores s) =>
        {
            var q = ctx.Request.Query;
            DateTimeOffset? from = DateTime.TryParse(q["from"], out var f) ? new DateTimeOffset(f.Date) : null;
            DateTimeOffset? to = DateTime.TryParse(q["to"], out var t) ? new DateTimeOffset(t.Date.AddDays(1)) : null;
            var kioskId = q["kioskId"].ToString();
            return Results.Json(s.Payments.Read(d => d.Items.Where(x => !x.Demo)
                .Where(x => (from is null || (x.ApprovedAt ?? x.ReceivedAt) >= from) && (to is null || (x.ApprovedAt ?? x.ReceivedAt) < to))
                .Where(x => kioskId.Length == 0 || string.Equals(x.KioskId, kioskId, StringComparison.OrdinalIgnoreCase))
                .OrderByDescending(x => x.ApprovedAt ?? x.ReceivedAt)
                .Take(1000)
                .Select(x => x.Copy())
                .ToList()));
        });
    }
}
