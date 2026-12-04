using System.Collections.Concurrent;
using System.Threading.Channels;
using Microsoft.AspNetCore.Http.Features;

namespace MapoKiosk.Server;

/// <summary>SSE(서버 보냄 이벤트) 허브. 관리 웹(쿠키)과 직원 알림 앱(기기 키)이 연결.</summary>
public sealed class EventHub(ILogger<EventHub> log)
{
    static readonly TimeSpan PingEvery = TimeSpan.FromSeconds(20);

    sealed record Client(Channel<string> Channel, bool Admin);

    readonly ConcurrentDictionary<long, Client> clients = new();
    long seq;

    public int Count => clients.Count;

    /// <summary>adminOnly: 관리 웹 연결에만 보냄 (kioskStatus, refund)</summary>
    public void Publish(string type, object data, bool adminOnly = false)
    {
        var frame = $"event: {type}\ndata: {JsonSerializer.Serialize(data, data.GetType(), Json.Api)}\n\n";
        foreach (var c in clients.Values)
            if (!adminOnly || c.Admin) c.Channel.Writer.TryWrite(frame);
    }

    public async Task Serve(HttpContext ctx, bool admin, CancellationToken stopping)
    {
        var id = Interlocked.Increment(ref seq);
        var channel = Channel.CreateBounded<string>(new BoundedChannelOptions(500)
        {
            FullMode = BoundedChannelFullMode.DropOldest,
            SingleReader = true,
        });
        clients[id] = new Client(channel, admin);
        var who = admin ? "관리 웹" : "직원 알림";
        log.LogInformation("실시간 연결 시작: {Who} {Ip} (모두 {Count}개)", who, ctx.Connection.RemoteIpAddress, clients.Count);

        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ctx.RequestAborted, stopping);
        var ct = cts.Token;
        var res = ctx.Response;
        try
        {
            res.StatusCode = StatusCodes.Status200OK;
            res.ContentType = "text/event-stream; charset=utf-8";
            res.Headers.CacheControl = "no-cache, no-store";
            res.Headers["X-Accel-Buffering"] = "no";
            ctx.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();

            await res.WriteAsync("retry: 3000\n\n: connected\n\n", ct);
            await res.Body.FlushAsync(ct);

            var reader = channel.Reader;
            var nextPing = DateTime.UtcNow + PingEvery;
            while (!ct.IsCancellationRequested)
            {
                var wait = nextPing - DateTime.UtcNow;
                if (wait <= TimeSpan.Zero)
                {
                    await res.WriteAsync(": ping\n\n", ct);
                    await res.Body.FlushAsync(ct);
                    nextPing = DateTime.UtcNow + PingEvery;
                    continue;
                }
                using (var waitCts = CancellationTokenSource.CreateLinkedTokenSource(ct))
                {
                    waitCts.CancelAfter(wait);
                    try { await reader.WaitToReadAsync(waitCts.Token); }
                    catch (OperationCanceledException) when (!ct.IsCancellationRequested) { continue; }
                }
                while (reader.TryRead(out var frame))
                {
                    await res.WriteAsync(frame, ct);
                    await res.Body.FlushAsync(ct); // 이벤트마다 바로 보냄
                }
            }
        }
        catch (OperationCanceledException) { /* 연결 끊김 또는 서버 종료 */ }
        catch (IOException) { /* 연결 끊김 */ }
        finally
        {
            clients.TryRemove(id, out _);
            channel.Writer.TryComplete();
            log.LogInformation("실시간 연결 끝: {Who} {Ip} (남은 연결 {Count}개)", who, ctx.Connection.RemoteIpAddress, clients.Count);
        }
    }
}

/// <summary>heartbeat가 끊겨 오프라인이 된 키오스크를 관리 웹에 알림</summary>
public sealed class KioskMonitor(Stores stores, EventHub hub, ILogger<KioskMonitor> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var last = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                var now = Clock.Now();
                var changed = stores.Kiosks.Read(d =>
                {
                    var list = new List<KioskSummary>();
                    foreach (var k in d.Items)
                    {
                        var online = KioskLogic.IsOnline(k, now);
                        if (last.TryGetValue(k.KioskId, out var was) && was != online) list.Add(KioskLogic.Summary(k, now));
                        last[k.KioskId] = online;
                    }
                    return list;
                });
                foreach (var s in changed)
                {
                    hub.Publish("kioskStatus", s, adminOnly: true);
                    if (!s.Online) log.LogWarning("키오스크 연결이 끊겼어요: {Name} ({Id})", s.Name, s.KioskId);
                }
            }
        }
        catch (OperationCanceledException) { /* 서버 종료 */ }
    }
}
