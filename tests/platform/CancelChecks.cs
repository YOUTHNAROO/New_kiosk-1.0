using MapoKiosk;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

internal static class CancelChecks
{
    static void Check(bool ok, string label)
    {
        if (!ok) throw new Exception("Failed: " + label);
    }

    sealed class Receiver : HttpMessageHandler
    {
        internal List<string> Requests = [];
        internal string Mode = "ok";
        internal string Url = "https://example.invalid/enroll/cancel";
        internal bool Valid = true;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var body = await request.Content!.ReadFromJsonAsync<JsonObject>(cancellationToken: ct) ?? throw new Exception();
            Requests.Add(body.ToJsonString());
            Valid &= request.Method == HttpMethod.Post && request.RequestUri!.AbsoluteUri == Url
                && request.Headers.Authorization?.Scheme == "Bearer"
                && request.Headers.GetValues("Idempotency-Key").Single() == (string?)body["requestId"]
                && (string?)body["memberId"] == "M" && (string?)body["centerId"] == "116"
                && (int)body["amount"]! == 1000 && body["approvals"]!.AsArray().Sum(x => (int)x!["amount"]!) == 1000
                && !Requests.Last().Contains("private-name");
            if (Mode == "timeout") throw new TaskCanceledException();
            if (Mode == "empty") return new(HttpStatusCode.NoContent);
            body["ok"] = true;
            body["status"] = "cancelled";
            if (Mode == "wrong") body["memberId"] = "wrong";
            return new(HttpStatusCode.OK) { Content = JsonContent.Create(body) };
        }
    }

    public static async Task Run(KioskConfig cfg)
    {
        Check(PaperStatus.Query.SequenceEqual(new byte[] { 16, 4, 4 }), "serial query");
        Check(PaperStatus.Serial(0x12) == PaperState.Ready && PaperStatus.Serial(0x1e) == PaperState.Low &&
              PaperStatus.Serial(0x72) == PaperState.Empty && PaperStatus.Serial(0x7e) == PaperState.Empty, "roll states");
        foreach (var value in new[] { -1, 0, 0xff, 0x16, 0x32, 0x52, 0x13 })
            Check(PaperStatus.Serial(value) == PaperState.Unknown, "invalid status");
        Check(PaperStatus.Driver(3, 2, 0, false) == PaperState.Low && PaperStatus.Driver(0, 4, 0, false) == PaperState.Empty &&
              PaperStatus.Driver(3, 2, 16, false) == PaperState.Empty && PaperStatus.Driver(2, 2, 0, true) == PaperState.Fault &&
              PaperStatus.Driver(0, 0, 0, false) == PaperState.Unknown && PaperStatus.Driver(2, 2, 0, false) == PaperState.Ready, "driver");
        Console.WriteLine("Printer serial and driver paper, low, empty, offline and unknown OK");

        cfg.Member.Mode = "platform";
        var pf = cfg.Member.Platform;
        pf.AutoCancel = pf.Write = true;
        pf.CenterId = "116";
        pf.CancelKey = Guid.NewGuid().ToString("N");
        pf.CancelUrl = "https://example.invalid/enroll/cancel";
        var config = new ConfigStore(new KioskSettings());
        config.SaveLocal(cfg);
        Check(!File.ReadAllText(ConfigStore.FilePath).Contains(pf.CancelKey) && cfg.Masked().Member.Platform.CancelKey == "" &&
              new ConfigStore(new KioskSettings()).Current.Member.Platform.CancelKey == pf.CancelKey, "cancel key storage");
        var edited = cfg.Masked();
        edited.Member.Platform.CancelUrl += "/other";
        edited.KeepSecretsFrom(cfg);
        Check(edited.Member.Platform.CancelKey == "" && edited.Validate() != null, "changed destination");
        Check(!EnrollmentCancel.ValidUrl("http://example.invalid/cancel") && !EnrollmentCancel.ValidUrl("https://example.invalid/cancel?key=1"), "target");
        var store = new PaymentStore();
        var handler = new Receiver();
        using var client = new HttpClient(handler);
        var cancel = new EnrollmentCancel(store, client);
        string Add(string group, bool split = false, bool saved = true)
        {
            var row = store.Add(Guid.NewGuid().ToString("N"), split ? 500 : 1000, "item", "card",
                new JsonObject { ["id"] = "M", ["name"] = "private-name" }, null, new JsonObject
                {
                    ["platform"] = true, ["platformSaved"] = saved, ["paymentMethod"] = "card",
                    ["registrationGroup"] = group, ["registrationTotal"] = 1000, ["split"] = split, ["receiptNo"] = "TR-1",
                    ["centerId"] = "116", ["platformOrigin"] = pf.Origin, ["originalKiosk"] = cfg.Kiosk.Id
                });
            return (string)row["id"]!;
        }
        async Task Apply(string id, string expected)
        {
            await cancel.SyncAsync(id, cfg, default);
            Check((string?)store.Get(id)?["memberSync"] == expected, expected);
        }

        var id = Add(Guid.NewGuid().ToString("N"));
        Check(store.BeginCancellation(id), "start");
        try { await cancel.SyncAsync(id, cfg, default); throw new Exception("unconfirmed card"); }
        catch (KioskException) { }
        Check(handler.Requests.Count == 0, "no write on pending");
        store.MarkCancelled(id);
        await Apply(id, "done");
        await Apply(id, "done");
        Check(handler.Requests.Count == 1 && !store.BeginCancellation(id), "no repeat");
        var key = Guid.NewGuid().ToString("N");
        var one = Add(key, true);
        var two = Add(key, true);
        store.MarkCancelled(two);
        await Apply(two, "waiting");
        Check(handler.Requests.Count == 1, "partial split");
        store.MarkCancelled(one);
        await Apply(one, "done");
        Check(handler.Requests.Count == 2 && (string?)store.Get(two)?["memberSync"] == "done", "second split");
        var stored = 0;
        var integrated = new EnrollmentCancel(store, client, receipt =>
        {
            if (receipt == "TR-1") stored++;
            return Task.CompletedTask;
        });
        var remote = pf.CancelUrl;
        var oldServer = cfg.Server.Url;
        pf.CancelUrl = "https://example.invalid/api/gymus/enrollments/cancel";
        cfg.Server.Url = "https://wrong.invalid";
        var test = Add(Guid.NewGuid().ToString("N"));
        store.MarkCancelled(test);
        await integrated.SyncAsync(test, cfg, default);
        Check(stored == 0 && handler.Requests.Count == 2, "different server");
        cfg.Server.Url = "https://example.invalid";
        test = Add(Guid.NewGuid().ToString("N"));
        store.MarkCancelled(test);
        handler.Url = pf.CancelUrl;
        await integrated.SyncAsync(test, cfg, default);
        Check(stored == 1 && (string?)store.Get(test)?["memberSync"] == "done", "publish matching cancellations");
        cfg.Server.Url = oldServer;
        pf.CancelUrl = handler.Url = remote;
        foreach (var mode in new[] { "wrong", "empty", "timeout" })
        {
            handler.Mode = mode;
            var bad = Add(Guid.NewGuid().ToString("N"));
            store.MarkCancelled(bad);
            await Apply(bad, "unconfirmed");
            handler.Mode = "ok";
            await Apply(bad, "done");
            Check(handler.Requests[^2] == handler.Requests[^1], "same request on explicit retry");
        }
        int n = handler.Requests.Count;
        foreach (var bad in new[] { Add(""), Add(Guid.NewGuid().ToString("N"), true), Add(Guid.NewGuid().ToString("N"), false, false) })
        {
            store.MarkCancelled(bad);
            await Apply(bad, "manual");
        }
        var off = Add(Guid.NewGuid().ToString("N"));
        store.MarkCancelled(off);
        pf.Write = false;
        await Apply(off, "manual");
        pf.Write = true;
        pf.CenterId = "117";
        await Apply(off, "manual");
        Check(handler.Valid && n == handler.Requests.Count, "manual cases must not call platform");
        Check((string?)new PaymentStore().Get(one)?["memberSync"] == "done", "reopened");
        Console.WriteLine("Enrollment cancellation: full, split, idempotency, storage, mismatch, timeout and write gate OK");
    }
}
