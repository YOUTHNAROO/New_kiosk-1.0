using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace MapoKiosk.Server;

// Secrets belong to the service account environment, never the kiosk's shared settings.
internal sealed class CancelOptions
{
    public string Mode { get; set; } = "Off";
    public string ApiRoot { get; set; } = "";
    public string CenterId { get; set; } = "";
    public string UserId { get; set; } = "";
    public string Ip { get; set; } = "";
    public string ManagerToken { get; set; } = "";
    public string MemberReadToken { get; set; } = "";
    public string CompanyType { get; set; } = "";
    public string DbPhpFile { get; set; } = "";
    public string SourceUserId { get; set; } = "";
    public string NormalTransition { get; set; } = "";
    public string NormalTrsType { get; set; } = "";
    public Dictionary<string, string> Devices { get; set; } = new();

    public bool Configured => Mode is "Check" or "Live" &&
        Uri.TryCreate(ApiRoot, UriKind.Absolute, out var url) && url.Scheme == Uri.UriSchemeHttps &&
        url.UserInfo == "" && url.Query == "" && url.Fragment == "" && url.AbsolutePath.EndsWith("/api/") &&
        System.Net.IPAddress.TryParse(Ip, out _) &&
        new[] { UserId, CenterId, ManagerToken, MemberReadToken, SourceUserId, NormalTransition, NormalTrsType }
            .All(v => !string.IsNullOrWhiteSpace(v) && !v.Any(char.IsControl)) &&
        ManagerToken != MemberReadToken && NormalTransition is not ("014" or "005" or "012" or "015" or "011");
}

internal sealed record CardReversal(string ApprovalNo, int Amount, DateTimeOffset ApprovedAt, DateTimeOffset CancelledAt, bool Culture);
internal sealed record CancelOrder(string RequestId, string KioskId, string CenterId, string ReceiptNo,
    string MemberId, int Amount, CardReversal[] Approvals)
{
    static readonly TimeSpan Seoul = TimeSpan.FromHours(9);
    internal static string Day(DateTimeOffset time) => time.ToOffset(Seoul).ToString("yyyyMMdd", CultureInfo.InvariantCulture);
    internal string Date => ReceiptNo[..8];
    internal bool Valid(DateTimeOffset now) =>
        Regex.IsMatch(RequestId ?? "", @"\Aenroll-[0-9a-f]{32}\z") &&
        Regex.IsMatch(KioskId ?? "", @"\A[A-Za-z0-9-]{2,32}\z") &&
        Regex.IsMatch(CenterId ?? "", @"\A[A-Za-z0-9_-]{1,32}\z") &&
        Regex.IsMatch(ReceiptNo ?? "", @"\A[0-9]{12,18}\z") &&
        Regex.IsMatch(MemberId ?? "", @"\A[A-Za-z0-9_-]{1,64}\z") && Amount > 0 &&
        Approvals is { Length: 1 or 2 } && Approvals.All(a => a != null && a.Amount > 0 &&
            Regex.IsMatch(a.ApprovalNo ?? "", @"\A[A-Za-z0-9-]{1,24}\z") && Day(a.ApprovedAt) == Date &&
            a.CancelledAt >= a.ApprovedAt && a.CancelledAt <= now.AddMinutes(2)) &&
        Approvals.Sum(a => (long)a.Amount) == Amount &&
        Approvals.Select(a => a.ApprovalNo).Distinct().Count() == Approvals.Length &&
        Approvals.Select(a => a.Culture).Distinct().Count() == Approvals.Length;

    internal bool Matches(IEnumerable<PaymentRow> payments)
    {
        var rows = payments.Where(x => x.KioskId == KioskId && x.ReceiptNo == ReceiptNo).ToList();
        return rows.Count == Approvals.Length && Approvals.All(a => rows.Count(x =>
            !x.Demo && x.Platform && x.PlatformSaved == true && x.Status == "cancelled" && !x.CancelPending &&
            x.MemberId == MemberId && x.Amount == a.Amount && x.ApprovalNo == a.ApprovalNo &&
            x.ApprovedAt == a.ApprovedAt && x.CancelledAt == a.CancelledAt) == 1);
    }
}

internal sealed class CancelHold(string reason) : Exception(reason);

// A write-ahead record is saved *before* each remote mutation. No card, member or auth data in the journal.
internal sealed record CancelJournal(string Fingerprint, string Stage);
internal sealed record CancelOutcome(int Code, string Status);

internal sealed class GymusCancellation(CancelOptions options, string directory, HttpClient http,
    Func<CancelOrder, bool> knownPayment, Func<DateTimeOffset> now)
{
    const string Route = "/api/gymus/enrollments/cancel";
    readonly SemaphoreSlim gate = new(1, 1);
    static readonly JsonSerializerOptions Strict = new(JsonSerializerDefaults.Web)
    {
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        RespectNullableAnnotations = true, RespectRequiredConstructorParameters = true, MaxDepth = 6
    };
    static string Hash(string text) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)));

    internal static void Map(WebApplication app)
    {
        var cfg = app.Configuration.GetSection("GymusCancellation").Get<CancelOptions>() ?? new();
        var stores = app.Services.GetRequiredService<Stores>();
        var folder = Path.Combine(app.Services.GetRequiredService<AppPaths>().Data, "enrollment-cancellations");
        var http = new HttpClient(new SocketsHttpHandler
        {
            AllowAutoRedirect = false, UseCookies = false, ConnectTimeout = TimeSpan.FromSeconds(4),
            PooledConnectionLifetime = TimeSpan.FromMinutes(3)
        }) { Timeout = TimeSpan.FromSeconds(6), MaxResponseContentBufferSize = 2_097_152 };
        app.Lifetime.ApplicationStopped.Register(http.Dispose);
        var service = new GymusCancellation(cfg, folder, http,
            x => stores.Payments.Read(d => x.Matches(d.Items)), () => DateTimeOffset.UtcNow);
        service.MapEndpoint(app);
    }

    internal void MapEndpoint(WebApplication app)
    {
        app.MapPost(Route, Task<IResult> (HttpContext ctx) => Handle(ctx, app.Logger))
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(8192));
    }

    internal async Task<IResult> Handle(HttpContext ctx, ILogger log)
    {
        var r = ctx.Request;
        ctx.Response.Headers.CacheControl = "no-store";
        if (!r.IsHttps || !options.Configured) return Results.StatusCode(503);
        if (!r.HasJsonContentType() || r.ContentLength is not (> 0 and <= 8192)) return Results.BadRequest();
        CancelOrder? order;
        try { order = await JsonSerializer.DeserializeAsync<CancelOrder>(r.Body, Strict, ctx.RequestAborted); }
        catch (JsonException) { return Results.BadRequest(); }
        if (order == null || !order.Valid(now()) || r.Headers["Idempotency-Key"].ToString() != order.RequestId)
            return Results.BadRequest();
        if (order.CenterId != options.CenterId || !options.Devices.TryGetValue(order.KioskId, out var key) ||
            string.IsNullOrWhiteSpace(key) || key.Length < 32 || key == options.ManagerToken || key == options.MemberReadToken ||
            options.Devices.Values.Count(x => x == key) != 1 ||
            !CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes("Bearer " + key), Encoding.UTF8.GetBytes(r.Headers.Authorization.ToString())))
            return Results.Unauthorized();

        var result = await Run(order);
        log.LogInformation("수강 취소 {Kiosk} {Stage}", order.KioskId, result.Status);
        return result.Code == 200
            ? Results.Json(new { ok = true, status = "cancelled", order.RequestId, order.CenterId, order.ReceiptNo, order.MemberId, order.Amount })
            : Results.Json(new { ok = false, status = result.Status }, statusCode: result.Code);
    }

    internal async Task<CancelOutcome> Run(CancelOrder order)
    {
        if (!await gate.WaitAsync(TimeSpan.FromSeconds(2))) return new(409, "busy");
        try
        {
            if (!options.Configured || !order.Valid(now()) || order.CenterId != options.CenterId) return new(409, "invalid");
            Directory.CreateDirectory(directory);
            using var lease = new FileStream(Path.Combine(directory, "write.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
            string receipt = Hash(order.CenterId + "/" + order.ReceiptNo);
            string target = Path.Combine(directory, receipt + ".json");
            string request = Path.Combine(directory, Hash(order.RequestId) + ".id");
            string fingerprint = Hash(JsonSerializer.Serialize(order) + "|" + options.ApiRoot);
            if (File.Exists(request) && File.ReadAllText(request) != fingerprint) return new(409, "request_conflict");
            var journal = File.Exists(target)
                ? JsonSerializer.Deserialize<CancelJournal>(File.ReadAllText(target)) ?? throw new CancelHold("journal_error") : null;
            if (journal != null && journal.Fingerprint != fingerprint) return new(409, "receipt_conflict");
            if (journal?.Stage == "done") return new(200, "cancelled");
            if (!knownPayment(order)) return new(409, "payment_mismatch");

            void Save(string stage)
            {
                var temp = target + ".tmp";
                using (var f = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    JsonSerializer.Serialize(f, new CancelJournal(fingerprint, stage));
                    f.Flush(true);
                }
                File.Move(temp, target, true);
            }

            // Once accepted, finish reconciliation even if the kiosk times out or goes offline.
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(35));
            var provider = new GymusSales(options, http, order, timeout.Token);
            if (journal == null)
            {
                if (order.Date != CancelOrder.Day(now()) || order.Approvals.Any(a => CancelOrder.Day(a.CancelledAt) != order.Date))
                    return new(409, "other_day");
                var plan = await provider.Prepare();
                if (options.Mode != "Live") return new(409, "checked_only");
                if (order.Date != CancelOrder.Day(now()) || !knownPayment(order)) return new(409, "recheck");
                if (!File.Exists(request)) File.WriteAllText(request, fingerprint);
                await provider.Execute(plan, stage =>
                {
                    if (order.Date != CancelOrder.Day(now())) throw new CancelHold("day_changed");
                    Save(stage);
                });
                Save("verify");
            }
            else if (journal.Stage is not ("final_sent" or "verify"))
            {
                // A partial payment update cannot safely be replayed.
                return new(409, "manual_reconciliation");
            }
            await provider.Confirm();
            Save("done");
            return new(200, "cancelled");
        }
        catch (CancelHold ex) { return new(409, ex.Message); }
        catch (Exception) { return new(503, "unconfirmed"); }
        finally { gate.Release(); }
    }
}
