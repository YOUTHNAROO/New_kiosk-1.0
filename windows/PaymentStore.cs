using System.Text.Json;
using System.Text.Json.Nodes;

namespace MapoKiosk;

/// <summary>
/// 이 키오스크에서 승인된 카드·상품권 결제 기록 (payments.json) — 관리자 화면 '결제 내역'과 결제 취소에 씀.
/// 1년이 지난 기록은 지움.
/// </summary>
public sealed class PaymentStore
{
    readonly object gate = new();
    static string FilePath => Path.Combine(KioskSettings.DataDir, "payments.json");
    List<JsonObject> items;

    public PaymentStore()
    {
        try { items = File.Exists(FilePath) ? JsonSerializer.Deserialize<List<JsonObject>>(File.ReadAllText(FilePath)) ?? [] : []; }
        catch (Exception ex) { Log.Error("payments.json을 읽지 못했어요", ex); items = []; }
        lock (gate)
        {
            var n = items.RemoveAll(i => DateTimeOffset.TryParse((string?)i["approvedAt"], out var t) && t < DateTimeOffset.Now.AddYears(-1));
            if (n > 0) Save();
        }
    }

    public JsonObject Add(string approvalNo, int amount, string item, string method, JsonObject? member = null, JsonObject? program = null, JsonObject? metadata = null)
    {
        var p = new JsonObject
        {
            ["id"] = "PAY-" + Guid.NewGuid().ToString("N"),
            ["approvalNo"] = approvalNo, ["amount"] = amount, ["item"] = item, ["method"] = method,
            ["approvedAt"] = DateTimeOffset.Now.ToString("o"), ["status"] = "approved",
            ["memberId"] = (string?)member?["id"], ["memberName"] = (string?)member?["name"],
            ["programId"] = (string?)program?["id"], ["programName"] = (string?)program?["name"], ["term"] = (string?)program?["term"],
        };
        if (metadata != null)
            foreach (var (key, value) in metadata) p[key] = value?.DeepClone();
        lock (gate)
        {
            items.Insert(0, p);
            if (!Save()) throw new KioskException("결제 내역을 저장하지 못했습니다. 직원 확인이 필요합니다.");
        }
        return p;
    }

    // 이전 설치에서 남은 모의 거래는 조회·취소·전송 대상에서 제외한다.
    static bool Live(JsonObject row) => (bool?)row["demo"] != true;
    public object Counts() { lock (gate) return new { total = items.Count, approved = items.Count(i => (string?)i["status"] == "approved") }; }
    public JsonArray List()
    {
        lock (gate) return new JsonArray(items.Where(Live).Take(100).Select(i =>
        {
            var copy = i.DeepClone().AsObject();
            if (i["voucher"] is JsonObject && (string?)i["status"] == "approved" &&
                (bool?)i["platformSaved"] == false && (bool?)i["cancelPending"] != true && VoucherProof.FromRecord(i).Valid)
                copy["canVerifyVoucher"] = true;
            if ((string?)i["voucher"]?["source"] == NativeZeroPay.Source) copy["scanOnRefund"] = true;
            HideRegistration(copy);
            copy.Remove("nice"); copy.Remove("voucher");
            if (copy["receipt"]?["card"] is JsonObject card) card.Remove("terminalId");
            if (copy["receipt"]?["cards"] is JsonArray cards)
                foreach (var slip in cards.OfType<JsonObject>()) slip.Remove("terminalId");
            return (JsonNode)copy;
        }).ToArray());
    }

    public JsonObject? Get(string id) { lock (gate) return (JsonObject?)items.FirstOrDefault(i => Live(i) && (string?)i["id"] == id)?.DeepClone(); }

    /// <summary>필드 더하기 (할부·카드사·통합플랫폼 여부 등)</summary>
    public void Set(string id, JsonObject fields)
    {
        lock (gate) { var it = items.FirstOrDefault(i => (string?)i["id"] == id); if (it == null) return; foreach (var (k, v) in fields) it[k] = v?.DeepClone(); it["synced"] = false; Save(); }
    }
    public void SetByApproval(string approvalNo, JsonObject fields)
    {
        string? id; lock (gate) id = (string?)items.FirstOrDefault(i => (string?)i["approvalNo"] == approvalNo)?["id"];
        if (id != null) Set(id, fields);
    }

    /// <summary>관리 서버(관리 웹 '결제 현황')로 보내기 — 바뀐 것만, 영수증 내용은 빼고</summary>
    public async Task SyncAsync(Func<HttpMethod, string, object?, Task<HttpResponseMessage>> send, string kioskId, string? receipt = null)
    {
        await sendLock.WaitAsync();
        try { await SendPending(send, kioskId, receipt); }
        finally { sendLock.Release(); }
    }
    readonly SemaphoreSlim sendLock = new(1, 1);
    async Task SendPending(Func<HttpMethod, string, object?, Task<HttpResponseMessage>> send, string kioskId, string? receipt)
    {
        List<JsonObject> pending;
        lock (gate) pending = items.Where(Live).Where(i => (bool?)i["synced"] != true && (receipt == null || (string?)i["receiptNo"] == receipt)).Select(i => (JsonObject)i.DeepClone()).ToList();
        foreach (var r in pending)
        {
            var body = (JsonObject)r.DeepClone();
            HideRegistration(body);
            body.Remove("synced"); body.Remove("receipt"); body.Remove("nice"); body.Remove("voucher");
            body["kioskId"] = kioskId; body["localId"] = (string?)r["id"];
            using var res = await send(HttpMethod.Post, "/api/kiosk/payments", body);
            if (!res.IsSuccessStatusCode) { Log.Warn($"결제 기록 전송 실패 HTTP {(int)res.StatusCode}"); break; }
            lock (gate) { var it = items.FirstOrDefault(i => (string?)i["id"] == (string?)r["id"]); if (it != null && JsonNode.DeepEquals(Strip(it), Strip(r))) { it["synced"] = true; Save(); } }
        }
    }
    static JsonObject Strip(JsonObject o) { var c = (JsonObject)o.DeepClone(); c.Remove("synced"); return c; }
    /// <summary>결제 취소를 회원관리 시스템에 알린 결과: done · failed · off</summary>
    public void SetMemberSync(string id, string status, string? message)
    {
        lock (gate) { var it = items.FirstOrDefault(i => (string?)i["id"] == id); if (it == null) return; it["memberSync"] = status; it["memberSyncMessage"] = message; it["memberSyncAt"] = DateTimeOffset.Now.ToString("o"); it["synced"] = false; Save(); }
    }

    public bool ConfirmVoucher(string id, JsonObject snapshot)
    {
        lock (gate)
        {
            var p = items.FirstOrDefault(i => Live(i) && (string?)i["id"] == id);
            if (p == null || (string?)p["status"] != "approved" || (bool?)p["cancelPending"] == true ||
                (bool?)p["platformSaved"] != false || p["voucher"] is not JsonObject ||
                VoucherProof.FromRecord(p) != VoucherProof.FromRecord(snapshot) ||
                !JsonNode.DeepEquals(p["voucher"], snapshot["voucher"])) return false;
            p["platformSaved"] = true;
            p["synced"] = false;
            if (Save()) return true;
            p["platformSaved"] = false;
            return false;
        }
    }

    public bool BeginCancellation(string id)
    {
        lock (gate)
        {
            var item = items.FirstOrDefault(i => Live(i) && (string?)i["id"] == id);
            if (item == null || (string?)item["status"] != "approved" || (bool?)item["cancelPending"] == true) return false;
            item["cancelPending"] = true;
            item["synced"] = false;
            if (Save()) return true;
            item["cancelPending"] = false;
            return false;
        }
    }

    static void HideRegistration(JsonObject row)
    {
        foreach (var field in new[] { "registrationGroup", "registrationTotal", "originalKiosk", "platformOrigin", "cancelDestination", "centerId" })
            row.Remove(field);
    }

    IEnumerable<JsonObject> GroupRows(string id)
    {
        var record = items.FirstOrDefault(i => Live(i) && (string?)i["id"] == id);
        if (record == null) return [];
        var group = (string?)record["registrationGroup"];
        return string.IsNullOrEmpty(group) ? [record] : items.Where(i => Live(i) && (string?)i["registrationGroup"] == group);
    }

    internal List<JsonObject> Registration(string id)
    {
        lock (gate) return GroupRows(id).Select(x => x.DeepClone().AsObject()).ToList();
    }

    internal bool SetRegistrationSync(string id, string state, string message, string? destination = null)
    {
        lock (gate)
        {
            var rows = GroupRows(id).Where(x => (string?)x["status"] == "cancelled").ToList();
            if (rows.Count == 0) return false;
            foreach (var row in rows)
            {
                if (destination != null) row["cancelDestination"] = destination;
                row["memberSync"] = state;
                row["memberSyncMessage"] = message;
                row["memberSyncAt"] = DateTimeOffset.Now.ToString("o");
                row["synced"] = false;
            }
            if (Save()) return true;
            foreach (var row in rows)
            {
                row["memberSync"] = "unconfirmed";
                row["memberSyncMessage"] = "저장 실패. 짐어스에서 확인하세요.";
            }
            return false;
        }
    }

    public void MarkCancelled(string id, JsonObject? nativeReceipt = null)
    {
        lock (gate)
        {
            var it = items.FirstOrDefault(i => (string?)i["id"] == id);
            if (it == null) return;
            if (nativeReceipt != null && it["voucher"] is JsonObject voucher &&
                (string?)voucher["source"] == NativeZeroPay.Source) voucher["refund"] = nativeReceipt.DeepClone();
            it["status"] = "cancelled";
            it["cancelPending"] = false;
            it["cancelledAt"] = DateTimeOffset.Now.ToString("o");
            if ((bool?)it["platform"] == true) it["memberSync"] = "manual";
            it["synced"] = false;
            if (!Save()) throw new KioskException("결제 취소는 완료됐지만 기록 저장에 실패했습니다. 다시 취소하지 말고 거래를 확인하세요.");
        }
    }

    bool Save()
    {
        try
        {
            Directory.CreateDirectory(KioskSettings.DataDir);
            var tmp = FilePath + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(items, new JsonSerializerOptions { WriteIndented = true }));
            File.Move(tmp, FilePath, overwrite: true);
            return true;
        }
        catch (Exception ex) { Log.Error("payments.json 저장 실패", ex); return false; }
    }
}
