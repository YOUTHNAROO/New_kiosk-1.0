using System.Text.Json;
using System.Text.Json.Nodes;

namespace MapoKiosk;

/// <summary>
/// 콤마 방명록: 먼저 이 PC에 저장(guestbook.json)하고 관리 서버로 보냄 (CONTRACT.md 3장).
/// 서버가 꺼져 있어도 남아 있다가 다음 연결 때 다시 보내고,
/// 개인정보를 키오스크 PC에 오래 두지 않도록 서버로 보낸 건은 7일 뒤 지움.
/// </summary>
public sealed class GuestbookStore
{
    readonly object gate = new();
    static string FilePath => Path.Combine(KioskSettings.DataDir, "guestbook.json");
    List<JsonObject> items;

    public GuestbookStore()
    {
        try { items = File.Exists(FilePath) ? JsonSerializer.Deserialize<List<JsonObject>>(File.ReadAllText(FilePath)) ?? [] : []; }
        catch (Exception ex) { Log.Error("guestbook.json을 읽지 못했어요", ex); items = []; }
        Prune();
    }

    public int Pending { get { lock (gate) return items.Count(i => (bool?)i["synced"] != true); } }
    public object Counts() { lock (gate) return new { total = items.Count, unsent = items.Count(i => (bool?)i["synced"] != true) }; }

    public void Add(JsonObject e, string kioskId)
    {
        lock (gate)
        {
            e["kioskId"] = kioskId;
            e["localId"] ??= "CM-" + DateTime.Now.ToString("yyMMdd-HHmmss-fff");
            e["createdAt"] ??= DateTimeOffset.Now.ToString("o");
            e["synced"] = false;
            items.Add(e);
            try { Save(); } catch { items.Remove(e); throw; }
        }
        Log.Info($"[콤마 방명록] {(string?)e["localId"]} 저장");
    }

    public async Task SyncAsync(Func<HttpMethod, string, object?, Task<HttpResponseMessage>> send)
    {
        List<JsonObject> pending;
        lock (gate) pending = items.Where(i => (bool?)i["synced"] != true).Select(i => (JsonObject)i.DeepClone()).ToList();
        foreach (var e in pending)
        {
            var body = (JsonObject)e.DeepClone();
            body.Remove("synced"); body.Remove("syncedAt");
            using var res = await send(HttpMethod.Post, "/api/kiosk/guestbook", body);
            if (!res.IsSuccessStatusCode) { Log.Warn($"방명록 전송 실패 HTTP {(int)res.StatusCode}"); break; }
            lock (gate)
            {
                var it = items.FirstOrDefault(i => (string?)i["localId"] == (string?)e["localId"]);
                if (it != null) { it["synced"] = true; it["syncedAt"] = DateTimeOffset.Now.ToString("o"); }
                Save();
            }
        }
        Prune();
    }

    void Prune()
    {
        lock (gate)
        {
            var before = items.Count;
            items.RemoveAll(i => (bool?)i["synced"] == true
                && DateTimeOffset.TryParse((string?)i["syncedAt"], out var t) && t < DateTimeOffset.Now.AddDays(-7));
            if (items.Count != before) Save();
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
        catch (Exception ex) { Log.Error("guestbook.json 저장 실패", ex); throw new KioskException("저장하지 못했어요. 1층 안내데스크에 문의해 주세요."); }
    }
}
