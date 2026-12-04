using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Net.Http.Headers;

namespace MapoKiosk.Server;

/// <summary>
/// 엔지니어 포털 (CONTRACT.md 7장) — 관리 웹과 따로 로그인하는 설치·유지보수 업체용 화면.
/// 쿠키 방식(scheme)이 달라서 관리 웹 쿠키로는 들어올 수 없고, 엔지니어 쿠키로는 관리 웹에 들어갈 수 없음.
/// </summary>
public static class EngineerApi
{
    public const string Scheme = "Engineer";
    public const string Policy = "engineer";
    public const long MaxFileBytes = 1024L * 1024 * 1024; // 1GB
    public static readonly string[] Categories = ["driver", "installer", "firmware", "config", "doc", "etc"];

    static string Ip(HttpContext ctx) => ctx.Connection.RemoteIpAddress?.ToString() ?? "?";

    static Task SignIn(HttpContext ctx, EngineerAuth auth)
    {
        var identity = new ClaimsIdentity([new Claim(ClaimTypes.Name, "engineer"), new Claim("role", "engineer"), new Claim("pwd", auth.Stamp)], Scheme);
        return ctx.SignInAsync(Scheme, new ClaimsPrincipal(identity), new AuthenticationProperties { IsPersistent = true });
    }

    static async Task<bool> IsEngineer(HttpContext ctx) => (await ctx.AuthenticateAsync(Scheme)).Succeeded;

    public static void Map(WebApplication app)
    {
        // ---- 로그인 (관리 웹과 같은 방식: 처음 비밀번호 → 바로 바꾸기 → PBKDF2 해시) ----
        app.MapPost("/api/engineer/login", async (HttpContext ctx, EngineerAuth auth, ILogger<EngineerAuth> log) =>
        {
            if (!auth.CanLogIn) return Http.Error(403, "엔지니어 비밀번호가 설정되지 않았어요. 서버 appsettings.json의 Kiosk:EngineerPassword를 넣고 서버를 다시 시작해 주세요.");
            var ip = Ip(ctx);
            var wait = auth.LockedSeconds(ip);
            if (wait > 0) return Http.Error(429, $"비밀번호를 여러 번 틀렸어요. {wait}초 뒤에 다시 해 주세요.");
            var body = await Http.ReadObject(ctx.Request);
            var password = J.Str(body?["password"]) ?? "";
            if (password.Length == 0) return Http.Error(400, "비밀번호를 입력해 주세요.");
            if (!auth.Verify(password))
            {
                auth.RecordFailure(ip);
                log.LogWarning("엔지니어 포털 로그인 실패 ({Ip})", ip);
                await Task.Delay(400);
                return Http.Error(401, "비밀번호가 맞지 않아요.");
            }
            auth.RecordSuccess(ip);
            await SignIn(ctx, auth);
            log.LogInformation("엔지니어 포털 로그인 ({Ip})", ip);
            return Results.Json(new { ok = true, mustChangePassword = !auth.HasCustomPassword });
        });

        app.MapGet("/api/engineer/me", async (HttpContext ctx, EngineerAuth auth) =>
            await IsEngineer(ctx)
                ? Results.Json(new { loggedIn = true, mustChangePassword = !auth.HasCustomPassword })
                : Http.Error(401, "엔지니어 로그인이 필요해요."));

        app.MapPost("/api/engineer/logout", async (HttpContext ctx) =>
        {
            await ctx.SignOutAsync(Scheme);
            return Results.Json(new { ok = true });
        });

        app.MapPost("/api/engineer/password", async (HttpContext ctx, EngineerAuth auth, ILogger<EngineerAuth> log) =>
        {
            if (!await IsEngineer(ctx)) return Http.Error(401, "엔지니어 로그인이 필요해요.");
            var ip = Ip(ctx);
            var wait = auth.LockedSeconds(ip);
            if (wait > 0) return Http.Error(429, $"비밀번호를 여러 번 틀렸어요. {wait}초 뒤에 다시 해 주세요.");
            var body = await Http.ReadObject(ctx.Request);
            var current = J.Str(body?["current"]) ?? "";
            var next = J.Str(body?["next"]) ?? "";
            if (!auth.Verify(current))
            {
                auth.RecordFailure(ip);
                await Task.Delay(400);
                return Http.Error(400, "지금 비밀번호가 맞지 않아요.");
            }
            var problem = auth.ValidateNew(current, next);
            if (problem is not null) return Http.Error(400, problem);
            auth.SetPassword(next);
            auth.RecordSuccess(ip);
            await SignIn(ctx, auth);
            log.LogInformation("엔지니어 포털 비밀번호를 바꿨어요 ({Ip})", ip);
            return Results.Json(new { ok = true });
        });

        // ---- 엔지니어 쿠키가 있어야 하는 것 ----
        var g = app.MapGroup("/api/engineer").RequireAuthorization(Policy).AddEndpointFilter(async (c, next) =>
        {
            var auth = c.HttpContext.RequestServices.GetRequiredService<EngineerAuth>();
            if (!auth.HasCustomPassword)
                return Results.Json(new { error = "먼저 엔지니어 비밀번호를 바꿔 주세요.", mustChangePassword = true }, statusCode: 403);
            return await next(c);
        });

        g.MapGet("/files", (Stores s) =>
            Results.Json(s.EngineerFiles.Read(d => d.Items.OrderByDescending(f => f.UploadedAt).ThenByDescending(f => ReleaseLogic.Seq(f.Id)).Select(f => f.Copy()).ToList())));
        g.MapPost("/files", UploadFile);
        g.MapPut("/files/{id}", async (string id, HttpContext ctx, Stores s) =>
        {
            var body = await Http.ReadObject(ctx.Request);
            if (body is null) return Http.Error(400, "JSON 객체로 보내 주세요.");
            var (file, error, status) = s.EngineerFiles.Update<(EngineerFile? File, string? Error, int Status)>(d =>
            {
                var f = d.Items.Find(x => x.Id == id);
                if (f is null) return (null, "파일을 찾을 수 없어요.", 404);
                var problem = ApplyMeta(f, body, f.FileName);
                if (problem is not null) return (null, problem, 400);
                f.UpdatedAt = Clock.Now();
                return (f.Copy(), null, 200);
            });
            return file is null ? Http.Error(status, error!) : Results.Json(file);
        });
        g.MapDelete("/files/{id}", (string id, Stores s, AppPaths paths, ILogger<EngineerAuth> log) =>
        {
            var file = s.EngineerFiles.Update(d =>
            {
                var f = d.Items.Find(x => x.Id == id);
                if (f is not null) d.Items.Remove(f);
                return f;
            });
            if (file is null) return Http.Error(404, "파일을 찾을 수 없어요.");
            AtomicFile.TryDelete(DiskPath(paths, file.Id));
            log.LogInformation("엔지니어 파일을 지웠어요: {Id} {FileName}", file.Id, file.FileName);
            return Results.Json(new { ok = true });
        });
        g.MapGet("/files/{id}/download", (string id, Stores s, AppPaths paths) => Download(id, s, paths));

        AdminApi.MapReleases(g); // 관리 웹의 배포 버전 기능과 같음
        LogsApi.MapEngineer(g); // 키오스크 로그 요청·보기, 서버 로그 보기

        g.MapGet("/kiosks", (Stores s) =>
        {
            var now = Clock.Now();
            return Results.Json(s.Kiosks.Read(d => d.Items
                .OrderBy(k => k.KioskId, StringComparer.OrdinalIgnoreCase)
                .Select(k => new
                {
                    kioskId = k.KioskId, name = k.Name, location = k.Location, appVersion = k.AppVersion, webVersion = k.WebVersion,
                    screen = k.Screen, uptimeSec = k.UptimeSec, lastSeen = k.LastSeen, online = KioskLogic.IsOnline(k, now),
                    devices = k.Devices?.DeepClone(),
                })
                .ToList()));
        });
    }

    static string DiskPath(AppPaths paths, string id) => Path.Combine(paths.EngineerFiles, id + ".dat");

    /// <summary>원래 파일 이름에서 경로·제어 문자·윈도우에서 못 쓰는 문자를 뺌</summary>
    public static string SafeFileName(string? name)
    {
        var s = (name ?? "").Replace('\\', '/');
        s = s[(s.LastIndexOf('/') + 1)..];
        var bad = Path.GetInvalidFileNameChars();
        s = new string(s.Where(ch => !char.IsControl(ch) && !bad.Contains(ch)).ToArray()).Trim().Trim('.');
        if (s.Length > 200) s = s[..150] + s[^Math.Min(50, s.Length - 150)..];
        return s.Length == 0 ? "file.bin" : s;
    }

    /// <summary>이름·분류·메모·대상 검사 후 적용. 틀리면 문장.</summary>
    static string? ApplyMeta(EngineerFile f, JsonObject b, string fileName)
    {
        var name = b.ContainsKey("name") ? J.Str(b["name"])?.Trim() ?? "" : f.Name;
        if (name.Length == 0) name = Path.GetFileNameWithoutExtension(fileName);
        if (name.Length > 100) return "이름은 100자까지 써 주세요.";
        var category = b.ContainsKey("category") ? J.Str(b["category"])?.Trim() ?? "" : f.Category;
        if (category.Length == 0) category = "etc";
        if (!Categories.Contains(category)) return "분류는 driver, installer, firmware, config, doc, etc 중 하나여야 해요.";
        var notes = b.ContainsKey("notes") ? (J.Str(b["notes"]) ?? "").Trim() : f.Notes;
        if (notes.Length > 1000) return "메모는 1000자까지 써 주세요.";
        var targets = b.ContainsKey("targets") ? AdLogic.ParseTargets(b["targets"]) : f.Targets;
        if (targets.Count > 200) return "대상 키오스크가 너무 많아요.";
        f.Name = name;
        f.Category = category;
        f.Notes = notes;
        f.Targets = targets;
        return null;
    }

    /// <summary>
    /// multipart를 한 조각씩 읽어 파일은 바로 디스크에 쓰고(메모리에 통째로 올리지 않음) 쓰면서 SHA-256을 계산.
    /// 최대 1GB. 원래 파일 이름은 fileName으로만 보관하고 디스크에는 f-N.dat로 저장.
    /// </summary>
    static async Task<IResult> UploadFile(HttpContext ctx, Stores s, AppPaths paths, ILogger<EngineerAuth> log)
    {
        var sizeFeature = ctx.Features.Get<IHttpMaxRequestBodySizeFeature>();
        if (sizeFeature is { IsReadOnly: false }) sizeFeature.MaxRequestBodySize = MaxFileBytes + 16 * 1024 * 1024; // 폼 필드 여유
        if (!MediaTypeHeaderValue.TryParse(ctx.Request.ContentType, out var mediaType) ||
            !mediaType.MediaType.Equals("multipart/form-data", StringComparison.OrdinalIgnoreCase))
            return Http.Error(400, "파일은 multipart/form-data로 보내 주세요.");
        var boundary = HeaderUtilities.RemoveQuotes(mediaType.Boundary).Value;
        if (string.IsNullOrEmpty(boundary)) return Http.Error(400, "요청 형식이 올바르지 않아요.");

        var ct = ctx.RequestAborted;
        var reader = new MultipartReader(boundary, ctx.Request.Body) { BodyLengthLimit = null };
        var fields = new JsonObject();
        string? tmp = null;
        string? originalName = null;
        string? sha = null;
        long size = 0;
        try
        {
            MultipartSection? section;
            while ((section = await reader.ReadNextSectionAsync(ct)) is not null)
            {
                if (!ContentDispositionHeaderValue.TryParse(section.ContentDisposition, out var cd)) continue;
                if (cd.IsFileDisposition())
                {
                    if (tmp is not null) return Http.Error(400, "파일은 한 번에 하나씩 올려 주세요.");
                    originalName = cd.FileNameStar.HasValue ? cd.FileNameStar.Value : HeaderUtilities.RemoveQuotes(cd.FileName).Value;
                    tmp = Path.Combine(paths.EngineerFiles, $"upload-{Guid.NewGuid():N}.tmp");
                    using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
                    await using (var dst = new FileStream(tmp, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true))
                    {
                        var buffer = new byte[81920];
                        int n;
                        while ((n = await section.Body.ReadAsync(buffer, ct)) > 0)
                        {
                            size += n;
                            if (size > MaxFileBytes) return Http.Error(413, "파일은 1GB까지 올릴 수 있어요.");
                            hash.AppendData(buffer, 0, n);
                            await dst.WriteAsync(buffer.AsMemory(0, n), ct);
                        }
                    }
                    sha = Convert.ToHexStringLower(hash.GetHashAndReset());
                }
                else if (cd.IsFormDisposition())
                {
                    var key = HeaderUtilities.RemoveQuotes(cd.Name).Value ?? "";
                    using var sr = new StreamReader(section.Body, Encoding.UTF8);
                    var buf = new char[4097];
                    var read = await sr.ReadBlockAsync(buf, ct);
                    if (read > 4000) return Http.Error(400, $"'{key}' 값이 너무 길어요.");
                    fields[key] = new string(buf, 0, read);
                }
            }
            if (tmp is null || sha is null || size == 0) return Http.Error(400, "올릴 파일을 골라 주세요. (빈 파일은 올릴 수 없어요)");

            var fileName = SafeFileName(originalName);
            var file = new EngineerFile { FileName = fileName, Size = size, Sha256 = sha, UploadedAt = Clock.Now() };
            var problem = ApplyMeta(file, fields, fileName);
            if (problem is not null) return Http.Error(400, problem);

            file.Id = s.EngineerFiles.Update(d => $"f-{d.NextId++}");
            File.Move(tmp, DiskPath(paths, file.Id), overwrite: true);
            tmp = null;
            s.EngineerFiles.Mutate(d => d.Items.Add(file.Copy()));
            log.LogInformation("엔지니어 파일을 올렸어요: {Id} {FileName} ({Size} bytes, {Targets})", file.Id, file.FileName, file.Size,
                file.Targets.Count == 0 ? "모든 키오스크" : string.Join(", ", file.Targets));
            return Results.Json(file);
        }
        finally
        {
            if (tmp is not null) AtomicFile.TryDelete(tmp);
        }
    }

    static IResult Download(string id, Stores s, AppPaths paths)
    {
        var f = s.EngineerFiles.Read(d => d.Items.Find(x => x.Id == id)?.Copy());
        if (f is null) return Http.Error(404, "파일을 찾을 수 없어요.");
        var path = DiskPath(paths, f.Id);
        if (!File.Exists(path)) return Http.Error(404, "파일이 서버에 없어요.");
        return Results.File(path, "application/octet-stream", f.FileName, enableRangeProcessing: true);
    }

    // ---- 키오스크 (X-Device-Key) — KioskApi의 /api/kiosk 묶음에 붙임 ----

    public static void MapKiosk(RouteGroupBuilder g)
    {
        // 서버에 올라간 모든 릴리스(최신순). deployed = 이 키오스크(또는 전체)에 배포된 종류별 최신 릴리스인지
        g.MapGet("/releases", (HttpContext ctx, Stores s) =>
        {
            var kioskId = ctx.Request.Query["kioskId"].ToString().Trim();
            if (kioskId.Length == 0) return Http.Error(400, "kioskId가 필요해요.");
            return Results.Json(s.Releases.Read(d =>
            {
                var latest = new[] { "web", "app" }.Select(kind => ReleaseLogic.LatestFor(d.Items, kioskId, kind)?.Id).OfType<string>().ToHashSet();
                return ReleaseLogic.NewestFirst(d.Items)
                    .Select(r => new KioskReleaseItem(r.Id, r.Kind, r.Version, r.Notes, r.CreatedAt, r.Size, r.Sha256, r.Url, latest.Contains(r.Id)))
                    .ToList();
            }));
        });

        // 전체 키오스크 대상이거나 이 키오스크 대상인 엔지니어 파일 (최신순)
        g.MapGet("/engineer-files", (HttpContext ctx, Stores s) =>
        {
            var kioskId = ctx.Request.Query["kioskId"].ToString().Trim();
            if (kioskId.Length == 0) return Http.Error(400, "kioskId가 필요해요.");
            return Results.Json(s.EngineerFiles.Read(d => d.Items
                .Where(f => f.Targets.Count == 0 || f.Targets.Contains(kioskId, StringComparer.OrdinalIgnoreCase))
                .OrderByDescending(f => f.UploadedAt).ThenByDescending(f => ReleaseLogic.Seq(f.Id))
                .Select(f => new KioskEngineerFile(f.Id, f.Name, f.FileName, f.Category, f.Notes, f.Size, f.Sha256, f.UploadedAt, f.Url))
                .ToList()));
        });

        g.MapGet("/engineer-files/{id}/download", (string id, Stores s, AppPaths paths) => Download(id, s, paths));
    }
}
