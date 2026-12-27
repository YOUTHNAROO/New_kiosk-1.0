using System.Reflection;
using System.Security.Cryptography;

namespace MapoKiosk.Server;

/// <summary>관리 웹이 부르는 API (쿠키 로그인 + 비밀번호를 바꾼 뒤에만)</summary>
public static class AdminApi
{
    static readonly string[] RefundStatuses = ["received", "processing", "done", "rejected"];

    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api").RequireAuthorization().AddEndpointFilter(async (c, next) =>
        {
            var auth = c.HttpContext.RequestServices.GetRequiredService<AuthService>();
            if (!auth.HasCustomPassword)
                return Results.Json(new { error = "먼저 관리 웹 비밀번호를 바꿔 주세요.", mustChangePassword = true }, statusCode: 403);
            return await next(c);
        });

        ExitPlans.Register(g);
        RoomPhotos.Register(g, admin: true);
        RoomGuide.Register(g, admin: true);

        // ---- 키오스크 ----

        g.MapGet("/kiosks", (Stores s) =>
        {
            var now = Clock.Now();
            return Results.Json(s.Kiosks.Read(d => d.Items
                .OrderBy(k => k.KioskId, StringComparer.OrdinalIgnoreCase)
                .Select(k => KioskLogic.Summary(k, now))
                .ToList()));
        });

        g.MapPut("/kiosks/{id}/settings", async (string id, HttpContext ctx, Stores s, EventHub hub) =>
        {
            var body = await Http.ReadObject(ctx.Request);
            if (body is null) return Http.Error(400, "설정은 JSON 객체로 보내 주세요.");
            var expectedVersion = J.Long(body["expectedExitVersion"]);
            body.Remove("expectedExitVersion");
            if (body["wayfinding"] is JsonObject map) map.Remove("shared");
            else if (body["wayfinding"] is null) body.Remove("wayfinding");
            var problem = KioskLogic.ValidateAdminSettings(body);
            if (problem is not null) return Http.Error(400, problem);
            var now = Clock.Now();
            var stale = false;
            var summary = s.Kiosks.Update(d =>
            {
                var k = KioskLogic.Find(d, id);
                if (k is null) return null;
                if (body["wayfinding"] != null && (expectedVersion ?? 0) != ExitPlans.Version(d))
                {
                    stale = true;
                    return null;
                }
                problem = KioskLogic.ValidateSignature(k, body);
                if (problem is not null) return null;
                KioskLogic.ApplyAdminSettings(k, body);
                return KioskLogic.Summary(k, now);
            });
            if (problem is not null) return Http.Error(400, problem);
            if (stale) return Http.Error(409, "출구 정보가 변경되었습니다. 새로고침한 뒤 다시 확인하세요.");
            if (summary is null) return Http.Error(404, "키오스크를 찾을 수 없어요.");
            hub.Publish("kioskStatus", summary, adminOnly: true);
            return Results.Json(summary);
        });

        // 새 직원 QR: 서버가 무작위 코드를 만들고 SHA-256만 키오스크 설정(staffQr.codes)에 넣음.
        // 코드 평문은 이 응답으로 한 번만 돌려주고 저장·로그에 남기지 않음.
        g.MapPost("/kiosks/{id}/staff-qr", async (string id, HttpContext ctx, Stores s, EventHub hub, ILogger<Stores> log) =>
        {
            var body = await Http.ReadObject(ctx.Request);
            var name = J.Str(body?["name"])?.Trim() ?? "";
            if (name.Length is < 1 or > 20) return Http.Error(400, "직원 이름은 1–20자로 써 주세요.");
            var allKiosks = J.Bool(body?["allKiosks"]) ?? false;
            var (code, entry) = KioskLogic.NewStaffCode(name);
            var now = Clock.Now();
            var applied = new List<string>();
            var skipped = new List<object>();
            var summaries = s.Kiosks.Update(d =>
            {
                if (KioskLogic.Find(d, id) is null) return null;
                var list = new List<KioskSummary>();
                foreach (var k in d.Items.Where(k => allKiosks || string.Equals(k.KioskId, id, StringComparison.OrdinalIgnoreCase)))
                {
                    if (k.Settings is null) { skipped.Add(new { kioskId = k.KioskId, reason = "키오스크가 아직 설정을 보내지 않았어요." }); continue; }
                    var codes = J.At(k.Settings, "staffQr", "codes") as JsonArray;
                    if (codes is { Count: >= 100 }) { skipped.Add(new { kioskId = k.KioskId, reason = "직원 QR이 이미 100개예요." }); continue; }
                    var next = codes is null ? new JsonArray() : (JsonArray)codes.DeepClone();
                    next.Add(entry.DeepClone());
                    KioskLogic.ApplyAdminSettings(k, new JsonObject { ["staffQr"] = new JsonObject { ["codes"] = next } });
                    applied.Add(k.KioskId);
                    list.Add(KioskLogic.Summary(k, now));
                }
                return list;
            });
            if (summaries is null) return Http.Error(404, "키오스크를 찾을 수 없어요.");
            if (!applied.Any(a => string.Equals(a, id, StringComparison.OrdinalIgnoreCase)))
                return Http.Error(409, "이 키오스크가 아직 설정을 보내지 않았거나 직원 QR이 100개라서 넣을 수 없어요.");
            foreach (var sum in summaries) hub.Publish("kioskStatus", sum, adminOnly: true);
            log.LogInformation("직원 QR을 만들었어요: {Name} → 키오스크 {Count}대", name, applied.Count); // QR 내용은 남기지 않음
            ctx.Response.Headers.CacheControl = "no-store";
            return Results.Json(new { code, entry, applied, skipped });
        });

        g.MapPost("/kiosks/{id}/commands", async (string id, HttpContext ctx, Stores s) =>
        {
            var body = await Http.ReadObject(ctx.Request);
            var type = J.Str(body?["type"]);
            if (type is null || !KioskLogic.CommandTypes.Contains(type))
                return Http.Error(400, "명령 종류는 reload, restart, syncAds 중 하나여야 해요.");
            var now = Clock.Now();
            var cmd = s.Kiosks.Update(d =>
            {
                var k = KioskLogic.Find(d, id);
                if (k is null) return null;
                var same = k.Commands.Find(c => c.Type == type); // 같은 명령이 이미 기다리는 중이면 하나만
                if (same is not null) return new CommandOut(same.Id, same.Type);
                var c = new KioskCommand { Id = $"c-{d.NextCommandId++}", Type = type, CreatedAt = now };
                k.Commands.Add(c);
                return new CommandOut(c.Id, c.Type);
            });
            return cmd is null ? Http.Error(404, "키오스크를 찾을 수 없어요.") : Results.Json(cmd);
        });

        g.MapDelete("/kiosks/{id}", (string id, Stores s) =>
        {
            var removed = s.Kiosks.Update(d => d.Items.RemoveAll(k => string.Equals(k.KioskId, id, StringComparison.OrdinalIgnoreCase)));
            return removed == 0 ? Http.Error(404, "키오스크를 찾을 수 없어요.") : Results.Json(new { ok = true });
        });

        // ---- 광고 ----

        g.MapGet("/ads", (Stores s) => Results.Json(s.Ads.Read(d => d.Items.OrderBy(a => a.Order).Select(a => a.Copy()).ToList())));
        g.MapPost("/ads", CreateAd);

        g.MapPut("/ads/order", async (HttpContext ctx, Stores s) =>
        {
            var body = await Http.ReadObject(ctx.Request);
            if (body?["ids"] is not JsonArray arr) return Http.Error(400, "ids 배열이 필요해요.");
            var ids = arr.Select(J.Str).OfType<string>().ToList();
            var list = s.Ads.Update(d =>
            {
                var ordered = new List<Ad>();
                foreach (var id in ids)
                    if (d.Items.Find(a => a.Id == id) is { } a && !ordered.Contains(a)) ordered.Add(a);
                foreach (var a in d.Items.OrderBy(x => x.Order))
                    if (!ordered.Contains(a)) ordered.Add(a);
                for (var i = 0; i < ordered.Count; i++) ordered[i].Order = i + 1;
                d.Items = ordered;
                return ordered.Select(a => a.Copy()).ToList();
            });
            return Results.Json(list);
        });

        g.MapPut("/ads/{id}", async (string id, HttpContext ctx, Stores s) =>
        {
            var body = await Http.ReadObject(ctx.Request);
            if (body is null) return Http.Error(400, "JSON 객체로 보내 주세요.");
            var (ad, error, status) = s.Ads.Update<(Ad? Ad, string? Error, int Status)>(d =>
            {
                var a = d.Items.Find(x => x.Id == id);
                if (a is null) return (null, "광고를 찾을 수 없어요.", 404);
                var problem = AdLogic.Apply(a, body, create: false);
                return problem is null ? (a.Copy(), null, 200) : (null, problem, 400);
            });
            return ad is null ? Http.Error(status, error!) : Results.Json(ad);
        });

        g.MapDelete("/ads/{id}", (string id, Stores s, AppPaths paths, ILogger<Stores> log) =>
        {
            var ad = s.Ads.Update(d =>
            {
                var a = d.Items.Find(x => x.Id == id);
                if (a is null) return null;
                d.Items.Remove(a);
                AdLogic.Renumber(d);
                return a;
            });
            if (ad is null) return Http.Error(404, "광고를 찾을 수 없어요.");
            var file = Path.Combine(paths.Media, Path.GetFileName(ad.Url));
            try { if (File.Exists(file)) File.Delete(file); }
            catch (Exception ex) { log.LogWarning(ex, "광고 파일을 지우지 못했어요: {File}", file); }
            return Results.Json(new { ok = true });
        });

        // ---- 결제 현황 ----
        PaymentsApi.MapAdmin(g);

        // ---- 환불 신청 ----

        g.MapGet("/refunds", (HttpContext ctx, Stores s) =>
        {
            var status = ctx.Request.Query["status"].ToString();
            return Results.Json(s.Refunds.Read(d => d.Items
                .Where(r => status.Length == 0 || r.Status == status)
                .OrderByDescending(r => r.ReceivedAt)
                .Select(r => r.Copy())
                .ToList()));
        });

        g.MapPut("/refunds/{id}", async (string id, HttpContext ctx, Stores s, EventHub hub) =>
        {
            var body = await Http.ReadObject(ctx.Request);
            if (body is null) return Http.Error(400, "JSON 객체로 보내 주세요.");
            var status = J.Str(body["status"]);
            if (status is not null && !RefundStatuses.Contains(status))
                return Http.Error(400, "상태는 received, processing, done, rejected 중 하나여야 해요.");
            var memo = body.ContainsKey("memo") ? (J.Str(body["memo"]) ?? "").Trim() : null;
            if (memo is { Length: > 500 }) return Http.Error(400, "메모는 500자 이하로 적어 주세요.");
            var now = Clock.Now();
            var refund = s.Refunds.Update(d =>
            {
                var r = d.Items.Find(x => x.Id == id);
                if (r is null) return null;
                if (status is not null) r.Status = status;
                if (memo is not null) r.Memo = memo;
                r.UpdatedAt = now;
                return r.Copy();
            });
            if (refund is null) return Http.Error(404, "환불 신청을 찾을 수 없어요.");
            hub.Publish("refund", refund, adminOnly: true);
            return Results.Json(refund);
        });

        // ---- 직원 호출 ----

        g.MapGet("/staff-calls", (Stores s) =>
            Results.Json(s.StaffCalls.Read(d => d.Items.AsEnumerable().Reverse().Take(200).Select(c => c.Copy()).ToList())));

        // ---- 릴리스 ----

        MapReleases(g); // 엔지니어 포털도 같은 처리를 씀
        ConnectionTest.MapAdmin(g); // 회원관리 시스템·활동단 회원 DB 연결 확인

        // ---- 콤마 방명록 · 구글 스프레드시트 ----

        GuestbookApi.MapAdmin(g);

        // ---- 서버 정보 (설정 화면용) ----
        MapServerInfo(g);
    }

    /// <summary>배포 버전 목록·올리기·배포 — 관리 웹(/api)과 엔지니어 포털(/api/engineer)이 함께 씀</summary>
    public static void MapReleases(RouteGroupBuilder g)
    {
        g.MapGet("/releases", (Stores s) =>
            Results.Json(s.Releases.Read(d => ReleaseLogic.NewestFirst(d.Items).Select(r => r.Copy()).ToList())));

        g.MapPost("/releases", CreateRelease);

        g.MapPost("/releases/{id}/pause", (string id, Stores s, ILogger<Stores> log) =>
        {
            var release = s.Releases.Update(d =>
            {
                var r = d.Items.Find(x => x.Id == id && x.Deployed);
                if (r == null) return null;
                r.Paused = true;
                return r.Copy();
            });
            if (release == null) return Http.Error(404, "진행 중인 배포가 없습니다.");
            log.LogInformation("배포 중지 {Id}",id);
            return Results.Json(release);
        });

        g.MapPost("/releases/{id}/deploy", async (string id, HttpContext ctx, Stores s, ILogger<Stores> log) =>
        {
            var body = await Http.ReadObject(ctx.Request);
            if (body == null || !body.ContainsKey("kioskIds")) return Http.Error(400, "배포 대상을 지정하세요.");
            List<string>? ids;
            switch (body["kioskIds"])
            {
                case null: ids = null; break;
                case JsonArray arr: ids = AdLogic.ParseTargets(arr); break;
                default: return Http.Error(400, "kioskIds는 null(전체) 또는 키오스크 ID 배열이어야 해요.");
            }
            if (ids is { Count: 0 }) return Http.Error(400, "배포할 키오스크를 하나 이상 골라 주세요.");
            var now = Clock.Now();
            var release = s.Releases.Update(d =>
            {
                var r = d.Items.Find(x => x.Id == id);
                if (r is null) return null;
                if (r.Deployed && r.Rollouts.Count == 0)
                    r.Rollouts.Add(new Rollout(0,r.DeployedAt ?? r.CreatedAt,r.Targets));
                var seq = d.Items.SelectMany(x => x.Rollouts).Select(x => x.Seq).DefaultIfEmpty().Max()+1;
                r.Rollouts.Add(new Rollout(seq,now,ids));
                r.Paused = false;
                r.Targets = ids;
                r.Deployed = true;
                r.DeployedAt = now;
                return r.Copy();
            });
            if (release is null) return Http.Error(404, "릴리스를 찾을 수 없어요.");
            log.LogInformation("배포: {Kind} {Version} → {Targets}", release.Kind, release.Version,
                release.Targets is null ? "모든 키오스크" : string.Join(", ", release.Targets));
            return Results.Json(release);
        });
    }

    static void MapServerInfo(RouteGroupBuilder g)
    {

        g.MapGet("/server-info", (HttpContext ctx, KioskOptions o, AppPaths paths) =>
        {
            var port = ctx.Connection.LocalPort;
            return Results.Json(new
            {
                version = Assembly.GetExecutingAssembly().GetName().Version?.ToString(3) ?? "",
                port,
                addresses = NetInfo.LanAddresses().Select(ip => $"http://{ip}:{port}").ToList(),
                deviceKeyIsDefault = o.DeviceKey.Length < 24 || o.DeviceKey == KioskOptions.PlaceholderDeviceKey,
                dataFolder = paths.Data,
                maxUploadMB = o.MaxUploadMB,
                serverTime = Clock.Now(),
            });
        });
    }

    static async Task<IResult> CreateAd(HttpContext ctx, Stores s, AppPaths paths)
    {
        if (!ctx.Request.HasFormContentType) return Http.Error(400, "파일은 multipart/form-data로 보내 주세요.");
        var form = await ctx.Request.ReadFormAsync(ctx.RequestAborted);
        var file = form.Files.GetFile("file");
        if (file is null || file.Length == 0) return Http.Error(400, "올릴 이미지나 영상 파일을 골라 주세요.");
        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        var type = AdLogic.TypeOf(ext);
        if (type is null) return Http.Error(400, "이미지(JPG·PNG·GIF·WebP)나 영상(MP4·WebM)만 올릴 수 있어요.");

        var fields = new JsonObject();
        foreach (var (key, value) in form) fields[key] = value.ToString();
        var ad = new Ad { Type = type, FileName = Path.GetFileName(file.FileName), Duration = 8, Enabled = true };
        var problem = AdLogic.Apply(ad, fields, create: true);
        if (problem is not null) return Http.Error(400, problem);

        var id = s.Ads.Update(d => $"ad-{d.NextId++}");
        var name = id + (ext == ".jpeg" ? ".jpg" : ext);
        var dest = Path.Combine(paths.Media, name);
        try
        {
            await using var fs = new FileStream(dest, FileMode.Create, FileAccess.Write, FileShare.None, 81920, useAsync: true);
            await file.CopyToAsync(fs, ctx.RequestAborted);
        }
        catch
        {
            AtomicFile.TryDelete(dest);
            throw;
        }

        var size = type == "image" ? ImageInfo.TryRead(dest) : null;
        ad.Id = id;
        ad.Url = "/media/" + name;
        ad.Width = size?.Width ?? (int)Math.Clamp(J.Long(fields["width"]) ?? 0, 0, 20000);
        ad.Height = size?.Height ?? (int)Math.Clamp(J.Long(fields["height"]) ?? 0, 0, 20000);
        ad.CreatedAt = Clock.Now();
        var saved = s.Ads.Update(d =>
        {
            ad.Order = d.Items.Count == 0 ? 1 : d.Items.Max(x => x.Order) + 1;
            d.Items.Add(ad);
            return ad.Copy();
        });
        return Results.Json(saved);
    }

    static async Task<IResult> CreateRelease(HttpContext ctx, Stores s, AppPaths paths, ILogger<Stores> log)
    {
        if (!ctx.Request.HasFormContentType) return Http.Error(400, "파일은 multipart/form-data로 보내 주세요.");
        var form = await ctx.Request.ReadFormAsync(ctx.RequestAborted);
        var file = form.Files.GetFile("file");
        if (file is null || file.Length == 0) return Http.Error(400, "올릴 zip 파일을 골라 주세요.");
        if (!file.FileName.EndsWith(".zip", StringComparison.OrdinalIgnoreCase)) return Http.Error(400, "zip 파일만 올릴 수 있어요.");
        var kind = form["kind"].ToString().Trim().ToLowerInvariant();
        if (kind is not ("web" or "app")) return Http.Error(400, "종류는 web(화면) 또는 app(앱)이어야 해요.");
        var version = J.Clean(form["version"].ToString(), 64);
        if (version is null) return Http.Error(400, "버전을 입력해 주세요.");
        if (!ReleasePackage.ValidVersion(version) || (kind=="app" && !Version.TryParse(version, out _))) return Http.Error(400, "버전에 쓸 수 없는 문자가 있어요.");
        var notes = J.Clean(form["notes"].ToString(), 500) ?? "";
        if (s.Releases.Read(d => d.Items.Any(r => r.Kind == kind && r.Version == version)))
            return Http.Error(409, $"같은 종류에 '{version}' 버전이 이미 있어요. 다른 버전 이름을 써 주세요.");

        var id = s.Releases.Update(d => $"r-{d.NextId++}");
        var final = Path.Combine(paths.Releases, id + ".zip");
        var tmp = final + ".upload";
        string sha;
        try
        {
            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            await using (var src = file.OpenReadStream())
            await using (var dst = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None, 81920, useAsync: true))
            {
                var buffer = new byte[81920];
                int n;
                while ((n = await src.ReadAsync(buffer, ctx.RequestAborted)) > 0)
                {
                    hash.AppendData(buffer, 0, n);
                    await dst.WriteAsync(buffer.AsMemory(0, n), ctx.RequestAborted);
                }
            }
            sha = Convert.ToHexStringLower(hash.GetHashAndReset());
            var problem = ReleasePackage.Validate(tmp, kind);
            if (problem is not null)
            {
                AtomicFile.TryDelete(tmp);
                return Http.Error(400, problem);
            }
            File.Move(tmp, final, overwrite: true);
        }
        catch
        {
            AtomicFile.TryDelete(tmp);
            throw;
        }

        var release = new Release
        {
            Id = id,
            Kind = kind,
            Version = version,
            Notes = notes,
            FileName = Path.GetFileName(file.FileName),
            Size = file.Length,
            Sha256 = sha,
            CreatedAt = Clock.Now(),
        };
        if (!s.Releases.Update(d => {
            if (d.Items.Any(r => r.Kind == kind && r.Version == version)) return false;
            d.Items.Add(release.Copy()); return true;
        })) { AtomicFile.TryDelete(final); return Http.Error(409, "이미 등록된 버전입니다."); }
        log.LogInformation("새 버전을 올렸어요: {Kind} {Version} ({Size} bytes)", kind, version, file.Length);
        return Results.Json(release);
    }
}
