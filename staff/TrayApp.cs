using System.Diagnostics;

namespace MapoKiosk.StaffNotifier;

/// <summary>
/// 알림 영역(트레이) 앱 본체. 서버 연결, 호출 창 띄우기·쌓기, 소리, 메뉴를 맡아요.
/// 화면 관련 일은 모두 UI 스레드에서 해요 (서버 스레드에서 온 일은 _ui.BeginInvoke 로 넘겨요).
/// </summary>
sealed class TrayApp : ApplicationContext
{
    const int MaxVisible = 5;
    const string ExitEventName = @"Local\MapoKioskStaff.Exit";

    readonly CommandLine _cmd;
    StaffSettings _settings;
    readonly Control _ui = new();
    readonly NotifyIcon _tray = new();
    readonly ContextMenuStrip _menu = new();
    readonly ToolStripMenuItem _miStatus;
    readonly ToolStripMenuItem _miAutoStart;
    readonly AlertSound _sound;
    readonly Icon _icoOn, _icoOff, _icoOnBadge, _icoOffBadge, _icoWindow;
    readonly System.Windows.Forms.Timer _health = new() { Interval = 5_000 };
    readonly System.Windows.Forms.Timer _reload = new() { Interval = 1_000 };
    readonly EventWaitHandle _exitSignal;
    readonly RegisteredWaitHandle _exitWait;
    FileSystemWatcher? _watcher;
    ServerClient? _client;

    readonly List<CallPopup> _visible = new();      // 아래(오래된 것)부터 위로
    readonly List<StaffCall> _pending = new();      // 자리가 없어 기다리는 호출
    readonly Dictionary<string, StaffCall> _known = new();
    readonly Dictionary<string, DateTime> _ackedHere = new();

    ConnState _state = ConnState.Connecting;
    string? _lastError;
    bool _everConnected;
    DateTime? _disconnectedSince = DateTime.Now;
    bool _disconnectWarned;
    bool _exiting;

    public TrayApp(CommandLine cmd)
    {
        _cmd = cmd;
        _ = _ui.Handle; // UI 스레드로 넘기는 창구

        var loaded = StaffSettings.TryLoad(out var loadError);
        _settings = loaded ?? new StaffSettings();
        _cmd.ApplyTo(_settings);
        Log.Info($"설정: ServerUrl={_settings.ServerUrl} StaffName={_settings.StaffName} " +
                 $"RepeatSoundSeconds={_settings.RepeatSoundSeconds} StopSoundAfterSeconds={_settings.StopSoundAfterSeconds}" +
                 (_cmd.Server != null ? " (ServerUrl은 명령줄 --server 값)" : ""));

        _sound = new AlertSound(_settings);

        var small = SystemInformation.SmallIconSize;
        _icoOn = BellIcon.Create(true, false, small);
        _icoOff = BellIcon.Create(false, false, small);
        _icoOnBadge = BellIcon.Create(true, true, small);
        _icoOffBadge = BellIcon.Create(false, true, small);
        _icoWindow = BellIcon.Create(true, false, new Size(32, 32));

        // 메뉴
        var bold = new Font(_menu.Font, FontStyle.Bold);
        var miWeb = new ToolStripMenuItem("관리 웹 열기", null, (_, _) => OpenAdminWeb()) { Font = bold };
        var miTest = new ToolStripMenuItem("테스트 알림", null, (_, _) => ShowTestCall());
        _miStatus = new ToolStripMenuItem("연결 상태: 연결하는 중…") { Enabled = false };
        var miSettings = new ToolStripMenuItem("설정 파일 열기", null, (_, _) => OpenSettingsFile());
        _miAutoStart = new ToolStripMenuItem("윈도우 시작 시 자동 실행", null, (_, _) => ToggleAutoStart());
        var miExit = new ToolStripMenuItem("종료", null, (_, _) => ConfirmExit());
        _menu.Items.AddRange(new ToolStripItem[]
        {
            miWeb, miTest, new ToolStripSeparator(),
            _miStatus, new ToolStripSeparator(),
            miSettings, _miAutoStart, new ToolStripSeparator(),
            miExit,
        });
        _menu.Opening += (_, _) => _miAutoStart.Checked = SafeIsAutoStart();

        _tray.ContextMenuStrip = _menu;
        _tray.Icon = _icoOff;
        _tray.Text = "직원 호출 알림";
        _tray.MouseDoubleClick += (_, e) => { if (e.Button == MouseButtons.Left) OpenAdminWeb(); };
        _tray.MouseClick += (_, e) => { if (e.Button == MouseButtons.Left) BringPopupsToFront(); };
        _tray.BalloonTipClicked += (_, _) => BringPopupsToFront();
        _tray.Visible = true;

        AutoStart.InitOnStartup();

        if (loaded == null)
            ShowBalloon("설정 파일을 읽지 못했어요", $"기본값으로 실행해요. 설정 파일을 고쳐 주세요. ({loadError})", ToolTipIcon.Warning);

        _health.Tick += (_, _) => OnHealthTick();
        _health.Start();
        _reload.Tick += (_, _) => ReloadSettings();
        StartWatcher();

        // 다른 프로세스에서 "MapoKioskStaff.exe --exit" 로 끌 수 있게
        _exitSignal = new EventWaitHandle(false, EventResetMode.AutoReset, ExitEventName);
        _exitWait = ThreadPool.RegisterWaitForSingleObject(_exitSignal, (_, _) => Ui(() =>
        {
            Log.Info("--exit 요청을 받았어요");
            ExitApp();
        }), null, Timeout.Infinite, executeOnlyOnce: true);

        StartClient();
        UpdateTray();
    }

    public static bool SignalExit()
    {
        if (!EventWaitHandle.TryOpenExisting(ExitEventName, out var h)) return false;
        using (h) h.Set();
        return true;
    }

    void Ui(Action a)
    {
        try
        {
            if (!_ui.IsDisposed && _ui.IsHandleCreated) _ui.BeginInvoke(a);
        }
        catch (InvalidOperationException) { /* 종료 중 */ }
    }

    // ───────────────────────── 서버 연결 ─────────────────────────

    void StartClient()
    {
        _client?.Dispose();
        _client = null;

        if (!_settings.TryGetServerUri(out _))
        {
            _state = ConnState.Disconnected;
            _lastError = "ServerUrl 설정이 올바르지 않아요";
            Log.Error($"ServerUrl 설정이 올바르지 않아요: '{_settings.ServerUrl}'");
            ShowBalloon("서버 주소를 확인해 주세요", $"설정 파일의 ServerUrl 값이 올바르지 않아요: {_settings.ServerUrl}", ToolTipIcon.Error);
            UpdateTray();
            return;
        }

        var client = new ServerClient(_settings.BaseUrl, _settings.DeviceKey);
        client.StatusChanged += (c, st, detail) => Ui(() => { if (ReferenceEquals(c, _client)) OnStatus(st, detail); });
        client.EventReceived += OnServerEvent;
        _client = client;
        client.Start();
    }

    void OnStatus(ConnState state, string detail)
    {
        _state = state;
        switch (state)
        {
            case ConnState.Connected:
                bool wasWarned = _disconnectWarned;
                _lastError = null;
                _disconnectedSince = null;
                _disconnectWarned = false;
                if (!_everConnected)
                {
                    _everConnected = true;
                    ShowBalloon("마포청소년센터 직원 호출", "직원 호출 알림을 받을 준비가 됐어요", ToolTipIcon.Info);
                }
                else if (wasWarned)
                {
                    ShowBalloon("마포청소년센터 직원 호출", "관리 서버에 다시 연결됐어요", ToolTipIcon.Info);
                }
                break;
            case ConnState.Disconnected:
                _lastError = string.IsNullOrWhiteSpace(detail) ? "연결이 끊겼어요" : detail;
                _disconnectedSince ??= DateTime.Now;
                break;
            case ConnState.Connecting:
                _disconnectedSince ??= DateTime.Now;
                break;
        }
        UpdateTray();
    }

    /// <summary>서버 스레드에서 불려요. JSON 해석까지 여기서 하고, 화면 일은 UI 스레드로 넘겨요.</summary>
    void OnServerEvent(ServerClient source, string name, string data)
    {
        switch (name)
        {
            case "staffCall":
                StaffCall call;
                try { call = StaffCall.Parse(data); }
                catch (Exception ex)
                {
                    Log.Warn($"staffCall 데이터를 읽지 못해 건너뛰어요: {ex.Message} · data={Short(data, 300)}");
                    return;
                }
                Log.Info($"staffCall 받음 id={call.Id} kiosk={call.KioskId} 장소={call.Place} service={call.Service ?? "null"} screen={call.Screen ?? "null"} → '{call.WhereText}'");
                Ui(() => OnStaffCall(call));
                break;

            case "staffCallAck":
                StaffCallAck ack;
                try { ack = StaffCallAck.Parse(data); }
                catch (Exception ex)
                {
                    Log.Warn($"staffCallAck 데이터를 읽지 못해 건너뛰어요: {ex.Message} · data={Short(data, 300)}");
                    return;
                }
                Log.Info($"staffCallAck 받음 id={ack.Id} by={ack.AckBy ?? "(없음)"}");
                Ui(() => OnStaffCallAck(ack));
                break;

            default:
                Log.Info($"쓰지 않는 이벤트 '{name}' 는 무시해요");
                break;
        }
    }

    // ───────────────────────── 호출 처리 ─────────────────────────

    void OnStaffCall(StaffCall call)
    {
        if (_exiting) return;
        if (!string.IsNullOrWhiteSpace(call.AckBy))
        {
            Log.Info($"이미 확인된 호출이라 띄우지 않아요 id={call.Id} ackBy={call.AckBy}");
            return;
        }
        if (_visible.Any(p => p.Call.Id == call.Id) || _pending.Any(c => c.Id == call.Id))
        {
            Log.Info($"이미 떠 있는 호출이에요 id={call.Id}");
            return;
        }

        _known[call.Id] = call;
        if (_known.Count > 300)
            foreach (var old in _known.Values.OrderBy(c => c.ReceivedAt).Take(100).ToList()) _known.Remove(old.Id);

        ShowBalloon($"{call.KioskTitle} · 직원 호출",
            $"{call.Place}에서 직원을 불렀어요\n{call.WhereText} · {Labels.Clock(call.CalledAt)}",
            ToolTipIcon.Warning, 10_000);
        _sound.Start(call.Id);
        _pending.Add(call);
        FillPopups();
        UpdateTray();
    }

    void OnStaffCallAck(StaffCallAck ack)
    {
        if (_exiting) return;
        bool here = _ackedHere.ContainsKey(ack.Id);
        _sound.Stop(ack.Id, here ? "이 PC에서 확인" : "다른 곳에서 확인");
        int removedPending = _pending.RemoveAll(c => c.Id == ack.Id);
        var popup = _visible.FirstOrDefault(p => p.Call.Id == ack.Id);
        Log.Info($"호출 확인 처리 id={ack.Id} by={ack.AckBy ?? "(없음)"} · 팝업 {(popup != null ? "닫음" : "없음")}" +
                 (removedPending > 0 ? " · 대기 목록에서 뺌" : ""));
        popup?.CloseWith(here ? PopupCloseKind.AckedHere : PopupCloseKind.AckedElsewhere);

        if (here)
        {
            Log.Info($"이 PC에서 확인한 호출이라 확인 알림은 띄우지 않아요 id={ack.Id}");
        }
        else
        {
            var title = _known.TryGetValue(ack.Id, out var c) ? $"{c.KioskTitle} · 확인됨" : "직원 호출 확인";
            ShowBalloon(title, $"{Labels.Who(ack.AckBy)} 확인했어요", ToolTipIcon.Info, 5_000);
        }
        UpdateTray();
    }

    async Task<AckResult> AckAsync(StaffCall call)
    {
        if (call.IsTest)
        {
            Log.Info($"테스트 알림 확인 id={call.Id} (서버로 보내지 않아요)");
            return new AckResult(true, null);
        }
        var client = _client;
        if (client == null) return new AckResult(false, "서버 주소 설정을 확인해 주세요");

        // 서버가 SSE staffCallAck 을 POST 응답보다 먼저 보낼 수 있어서, 보내기 전에 표시해 둬요
        _ackedHere[call.Id] = DateTime.Now;
        Log.Info($"확인 전송 시작 id={call.Id} by={_settings.StaffName}");
        var r = await client.AckAsync(call.Id, _settings.StaffName);
        if (!r.Ok) _ackedHere.Remove(call.Id);
        return r;
    }

    void ShowTestCall()
    {
        Log.Info("테스트 알림을 띄워요");
        OnStaffCall(StaffCall.CreateTest());
    }

    // ───────────────────────── 호출 창 ─────────────────────────

    static Rectangle WorkArea() => (Screen.PrimaryScreen ?? Screen.AllScreens[0]).WorkingArea;

    CallPopup CreatePopup(StaffCall call)
    {
        var p = new CallPopup(call, AckAsync, _icoWindow);
        var wa = WorkArea();
        p.Location = new Point(wa.Right - p.Width - 12, wa.Bottom - p.Height - 12); // 이 모니터에서 창을 만들어 DPI를 맞춤
        _ = p.Handle;
        p.Relayout();
        p.Interacted += pp => _sound.Stop(pp.Call.Id, "단추 누름");
        p.FormClosed += (_, _) => OnPopupClosed(p);
        p.SizeChanged += (_, _) => { if (_visible.Contains(p)) Restack(); };
        return p;
    }

    bool Fits(CallPopup next)
    {
        if (_visible.Count == 0) return true;
        var wa = WorkArea();
        int margin = (int)(12 * next.ScaleFactor), gap = (int)(10 * next.ScaleFactor);
        int used = margin;
        foreach (var p in _visible)
            if (!p.UserMoved) used += p.Height + gap;
        return used + next.Height + margin <= wa.Height;
    }

    void FillPopups()
    {
        while (_pending.Count > 0 && _visible.Count < MaxVisible && !_exiting)
        {
            var call = _pending[0];
            var popup = CreatePopup(call);
            if (!Fits(popup))
            {
                popup.Dispose();
                break;
            }
            _pending.RemoveAt(0);
            _visible.Add(popup);
            Restack();
            popup.Show();
            Log.Info($"팝업 표시 id={call.Id} 위치={popup.Bounds} DPI={popup.DeviceDpi} (보이는 창 {_visible.Count}개, 대기 {_pending.Count}개)");
        }
        if (_pending.Count > 0)
            Log.Info($"창 자리가 없어 {_pending.Count}개 호출이 기다리고 있어요 (최대 {MaxVisible}개까지 보여요)");
    }

    /// <summary>오른쪽 아래부터 위로 차곡차곡 쌓아요</summary>
    void Restack()
    {
        var wa = WorkArea();
        int bottom = -1;
        foreach (var p in _visible)
        {
            if (p.UserMoved) continue;
            int margin = (int)(12 * p.ScaleFactor), gap = (int)(10 * p.ScaleFactor);
            if (bottom < 0) bottom = wa.Bottom - margin;
            p.Location = new Point(wa.Right - margin - p.Width, bottom - p.Height);
            bottom = p.Top - gap;
        }
    }

    void OnPopupClosed(CallPopup p)
    {
        _visible.Remove(p);
        _sound.Stop(p.Call.Id, "창 닫힘");
        Log.Info($"팝업 닫힘 id={p.Call.Id} 이유={p.CloseKind}");
        if (_exiting) return;
        Restack();
        FillPopups();
        UpdateTray();
    }

    void BringPopupsToFront()
    {
        foreach (var p in _visible.ToArray())
        {
            if (p.IsDisposed) continue;
            p.TopMost = true;
            p.BringToFront();
        }
        _visible.LastOrDefault()?.Activate();
    }

    // ───────────────────────── 알림 영역 ─────────────────────────

    void UpdateTray()
    {
        if (_exiting) return;
        bool online = _state == ConnState.Connected;
        int calls = _visible.Count + _pending.Count;
        bool badge = calls > 0;
        _tray.Icon = online ? (badge ? _icoOnBadge : _icoOn) : (badge ? _icoOffBadge : _icoOff);

        string shortState = _state switch
        {
            ConnState.Connected => "연결됨",
            ConnState.Connecting when _lastError == null && !_everConnected => "연결하는 중",
            _ => "연결 끊김",
        };
        var tip = $"직원 호출 알림 · {shortState}" + (badge ? $" · 호출 {calls}건" : "");
        _tray.Text = Short(tip, 127);

        string host = _settings.TryGetServerUri(out var u) ? u.Authority : _settings.ServerUrl;
        _miStatus.Text = _state switch
        {
            ConnState.Connected => $"연결 상태: 연결됨 ({host})",
            ConnState.Connecting when _lastError == null => $"연결 상태: 연결하는 중… ({host})",
            _ => $"연결 상태: 끊김 · {_lastError ?? "다시 연결하는 중"}",
        };
    }

    void ShowBalloon(string title, string text, ToolTipIcon icon, int timeoutMs = 8_000)
    {
        if (_exiting) return;
        try
        {
            _tray.ShowBalloonTip(timeoutMs, Short(title, 63), Short(string.IsNullOrWhiteSpace(text) ? " " : text, 255), icon);
            Log.Info($"알림 표시: [{title}] {text.Replace('\n', ' ')}");
        }
        catch (Exception ex)
        {
            Log.Warn($"알림 표시 실패: {ex.Message}");
        }
    }

    void OnHealthTick()
    {
        if (_disconnectedSince is DateTime since && !_disconnectWarned && DateTime.Now - since > TimeSpan.FromSeconds(60))
        {
            _disconnectWarned = true;
            Log.Warn($"1분 넘게 서버에 연결되지 않았어요 ({_lastError})");
            ShowBalloon("관리 서버와 연결이 끊겼어요",
                $"다시 연결하는 중이에요. 그동안은 호출 알림이 오지 않아요. 서버 PC가 켜져 있는지, 설정 파일의 ServerUrl({_settings.ServerUrl})이 맞는지 확인해 주세요.",
                ToolTipIcon.Warning, 10_000);
        }

        var cutoff = DateTime.Now.AddMinutes(-10);
        foreach (var id in _ackedHere.Where(kv => kv.Value < cutoff).Select(kv => kv.Key).ToList()) _ackedHere.Remove(id);
    }

    // ───────────────────────── 메뉴 동작 ─────────────────────────

    void OpenAdminWeb()
    {
        if (!_settings.TryGetServerUri(out var uri))
        {
            ShowBalloon("서버 주소를 확인해 주세요", $"설정 파일의 ServerUrl 값이 올바르지 않아요: {_settings.ServerUrl}", ToolTipIcon.Error);
            return;
        }
        try
        {
            Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
            Log.Info($"관리 웹 열기: {uri.AbsoluteUri}");
        }
        catch (Exception ex)
        {
            Log.Warn($"관리 웹 열기 실패: {ex.Message}");
            ShowBalloon("관리 웹을 열지 못했어요", ex.Message, ToolTipIcon.Error);
        }
    }

    void OpenSettingsFile()
    {
        try
        {
            if (!File.Exists(StaffSettings.FilePath)) new StaffSettings().TrySave();
            Process.Start(new ProcessStartInfo("notepad.exe", $"\"{StaffSettings.FilePath}\"") { UseShellExecute = true });
            Log.Info($"설정 파일 열기: {StaffSettings.FilePath}");
        }
        catch (Exception ex)
        {
            Log.Warn($"설정 파일 열기 실패: {ex.Message}");
            ShowBalloon("설정 파일을 열지 못했어요", ex.Message, ToolTipIcon.Error);
        }
    }

    static bool SafeIsAutoStart()
    {
        try { return AutoStart.IsEnabled(); }
        catch { return false; }
    }

    void ToggleAutoStart()
    {
        try
        {
            if (AutoStart.IsEnabled())
            {
                AutoStart.Disable();
                Log.Info("윈도우 시작 시 자동 실행을 껐어요");
            }
            else
            {
                AutoStart.Enable();
                Log.Info("윈도우 시작 시 자동 실행을 켰어요");
            }
        }
        catch (Exception ex)
        {
            Log.Warn($"자동 실행 설정 변경 실패: {ex.Message}");
            ShowBalloon("자동 실행 설정을 바꾸지 못했어요", ex.Message, ToolTipIcon.Error);
        }
    }

    // ───────────────────────── 설정 다시 읽기 ─────────────────────────

    void StartWatcher()
    {
        try
        {
            _watcher = new FileSystemWatcher(AppContext.BaseDirectory, "appsettings.json")
            {
                NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.FileName | NotifyFilters.Size | NotifyFilters.CreationTime,
                SynchronizingObject = _ui,
            };
            _watcher.Changed += (_, _) => RestartReloadTimer();
            _watcher.Created += (_, _) => RestartReloadTimer();
            _watcher.Renamed += (_, _) => RestartReloadTimer();
            _watcher.EnableRaisingEvents = true;
        }
        catch (Exception ex)
        {
            Log.Warn($"설정 파일 감시를 시작하지 못했어요 (바꾼 설정은 다시 실행해야 적용돼요): {ex.Message}");
        }
    }

    void RestartReloadTimer()
    {
        _reload.Stop();
        _reload.Start();
    }

    /// <summary>메모장에서 설정 파일을 저장하면 바로 적용해요. 서버 주소나 키가 바뀌면 다시 연결해요.</summary>
    void ReloadSettings()
    {
        _reload.Stop();
        if (_exiting) return;
        var next = StaffSettings.TryLoad(out var err);
        if (next == null)
        {
            ShowBalloon("설정 파일을 읽지 못했어요", $"이전 설정으로 계속 실행해요. 파일을 고쳐서 다시 저장해 주세요. ({err})", ToolTipIcon.Warning);
            return;
        }
        _cmd.ApplyTo(next);
        if (next.SameAs(_settings)) return;

        bool reconnect = next.ServerUrl != _settings.ServerUrl || next.DeviceKey != _settings.DeviceKey;
        _settings = next;
        _sound.Configure(next);
        Log.Info($"설정을 다시 읽었어요: ServerUrl={next.ServerUrl} StaffName={next.StaffName} " +
                 $"RepeatSoundSeconds={next.RepeatSoundSeconds} StopSoundAfterSeconds={next.StopSoundAfterSeconds}");
        if (reconnect)
        {
            _lastError = null;
            _state = ConnState.Connecting;
            _disconnectedSince = DateTime.Now;
            _disconnectWarned = false;
            StartClient();
        }
        UpdateTray();
    }

    // ───────────────────────── 종료 ─────────────────────────

    void ConfirmExit()
    {
        var r = MessageBox.Show("종료하면 직원 호출 알림을 받을 수 없어요.\n종료할까요?", Program.AppTitle,
            MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2);
        if (r == DialogResult.Yes) ExitApp();
    }

    void ExitApp()
    {
        if (_exiting) return;
        _exiting = true;
        Log.Info("종료해요");
        _health.Stop();
        _reload.Stop();
        try { _watcher?.Dispose(); } catch { }
        try { _exitWait.Unregister(null); } catch { }
        _client?.Dispose();
        _client = null;
        _sound.Dispose();
        foreach (var p in _visible.ToArray()) p.CloseWith(PopupCloseKind.AppExit);
        _visible.Clear();
        _pending.Clear();
        _tray.Visible = false;
        ExitThread();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _tray.Visible = false;
            _tray.Dispose();
            _menu.Dispose();
            _health.Dispose();
            _reload.Dispose();
            _exitSignal.Dispose();
            foreach (var i in new[] { _icoOn, _icoOff, _icoOnBadge, _icoOffBadge, _icoWindow }) i.Dispose();
            _ui.Dispose();
        }
        base.Dispose(disposing);
    }

    static string Short(string s, int max) => s.Length <= max ? s : s[..(max - 1)] + "…";
}
