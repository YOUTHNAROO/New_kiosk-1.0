using System.Globalization;
using System.Net.Http.Headers;
using System.Text;
using System.Text.RegularExpressions;

namespace MapoKiosk.Server;

/// <summary>시트·CSV 한 덩어리: 열 이름 + 줄들</summary>
public sealed record SheetTable(string[] Header, List<object[]> Rows);

/// <summary>콤마 방명록: 시트·CSV 줄 만들기, 날짜 거르기, 보유기간 정리</summary>
public static class GuestbookLogic
{
    /// <summary>고정 열. 그 뒤에 설문 문항 제목 열, 맨 끝에 방명록 ID.</summary>
    public static readonly string[] FixedColumns =
        ["타임스탬프", "이름", "성별", "나이", "생년월일", "연락처", "보호자 연락처", "개인정보 동의", "키오스크", "확인 방법"];
    public const string IdColumn = "방명록 ID";
    const int PhoneCol = 5, GuardianCol = 6;

    /// <summary>구글 폼 시절 설문 — 설정에 설문이 없는 키오스크와 answers가 없는 예전 방명록의 제목 찾기용</summary>
    public static readonly List<(string Id, string Title)> DefaultSurvey =
    [
        ("want", "콤마에서 시간을 보낼 때, 가장 하고 싶은 것은 무엇인가요?"),
        ("wish", "콤마에 있었으면 하는 시설이나 물품은?"),
        ("day", "콤마DAY에서 뭐 하고 싶나요?"),
        ("rental", "오늘 빌릴 보드게임이 있나요?"),
    ];

    public static readonly TimeSpan Retention = TimeSpan.FromDays(365);

    /// <summary>키오스크별 지금 설문 (id, 제목). 설정에 comma.survey가 없는 키오스크는 빠짐.</summary>
    public static Dictionary<string, List<(string Id, string Title)>> Surveys(Stores s) => s.Kiosks.Read(d =>
    {
        var map = new Dictionary<string, List<(string Id, string Title)>>(StringComparer.OrdinalIgnoreCase);
        foreach (var k in d.Items)
        {
            if (J.At(k.Settings, "comma", "survey") is not JsonArray arr) continue;
            var list = new List<(string Id, string Title)>();
            foreach (var q in arr.OfType<JsonObject>())
            {
                var id = J.Clean(J.Str(q["id"]), 64);
                if (id is null) continue;
                list.Add((id, J.Clean(J.Str(q["title"]), 300) ?? id));
            }
            map[k.KioskId] = list;
        }
        return map;
    });

    static string DefaultTitle(string id) => DefaultSurvey.FirstOrDefault(q => q.Id == id).Title ?? id;

    /// <summary>고정 열·ID 열과 이름이 같은 문항 제목은 겹치지 않게</summary>
    static string SafeTitle(string title) => FixedColumns.Contains(title) || title == IdColumn ? $"{title} (설문)" : title;

    static (string Id, JsonNode? Value)[] Answers(GuestbookEntry e) =>
        e.Answers is JsonObject a
            ? a.Select(kv => (kv.Key, kv.Value)).ToArray()
            : [("want", e.Want), ("wish", e.Wish), ("day", e.Day), ("rental", e.Rental)]; // 예전 방명록

    /// <summary>이 방명록의 (문항 제목, 답) — 그 키오스크의 지금 설문 순서, 설문에 없는 답은 뒤에</summary>
    static List<(string Title, string Text)> AnswerCells(GuestbookEntry e, Dictionary<string, List<(string Id, string Title)>> surveys)
    {
        var survey = surveys.TryGetValue(e.KioskId, out var sv) ? sv : DefaultSurvey;
        var answers = Answers(e);
        var cells = new List<(string Title, string Text)>();
        foreach (var q in survey)
            cells.Add((SafeTitle(q.Title), Text(answers.FirstOrDefault(a => a.Id == q.Id).Value)));
        foreach (var (id, value) in answers)
        {
            if (survey.Any(q => q.Id == id)) continue;
            var text = Text(value);
            if (text.Length > 0) cells.Add((SafeTitle(DefaultTitle(id)), text));
        }
        return cells;
    }

    static object[] FixedCells(GuestbookEntry e, bool forCsv) =>
    [
        forCsv ? e.CreatedAt.ToLocalTime().ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture) : Iso(e.CreatedAt),
        e.Name, e.Gender ?? "", e.Age is int age ? age : "", e.Birth ?? "", e.Phone ?? "", e.GuardianPhone ?? "",
        e.Consent ? "동의함" : "동의 안 함", KioskText(e), ViaText(e),
    ];

    /// <summary>고정 열 + (보이는 문항 제목들의 합집합) + 방명록 ID</summary>
    public static SheetTable BuildTable(IEnumerable<GuestbookEntry> entries, Dictionary<string, List<(string Id, string Title)>> surveys, bool forCsv)
    {
        var list = entries.ToList();
        var titles = new List<string>();
        var seen = new HashSet<string>();
        var perEntry = new List<Dictionary<string, string>>();
        foreach (var e in list)
        {
            var dict = new Dictionary<string, string>();
            foreach (var (title, text) in AnswerCells(e, surveys))
            {
                if (seen.Add(title)) titles.Add(title);
                dict[title] = dict.TryGetValue(title, out var prev) && prev.Length > 0
                    ? (text.Length > 0 ? $"{prev}, {text}" : prev)
                    : text;
            }
            perEntry.Add(dict);
        }
        string[] header = [.. FixedColumns, .. titles, IdColumn];
        var rows = new List<object[]>(list.Count);
        for (var i = 0; i < list.Count; i++)
        {
            var row = new object[header.Length];
            FixedCells(list[i], forCsv).CopyTo(row, 0);
            for (var j = 0; j < titles.Count; j++) row[FixedColumns.Length + j] = perEntry[i].GetValueOrDefault(titles[j], "");
            row[^1] = SheetId(list[i]);
            rows.Add(row);
        }
        return new SheetTable(header, rows);
    }

    /// <summary>배열은 ", "로 잇고, 비었으면 빈 문자열</summary>
    public static string Text(JsonNode? n) => n switch
    {
        null => "",
        JsonArray a => string.Join(", ", a.Select(Text).Where(s => s.Length > 0)),
        JsonValue v => v.GetValueKind() switch
        {
            JsonValueKind.True => "예",
            JsonValueKind.False => "아니요",
            _ => J.Str(v) ?? "",
        },
        _ => n.ToJsonString(),
    };

    static string KioskText(GuestbookEntry e) =>
        string.IsNullOrEmpty(e.KioskName) || e.KioskName == e.KioskId ? e.KioskId : $"{e.KioskName} ({e.KioskId})";

    static string ViaText(GuestbookEntry e) => e.Via switch
    {
        "card" => e.CardType switch { "group" => "회원증 (활동단)", "comma" => "회원증 (콤마 간편)", _ => "회원증" },
        "phone" => "전화번호",
        null or "" => "",
        var v => v,
    };

    /// <summary>시트의 '방명록 ID'. 서버 데이터를 새로 시작해도 겹치지 않게 키오스크 ID + 키오스크의 localId.</summary>
    public static string SheetId(GuestbookEntry e) => $"{e.KioskId}/{e.LocalId}";

    static string Iso(DateTimeOffset t) => t.ToString("yyyy-MM-dd'T'HH:mm:sszzz", CultureInfo.InvariantCulture);

    // Google 폼과 공통인 9개 열은 문항 제목이 바뀌어도 고정한다. 보호자 연락처와 회원번호는 보내지 않는다.
    internal static readonly string[] GoogleHeader =
        ["타임스탬프", "이름", "성별", "나이", "생년월일", "연락처", "하고 싶은 활동", "필요한 시설·물품", "콤마DAY 희망 활동", IdColumn, "보드게임 대여"];

    internal static SheetTable ForGoogle(IEnumerable<GuestbookEntry> entries)
    {
        var rows = new List<object[]>();
        foreach (var e in entries.Where(e => e.Consent))
        {
            string Answer(string id, JsonNode? old) => Text((e.Answers as JsonObject)?[id] ?? old);
            rows.Add([Iso(e.CreatedAt), e.Name, e.Gender ?? "", e.Age?.ToString(CultureInfo.InvariantCulture) ?? "",
                e.Birth ?? "", e.Phone ?? "", Answer("want", e.Want), Answer("wish", e.Wish), Answer("day", e.Day),
                SheetId(e), Answer("rental", e.Rental)]);
        }
        return new SheetTable(GoogleHeader, rows);
    }

    /// <summary>엑셀에서 한글이 깨지지 않도록 UTF-8 BOM을 붙인 CSV</summary>
    public static byte[] Csv(IEnumerable<GuestbookEntry> list, Dictionary<string, List<(string Id, string Title)>> surveys)
    {
        var table = BuildTable(list, surveys, forCsv: true);
        var sb = new StringBuilder();
        sb.AppendJoin(',', table.Header.Select(Field)).Append("\r\n");
        foreach (var row in table.Rows)
        {
            sb.AppendJoin(',', row.Select((v, i) =>
            {
                var s = Convert.ToString(v, CultureInfo.InvariantCulture) ?? "";
                return i is PhoneCol or GuardianCol ? PhoneField(s) : Field(s);
            })).Append("\r\n");
        }
        return [.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(sb.ToString())];
    }

    static string Quote(string s) =>
        s.IndexOfAny([',', '"', '\r', '\n']) >= 0 ? "\"" + s.Replace("\"", "\"\"") + "\"" : s;

    /// <summary>엑셀이 수식으로 읽지 않도록 =,+,-,@로 시작하는 글은 앞에 ' 를 붙임</summary>
    static string Field(string s) => Quote(s.Length > 0 && "=+-@\t\r".Contains(s[0]) ? "'" + s : s);

    /// <summary>010…처럼 0으로 시작하는 번호가 엑셀에서 숫자로 바뀌어 0이 사라지지 않게 ="010…" 모양으로</summary>
    static string PhoneField(string s) =>
        s.Length > 0 && s[0] == '0' && s.All(char.IsAsciiDigit) ? "\"=\"\"" + s + "\"\"\"" : Field(s);

    public static bool TryParseRange(string? from, string? to, out DateOnly? f, out DateOnly? t)
    {
        f = t = null;
        if (!string.IsNullOrWhiteSpace(from))
        {
            if (!DateOnly.TryParseExact(from.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)) return false;
            f = d;
        }
        if (!string.IsNullOrWhiteSpace(to))
        {
            if (!DateOnly.TryParseExact(to.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)) return false;
            t = d;
        }
        return true;
    }

    public static List<GuestbookEntry> InRange(IEnumerable<GuestbookEntry> items, DateOnly? f, DateOnly? t) => items
        .Where(e =>
        {
            var d = DateOnly.FromDateTime(e.CreatedAt.ToLocalTime().DateTime);
            return (f is null || d >= f) && (t is null || d <= t);
        })
        .OrderByDescending(e => e.CreatedAt)
        .Select(e => e.Copy())
        .ToList();

    /// <summary>보유기간(1년)이 지난 방명록 지우기. 지운 건수.</summary>
    public static int Purge(Stores s, DateTimeOffset now)
    {
        var cutoff = now - Retention;
        if (s.Guestbook.Read(d => !d.Items.Any(e => e.CreatedAt < cutoff))) return 0;
        return s.Guestbook.Update(d => d.Items.RemoveAll(e => e.CreatedAt < cutoff));
    }
}

public sealed record SyncResult(bool Ok, int Sent, int Appended, string Message);

/// <summary>구글 Apps Script 웹 앱으로 방명록 보내기 (CONTRACT.md 6장)</summary>
public sealed partial class GoogleSheets : IDisposable
{
    const int BatchSize = 200;
    static readonly TimeSpan BaseRetry = TimeSpan.FromSeconds(30);
    static readonly TimeSpan MaxRetry = TimeSpan.FromMinutes(15);

    readonly Stores stores;
    readonly ILogger log;
    readonly HttpClient http;
    readonly SemaphoreSlim gate = new(1, 1);
    readonly SemaphoreSlim kick = new(0, 1);
    int failures;
    DateTimeOffset? nextRetryAt;
    /// <summary>폼 통합 문항과 저장 ID 대조를 지원하는 버전.</summary>
    const int RequiredScriptVersion = 3;
    string? scriptCheckedUrl;
    DateTimeOffset scriptCheckedAt;

    public GoogleSheets(Stores stores, ILogger<GoogleSheets> log) : this(stores, log, null) { }

    internal GoogleSheets(Stores stores, ILogger<GoogleSheets> log, HttpMessageHandler? transport)
    {
        this.stores = stores;
        this.log = log;
        // Apps Script는 POST에 302로 답하고, 결과는 script.googleusercontent.com에서 GET으로 읽음.
        // HttpClient의 자동 리디렉트는 302를 만나면 POST를 GET으로 바꿔 따라가므로 그대로 결과 JSON을 받음.
        http = new HttpClient(transport ?? new SocketsHttpHandler
        {
            AllowAutoRedirect = true,
            MaxAutomaticRedirections = 5,
            PooledConnectionLifetime = TimeSpan.FromMinutes(5),
        })
        {
            Timeout = TimeSpan.FromSeconds(60),
        };
        http.DefaultRequestHeaders.UserAgent.ParseAdd("MapoKiosk.Server/0.1");
    }

    public void Dispose()
    {
        http.Dispose();
        gate.Dispose();
        kick.Dispose();
    }

    /// <summary>새 방명록이 들어오거나 설정이 바뀌면 30초를 기다리지 않고 곧 보내도록 깨움</summary>
    public void Kick()
    {
        try { if (kick.CurrentCount == 0) kick.Release(); }
        catch (SemaphoreFullException) { /* 이미 깨움 */ }
    }

    public async Task WaitForKickAsync(TimeSpan timeout, CancellationToken ct)
    {
        if (await kick.WaitAsync(timeout, ct))
            await Task.Delay(TimeSpan.FromSeconds(2), ct); // 잇따라 들어온 것을 한 번에 묶음
    }

    public GoogleSheetsStatus Status()
    {
        var pending = stores.Guestbook.Read(d => d.Items.Count(e => e.Consent && e.SyncedAt is null));
        var retryAt = failures > 0 ? nextRetryAt : null;
        return stores.Integrations.Read(d =>
        {
            var c = d.GoogleSheets;
            return new GoogleSheetsStatus(c.Enabled, c.WebAppUrl, c.Token.Length > 0, c.LastSyncAt, c.LastError, pending, c.LastErrorAt, retryAt);
        });
    }

    [GeneratedRegex("^[A-Za-z0-9_-]{32,200}$")]
    private static partial Regex TokenRegex();

    static bool ValidUrl(string s) =>
        Uri.TryCreate(s, UriKind.Absolute, out var u) &&
        u.Scheme == Uri.UriSchemeHttps && u.Host == "script.google.com" && u.IsDefaultPort &&
        u.UserInfo == "" && u.Query == "" && u.Fragment == "" &&
        Regex.IsMatch(u.AbsolutePath, @"\A/macros/s/[A-Za-z0-9_-]+/exec\z");

    /// <summary>PUT 설정. token이 빈 문자열이면 그대로 둠. 틀리면 오류 문장.</summary>
    public string? Update(JsonObject body)
    {
        bool? enabled = null;
        if (body.ContainsKey("enabled"))
        {
            enabled = J.Bool(body["enabled"]);
            if (enabled is null) return "사용 여부(enabled) 값이 올바르지 않아요.";
        }
        var url = body.ContainsKey("webAppUrl") ? (J.Str(body["webAppUrl"]) ?? "").Trim() : null;
        if (url is { Length: > 0 } && !ValidUrl(url))
            return "웹 앱 주소는 https://script.google.com/macros/s/…/exec 모양이어야 해요.";
        var token = (J.Str(body["token"]) ?? "").Trim();
        if (token.Length > 0 && !TokenRegex().IsMatch(token))
            return "보안 토큰은 영문·숫자·-·_ 로 32자 이상이어야 해요. '토큰 새로 만들기'를 쓰면 편해요.";

        string? error = null;
        stores.Integrations.Mutate(d =>
        {
            var g = d.GoogleSheets;
            var newUrl = url ?? g.WebAppUrl;
            if (newUrl != g.WebAppUrl && token.Length == 0 && g.Token.Length > 0)
            {
                error = "웹 앱 주소를 바꾸면 전용 토큰을 다시 입력하세요.";
                return;
            }
            var newToken = token.Length > 0 ? token : g.Token;
            var newEnabled = enabled ?? g.Enabled;
            if (newEnabled && (newUrl.Length == 0 || newToken.Length == 0))
            {
                error = "켜려면 웹 앱 주소와 보안 토큰을 먼저 넣어 주세요.";
                return;
            }
            if (newUrl != g.WebAppUrl || newToken != g.Token)
            {
                g.LastError = null; // 주소·토큰이 바뀌면 지난 오류는 맞지 않음
                g.LastErrorAt = null;
            }
            g.Enabled = newEnabled;
            g.WebAppUrl = newUrl;
            g.Token = newToken;
        });
        if (error is null)
        {
            failures = 0;
            nextRetryAt = null;
            scriptCheckedUrl = null; // 주소가 바뀌었을 수 있으니 코드 버전을 다시 확인
            Kick();
        }
        return error;
    }

    /// <summary>웹 앱을 부르고 JSON 답을 읽음. 문제가 있으면 사람이 읽을 문장.</summary>
    async Task<(JsonObject? Obj, string? Error)> CallAsync(Func<CancellationToken, Task<HttpResponseMessage>> send, CancellationToken ct)
    {
        HttpResponseMessage res;
        try
        {
            res = await send(ct);
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            return (null, "웹 앱이 60초 안에 답하지 않았어요. 잠시 뒤 다시 보내요.");
        }
        catch (HttpRequestException ex)
        {
            return (null, $"웹 앱에 연결하지 못했어요. 인터넷 연결과 웹 앱 주소를 확인해 주세요. ({ex.Message})");
        }
        using (res)
        {
            var text = await res.Content.ReadAsStringAsync(ct);
            if (!res.IsSuccessStatusCode)
                return (null, $"웹 앱이 오류로 답했어요 (HTTP {(int)res.StatusCode}). 웹 앱 주소와 배포 설정을 확인해 주세요.");
            JsonObject? obj = null;
            try { obj = JsonNode.Parse(text) as JsonObject; } catch (JsonException) { /* 아래에서 안내 */ }
            if (obj is null)
            {
                return (null, text.TrimStart().StartsWith('<')
                    ? "웹 앱이 결과 대신 웹 페이지를 돌려줬어요. 배포할 때 '액세스 권한: 모든 사용자'로 했는지, 주소가 /exec로 끝나는지 확인해 주세요."
                    : "웹 앱의 답을 읽지 못했어요. Code.gs를 그대로 붙여 넣었는지 확인해 주세요.");
            }
            return (obj, null);
        }
    }

    async Task<(bool Ok, int Appended, string Message)> PostAsync(string url, string token, SheetTable table, CancellationToken ct)
    {
        var payload = new { action = "append", token, header = table.Header, rows = table.Rows };
        using var content = new ByteArrayContent(JsonSerializer.SerializeToUtf8Bytes(payload, Json.Api));
        content.Headers.ContentType = new MediaTypeHeaderValue("application/json") { CharSet = "utf-8" };
        var (obj, error) = await CallAsync(c => http.PostAsync(url, content, c), ct);
        if (error is not null) return (false, 0, error);
        if (J.Bool(obj!["ok"]) != true)
            return (false, 0, "접수에 실패했습니다. 웹 앱의 토큰, 열 구성, 저장 권한을 확인하세요.");
        return VerifyAck(obj, table);
    }

    internal static (bool Ok, int Appended, string Message) VerifyAck(JsonObject obj, SheetTable table)
    {
        int n = table.Rows.Count;
        var appended = J.Long(obj["appended"]);
        if (J.Bool(obj["ok"]) != true || J.Long(obj["version"]) != RequiredScriptVersion ||
            appended is null or < 0 || appended > n || J.Long(obj["skipped"]) != n - appended ||
            obj["ids"] is not JsonArray ids || ids.Count != n ||
            !ids.Select(i => J.Str(i)).SequenceEqual(table.Rows.Select(r => (string)r[9])))
            return (false, 0, "시트가 확인한 접수 ID와 전송한 목록이 다릅니다. 재확인 후 다시 보냅니다.");
        return (true, (int)appended, "ok");
    }

    /// <summary>
    /// 통합 방명록용 Code.gs인지 먼저 확인한다 (doGet). 예전 코드는 별도 시트에 써서
    /// 설문 열이 바뀌면 줄이 어긋나므로, 예전 코드면 보내지 않고 안내함. 확인 결과는 10분 동안 기억.
    /// </summary>
    async Task<string?> CheckScriptAsync(string url, CancellationToken ct)
    {
        if (!ValidUrl(url)) return "Google Apps Script의 배포 주소를 확인하세요.";
        if (scriptCheckedUrl == url && Clock.Now() - scriptCheckedAt < TimeSpan.FromMinutes(10)) return null;
        var (obj, error) = await CallAsync(c => http.GetAsync(url, c), ct);
        if (error is not null) return error;
        if (J.Long(obj!["version"]) != RequiredScriptVersion || J.Str(obj["service"]) != "comma-guestbook")
            return "Apps Script 코드가 예전 버전이에요. 관리 웹(콤마 방명록 > 연결 설정)의 새 코드로 바꾸고 배포 > 배포 관리 > 수정 > 버전: 새 버전으로 다시 배포해 주세요.";
        if (J.Bool(obj["ready"]) != true) return "Apps Script의 COMMA_BOOK_ID와 COMMA_TOKEN을 설정하세요.";
        scriptCheckedUrl = url;
        scriptCheckedAt = Clock.Now();
        return null;
    }

    void RecordFailure(string message, DateTimeOffset now)
    {
        failures++;
        var delay = TimeSpan.FromSeconds(Math.Min(MaxRetry.TotalSeconds, BaseRetry.TotalSeconds * Math.Pow(2, failures - 1)));
        nextRetryAt = now + delay;
        stores.Integrations.Mutate(d =>
        {
            d.GoogleSheets.LastError = message;
            d.GoogleSheets.LastErrorAt = now;
        });
        log.LogWarning("구글 스프레드시트 전송 실패 ({Failures}번째): {Message} — {Delay}초 뒤 다시 보내요.", failures, message, (int)delay.TotalSeconds);
    }

    /// <summary>밀린 방명록을 묶어서 보냄. manual이면 기다리는 시간(백오프)을 무시하고 바로 보냄.</summary>
    public async Task<SyncResult> SyncAsync(bool manual, CancellationToken ct)
    {
        if (!await gate.WaitAsync(manual ? TimeSpan.FromSeconds(90) : TimeSpan.Zero, ct))
            return new SyncResult(false, 0, 0, "이미 보내는 중이에요. 잠시 뒤 다시 확인해 주세요.");
        try
        {
            var (enabled, url, token) = stores.Integrations.Read(d => (d.GoogleSheets.Enabled, d.GoogleSheets.WebAppUrl, d.GoogleSheets.Token));
            if (!enabled) return new SyncResult(false, 0, 0, "구글 스프레드시트 전송이 꺼져 있어요. 연결 설정에서 켜 주세요.");
            if (url.Length == 0 || token.Length == 0) return new SyncResult(false, 0, 0, "웹 앱 주소와 보안 토큰을 먼저 넣어 주세요.");
            if (!manual && nextRetryAt is { } wait && Clock.Now() < wait) return new SyncResult(false, 0, 0, "다시 보낼 때를 기다리는 중이에요.");

            int sent = 0, appended = 0;
            while (!ct.IsCancellationRequested)
            {
                var batch = stores.Guestbook.Read(d => d.Items
                    .Where(e => e.Consent && e.SyncedAt is null)
                    .OrderBy(e => e.CreatedAt)
                    .Take(BatchSize)
                    .Select(e => e.Copy())
                    .ToList());
                if (batch.Count == 0) break;
                if (sent == 0 && await CheckScriptAsync(url, ct) is { } problem)
                {
                    RecordFailure(problem, Clock.Now());
                    return new SyncResult(false, 0, 0, problem);
                }

                var table = GuestbookLogic.ForGoogle(batch);
                var r = await PostAsync(url, token, table, ct);
                var now = Clock.Now();
                if (!r.Ok)
                {
                    RecordFailure(r.Message, now);
                    return new SyncResult(false, sent, appended, r.Message);
                }
                // { ok: true } 를 받았을 때만 보낸 것으로 표시
                var ids = batch.Select(e => e.Id).ToHashSet();
                stores.Guestbook.Mutate(d =>
                {
                    foreach (var e in d.Items) if (ids.Contains(e.Id)) e.SyncedAt = now;
                });
                stores.Integrations.Mutate(d =>
                {
                    d.GoogleSheets.LastSyncAt = now;
                    d.GoogleSheets.LastError = null;
                    d.GoogleSheets.LastErrorAt = null;
                });
                failures = 0;
                nextRetryAt = null;
                sent += batch.Count;
                appended += r.Appended;
                log.LogInformation("구글 스프레드시트로 방명록 {Count}건을 보냈어요 (시트에 새로 붙은 줄 {Appended}개).", batch.Count, r.Appended);
            }
            return new SyncResult(true, sent, appended, sent == 0
                ? "보낼 방명록이 없어요. 모두 보냈어요."
                : $"방명록 {sent}건을 보냈어요. (시트에 새로 붙은 줄 {appended}개)");
        }
        finally
        {
            gate.Release();
        }
    }

    /// <summary>실제 행을 쓰지 않고 토큰, 문항과 통합 수식을 확인한다.</summary>
    public async Task<(bool Ok, string Message)> TestAsync(CancellationToken ct)
    {
        var (url, token) = stores.Integrations.Read(d => (d.GoogleSheets.WebAppUrl, d.GoogleSheets.Token));
        if (url.Length == 0 || token.Length == 0) return (false, "웹 앱 주소와 보안 토큰을 먼저 저장해 주세요.");
        scriptCheckedUrl = null; // 시험할 때는 코드 버전을 늘 새로 확인
        if (await CheckScriptAsync(url, ct) is { } problem) return (false, problem);
        using var content = System.Net.Http.Json.JsonContent.Create(new { action = "check", token });
        var (reply, error) = await CallAsync(c => http.PostAsync(url, content, c), ct);
        if (error != null) return (false, error);
        if (J.Bool(reply!["ok"]) == true && J.Bool(reply["checked"]) == true && J.Long(reply["version"]) == RequiredScriptVersion)
            return (true, "콤마 폼 문항, 키오스크 접수 탭, 통합 방명록 수식을 확인했습니다. 시험 기록은 저장하지 않았습니다.");
        return (false, "Apps Script 토큰과 콤마 방명록 열 구성을 확인하세요.");
    }
}

/// <summary>30초마다 밀린 방명록 보내기 + 하루에 한 번 보유기간 지난 방명록 지우기</summary>
public sealed class GuestbookWorker(Stores stores, GoogleSheets sheets, AppPaths paths, ILogger<GuestbookWorker> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        var lastPurge = DateTimeOffset.MinValue;
        try
        {
            while (!ct.IsCancellationRequested)
            {
                var now = Clock.Now();
                if (now - lastPurge >= TimeSpan.FromDays(1))
                {
                    lastPurge = now;
                    try
                    {
                        var removed = GuestbookLogic.Purge(stores, now);
                        if (removed > 0) log.LogInformation("보유기간(1년)이 지난 콤마 방명록 {Count}건을 지웠어요.", removed);
                        LogsApi.PurgeKioskLogs(stores, paths, now); // 7일 지난 키오스크 로그도 함께
                    }
                    catch (Exception ex) { log.LogError(ex, "오래된 방명록을 지우지 못했어요."); }
                }
                try { await sheets.SyncAsync(manual: false, ct); }
                catch (Exception ex) when (ex is not OperationCanceledException) { log.LogError(ex, "구글 스프레드시트 전송 중 오류가 났어요."); }
                await sheets.WaitForKickAsync(TimeSpan.FromSeconds(30), ct);
            }
        }
        catch (OperationCanceledException) { /* 서버 종료 */ }
    }
}

public static class GuestbookApi
{
    public static void MapKiosk(RouteGroupBuilder group) => group.MapPost("/guestbook", Create);
    static readonly HashSet<string> KnownKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        "id", "kioskId", "kioskName", "localId", "createdAt", "receivedAt", "name", "gender", "age", "birth", "phone",
        "want", "wish", "day", "rental", "answers", "guardianPhone", "consent", "memberId", "via", "cardType", "syncedAt",
    };

    /// <summary>POST /api/kiosk/guestbook (X-Device-Key)</summary>
    public static async Task<IResult> Create(HttpContext ctx, Stores s, EventHub hub, GoogleSheets sheets, ILogger<GoogleSheets> log)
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
            if (KnownKeys.Contains(key)) continue;
            extra ??= [];
            extra[key] = JsonSerializer.SerializeToElement(value, Json.Api);
        }
        var age = J.Long(body["age"]);
        var now = Clock.Now();

        var (entry, created) = s.Guestbook.Update(d =>
        {
            var existing = d.Items.Find(e => e.LocalId == localId && string.Equals(e.KioskId, kioskId, StringComparison.OrdinalIgnoreCase));
            if (existing is not null) return (existing.Copy(), false); // 다시 보낸 것 → 기존 건
            var e = new GuestbookEntry
            {
                Id = $"gb-{d.NextId++}",
                KioskId = kioskId,
                KioskName = kioskName,
                LocalId = localId,
                CreatedAt = createdAt ?? now,
                ReceivedAt = now,
                Name = J.Clean(J.Str(body["name"]), 50) ?? "",
                Gender = J.Clean(J.Str(body["gender"]), 20),
                Age = age is >= 0 and <= 150 ? (int)age : null,
                Birth = J.Clean(J.Str(body["birth"]), 20),
                Phone = J.Clean(J.Str(body["phone"]), 30),
                Want = body["want"]?.DeepClone(),
                Wish = body["wish"]?.DeepClone(),
                Day = body["day"]?.DeepClone(),
                Rental = body["rental"]?.DeepClone(),
                Answers = body["answers"]?.DeepClone(),
                GuardianPhone = J.Clean(J.Str(body["guardianPhone"]), 30),
                Consent = J.Bool(body["consent"]) ?? false,
                MemberId = J.Clean(J.Str(body["memberId"]), 50),
                Via = J.Clean(J.Str(body["via"]), 20),
                CardType = J.Clean(J.Str(body["cardType"]), 20),
                Extra = extra,
            };
            d.Items.Add(e);
            return (e.Copy(), true);
        });

        if (created)
        {
            hub.Publish("guestbook", entry, adminOnly: true);
            sheets.Kick();
            log.LogInformation("콤마 방명록 접수: {Id} ({Kiosk})", entry.Id, entry.KioskId); // 이름·연락처는 로그에 남기지 않음
        }
        return Results.Json(new { id = entry.Id, entry.KioskId, entry.LocalId });
    }

    /// <summary>관리 웹 (쿠키) — AdminApi의 /api 묶음에 붙임</summary>
    public static void MapAdmin(RouteGroupBuilder g)
    {
        g.MapGet("/guestbook", (HttpContext ctx, Stores s) =>
        {
            if (!GuestbookLogic.TryParseRange(ctx.Request.Query["from"], ctx.Request.Query["to"], out var f, out var t))
                return Http.Error(400, "날짜는 2026-11-01 모양(yyyy-MM-dd)으로 보내 주세요.");
            return Results.Json(s.Guestbook.Read(d => GuestbookLogic.InRange(d.Items, f, t)));
        });

        g.MapGet("/guestbook.csv", (HttpContext ctx, Stores s) =>
        {
            if (!GuestbookLogic.TryParseRange(ctx.Request.Query["from"], ctx.Request.Query["to"], out var f, out var t))
                return Http.Error(400, "날짜는 2026-11-01 모양(yyyy-MM-dd)으로 보내 주세요.");
            var list = s.Guestbook.Read(d => GuestbookLogic.InRange(d.Items, f, t));
            var name = f is null && t is null
                ? "comma-guestbook-all.csv"
                : $"comma-guestbook-{f?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "start"}_{t?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "now"}.csv";
            ctx.Response.Headers.CacheControl = "no-store";
            return Results.File(GuestbookLogic.Csv(list, GuestbookLogic.Surveys(s)), "text/csv; charset=utf-8", name);
        });

        g.MapGet("/integrations/google-sheets", (GoogleSheets gs) => Results.Json(gs.Status()));

        g.MapPut("/integrations/google-sheets", async (HttpContext ctx, GoogleSheets gs) =>
        {
            var body = await Http.ReadObject(ctx.Request);
            if (body is null) return Http.Error(400, "JSON 객체로 보내 주세요.");
            var problem = gs.Update(body);
            return problem is null ? Results.Json(gs.Status()) : Http.Error(400, problem);
        });

        g.MapPost("/integrations/google-sheets/test", async (HttpContext ctx, GoogleSheets gs) =>
        {
            var (ok, message) = await gs.TestAsync(ctx.RequestAborted);
            return Results.Json(new { ok, message });
        });

        g.MapPost("/integrations/google-sheets/sync", async (HttpContext ctx, GoogleSheets gs) =>
        {
            var r = await gs.SyncAsync(manual: true, ctx.RequestAborted);
            var st = gs.Status();
            return Results.Json(new { ok = r.Ok, message = r.Message, sent = r.Sent, appended = r.Appended, pending = st.Pending, lastSyncAt = st.LastSyncAt, lastError = st.LastError });
        });
    }
}
