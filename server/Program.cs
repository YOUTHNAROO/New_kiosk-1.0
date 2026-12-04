// 시립마포청소년센터 키오스크 관리 서버
// 키오스크 앱·직원 알림 앱·관리 웹이 주고받는 규약은 ..\CONTRACT.md 를 따릅니다.
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using MapoKiosk.Server;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Extensions.FileProviders;

try { Console.OutputEncoding = Encoding.UTF8; } catch { /* 콘솔 없이 실행될 때 */ }

// 작업 스케줄러 등으로 다른 폴더에서 실행해도 실행 파일 옆의 설정·wwwroot·data를 쓰도록 고정
var baseDir = AppContext.BaseDirectory;
var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    ContentRootPath = baseDir,
    WebRootPath = Path.Combine(baseDir, "wwwroot"),
});

var options = builder.Configuration.GetSection("Kiosk").Get<KioskOptions>() ?? new KioskOptions();
var paths = new AppPaths(baseDir, options.DataFolder);
var maxUploadBytes = Math.Clamp(options.MaxUploadMB, 1, 4096) * 1024L * 1024L;

// 중요한 일은 data\logs\yyyy-MM-dd.log 에도 남김 (30일 보관, 엔지니어 포털 '서버 로그'에서 봄)
builder.Logging.AddProvider(new FileLoggerProvider(paths.Logs));

builder.Services.AddSingleton(options);
builder.Services.AddSingleton(paths);
builder.Services.AddSingleton<DeviceKeys>();
builder.Services.AddSingleton<AuthService>();
builder.Services.AddSingleton<EngineerAuth>();
builder.Services.AddSingleton<Stores>();
builder.Services.AddSingleton<EventHub>();
builder.Services.AddHostedService<KioskMonitor>();
builder.Services.AddSingleton<GoogleSheets>();
builder.Services.AddHostedService<GuestbookWorker>();

builder.WebHost.ConfigureKestrel(k =>
{
    k.AddServerHeader = false;
    k.Limits.MaxRequestBodySize = maxUploadBytes + 1024 * 1024; // 폼 필드 여유
});
builder.Services.Configure<FormOptions>(o => o.MultipartBodyLengthLimit = maxUploadBytes);
builder.Services.ConfigureHttpJsonOptions(o => Json.Apply(o.SerializerOptions));

// 로그인 쿠키 암호화 키를 data\keys에 보관 (서버를 다시 켜도 로그인 유지)
var dataProtection = builder.Services.AddDataProtection()
    .SetApplicationName("MapoKiosk.Server")
    .PersistKeysToFileSystem(new DirectoryInfo(paths.Keys));
if (OperatingSystem.IsWindows()) dataProtection.ProtectKeysWithDpapi(protectToLocalMachine: true);

builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(o =>
    {
        o.Cookie.Name = "mapo_admin";
        o.Cookie.HttpOnly = true;
        o.Cookie.SameSite = SameSiteMode.Strict;
        o.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest; // 센터 안 http 접속
        o.ExpireTimeSpan = TimeSpan.FromHours(12);
        o.SlidingExpiration = true;
        // API는 로그인 화면으로 보내지 않고 401/403 JSON
        o.Events.OnRedirectToLogin = c => Http.WriteError(c.Response, 401, "로그인이 필요해요.");
        o.Events.OnRedirectToAccessDenied = c => Http.WriteError(c.Response, 403, "이 작업을 할 권한이 없어요.");
        o.Events.OnValidatePrincipal = async c =>
        {
            // 비밀번호를 바꾸면 그 전에 만든 로그인은 모두 풀림
            var auth = c.HttpContext.RequestServices.GetRequiredService<AuthService>();
            if (c.Principal?.FindFirst("pwd")?.Value != auth.Stamp)
            {
                c.RejectPrincipal();
                await c.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            }
        };
    })
    // 엔지니어 포털: 쿠키 이름·암호화 목적이 달라서 관리 웹 쿠키와 서로 바꿔 쓸 수 없음
    .AddCookie(EngineerApi.Scheme, o =>
    {
        o.Cookie.Name = "mapo_engineer";
        o.Cookie.HttpOnly = true;
        o.Cookie.SameSite = SameSiteMode.Strict;
        o.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
        o.ExpireTimeSpan = TimeSpan.FromHours(12);
        o.SlidingExpiration = true;
        o.Events.OnRedirectToLogin = c => Http.WriteError(c.Response, 401, "엔지니어 로그인이 필요해요.");
        o.Events.OnRedirectToAccessDenied = c => Http.WriteError(c.Response, 403, "엔지니어 포털 권한이 없어요.");
        o.Events.OnValidatePrincipal = async c =>
        {
            var auth = c.HttpContext.RequestServices.GetRequiredService<EngineerAuth>();
            if (c.Principal?.FindFirst("pwd")?.Value != auth.Stamp || c.Principal?.FindFirst("role")?.Value != "engineer")
            {
                c.RejectPrincipal();
                await c.HttpContext.SignOutAsync(EngineerApi.Scheme);
            }
        };
    });
builder.Services.AddAuthorization(o => o.AddPolicy(EngineerApi.Policy, p => p
    .AddAuthenticationSchemes(EngineerApi.Scheme)
    .RequireAuthenticatedUser()
    .RequireClaim("role", "engineer")));

var app = builder.Build();
var log = app.Logger;

app.UseExceptionHandler(new ExceptionHandlerOptions { ExceptionHandler = Http.HandleException });
app.UseStatusCodePages(async sc =>
{
    var http = sc.HttpContext;
    if (http.Request.Path.StartsWithSegments("/api"))
        await Http.WriteError(http.Response, http.Response.StatusCode, Http.DefaultMessage(http.Response.StatusCode));
});

app.Use((ctx, next) =>
{
    var h = ctx.Response.Headers;
    h.XContentTypeOptions = "nosniff";
    h.XFrameOptions = "DENY";
    h["Referrer-Policy"] = "same-origin";
    if (!ctx.Request.Path.StartsWithSegments("/api") && !ctx.Request.Path.StartsWithSegments("/media"))
    {
        h.ContentSecurityPolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
                                  "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' blob:; " +
                                  "connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
    }
    return next(ctx);
});

// 관리 웹 (wwwroot) — 업데이트가 바로 보이도록 매번 확인, 한글이 깨지지 않게 charset 명시
var webTypes = new FileExtensionContentTypeProvider();
webTypes.Mappings[".html"] = "text/html; charset=utf-8";
webTypes.Mappings[".css"] = "text/css; charset=utf-8";
webTypes.Mappings[".js"] = "text/javascript; charset=utf-8";
webTypes.Mappings[".gs"] = "text/plain; charset=utf-8"; // 관리 웹에서 보여 주는 Apps Script 코드
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    ContentTypeProvider = webTypes,
    OnPrepareResponse = c => c.Context.Response.Headers.CacheControl = "no-cache",
});

// 광고 파일 — 키오스크 화면이 <img>/<video>로 바로 읽으므로 인증 없음
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(paths.Media),
    RequestPath = "/media",
    OnPrepareResponse = c =>
    {
        c.Context.Response.Headers.CacheControl = "public, max-age=604800";
        c.Context.Response.Headers.AccessControlAllowOrigin = "*";
    },
});

app.UseAuthentication();
app.UseAuthorization();

AuthApi.Map(app);
KioskApi.Map(app);
AdminApi.Map(app);
EngineerApi.Map(app);

// ---- 시작 안내 ----
var auth = app.Services.GetRequiredService<AuthService>();
var stores = app.Services.GetRequiredService<Stores>(); // 데이터 불러오기·기본 광고 넣기
LogsApi.PurgeKioskLogs(stores, paths, Clock.Now()); // 7일 지난 키오스크 로그

var version = Assembly.GetExecutingAssembly().GetName().Version?.ToString(3);
log.LogInformation("시립마포청소년센터 키오스크 관리 서버 {Version}", version);
log.LogInformation("데이터 폴더: {Data}", paths.Data);

if (string.IsNullOrEmpty(options.DeviceKey))
    log.LogError("appsettings.json에 Kiosk:DeviceKey가 비어 있어요. 키오스크와 직원 알림 앱이 연결할 수 없어요.");
else if (options.DeviceKey == KioskOptions.PlaceholderDeviceKey)
    log.LogWarning("[보안] DeviceKey가 아직 기본값({Key})이에요. appsettings.json에서 바꾸고, 키오스크·직원 알림 앱에도 같은 값을 넣어 주세요.", KioskOptions.PlaceholderDeviceKey);

if (!auth.HasCustomPassword)
{
    if (!auth.InitialPasswordConfigured)
        log.LogError("appsettings.json에 Kiosk:AdminPassword가 비어 있어서 관리 웹에 처음 로그인할 수 없어요.");
    else if (auth.UsingPlaceholderPassword)
        log.LogWarning("[보안] 관리 웹 비밀번호가 아직 처음 값({Password})이에요. 처음 로그인하면 바로 새 비밀번호로 바꾸게 돼요.", KioskOptions.PlaceholderAdminPassword);
    else
        log.LogWarning("관리 웹 비밀번호를 아직 바꾸지 않았어요. 처음 로그인하면 새 비밀번호로 바꾸게 돼요.");
}

var engineerAuth = app.Services.GetRequiredService<EngineerAuth>();
if (!engineerAuth.CanLogIn)
    log.LogWarning("엔지니어 포털(/engineer)은 꺼져 있어요. 쓰려면 appsettings.json의 Kiosk:EngineerPassword에 처음 비밀번호를 넣고 서버를 다시 시작해 주세요.");
else if (engineerAuth.UsingPlaceholderPassword)
    log.LogWarning("[보안] 엔지니어 포털 비밀번호가 아직 처음 값({Password})이에요. 처음 로그인하면 바로 새 비밀번호로 바꾸게 돼요.", KioskOptions.PlaceholderEngineerPassword);
else if (!engineerAuth.HasCustomPassword)
    log.LogWarning("엔지니어 포털 비밀번호를 아직 바꾸지 않았어요. 처음 로그인하면 새 비밀번호로 바꾸게 돼요.");

app.Lifetime.ApplicationStarted.Register(() =>
{
    var urls = app.Configuration["Urls"] ?? app.Configuration["urls"] ?? "http://0.0.0.0:5300";
    var port = Regex.Match(urls, @":(\d+)").Groups[1].Value;
    if (port.Length == 0) port = "5300";
    log.LogInformation("관리 웹: http://localhost:{Port}", port);
    foreach (var ip in NetInfo.LanAddresses())
        log.LogInformation("키오스크·직원 알림 앱에 넣을 서버 주소 후보: http://{Ip}:{Port}", ip, port);
});

try
{
    app.Run();
}
catch (IOException ex) when (ex.InnerException is Microsoft.AspNetCore.Connections.AddressInUseException || ex.Message.Contains("address already in use", StringComparison.OrdinalIgnoreCase))
{
    log.LogCritical("포트를 다른 프로그램이 쓰고 있어서 서버를 시작하지 못했어요. 이미 켜진 관리 서버가 있는지 확인해 주세요. ({Message})", ex.Message);
    return 1;
}
return 0;
