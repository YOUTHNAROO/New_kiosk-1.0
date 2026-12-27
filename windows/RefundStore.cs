using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace MapoKiosk;

/// <summary>
/// 키오스크에서 접수한 환불 신청을 먼저 이 PC에 저장하고(refunds.json), 관리 서버로 보냄.
/// 서버가 꺼져 있어도 신청은 남고, 다음 연결 때 다시 보냄. 처리 상태는 서버에서 받아 옴.
/// </summary>
public sealed class RefundStore
{
    readonly object gate = new();
    static string FilePath => Path.Combine(KioskSettings.DataDir, "refunds.json");
    List<JsonObject> items;

    public RefundStore()
    {
        try { items = File.Exists(FilePath) ? JsonSerializer.Deserialize<List<JsonObject>>(File.ReadAllText(FilePath)) ?? [] : []; }
        catch (Exception ex) { Log.Error("refunds.json을 읽지 못했어요", ex); items = []; }
    }

    public void Add(JsonObject r, string kioskId)
    {
        lock (gate)
        {
            r["kioskId"] = kioskId;
            r["status"] ??= "received";
            r["synced"] = false;
            items.Insert(0, r);
            items.RemoveAll(x => (bool?)x["synced"] == true && DateTimeOffset.TryParse((string?)x["createdAt"], out var time) && time < DateTimeOffset.Now.AddDays(-7));
            try { Save(); } catch { items.Remove(r); throw; }
        }
        Log.Info($"[환불 신청] {(string?)r["receiptNo"]} 저장");
    }

    /// <summary>엔지니어 설정 '데이터': 전체 · 서버로 아직 안 간 것</summary>
    public object Counts() { lock (gate) return new { total = items.Count, unsent = items.Count(i => (bool?)i["synced"] != true) }; }

    /// <summary>관리자 화면용 (최근 100건)</summary>
    public JsonArray List()
    {
        lock (gate) return new JsonArray(items.Take(100).Select(i => (JsonNode)i.DeepClone()).ToArray());
    }

    public async Task SyncAsync(Func<HttpMethod, string, object?, Task<HttpResponseMessage>> send, string kioskId)
    {
        List<JsonObject> pending;
        lock (gate) pending = items.Where(i => (bool?)i["synced"] != true).Select(i => (JsonObject)i.DeepClone()).ToList();
        foreach (var r in pending)
        {
            var body = (JsonObject)r.DeepClone();
            body.Remove("synced"); body.Remove("status"); body.Remove("memo"); body.Remove("serverId");
            using var res = await send(HttpMethod.Post, "/api/kiosk/refunds", body);
            if (!res.IsSuccessStatusCode) { Log.Warn($"환불 신청 전송 실패 HTTP {(int)res.StatusCode}"); break; }
            var j = await res.Content.ReadFromJsonAsync<JsonObject>();
            lock (gate)
            {
                var it = items.FirstOrDefault(i => (string?)i["localId"] == (string?)r["localId"]);
                if (it != null) { it["synced"] = true; it["serverId"] = (string?)j?["id"]; if (j?["status"] is JsonNode st) it["status"] = st.DeepClone(); }
                Save();
            }
        }

        using var list = await send(HttpMethod.Get, "/api/kiosk/refunds?kioskId=" + Uri.EscapeDataString(kioskId), null);
        if (!list.IsSuccessStatusCode) return;
        var arr = await list.Content.ReadFromJsonAsync<JsonArray>() ?? [];
        lock (gate)
        {
            foreach (var s in arr.OfType<JsonObject>())
            {
                var it = items.FirstOrDefault(i => (string?)i["localId"] == (string?)s["localId"]);
                if (it == null) continue;
                foreach (var k in new[] { "status", "memo", "updatedAt" }) if (s[k] is JsonNode v) it[k] = v.DeepClone();
            }
            Save();
        }
    }

    void Save()
    {
        try
        {
            Directory.CreateDirectory(KioskSettings.DataDir);
            var tmp = FilePath + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(items, new JsonSerializerOptions { WriteIndented = true }));
            File.Move(tmp, FilePath, overwrite: true);
        }
        catch (Exception ex) { Log.Error("refunds.json 저장 실패", ex); throw new KioskException("저장하지 못했어요. 1층 안내데스크에 문의해 주세요."); }
    }
}
