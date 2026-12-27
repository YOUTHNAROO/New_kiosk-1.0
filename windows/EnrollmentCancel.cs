using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace MapoKiosk;

/// <summary>완료된 카드 취소를 등록 단위로 모아 센터가 지정한 수강 취소 연동 서버에 전달한다.</summary>
internal sealed class EnrollmentCancel(PaymentStore store, HttpClient client, Func<string, Task>? publish = null)
{
    static readonly SemaphoreSlim Gate = new(1, 1);

    internal static bool ValidUrl(string? value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps &&
        uri.UserInfo == "" && uri.Query == "" && uri.Fragment == "" && uri.AbsolutePath != "/";

    internal async Task<string> SyncAsync(string id, KioskConfig config, CancellationToken ct)
    {
        if (!await Gate.WaitAsync(0, ct)) return "수강 취소 처리 중입니다. 잠시 후 내역을 확인하세요.";
        try { return await ProcessAsync(id, config, ct); }
        finally { Gate.Release(); }
    }

    async Task<string> ProcessAsync(string id, KioskConfig config, CancellationToken ct)
    {
        var p = store.Get(id) ?? throw new KioskException("결제 내역이 없습니다.");
        if ((bool?)p["platform"] != true || (string?)p["status"] != "cancelled" || (bool?)p["cancelPending"] == true)
            throw new KioskException("결제 취소가 확정된 통합플랫폼 거래만 처리합니다.");
        const string done = "수강등록 취소가 확인됐어요.";
        if ((string?)p["memberSync"] == "done") return done;

        var group = (string?)p["registrationGroup"] ?? "";
        var receiptNo = (string?)p["receiptNo"] ?? "";
        var memberId = (string?)p["memberId"] ?? "";
        var centerId = (string?)p["centerId"] ?? "";
        var total = (int?)p["registrationTotal"] ?? 0;
        var rows = store.Registration(id);
        var pf = config.Member.Platform;
        string Mark(string state, string message) =>
            store.SetRegistrationSync(id, state, message) ? message : "수강 취소 상태 저장 실패. 재처리 전에 짐어스에서 확인하세요.";
        string manual = $"거래번호 {receiptNo}의 수강등록을 짐어스에서 확인하세요.";
        if (rows.Count != ((bool?)p["split"] == true ? 2 : 1) || !Guid.TryParseExact(group, "N", out _) ||
            string.IsNullOrWhiteSpace(receiptNo) || string.IsNullOrWhiteSpace(memberId) || string.IsNullOrWhiteSpace(centerId) ||
            total <= 0 || rows.Sum(x => (long)((int?)x["amount"] ?? 0)) != total ||
            rows.Any(x => (bool?)x["platform"] != true || (bool?)x["platformSaved"] != true ||
                (string?)x["memberId"] != memberId || (string?)x["receiptNo"] != receiptNo ||
                (string?)x["centerId"] != centerId || (string?)x["platformOrigin"] != (string?)p["platformOrigin"] ||
                (int?)x["registrationTotal"] != total || (bool?)x["split"] != (rows.Count == 2) ||
                (int?)x["amount"] is not > 0 || string.IsNullOrWhiteSpace((string?)x["approvalNo"]) ||
                x["voucher"] != null || (string?)x["paymentMethod"] is not ("card" or "local")))
            return Mark("manual", manual);
        if (rows.Any(x => (string?)x["status"] != "cancelled" || (bool?)x["cancelPending"] == true ||
                          string.IsNullOrWhiteSpace((string?)x["cancelledAt"])))
            return Mark("waiting", "분리결제의 모든 승인이 취소돼야 수강등록을 취소합니다.");

        if (config.Member.Mode != "platform" || !pf.Write || !pf.AutoCancel || !ValidUrl(pf.CancelUrl) ||
            string.IsNullOrWhiteSpace(pf.CancelKey) || centerId != pf.CenterId ||
            (string?)p["platformOrigin"] != pf.Origin || (string?)p["originalKiosk"] != config.Kiosk.Id ||
            rows.Any(x => (string?)x["originalKiosk"] != config.Kiosk.Id ||
                (x["cancelDestination"] != null && (string?)x["cancelDestination"] != pf.CancelUrl)))
            return Mark("manual", manual);

        // 같은 등록은 첫 요청과 재확인 모두 같은 키와 같은 승인 순서를 쓴다.
        var requestId = "enroll-" + group;
        var body = new
        {
            requestId, centerId, kioskId = config.Kiosk.Id, receiptNo, memberId, amount = total,
            approvals = rows.OrderBy(x => (string?)x["id"], StringComparer.Ordinal).Select(x => new
            {
                approvalNo = (string?)x["approvalNo"], amount = (int)x["amount"]!,
                approvedAt = (string?)x["approvedAt"], cancelledAt = (string?)x["cancelledAt"],
                culture = (bool?)x["nice"]?["culture"] == true
            }).ToArray()
        };
        if (!store.SetRegistrationSync(id, "pending", "수강 취소 응답 확인 중", pf.CancelUrl))
            return "취소 요청을 기록하지 못해 전송을 보류했습니다. " + manual;
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            var integrated = new Uri(pf.CancelUrl).AbsolutePath == "/api/gymus/enrollments/cancel";
            if (integrated)
            {
                if (publish == null || !Uri.TryCreate(config.Server.Url, UriKind.Absolute, out var server) ||
                    !server.Equals(new Uri(new Uri(pf.CancelUrl), "/")))
                    return Mark("manual", "관리 서버 HTTPS 주소와 수강 취소 서버 주소를 대조하세요. " + manual);
                await publish(receiptNo);
            }
            timeout.CancelAfter(TimeSpan.FromSeconds(integrated ? 42 : 12));
            using var request = new HttpRequestMessage(HttpMethod.Post, pf.CancelUrl);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", pf.CancelKey);
            request.Headers.Add("Idempotency-Key", requestId);
            request.Content = new ByteArrayContent(System.Text.Json.JsonSerializer.SerializeToUtf8Bytes(body));
            request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
            using var response = await client.SendAsync(request, timeout.Token);
            if (integrated && response.StatusCode == System.Net.HttpStatusCode.Conflict)
            {
                var failure = await response.Content.ReadFromJsonAsync<JsonObject>(cancellationToken: timeout.Token);
                var notice = (string?)failure?["status"] switch
                {
                    "checked_only" => "조회 전용 모드로 대조했습니다. 수강은 취소되지 않았습니다.",
                    "other_day" or "day_closed" => "결제일이 지났거나 마감된 거래입니다.",
                    "payment_remaining" or "manual_reconciliation" => "매출 일부만 처리됐을 수 있습니다. 수납 내역 확인이 필요합니다.",
                    "still_registered" => "수납과 수강등록 취소가 모두 확인되지 않았습니다.",
                    _ => "수강 취소 조건을 확인하지 못했습니다."
                };
                return Mark("unconfirmed", notice + " " + manual);
            }
            if (response.StatusCode == System.Net.HttpStatusCode.OK)
            {
                var r = await response.Content.ReadFromJsonAsync<JsonObject>(cancellationToken: timeout.Token);
                if ((bool?)r?["ok"] == true && (string?)r["status"] == "cancelled" &&
                    (string?)r["requestId"] == requestId && (string?)r["centerId"] == centerId &&
                    (string?)r["receiptNo"] == receiptNo && (string?)r["memberId"] == memberId &&
                    (int?)r["amount"] == total)
                    return Mark("done", done);
            }
        }
        catch (Exception ex) { Log.Warn("수강 취소 응답 확인 불가 (" + ex.GetType().Name + ")"); }
        return Mark("unconfirmed", "카드 취소 완료 · 수강 취소 미확인. " + manual);
    }
}
