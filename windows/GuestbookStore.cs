using System.Net.Http.Json;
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
    readonly List<JsonObject> items = [];
    readonly bool unreadable;

    public GuestbookStore()
    {
        try
        {
            var saved = JsonSerializer.Deserialize<List<JsonObject>>(File.ReadAllText(FilePath));
            if (saved is null || saved.Any(e => e is null ||
                string.IsNullOrWhiteSpace((string?)e["kioskId"]) || string.IsNullOrWhiteSpace((string?)e["localId"]) ||
                (bool?)e["synced"] == true && (string?)e["syncedAt"] is null))
                throw new JsonException("Invalid guestbook queue.");
            items = saved;
        }
        catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException) { return; }
        catch (Exception ex)
        {
            // Never replace an unreadable queue with the first new submission.
            unreadable = true;
            Log.Warn("guestbook.json 읽기 실패. 원본을 보존하고 콤마 접수를 중지합니다. " + ex.GetType().Name);
            return;
        }
        Prune();
    }

    public int Pending { get { lock (gate) return items.Count(i => (bool?)i["synced"] != true); } }
    public object Counts() { lock (gate) return new { total = items.Count, unsent = items.Count(i => (bool?)i["synced"] != true), unreadable }; }

    public void Add(JsonObject e, string kioskId)
    {
        lock (gate)
        {
            if (unreadable) throw new KioskException("방명록을 열지 못했어요. 1층 안내데스크에 문의해 주세요.");
            e["kioskId"] = kioskId;
            e["localId"] ??= "CM-" + Guid.NewGuid().ToString("N");
            if (items.Any(i => (string?)i["kioskId"] == kioskId && (string?)i["localId"] == (string?)e["localId"]))
                return; // The first successful durable save is authoritative, even across restarts.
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
            JsonObject? reply;
            try { reply = await res.Content.ReadFromJsonAsync<JsonObject>(); }
            catch (JsonException) { reply = null; }
            if (reply?["id"] is not JsonValue id || !id.TryGetValue<string>(out var number) || string.IsNullOrWhiteSpace(number) ||
                !JsonNode.DeepEquals(reply["localId"], e["localId"]) || !JsonNode.DeepEquals(reply["kioskId"], e["kioskId"]))
            {
                Log.Warn("방명록 응답과 접수번호 불일치. 다음 전송 때 다시 대조합니다.");
                break;
            }
            lock (gate)
            {
                var it = items.FirstOrDefault(i => (string?)i["localId"] == (string?)e["localId"] &&
                    (string?)i["kioskId"] == (string?)e["kioskId"]);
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
