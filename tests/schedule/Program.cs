using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using MapoKiosk;
using MapoKiosk.Server;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;

static void Check(bool ok, string message)
{
    if (!ok) throw new Exception(message);
}
static HttpRequest Request(string revision, string? key)
{
    var ctx = new DefaultHttpContext();
    ctx.Request.Scheme = "https";
    ctx.Request.ContentType = "application/json";
    var bytes = JsonSerializer.SerializeToUtf8Bytes(new { revision, key, action = key == null ? "disconnect" : "connect" });
    ctx.Request.Body = new MemoryStream(bytes);
    ctx.Request.ContentLength = bytes.Length;
    return ctx.Request;
}
static int? Status(IResult result) => ((IStatusCodeHttpResult)result).StatusCode;
var clock = new TestClock();
var endpoint = new Transport();
var provider = new EphemeralDataProtectionProvider();
var tmp = Directory.CreateTempSubdirectory();
try
{
    var paths = new AppPaths(tmp.FullName, tmp.FullName);
    using var source = new SpaceSchedule(paths, provider, endpoint, clock);
    var first = await source.Read(default);
    Check(first.Feed.State == "off" && endpoint.Count == 0, "no implicit requests");
    const string key = "fixture-for-isolated-handler";
    await source.Configure(Request(first.Revision, key));
    var (feed, rev) = await source.Read(default);
    Check(feed.Count == 23 && feed.Rooms.Count == 21 && feed.State == "ready", "mapping");
    Check(feed.Rooms.Keys.All(RoomPhotoManifest.Known), "unknown map keys");
    Check(feed.Rooms["v2-1F-9"].Parts == 2 && feed.Rooms["v2-2F-7"].Parts == 2, "shared spaces");
    Check(!JsonSerializer.Serialize(feed).Contains("private") && !File.ReadAllText(Path.Combine(paths.Data,"space-read.key")).Contains(key), "privacy");
    var rows = feed.Rooms["v2-3F-0"].Events;
    Check(rows.Count == 8 && rows[0].Start == "09:00" && rows[0].End == "12:00" && rows[0].Title == "농구", "approved v2 3-hour range");
    Check(string.Join(",", rows.Select(e => e.Type)) == "booked,class,pending,blocked,closed,busy,pending,booked", "lifecycle");
    Check(rows[1].Title == "정규 수업" && rows.Last().Title == "활동실 예약", "private title");
    Check(Status(await source.Configure(Request(first.Revision, null))) == 409, "competing admin");
    endpoint.Denied = true;
    Check(Status(await source.Configure(Request(rev, key))) == 400 && (await source.Read(default)).Feed.State == "ready", "bad replacement");
    clock.Advance(22);
    var failed = (await source.Read(default)).Feed;
    Check(failed.State == "key" && failed.Rooms.Values.All(r => !r.Complete && r.Events.Count == 0), "failure evicts availability");
    endpoint.Denied = false;
    endpoint.Cancelled = true;
    clock.Advance(22);
    int before = endpoint.Count;
    var requests = await Task.WhenAll(Enumerable.Range(0, 12).Select(_=>source.Read(default)));
    Check(endpoint.Count == before+1 && requests.All(i=>i.Feed.Rooms["v2-3F-0"].Events.Count==0), "single flight, cancellations");
    clock.Advance(16);
    Check((await source.Read(default)).Feed.Date == "2026-08-02" && endpoint.Count == before+2, "KST midnight");
    endpoint.Partial = true;
    clock.Advance(23);
    var partial = (await source.Read(default)).Feed;
    Check(partial.State == "partial" && !partial.Rooms["v2-1F-9"].Complete && !partial.Rooms["v2-3F-0"].Complete, "incomplete subroom or invalid interval");
    using var again = new SpaceSchedule(paths, provider, new Transport(), clock);
    var restart = await again.Read(default);
    Check(restart.Feed.State == "ready", "restart");
    await again.Configure(Request(restart.Revision, null));
    Check((await again.Read(default)).Feed.State == "off", "disconnect");
}
finally { tmp.Delete(true); }
Console.WriteLine("Open Schedule v1 and v2 approvals, 23 rooms, privacy, cache, cancellation, failures, midnight and key rotation OK");

sealed class TestClock : TimeProvider
{
    DateTimeOffset now = DateTimeOffset.Parse("2026-08-01T23:59:00+09:00");
    public override DateTimeOffset GetUtcNow() => now.ToUniversalTime();
    public void Advance(int seconds) => now = now.AddSeconds(seconds);
}

sealed class Transport : HttpMessageHandler
{
    public bool Cancelled, Denied, Partial;
    public int Count;
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct)
    {
        await Task.Yield();
        Count++;
        if (req.Method != HttpMethod.Get || req.RequestUri?.AbsolutePath != "/functions/v1/kiosk-api/v1/schedule" ||
            !req.Headers.Contains("X-API-Key")) throw new Exception("expected read only");
        if (Denied) return new(HttpStatusCode.Forbidden);
        var date = req.RequestUri.Query.Split('=').Last();
        Dictionary<string, string> all = new()
        {
            ["f3"]="체육관", ["b1"]="건강나루|피아노나루|소리나루",
            ["f1-program"]="상상나루|생각나루|창의나루|세미나실|키움나루|사랑나루|나루지기|멀티미디어",
            ["f1-comma"]=Partial?"콤마":"콤마|콤마 스튜디오", ["happy-school"]="링키|행복나루|동행나루",
            ["after-school"]="신나루|빛나루", ["f2-media"]="미디어나루|방송나루|스튜디오M|스튜디오H"
        };
        var rooms = all.SelectMany(kv => kv.Value.Split('|').Select(room => new {room, floorId=kv.Key,
            manager="private", slots=Enumerable.Range(9, room=="체육관" && Partial?12:13).Select(h=>{
                string status = Cancelled || room!="체육관" ? "available" : h switch
                {
                    13=>"pending", 14=>"blocked", 15=>"holiday", >=19=>"available", _=>"occupied"
                };
                return new { hour=$"{h:00}:00",endHour=$"{h+1:00}:00",status,available=status=="available",pendingCount=0,
                    booking=status=="occupied"?new {status=h==17?"tentative":"approved",lessonName=h<12?"농구 (private)":"private",
                        applicantName="private",note="private",checkedIn=h==16,isFixed=h==12}:null };
            }) }));
        return new(HttpStatusCode.OK) { Content = new StringContent(JsonSerializer.Serialize(new {ok=true,meta=new {date},rooms}), Encoding.UTF8,"application/json") };
    }
}
