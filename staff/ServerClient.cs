using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Unicode;

namespace MapoKiosk.StaffNotifier;

public enum ConnState { Connecting, Connected, Disconnected }

public readonly record struct AckResult(bool Ok, string? Error);

/// <summary>
/// 관리 서버와의 통신.
/// GET /api/events?role=staff (SSE) 를 계속 붙잡고 있다가 끊기면 2초 → 30초까지 늘려 가며 다시 연결해요.
/// 90초 동안 아무 바이트도 오지 않으면(서버는 20초마다 ping) 죽은 연결로 보고 다시 연결해요.
/// </summary>
public sealed class ServerClient : IDisposable
{
    static readonly TimeSpan IdleLimit = TimeSpan.FromSeconds(90);
    static readonly TimeSpan HeadersTimeout = TimeSpan.FromSeconds(30);
    static readonly TimeSpan MinDelay = TimeSpan.FromSeconds(2);
    static readonly TimeSpan MaxDelay = TimeSpan.FromSeconds(30);

    static readonly JsonSerializerOptions BodyOptions = new() { Encoder = JavaScriptEncoder.Create(UnicodeRanges.All) };

    readonly string _base;
    readonly string _key;
    readonly HttpClient _http;
    readonly CancellationTokenSource _stop = new();
    int _started;

    /// <summary>연결 상태가 바뀔 때 (백그라운드 스레드에서 불려요)</summary>
    public event Action<ServerClient, ConnState, string>? StatusChanged;

    /// <summary>SSE 이벤트 하나를 받을 때: (이벤트 이름, data) — 백그라운드 스레드에서 불려요</summary>
    public event Action<ServerClient, string, string>? EventReceived;

    public ServerClient(string baseUrl, string deviceKey)
    {
        _base = baseUrl.TrimEnd('/');
        _key = deviceKey;
        var handler = new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            ConnectTimeout = TimeSpan.FromSeconds(10),
            UseProxy = false, // 관리 서버는 센터 안 PC라 프록시를 거치지 않아요 (프록시가 SSE를 붙잡아 두는 문제 방지)
            AutomaticDecompression = DecompressionMethods.None,
            PooledConnectionIdleTimeout = TimeSpan.FromSeconds(30),
        };
        _http = new HttpClient(handler) { Timeout = Timeout.InfiniteTimeSpan };
        _http.DefaultRequestHeaders.UserAgent.ParseAdd($"MapoKioskStaff/{AppInfo.Version}");
    }

    public string EventsUrl => $"{_base}/api/events?role=staff";

    public void Start()
    {
        if (Interlocked.Exchange(ref _started, 1) == 1) return;
        _ = Task.Run(() => RunAsync(_stop.Token));
    }

    async Task RunAsync(CancellationToken stop)
    {
        var delay = MinDelay;
        while (!stop.IsCancellationRequested)
        {
            string reason;
            Raise(ConnState.Connecting, "");
            try
            {
                reason = await ReadOnceAsync(stop, () => delay = MinDelay).ConfigureAwait(false);
            }
            catch (Exception) when (stop.IsCancellationRequested)
            {
                break; // 종료·설정 변경으로 멈춘 경우
            }
            catch (Exception ex)
            {
                reason = "연결 중 오류가 났어요";
                Log.Error("SSE 처리 중 예상하지 못한 오류", ex);
            }

            if (stop.IsCancellationRequested) break;
            Log.Info($"SSE 연결 끊김: {reason} · {delay.TotalSeconds:0}초 뒤 다시 연결해요");
            Raise(ConnState.Disconnected, reason);
            try { await Task.Delay(delay, stop).ConfigureAwait(false); }
            catch (OperationCanceledException) { break; }
            delay = TimeSpan.FromSeconds(Math.Min(delay.TotalSeconds * 2, MaxDelay.TotalSeconds));
        }
        Log.Info("SSE 연결을 멈췄어요");
    }

    /// <summary>한 번 연결해서 끊길 때까지 읽어요. 끊긴 이유(한국어)를 돌려줘요.</summary>
    async Task<string> ReadOnceAsync(CancellationToken stop, Action onOpened)
    {
        Log.Info($"SSE 연결 시도: {EventsUrl}");
        using var req = new HttpRequestMessage(HttpMethod.Get, EventsUrl);
        req.Headers.Add("X-Device-Key", _key);
        req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("text/event-stream"));
        req.Headers.CacheControl = new CacheControlHeaderValue { NoCache = true };

        HttpResponseMessage resp;
        using (var headersCts = CancellationTokenSource.CreateLinkedTokenSource(stop))
        {
            headersCts.CancelAfter(HeadersTimeout);
            try
            {
                resp = await _http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, headersCts.Token).ConfigureAwait(false);
            }
            catch (OperationCanceledException) when (!stop.IsCancellationRequested)
            {
                return "서버가 응답하지 않아요";
            }
            catch (HttpRequestException ex)
            {
                Log.Warn($"SSE 연결 실패: {ex.Message}");
                return "서버에 연결할 수 없어요";
            }
        }

        using (resp)
        {
            int code = (int)resp.StatusCode;
            if (!resp.IsSuccessStatusCode)
            {
                var body = await ReadSmallAsync(resp, stop).ConfigureAwait(false);
                var err = ErrorText(body);
                Log.Warn($"SSE 연결 거부: HTTP {code} {err ?? body}");
                return code switch
                {
                    401 or 403 => $"DeviceKey가 서버와 달라요 (HTTP {code})",
                    404 => $"서버 주소를 확인해 주세요 (HTTP {code})",
                    _ => $"서버 오류 (HTTP {code})",
                };
            }

            var mediaType = resp.Content.Headers.ContentType?.MediaType;
            if (!string.Equals(mediaType, "text/event-stream", StringComparison.OrdinalIgnoreCase))
                Log.Warn($"SSE 응답 형식이 text/event-stream 이 아니에요 ({mediaType ?? "없음"}). 그래도 읽어 볼게요.");

            onOpened();
            Log.Info($"SSE 연결됨 (HTTP {code})");
            Raise(ConnState.Connected, "");

            using var idle = CancellationTokenSource.CreateLinkedTokenSource(stop);
            idle.CancelAfter(IdleLimit);
            try
            {
                await using var stream = await resp.Content.ReadAsStreamAsync(idle.Token).ConfigureAwait(false);
                var parser = new SseParser();
                var decoder = new UTF8Encoding(false).GetDecoder();
                var bytes = new byte[8192];
                var chars = new char[bytes.Length + 8];
                while (true)
                {
                    int n = await stream.ReadAsync(bytes.AsMemory(), idle.Token).ConfigureAwait(false);
                    if (n == 0) return "서버가 연결을 끊었어요";
                    idle.CancelAfter(IdleLimit); // ping 포함 바이트가 오면 90초를 다시 셈
                    int c = decoder.GetChars(bytes, 0, n, chars, 0, flush: false);
                    foreach (var ev in parser.Feed(chars.AsSpan(0, c)))
                        Dispatch(ev.Name, ev.Data);
                }
            }
            catch (OperationCanceledException) when (!stop.IsCancellationRequested)
            {
                return $"{IdleLimit.TotalSeconds:0}초 동안 서버에서 아무것도 오지 않았어요";
            }
            catch (Exception ex) when (!stop.IsCancellationRequested && ex is IOException or HttpRequestException)
            {
                if (idle.IsCancellationRequested) return $"{IdleLimit.TotalSeconds:0}초 동안 서버에서 아무것도 오지 않았어요";
                Log.Warn($"SSE 읽기 실패: {ex.Message}");
                return "연결이 끊겼어요";
            }
        }
    }

    void Dispatch(string name, string data)
    {
        try { EventReceived?.Invoke(this, name, data); }
        catch (Exception ex) { Log.Error($"이벤트 처리 중 오류 ({name})", ex); }
    }

    void Raise(ConnState state, string detail)
    {
        try { StatusChanged?.Invoke(this, state, detail); }
        catch (Exception ex) { Log.Error("상태 처리 중 오류", ex); }
    }

    /// <summary>POST /api/staff-calls/{id}/ack  { "by": "..." }</summary>
    public async Task<AckResult> AckAsync(string id, string by)
    {
        var url = $"{_base}/api/staff-calls/{Uri.EscapeDataString(id)}/ack";
        var body = new JsonObject { ["by"] = by }.ToJsonString(BodyOptions);
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, url)
            {
                Content = new StringContent(body, Encoding.UTF8, "application/json"),
            };
            req.Headers.Add("X-Device-Key", _key);
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token);
            cts.CancelAfter(TimeSpan.FromSeconds(10));
            using var resp = await _http.SendAsync(req, cts.Token).ConfigureAwait(false);
            int code = (int)resp.StatusCode;
            if (resp.IsSuccessStatusCode)
            {
                Log.Info($"확인 전송 성공: POST {url} {body} → HTTP {code}");
                return new AckResult(true, null);
            }
            var text = await ReadSmallAsync(resp, cts.Token).ConfigureAwait(false);
            var err = ErrorText(text);
            Log.Warn($"확인 전송 실패: POST {url} {body} → HTTP {code} {err ?? text}");
            return new AckResult(false, err ?? $"HTTP {code}");
        }
        catch (OperationCanceledException)
        {
            Log.Warn($"확인 전송 시간 초과: POST {url}");
            return new AckResult(false, "서버가 응답하지 않아요");
        }
        catch (Exception ex)
        {
            Log.Warn($"확인 전송 실패: POST {url}: {ex.Message}");
            return new AckResult(false, "서버에 연결할 수 없어요");
        }
    }

    static async Task<string> ReadSmallAsync(HttpResponseMessage resp, CancellationToken ct)
    {
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(TimeSpan.FromSeconds(5));
            var s = await resp.Content.ReadAsStringAsync(cts.Token).ConfigureAwait(false);
            return s.Length > 500 ? s[..500] : s;
        }
        catch { return ""; }
    }

    /// <summary>오류 응답 { "error": "..." } 에서 문장을 꺼내요</summary>
    static string? ErrorText(string body)
    {
        if (string.IsNullOrWhiteSpace(body)) return null;
        try
        {
            using var doc = JsonDocument.Parse(body);
            return Json.Str(doc.RootElement, "error");
        }
        catch { return null; }
    }

    public void Dispose()
    {
        try { _stop.Cancel(); } catch { }
        try { _http.Dispose(); } catch { }
    }
}

/// <summary>
/// text/event-stream 해석기 (WHATWG 규격): event:/data: 줄을 모으고 빈 줄에서 하나로 내보내요.
/// 여러 줄 data 는 \n 으로 이어 붙이고, ':' 로 시작하는 줄(ping 등 주석)은 무시해요.
/// 줄 끝은 \n, \r\n, \r 모두 받아요 (조각 경계에서 \r 과 \n 이 나뉘어 와도 괜찮아요).
/// </summary>
public sealed class SseParser
{
    const int MaxLine = 1024 * 1024;

    readonly StringBuilder _line = new();
    readonly StringBuilder _data = new();
    string _event = "";
    bool _hasData;
    bool _afterCR;
    bool _first = true;
    bool _lineTooLong;

    public readonly record struct SseEvent(string Name, string Data);

    public List<SseEvent> Feed(ReadOnlySpan<char> chunk)
    {
        var result = new List<SseEvent>();
        foreach (var ch in chunk)
        {
            if (_first)
            {
                _first = false;
                if (ch == '﻿') continue;
            }
            if (_afterCR)
            {
                _afterCR = false;
                if (ch == '\n') continue;
            }
            if (ch == '\r') { _afterCR = true; EndLine(result); }
            else if (ch == '\n') EndLine(result);
            else if (_line.Length < MaxLine) _line.Append(ch);
            else _lineTooLong = true;
        }
        return result;
    }

    void EndLine(List<SseEvent> result)
    {
        if (_lineTooLong)
        {
            Log.Warn("SSE 줄이 너무 길어서 버렸어요");
            _line.Clear();
            _lineTooLong = false;
            return;
        }
        var line = _line.ToString();
        _line.Clear();

        if (line.Length == 0)
        {
            if (_hasData) result.Add(new SseEvent(_event.Length == 0 ? "message" : _event, _data.ToString()));
            _event = "";
            _data.Clear();
            _hasData = false;
            return;
        }
        if (line[0] == ':') return; // 주석 (: ping)

        int colon = line.IndexOf(':');
        string field = colon < 0 ? line : line[..colon];
        string value = colon < 0 ? "" : line[(colon + 1)..];
        if (value.StartsWith(' ')) value = value[1..];

        switch (field)
        {
            case "event":
                _event = value;
                break;
            case "data":
                if (_hasData) _data.Append('\n');
                _data.Append(value);
                _hasData = true;
                break;
            // id, retry 등은 쓰지 않아요 (다시 연결 간격은 앱이 정해요)
        }
    }
}
