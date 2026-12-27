namespace MapoKiosk.Server;

// 출구는 도면의 문 번호에 연결한다. 단말 위치 및 경로는 기기별 wayfinding에 둔다.
internal static class ExitPlans
{
    internal static long Version(KiosksData d) => J.Long(d.ExitPlan?["version"]) ?? 0;

    static string? Validate(string floor, JsonArray? exits)
    {
        if (Original["floors"]?[floor] is not JsonObject info ||
            info["doors"] is not JsonValue n || !n.TryGetValue<int>(out var doors) ||
            exits is null || exits.Count != info["exits"]?.AsArray().Count)
            return "설치 층과 출구 개수를 확인하세요.";
        var seen = new HashSet<int>();
        foreach (var item in exits)
        {
            if (item is not JsonObject e || e.Count != 4 ||
                e["door"] is not JsonValue d || !d.TryGetValue<int>(out var door) ||
                door < 0 || door >= doors || !seen.Add(door) ||
                e["direction"] is not JsonValue r || !r.TryGetValue<int>(out var dir) || dir is < 0 or > 7 ||
                e["kind"] is not JsonValue k || !k.TryGetValue<string>(out var type) || type is not ("exit" or "emergency") ||
                e["label"] is not JsonValue l || !l.TryGetValue<string>(out var name) ||
                string.IsNullOrWhiteSpace(name) || name.Length > 16 || name.Any(char.IsControl))
                return "서로 다른 문을 선택하고 출구 이름, 종류, 방향을 확인하세요.";
        }
        return null;
    }

    // tests/plan.cjs에서 config/floors.js의 원본 출구와 일치하는지 대조한다.
    static readonly JsonObject Original = LoadOriginal();

    static JsonObject LoadOriginal()
    {
        using var stream = typeof(ExitPlans).Assembly.GetManifestResourceStream("OriginalPlan.json");
        return JsonNode.Parse(stream!)!.AsObject();
    }

    static JsonArray? Entries(JsonNode? plan, string floor) =>
        J.At(plan, "floors", floor) as JsonArray ?? J.At(Original, "floors", floor, "exits") as JsonArray;

    internal static bool Sync(KiosksData d, KioskRecord k)
    {
        if (k.Settings == null) return false;
        var local = k.Settings["wayfinding"] as JsonObject;
        if (JsonNode.DeepEquals(local?["shared"], d.ExitPlan)) return false;
        var map = local?.DeepClone() as JsonObject ?? Original["station"]!.DeepClone().AsObject();
        var key = J.Str(map["floor"]) ?? "";
        var prior = Entries(map["shared"], key);
        var next = Entries(d.ExitPlan, key);
        // 현재 설치 층의 도착점이 변경된 경우 이전 확인을 이어받지 않는다.
        if (map["routes"] is JsonArray routes)
        {
            for (int i = 0; i < routes.Count; i++)
            {
                var a = i < prior?.Count ? prior[i] : null;
                var b = i < next?.Count ? next[i] : null;
                if (!JsonNode.DeepEquals(a, b) && routes[i] is JsonObject route) route["verified"] = false;
            }
        }
        map["shared"] = d.ExitPlan?.DeepClone();
        k.Settings["wayfinding"] = map;
        k.Settings["revision"] = Math.Max(Clock.UnixMs(), Math.Max(KioskLogic.Revision(k.Settings), k.ReportedRevision)+1);
        return true;
    }

    public static void Register(RouteGroupBuilder group)
    {
        group.MapGet("/exit-plan", (Stores s) => Results.Json(s.Kiosks.Read(d =>
            d.ExitPlan?.DeepClone() ?? new JsonObject { ["version"] = 0, ["floors"] = new JsonObject() })));

        group.MapPut("/exit-plan", async (HttpContext ctx, Stores s, EventHub hub) =>
        {
            var body = await Http.ReadObject(ctx.Request);
            var floor = J.Str(body?["floor"]) ?? "";
            var exits = body?["exits"] as JsonArray;
            if (body?["version"] is not JsonValue v || !v.TryGetValue<long>(out var expected))
                return Http.Error(400, "공통 출구 버전을 확인하세요.");
            if (Validate(floor, exits) is string error) return Http.Error(400, error);
            var changed = new List<KioskSummary>();
            var plan = s.Kiosks.Update(d =>
            {
                if (Version(d) != expected) return null;
                var floors = d.ExitPlan?["floors"]?.DeepClone() as JsonObject ?? new JsonObject();
                if (JsonNode.DeepEquals(floors[floor], exits)) return d.ExitPlan!.DeepClone();
                floors[floor] = exits!.DeepClone();
                d.ExitPlan = new JsonObject { ["version"] = expected + 1, ["floors"] = floors };
                foreach (var k in d.Items)
                    if (Sync(d, k)) changed.Add(KioskLogic.Summary(k, Clock.Now()));
                return d.ExitPlan.DeepClone();
            });
            if (plan == null) return Http.Error(409, "다른 운영자가 먼저 저장했습니다. 새로고침 후 다시 확인하세요.");
            foreach (var item in changed) hub.Publish("kioskStatus", item, adminOnly: true);
            return Results.Json(new { plan, kiosks = changed });
        });
    }
}
