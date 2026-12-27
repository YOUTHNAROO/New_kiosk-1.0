using System.Globalization;

namespace MapoKiosk.Server;

/// <summary>키오스크 앱·직원 알림 앱이 부르는 API (X-Device-Key)</summary>
public static class KioskApi
{
    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/kiosk").AddEndpointFilter(async (c, next) =>
        {
            var keys = c.HttpContext.RequestServices.GetRequiredService<DeviceKeys>();
            if (!keys.IsValid(c.HttpContext.Request))
            {
                WarnBadKey(c.HttpContext);
                return Http.Error(401, "기기 인증 키(X-Device-Key)가 없거나 맞지 않아요.");
            }
            return await next(c);
        });

        g.MapPost("/heartbeat", Heartbeat);
        RoomPhotos.Register(g, admin: false);
        RoomGuide.Register(g, admin: false);

        g.MapGet("/ads", (HttpContext ctx, Stores s) =>
        {
            var kioskId = ctx.Request.Query["kioskId"].ToString().Trim();
            return Results.Json(s.Ads.Read(d => AdLogic.ForKiosk(d.Items, kioskId, Clock.Now())));
        });

        g.MapPost("/staff-calls", CreateStaffCall);
        g.MapPost("/refunds", CreateRefund);
        PaymentsApi.MapKiosk(g); // 결제·취소 기록 (관리 웹 '결제 현황')
        g.MapPost("/guestbook", GuestbookApi.Create);
        EngineerApi.MapKiosk(g); // 배포 버전 목록, 엔지니어 파일 목록·내려받기
        LogsApi.MapKiosk(g); // 키오스크 로그 올리기 (uploadLogs 명령)

        g.MapGet("/refunds", (HttpContext ctx, Stores s) =>
        {
            var kioskId = ctx.Request.Query["kioskId"].ToString().Trim();
            if (kioskId.Length == 0) return Http.Error(400, "kioskId가 필요해요.");
            return Results.Json(s.Refunds.Read(d => d.Items
                .Where(r => string.Equals(r.KioskId, kioskId, StringComparison.OrdinalIgnoreCase))
                .OrderByDescending(r => r.ReceivedAt)
                .Select(r => new KioskRefundStatus(r.Id, r.LocalId, r.ReceiptNo, r.Status, r.Memo, r.UpdatedAt))
                .ToList()));
        });

        g.MapGet("/releases/{id}/download", (string id, Stores s, AppPaths paths) =>
        {
            var r = s.Releases.Read(d => d.Items.Find(x => x.Id == id)?.Copy());
            if (r is null) return Http.Error(404, "릴리스를 찾을 수 없어요.");
            var file = Path.Combine(paths.Releases, r.Id + ".zip");
            if (!File.Exists(file)) return Http.Error(404, "릴리스 파일이 서버에 없어요.");
            var safeVersion = string.Concat(r.Version.Select(ch => char.IsLetterOrDigit(ch) || ch is '.' or '-' or '_' ? ch : '_'));
            return Results.File(file, "application/zip", $"mapo-{r.Kind}-{safeVersion}.zip", enableRangeProcessing: true);
        });

        // ---- 관리 웹(쿠키) 또는 직원 알림 앱(기기 키) 둘 다 쓰는 것 ----

        app.MapGet("/api/events", async (HttpContext ctx, DeviceKeys keys, AuthService auth, EventHub hub, IHostApplicationLifetime life) =>
        {
            bool admin;
            if (ctx.Request.Query["role"].ToString() == "staff")
            {
                if (!keys.IsValid(ctx.Request))
                {
                    WarnBadKey(ctx);
                    await Http.WriteError(ctx.Response, 401, "기기 인증 키(X-Device-Key)가 없거나 맞지 않아요.");
                    return;
                }
                admin = false;
            }
            else
            {
                if (ctx.User.Identity?.IsAuthenticated != true)
                {
                    await Http.WriteError(ctx.Response, 401, "로그인이 필요해요.");
                    return;
                }
                if (!auth.HasCustomPassword)
                {
                    ctx.Response.StatusCode = 403;
                    await ctx.Response.WriteAsJsonAsync(new { error = "먼저 관리 웹 비밀번호를 바꿔 주세요.", mustChangePassword = true }, Json.Api);
                    return;
                }
                admin = true;
            }
            await hub.Serve(ctx, admin, life.ApplicationStopping);
        });

        app.MapPost("/api/staff-calls/{id}/ack", async (string id, HttpContext ctx, DeviceKeys keys, AuthService auth, Stores s, EventHub hub) =>
        {
            var isAdmin = AuthApi.IsAdmin(ctx, auth);
            if (!isAdmin && !keys.IsValid(ctx.Request)) return Http.Error(401, "인증이 필요해요. 기기 인증 키 또는 관리 웹 로그인이 있어야 해요.");
            var body = await Http.ReadObject(ctx.Request);
            var by = J.Clean(J.Str(body?["by"]), 50) ?? (isAdmin ? "관리 웹" : "직원");
            var now = Clock.Now();
            var (call, first) = s.StaffCalls.Update(d =>
            {
                var c = d.Items.Find(x => x.Id == id);
                if (c is null) return ((StaffCall?)null, false);
                if (c.AckAt is not null) return (c.Copy(), false); // 이미 다른 사람이 확인함
                c.AckBy = by;
                c.AckAt = now;
                return (c.Copy(), true);
            });
            if (call is null) return Http.Error(404, "직원 호출을 찾을 수 없어요.");
            if (first) hub.Publish("staffCallAck", new StaffCallAck(call.Id, call.AckBy, call.AckAt));
            return Results.Json(call);
        });
    }

    static readonly System.Collections.Concurrent.ConcurrentDictionary<string, DateTime> badKeyWarned = new();

    /// <summary>기기 키가 틀린 요청을 IP별로 5분에 한 번만 로그에 남김</summary>
    static void WarnBadKey(HttpContext ctx)
    {
        var ip = ctx.Connection.RemoteIpAddress?.ToString() ?? "?";
        var now = DateTime.UtcNow;
        if (badKeyWarned.TryGetValue(ip, out var last) && now - last < TimeSpan.FromMinutes(5)) return;
        badKeyWarned[ip] = now;
        ctx.RequestServices.GetRequiredService<ILogger<DeviceKeys>>()
            .LogWarning("기기 인증 키가 없거나 맞지 않아요: {Ip} {Path}. 키오스크·직원 알림 앱의 DeviceKey를 확인해 주세요.", ip, ctx.Request.Path);
    }

    static async Task<IResult> Heartbeat(HttpContext ctx, Stores s, EventHub hub, ILogger<Stores> log)
    {
        var body = await Http.ReadObject(ctx.Request);
        if (body is null) return Http.Error(400, "요청 본문이 올바른 JSON이 아니에요.");
        var kioskId = J.Clean(J.Str(body["kioskId"]), 200);
        if (kioskId is null) return Http.Error(400, "kioskId가 필요해요.");
        if (kioskId.Length > 64) return Http.Error(400, "kioskId가 너무 길어요. (64자 이하)");

        var reqSettings = body["settings"] as JsonObject;
        var reqRev = KioskLogic.Revision(reqSettings);
        var now = Clock.Now();
        var isNew = false;
        string? paperChange = null;
        var deviceChanges = new List<(string Device, bool Error)>();

        var (summary, outSettings, commands) = s.Kiosks.Update(d =>
        {
            var k = KioskLogic.Find(d, kioskId);
            if (k is null)
            {
                k = new KioskRecord { KioskId = kioskId, FirstSeen = now };
                d.Items.Add(k);
                isNew = true;
            }
            k.Name = J.Clean(J.Str(body["name"])) ?? J.Clean(J.Str(J.At(reqSettings, "kiosk", "name"))) ?? (k.Name.Length > 0 ? k.Name : kioskId);
            k.Location = J.Clean(J.Str(body["location"])) ?? J.Clean(J.Str(J.At(reqSettings, "kiosk", "location"))) ?? k.Location;
            k.AppVersion = J.Clean(J.Str(body["appVersion"]), 64) ?? k.AppVersion;
            k.WebVersion = J.Clean(J.Str(body["webVersion"]), 64) ?? k.WebVersion;
            k.Screen = J.Clean(J.Str(body["screen"]), 32) ?? k.Screen;
            k.UptimeSec = J.Long(body["uptimeSec"]) ?? k.UptimeSec;
            if (body["devices"] is JsonObject devices)
            {
                // 기기 상태가 '오류'로 바뀌거나 돌아왔을 때만 로그에 남김 (heartbeat마다 남기지 않게)
                foreach (var (dev, v) in devices)
                {
                    var before = J.Str(k.Devices?[dev]);
                    var after = J.Str(v);
                    if (dev == "printer" && before != after)
                        paperChange = after switch {
                            "paperEmpty" => "용지 소진", "paperLow" => "용지 부족", "paperUnknown" => "용지 확인 불가",
                            "ok" when before is "paperLow" or "paperEmpty" or "paperUnknown" => "용지 정상", _ => null };
                    if (after == "error" && before != "error") deviceChanges.Add((dev, true));
                    else if (before == "error" && after == "ok") deviceChanges.Add((dev, false));
                }
                k.Devices = (JsonObject)devices.DeepClone();
            }
            if (body["updateStatus"] is JsonObject update)
                k.UpdateStatus = new JsonObject {
                    ["id"] = J.Clean(J.Str(update["id"]),64), ["state"] = J.Clean(J.Str(update["state"]),32),
                    ["message"] = J.Clean(J.Str(update["message"]),180), ["generation"] = J.Long(update["generation"])
                };
            else k.UpdateStatus = null;
            k.LastSeen = now;
            if (reqSettings is not null) k.ReportedRevision = reqRev;

            // 더 큰 revision이 이김
            JsonObject? send = null;
            if (k.Settings is not null && KioskLogic.Revision(k.Settings) > reqRev)
            {
                send = KioskLogic.ForKiosk(k);
            }
            else if (reqSettings is not null)
            {
                var copy = (JsonObject)reqSettings.DeepClone();
                KioskLogic.MaskInPlace(copy);
                KioskLogic.SanitizeStaffCodes(copy);
                k.Settings = copy;
                k.PendingSecrets.Clear(); // 키오스크 쪽이 같거나 새로움 → 보낼 비밀값 없음
            }

            // 연결이 끊겼던 단말이나 새로 설치한 단말도 서버에 저장한 공통 출구를 받는다.
            if (ExitPlans.Sync(d, k)) send = KioskLogic.ForKiosk(k);
            var cmds = k.Commands.Select(c => new CommandOut(c.Id, c.Type)).ToList();
            k.Commands.Clear(); // 한 번만 내려 줌
            return (KioskLogic.Summary(k, now), send, cmds);
        });

        if (isNew) log.LogInformation("새 키오스크가 연결됐어요: {Name} ({Id})", summary.Name, summary.KioskId);
        if (paperChange == "용지 정상") log.LogInformation("영수증 용지 정상: {Id}", summary.KioskId);
        else if (paperChange != null) log.LogWarning("영수증 프린터 {State}: {Id}", paperChange, summary.KioskId);
        foreach (var (dev, error) in deviceChanges)
        {
            if (error) log.LogWarning("키오스크 기기 오류: {Name} ({Id}) {Device}", summary.Name, summary.KioskId, dev);
            else log.LogInformation("키오스크 기기가 다시 정상이에요: {Name} ({Id}) {Device}", summary.Name, summary.KioskId, dev);
        }
        hub.Publish("kioskStatus", summary, adminOnly: true);

        var ads = s.Ads.Read(d => AdLogic.ForKiosk(d.Items, kioskId, now));
        var updates = s.Releases.Read(d => ReleaseLogic.UpdatesFor(d.Items, kioskId, summary.AppVersion, summary.WebVersion));
        return Results.Json(new HeartbeatResponse(now, outSettings, commands, ads.Version, updates, s.RoomPhotos.Version));
    }

    static async Task<IResult> CreateStaffCall(HttpContext ctx, Stores s, EventHub hub, ILogger<Stores> log)
    {
        var body = await Http.ReadObject(ctx.Request);
        if (body is null) return Http.Error(400, "요청 본문이 올바른 JSON이 아니에요.");
        var kioskId = J.Clean(J.Str(body["kioskId"]), 64);
        if (kioskId is null) return Http.Error(400, "kioskId가 필요해요.");

        var known = s.Kiosks.Read(d => KioskLogic.Find(d, kioskId) is { } k ? new[] { k.Name, k.Location } : null);
        var now = Clock.Now();
        var call = s.StaffCalls.Update(d =>
        {
            var c = new StaffCall
            {
                Id = $"sc-{d.NextId++}",
                KioskId = kioskId,
                KioskName = J.Clean(J.Str(body["kioskName"])) ?? J.Clean(known?[0]) ?? kioskId,
                Location = J.Clean(J.Str(body["location"])) ?? J.Clean(known?[1]) ?? "",
                Screen = J.Clean(J.Str(body["screen"]), 32),
                Service = J.Clean(J.Str(body["service"]), 32),
                Message = J.Clean(J.Str(body["message"]), 200) ?? "키오스크에서 직원을 호출했어요",
                CreatedAt = now,
            };
            d.Items.Add(c);
            if (d.Items.Count > 1000) d.Items.RemoveRange(0, d.Items.Count - 1000);
            return c.Copy();
        });
        hub.Publish("staffCall", call);
        log.LogInformation("직원 호출: {Name} {Location} ({Service})", call.KioskName, call.Location, call.Service ?? "-");
        return Results.Json(new { id = call.Id });
    }

    static readonly HashSet<string> RefundKnownKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        "id", "kioskId", "kioskName", "localId", "receiptNo", "member", "program", "amount", "fee", "rule", "reason",
        "paidBy", "createdAt", "receivedAt", "status", "memo", "updatedAt",
    };

    static async Task<IResult> CreateRefund(HttpContext ctx, Stores s, EventHub hub, ILogger<Stores> log)
    {
        var body = await Http.ReadObject(ctx.Request);
        if (body is null) return Http.Error(400, "요청 본문이 올바른 JSON이 아니에요.");
        var kioskId = J.Clean(J.Str(body["kioskId"]), 64);
        var localId = J.Clean(J.Str(body["localId"]), 100);
        if (kioskId is null || localId is null) return Http.Error(400, "kioskId와 localId가 필요해요.");

        var kioskName = s.Kiosks.Read(d => KioskLogic.Find(d, kioskId)?.Name);
        DateTimeOffset? createdAt = null;
        if (J.Str(body["createdAt"]) is { } ca && DateTimeOffset.TryParse(ca, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out var parsed))
            createdAt = parsed;

        Dictionary<string, JsonElement>? extra = null;
        foreach (var (key, value) in body)
        {
            if (RefundKnownKeys.Contains(key)) continue;
            extra ??= [];
            extra[key] = JsonSerializer.SerializeToElement(value, Json.Api);
        }

        var now = Clock.Now();
        var (refund, created) = s.Refunds.Update(d =>
        {
            var existing = d.Items.Find(r => r.LocalId == localId && string.Equals(r.KioskId, kioskId, StringComparison.OrdinalIgnoreCase));
            if (existing is not null) return (existing.Copy(), false); // 다시 보낸 것 → 기존 건
            var r = new Refund
            {
                Id = $"rf-{d.NextId++}",
                KioskId = kioskId,
                KioskName = kioskName,
                LocalId = localId,
                ReceiptNo = J.Clean(J.Str(body["receiptNo"])),
                Member = body["member"]?.DeepClone(),
                Program = body["program"]?.DeepClone(),
                Amount = J.Long(body["amount"]) ?? 0,
                Fee = J.Long(body["fee"]) ?? 0,
                Rule = J.Clean(J.Str(body["rule"]), 200),
                Reason = J.Clean(J.Str(body["reason"]), 500),
                PaidBy = J.Clean(J.Str(body["paidBy"]), 50),
                CreatedAt = createdAt ?? now,
                ReceivedAt = now,
                Status = "received",
                Memo = "",
                UpdatedAt = now,
                Extra = extra,
            };
            d.Items.Add(r);
            return (r.Copy(), true);
        });

        if (created)
        {
            hub.Publish("refund", refund, adminOnly: true);
            log.LogInformation("환불 신청 접수: {Id} ({Kiosk}, {Amount}원)", refund.Id, refund.KioskId, refund.Amount);
        }
        return Results.Json(new { id = refund.Id, status = refund.Status });
    }
}
