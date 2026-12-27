using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json.Nodes;
using MapoKiosk;
using MapoKiosk.Server;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

// Loopback only. Real Windows stores and request bodies, Kestrel routes, server storage and
// Code.gs. Substitute the external Gymus service, Google transport and physical sheet cells.
internal static class FlowChecks
{
    static void Check(bool ok, string title)
    {
        if (!ok) throw new Exception(title);
    }

    public static async Task Run(string root)
    {
        using var signingKey = RSA.Create(2048);
        var request = new CertificateRequest("CN=localhost", signingKey, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        var names = new SubjectAlternativeNameBuilder();
        names.AddIpAddress(IPAddress.Loopback);
        request.CertificateExtensions.Add(names.Build());
        using var certificate = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddHours(-1), DateTimeOffset.UtcNow.AddHours(1));
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { Args = [] });
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Loopback, 0, x => x.UseHttps(certificate)));
        var stores = new Stores(new AppPaths(root, "server"), NullLogger<Stores>.Instance);
        KioskSettings.DataDir = Directory.CreateDirectory(Path.Combine(root, "kiosk")).FullName;
        var cfg = new KioskConfig();
        string kiosk = cfg.Kiosk.Id;
        var pf = cfg.Member.Platform;
        cfg.Member.Mode = "platform";
        pf.Write = pf.AutoCancel = true;
        pf.CenterId = "116";
        pf.CancelKey = Guid.NewGuid().ToString("N");

        string receipt = CancelOrder.Day(DateTimeOffset.UtcNow) + "0001";
        var reference = new CancelOrder("enroll-" + Guid.NewGuid().ToString("N"), kiosk, pf.CenterId, receipt, "M0003", 900,
            [new("A01", 900, DateTimeOffset.Now, DateTimeOffset.Now, false)]);
        var options = new CancelOptions
        {
            Mode = "Live", ApiRoot = "https://test.invalid/api/", CenterId = pf.CenterId, UserId = "service",
            SourceUserId = "KIOSK", Ip = "127.0.0.1", ManagerToken = Guid.NewGuid().ToString("N"),
            MemberReadToken = Guid.NewGuid().ToString("N"), NormalTransition = "001", NormalTrsType = "N",
            Devices = { [kiosk] = pf.CancelKey }
        };
        var gymus = new Provider(reference, "single");
        using var external = new HttpClient(gymus);
        var service = new GymusCancellation(options, Path.Combine(root, "journal"), external,
            o => stores.Payments.Read(p => o.Matches(p.Items)), () => DateTimeOffset.UtcNow);
        var transport = new SheetsTransport();
        using var sheets = new GoogleSheets(stores, NullLogger<GoogleSheets>.Instance, transport);
        builder.Services.AddSingleton(stores);
        builder.Services.AddSingleton<EventHub>();
        builder.Services.AddSingleton(sheets);
        await using var app = builder.Build();
        var group = app.MapGroup("/api/kiosk");
        PaymentsApi.MapKiosk(group);
        GuestbookApi.MapKiosk(group);
        service.MapEndpoint(app);

        await app.StartAsync();
        cfg.Server.Url = app.Urls.Single();
        pf.CancelUrl = cfg.Server.Url + "/api/gymus/enrollments/cancel";
        using var local = new HttpClient(new SocketsHttpHandler
        {
            UseProxy = false, AllowAutoRedirect = false,
            SslOptions = { CertificateChainPolicy = new X509ChainPolicy
            {
                TrustMode = X509ChainTrustMode.CustomRootTrust, CustomTrustStore = { certificate },
                DisableCertificateDownloads = true, RevocationMode = X509RevocationMode.NoCheck
            } }
        }) { BaseAddress = new Uri(cfg.Server.Url) };

        Task<HttpResponseMessage> Send(HttpMethod m, string path, object? data) =>
            local.SendAsync(new HttpRequestMessage(m, path) { Content = JsonContent.Create(data) });
        var payments = new PaymentStore();
        var id = (string)payments.Add("A01", 900, "course", "card", new JsonObject { ["id"] = reference.MemberId }, null,
            new JsonObject
            {
                ["platform"] = true, ["platformSaved"] = true, ["paymentMethod"] = "card", ["originalKiosk"] = kiosk,
                ["registrationGroup"] = reference.RequestId[7..], ["registrationTotal"] = 900, ["split"] = false,
                ["centerId"] = pf.CenterId, ["platformOrigin"] = pf.Origin, ["receiptNo"] = receipt
            })["id"]!;
        await payments.SyncAsync(Send, kiosk);
        Check(payments.BeginCancellation(id), "card cancellation start");
        payments.MarkCancelled(id);
        var enrollment = new EnrollmentCancel(payments, local, number => payments.SyncAsync(Send, kiosk, number));
        await enrollment.SyncAsync(id, cfg, default);
        await payments.SyncAsync(Send, kiosk);
        Check(stores.Payments.Read(p => p.Items.Single().MemberSync == "done") && gymus.Reversed == 1 &&
            gymus.Final == 1 && (string?)new PaymentStore().Get(id)?["memberSync"] == "done", "kiosk to Gymus round trip");

        var guest = new JsonObject
        {
            ["localId"] = "CM-" + Guid.NewGuid().ToString("N"), ["consent"] = true, ["name"] = "시험",
            ["guardianPhone"] = "private-guardian", ["memberId"] = "private-member",
            ["answers"] = new JsonObject { ["want"] = new JsonArray("휴식", "대화") }
        };
        new GuestbookStore().Add(guest.DeepClone().AsObject(), kiosk);
        var visits = new GuestbookStore();
        visits.Add(guest.DeepClone().AsObject(), kiosk);
        Check(visits.Pending == 1, "same application after lost device acknowledgement");
        await visits.SyncAsync(async (method, path, body) =>
        {
            using var accepted = await Send(method, path, body);
            accepted.EnsureSuccessStatusCode();
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(new { id = "other" }) };
        });
        Check(visits.Pending == 1, "wrong receipt remains pending");
        await visits.SyncAsync((_, _, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent("not a receipt")
        }));
        Check(visits.Pending == 1, "invalid reply remains pending without interrupting payments");
        await visits.SyncAsync(Send);
        Check(visits.Pending == 0 && stores.Guestbook.Read(g => g.Items.Count == 1), "one entry after retry");
        Check(sheets.Update(new JsonObject
        {
            ["enabled"] = true, ["webAppUrl"] = "https://script.google.com/macros/s/TEST/exec", ["token"] = transport.Key
        }) == null, "sheet settings");
        Check((await sheets.TestAsync(default)).Ok && transport.Rows == 0, "read-only connection check");
        var lost = await sheets.SyncAsync(true, default);
        Check(!lost.Ok && sheets.Status().Pending == 1 && transport.Rows == 1, "lost Google acknowledgement");
        var retry = await sheets.SyncAsync(true, default);
        Check(retry is { Ok:true, Sent:1, Appended:0 } && sheets.Status().Pending == 0 && transport.Rows == 1,
            "duplicate Google acknowledgement");
        var queue = Path.Combine(KioskSettings.DataDir, "guestbook.json");
        foreach (var invalid in new[] { "[{", "null", "[null]", "[{}]" })
        {
            File.WriteAllText(queue, invalid);
            var damaged = new GuestbookStore();
            try
            {
                damaged.Add(guest.DeepClone().AsObject(), kiosk);
                throw new Exception("accepted application into damaged queue");
            }
            catch (KioskException) { }
            await damaged.SyncAsync((_, _, _) => throw new Exception("sent damaged queue"));
            Check(File.ReadAllText(queue) == invalid, "preserve damaged guestbook");
        }
        await app.StopAsync();
        Console.WriteLine("HTTPS loopback: Windows cancellation -> server ledger -> Gymus readback and device completion OK");
        Console.WriteLine("HTTPS loopback: device restart -> guestbook -> Code.gs lost reply -> one stored row OK");
    }

    sealed class SheetsTransport : HttpMessageHandler
    {
        public readonly string Key = Guid.NewGuid().ToString("N");
        public int Rows;
        bool loseFirst = true;
        readonly Process process;

        public SheetsTransport()
        {
            var start = new ProcessStartInfo("node")
            {
                UseShellExecute = false, RedirectStandardInput = true, RedirectStandardOutput = true,
                ArgumentList = { "tests/comma.cjs", "--pipe" }
            };
            start.Environment["COMMA_UNIT_KEY"] = Key;
            process = Process.Start(start)!;
        }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            string body = request.Content == null ? "get" : await request.Content.ReadAsStringAsync(ct);
            Check(!body.Contains("private-"), "unnecessary data sent to sheet");
            await process.StandardInput.WriteLineAsync(body);
            var line = await process.StandardOutput.ReadLineAsync(ct).AsTask().WaitAsync(TimeSpan.FromSeconds(6));
            var data = JsonNode.Parse(line!)!;
            Rows = (int)data["rows"]!;
            if (Rows == 1 && loseFirst) { loseFirst = false; throw new HttpRequestException("acknowledgement lost"); }
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(data["result"]) };
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                process.StandardInput.Close();
                if (!process.WaitForExit(3000)) process.Kill();
                process.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
