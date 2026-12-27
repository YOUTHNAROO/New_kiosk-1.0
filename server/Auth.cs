using System.Collections.Concurrent;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace MapoKiosk.Server;

/// <summary>X-Device-Key 검사 (키오스크 앱·직원 알림 앱)</summary>
public sealed class DeviceKeys(KioskOptions options)
{
    readonly byte[] expected = SHA256.HashData(Encoding.UTF8.GetBytes(options.DeviceKey ?? ""));
    readonly bool configured = options.DeviceKey is { Length: >= 24 } && options.DeviceKey != KioskOptions.PlaceholderDeviceKey;

    public bool IsValid(HttpRequest request)
    {
        if (!configured) return false;
        var key = request.Headers["X-Device-Key"].ToString();
        if (key.Length == 0) return false;
        // 길이가 달라도 같은 시간이 걸리도록 해시끼리 비교
        return CryptographicOperations.FixedTimeEquals(SHA256.HashData(Encoding.UTF8.GetBytes(key)), expected);
    }
}

/// <summary>관리 웹 비밀번호. 처음에는 appsettings.json의 AdminPassword, 바꾼 뒤에는 data\auth.json의 PBKDF2 해시.</summary>
public sealed class AuthService(KioskOptions options, AppPaths paths, ILogger<AuthService> log)
    : PasswordAuth(Path.Combine(paths.Data, "auth.json"), options.AdminPassword, KioskOptions.PlaceholderAdminPassword, "AdminPassword", log);

/// <summary>엔지니어 포털 비밀번호. 처음에는 appsettings.json의 EngineerPassword, 바꾼 뒤에는 data\engineer-auth.json의 PBKDF2 해시.</summary>
public sealed class EngineerAuth(KioskOptions options, AppPaths paths, ILogger<EngineerAuth> log)
    : PasswordAuth(Path.Combine(paths.Data, "engineer-auth.json"), options.EngineerPassword, KioskOptions.PlaceholderEngineerPassword, "EngineerPassword", log);

/// <summary>처음 비밀번호(설정 파일) → 첫 로그인 때 새 비밀번호로 바꾸게 하고 PBKDF2 해시로만 보관. 여러 번 틀리면 잠깐 잠금.</summary>
public abstract class PasswordAuth
{
    const int Iterations = 600_000;
    const int MaxFails = 5;
    static readonly TimeSpan LockTime = TimeSpan.FromMinutes(1);

    readonly object gate = new();
    readonly string path;
    readonly byte[] initialHash;
    readonly string initialStamp;
    readonly string initialPassword;
    readonly string placeholder;
    readonly ConcurrentDictionary<string, Attempt> attempts = new();
    AuthData? data;

    sealed class Attempt
    {
        public int Fails;
        public DateTime LockedUntil;
    }

    protected PasswordAuth(string path, string? initialPassword, string placeholder, string settingName, ILogger log)
    {
        this.path = path;
        this.placeholder = placeholder;
        this.initialPassword = initialPassword is { Length: >= 12 } && initialPassword != placeholder ? initialPassword : "";
        initialHash = SHA256.HashData(Encoding.UTF8.GetBytes(this.initialPassword));
        initialStamp = "init-" + Convert.ToHexStringLower(initialHash)[..16];
        if (File.Exists(path))
        {
            try
            {
                data = JsonSerializer.Deserialize<AuthData>(File.ReadAllBytes(path), Json.Disk);
                if (data is null || string.IsNullOrEmpty(data.Hash) || string.IsNullOrEmpty(data.Salt) || data.Iterations <= 0) data = null;
            }
            catch (Exception ex)
            {
                log.LogError(ex, "{File}을 읽지 못했어요. appsettings.json의 {Setting}로 로그인할 수 있어요.", Path.GetFileName(path), settingName);
                data = null;
            }
        }
    }

    public bool InitialPasswordConfigured => initialPassword.Length > 0;

    public bool HasCustomPassword
    {
        get { lock (gate) return data is not null; }
    }

    /// <summary>바꾼 비밀번호도, 설정 파일의 처음 비밀번호도 없으면 로그인할 수 없음</summary>
    public bool CanLogIn => HasCustomPassword || InitialPasswordConfigured;

    public bool UsingPlaceholderPassword => !HasCustomPassword && initialPassword == placeholder;

    public string Stamp
    {
        get { lock (gate) return data?.Stamp ?? initialStamp; }
    }

    public bool Verify(string password)
    {
        AuthData? d;
        lock (gate) d = data;
        var bytes = Encoding.UTF8.GetBytes(password);
        if (d is null)
            return InitialPasswordConfigured && CryptographicOperations.FixedTimeEquals(SHA256.HashData(bytes), initialHash);
        var salt = Convert.FromBase64String(d.Salt);
        var expected = Convert.FromBase64String(d.Hash);
        var actual = Rfc2898DeriveBytes.Pbkdf2(bytes, salt, d.Iterations, HashAlgorithmName.SHA256, expected.Length);
        return CryptographicOperations.FixedTimeEquals(actual, expected);
    }

    public string? ValidateNew(string current, string next)
    {
        if (next.Length < 8) return "새 비밀번호는 8자 이상으로 정해 주세요.";
        if (next.Length > 128) return "새 비밀번호가 너무 길어요. (128자 이하)";
        if (next == current) return "지금 비밀번호와 다른 비밀번호로 정해 주세요.";
        if (next == initialPassword || next == placeholder) return "처음 비밀번호와 다른 비밀번호로 정해 주세요.";
        return null;
    }

    public void SetPassword(string next)
    {
        var salt = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(Encoding.UTF8.GetBytes(next), salt, Iterations, HashAlgorithmName.SHA256, 32);
        var d = new AuthData
        {
            Iterations = Iterations,
            Salt = Convert.ToBase64String(salt),
            Hash = Convert.ToBase64String(hash),
            Stamp = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(12)),
            ChangedAt = Clock.Now(),
        };
        lock (gate)
        {
            AtomicFile.Write(path, JsonSerializer.SerializeToUtf8Bytes(d, Json.Disk));
            data = d;
        }
    }

    // ---- 비밀번호 여러 번 틀리면 1분 잠금 (IP별) ----

    public int LockedSeconds(string ip)
    {
        if (attempts.TryGetValue(ip, out var a) && a.LockedUntil > DateTime.UtcNow)
            return (int)Math.Ceiling((a.LockedUntil - DateTime.UtcNow).TotalSeconds);
        return 0;
    }

    public void RecordFailure(string ip)
    {
        var a = attempts.GetOrAdd(ip, _ => new Attempt());
        lock (a)
        {
            if (++a.Fails >= MaxFails)
            {
                a.Fails = 0;
                a.LockedUntil = DateTime.UtcNow + LockTime;
            }
        }
    }

    public void RecordSuccess(string ip) => attempts.TryRemove(ip, out _);
}

public static class AuthApi
{
    public const string Scheme = CookieAuthenticationDefaults.AuthenticationScheme;

    public static bool IsAdmin(HttpContext ctx, AuthService auth) =>
        ctx.User.Identity?.IsAuthenticated == true && auth.HasCustomPassword;

    static Task SignIn(HttpContext ctx, AuthService auth)
    {
        var identity = new ClaimsIdentity([new Claim(ClaimTypes.Name, "admin"), new Claim("pwd", auth.Stamp)], Scheme);
        return ctx.SignInAsync(Scheme, new ClaimsPrincipal(identity), new AuthenticationProperties { IsPersistent = true });
    }

    static string Ip(HttpContext ctx) => ctx.Connection.RemoteIpAddress?.ToString() ?? "?";

    public static void Map(WebApplication app)
    {
        app.MapPost("/api/auth/login", async (HttpContext ctx, AuthService auth, ILogger<AuthService> log) =>
        {
            var ip = Ip(ctx);
            var wait = auth.LockedSeconds(ip);
            if (wait > 0) return Http.Error(429, $"비밀번호를 여러 번 틀렸어요. {wait}초 뒤에 다시 해 주세요.");
            var body = await Http.ReadObject(ctx.Request);
            var password = J.Str(body?["password"]) ?? "";
            if (password.Length == 0) return Http.Error(400, "비밀번호를 입력해 주세요.");
            if (!auth.Verify(password))
            {
                auth.RecordFailure(ip);
                log.LogWarning("관리 웹 로그인 실패 ({Ip})", ip);
                await Task.Delay(400);
                return Http.Error(401, "비밀번호가 맞지 않아요.");
            }
            auth.RecordSuccess(ip);
            await SignIn(ctx, auth);
            log.LogInformation("관리 웹 로그인 ({Ip})", ip);
            return Results.Json(new { ok = true, mustChangePassword = !auth.HasCustomPassword });
        });

        app.MapGet("/api/auth/me", (HttpContext ctx, AuthService auth) =>
            ctx.User.Identity?.IsAuthenticated == true
                ? Results.Json(new { loggedIn = true, mustChangePassword = !auth.HasCustomPassword })
                : Http.Error(401, "로그인이 필요해요."));

        app.MapPost("/api/auth/logout", async (HttpContext ctx) =>
        {
            await ctx.SignOutAsync(Scheme);
            return Results.Json(new { ok = true });
        });

        app.MapPost("/api/auth/password", async (HttpContext ctx, AuthService auth, ILogger<AuthService> log) =>
        {
            if (ctx.User.Identity?.IsAuthenticated != true) return Http.Error(401, "로그인이 필요해요.");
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
            await SignIn(ctx, auth); // 이 브라우저는 계속 로그인, 다른 곳은 로그아웃됨
            log.LogInformation("관리 웹 비밀번호를 바꿨어요 ({Ip})", ip);
            return Results.Json(new { ok = true });
        });
    }
}
