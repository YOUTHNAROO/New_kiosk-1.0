using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace MapoKiosk;

/// <summary>전체 화면 창 하나에 WebView2를 꽉 채워 kiosk.html 을 띄우고, 설정·기기·관리 서버를 묶음</summary>
public sealed class MainForm : Form
{
    readonly KioskSettings s;
    readonly WebView2 web = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.Black };
    readonly System.Windows.Forms.Timer dailyTimer = new() { Interval = 60_000 };
    readonly ConfigStore cfg;
    readonly RefundStore refunds = new();
    readonly GuestbookStore guestbook = new();
    readonly PaymentStore payments = new();
    readonly ServerClient server;
    Devices devices;
    KioskBridge? bridge;
    SerialCardReader? reader;  // 회원증 리더가 시리얼(COM)일 때
    string readerKey = "";
    string webRoot;
    string? pendingWebRoot;   // 이용 중에는 화면을 바꾸지 않고 처음 화면으로 돌아왔을 때 적용
    bool allowClose;
    DateTime lastDailyReload = DateTime.MinValue;

    string MediaHost => "media." + s.HostName;

    public MainForm(KioskSettings settings)
    {
        s = settings;
        cfg = new ConfigStore(s);
        devices = Devices.Create(cfg.Current);
        webRoot = ServerClient.CurrentWeb().Folder ?? s.ResolvedWebRoot;
        server = new ServerClient(cfg, refunds, guestbook, () => devices, MediaHost) { Payments = payments };

        Text = "시립마포청소년센터 키오스크";
        BackColor = Color.Black;
        Icon = Icon.ExtractAssociatedIcon(Environment.ProcessPath!);
        if (s.Kiosk)
        {
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            Bounds = Screen.PrimaryScreen!.Bounds;   // 작업 표시줄까지 덮음
            TopMost = s.TopMost;
            ShowInTaskbar = false;
        }
        else
        {
            StartPosition = FormStartPosition.CenterScreen;   // --dev: 세로 비율의 일반 창
            var h = Math.Min(Screen.PrimaryScreen!.WorkingArea.Height - 40, 1920);
            ClientSize = new Size(h * 9 / 16, h);
        }

        Controls.Add(web);
        Load += async (_, _) => await InitAsync();
        FormClosing += OnFormClosing;
        dailyTimer.Tick += (_, _) => DailyReload();

        // 설정이 바뀌면 기기를 새로 만들고, 관리 웹에서 바뀐 것이면 화면에도 알림
        cfg.Changed += (c, from) => BeginInvoke(() =>
        {
            devices = Devices.Create(c);
            ApplyReader(c);
            if (from == "server") bridge?.PushEvent("settings.changed", c.Masked());
            else server.Kick();
        });
        server.Push += (name, data) => BeginInvoke(() => bridge?.PushEvent(name, data));
        server.Command += (type) => BeginInvoke(() => OnCommand(type));
        server.WebUpdated += (folder) => BeginInvoke(() => { pendingWebRoot = folder; OnScreenChanged(server.Screen); });

        if (s.HideCursor) Cursor.Hide();
        if (s.KeepScreenOn) NativeMethods.KeepAwake(true);
    }

    async Task InitAsync()
    {
        try
        {
            if (!File.Exists(Path.Combine(webRoot, s.StartPage)))
                throw new FileNotFoundException($"화면 파일을 찾지 못했어요: {Path.Combine(webRoot, s.StartPage)}");

            var options = new CoreWebView2EnvironmentOptions
            {
                AdditionalBrowserArguments = "--autoplay-policy=no-user-gesture-required --disable-pinch --overscroll-history-navigation=0"
                    + (s.Dev ? " --remote-debugging-port=9229" : ""),   // --dev 일 때만: 이 PC 안에서 화면 자동 점검용
                Language = "ko-KR",
            };
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(KioskSettings.DataDir, "WebView2"), options);
            await web.EnsureCoreWebView2Async(env);
            var core = web.CoreWebView2;

            var st = core.Settings;
            st.AreDefaultContextMenusEnabled = false;
            st.AreDevToolsEnabled = s.DevTools;
            st.AreBrowserAcceleratorKeysEnabled = s.DevTools;   // F5, Ctrl+P, Ctrl+F 등 막기
            st.IsStatusBarEnabled = false;
            st.IsZoomControlEnabled = false;
            st.IsPinchZoomEnabled = false;
            st.IsSwipeNavigationEnabled = false;
            st.IsGeneralAutofillEnabled = false;
            st.IsPasswordAutosaveEnabled = false;

            core.SetVirtualHostNameToFolderMapping(s.HostName, webRoot, CoreWebView2HostResourceAccessKind.Allow);
            core.SetVirtualHostNameToFolderMapping(MediaHost, ServerClient.AdsDir, CoreWebView2HostResourceAccessKind.Allow);

            core.NewWindowRequested += (_, e) => { e.Handled = true; Log.Warn($"새 창 차단: {e.Uri}"); };
            core.DownloadStarting += (_, e) => { e.Cancel = true; };
            core.PermissionRequested += (_, e) => { e.State = CoreWebView2PermissionState.Deny; };
            core.NavigationStarting += (_, e) =>
            {
                if (!IsOwnPage(e.Uri)) { e.Cancel = true; Log.Warn($"다른 사이트 이동 차단: {e.Uri}"); }
            };
            core.ProcessFailed += OnProcessFailed;

            bridge = new KioskBridge(this, core, s, cfg, () => devices, refunds, guestbook, payments, server);
            core.WebMessageReceived += bridge.OnMessage;
            ApplyReader(cfg.Current);

            core.Navigate(StartUrl);
            if (s.DailyReloadHour is >= 0 and <= 23) dailyTimer.Start();
            Log.Info($"시작: {webRoot} (키오스크 모드 {s.Kiosk}, ID {cfg.Current.Kiosk.Id}, 서버 {(cfg.Current.Server.Url is { Length: > 0 } u ? u : "없음")})");
        }
        catch (WebView2RuntimeNotFoundException ex)
        {
            Fatal("WebView2 런타임이 설치되어 있지 않아요. 마이크로소프트 'WebView2 Runtime'을 설치한 뒤 다시 실행해 주세요.", ex);
        }
        catch (Exception ex)
        {
            Fatal("키오스크 화면을 열지 못했어요.", ex);
        }
    }

    /// <summary>회원증 리더 '시리얼(COM)': 포트를 열어 두고 읽은 번호를 화면에 card.read 로 넘김. 설정이 바뀌면 다시 열기</summary>
    void ApplyReader(KioskConfig c)
    {
        var want = c.MemberCard.Mode == "reader" && c.MemberCard.Input == "serial" ? $"{c.MemberCard.Port}:{c.MemberCard.Baud}" : "";
        if (want == readerKey && (want == "" || reader != null)) return;
        reader?.Dispose();
        reader = null;
        readerKey = want;
        if (want == "") return;
        try { reader = new SerialCardReader(c.MemberCard.Port, c.MemberCard.Baud, v => BeginInvoke(() => bridge?.PushEvent("card.read", new { cardId = v }))); }
        catch (Exception ex) { Log.Error($"회원증 리더 포트를 열지 못했어요 ({c.MemberCard.Port})", ex); }
    }

    string StartUrl => $"https://{s.HostName}/{s.StartPage}";

    bool IsOwnPage(string uri) =>
        uri.StartsWith("about:", StringComparison.OrdinalIgnoreCase) ||
        (Uri.TryCreate(uri, UriKind.Absolute, out var u) && u.Host.Equals(s.HostName, StringComparison.OrdinalIgnoreCase));

    /// <summary>화면이 바뀔 때마다 (JS app.state). 처음 화면이면 기다리던 화면 업데이트를 적용</summary>
    public void OnScreenChanged(string screen)
    {
        if (pendingWebRoot == null || screen != "home" || web.CoreWebView2 == null) return;
        var core = web.CoreWebView2;
        webRoot = pendingWebRoot;
        pendingWebRoot = null;
        core.ClearVirtualHostNameToFolderMapping(s.HostName);
        core.SetVirtualHostNameToFolderMapping(s.HostName, webRoot, CoreWebView2HostResourceAccessKind.Allow);
        core.Navigate(StartUrl);
        Log.Info($"새 화면 버전 적용: {webRoot}");
    }

    void OnCommand(string type)
    {
        switch (type)
        {
            case "reload": web.CoreWebView2?.Reload(); break;
            case "restart": Program.Restart(); break;
            case "exit-for-update": Quit(); break;
            default: Log.Warn($"알 수 없는 명령: {type}"); break;
        }
    }

    void OnProcessFailed(object? sender, CoreWebView2ProcessFailedEventArgs e)
    {
        Log.Error($"WebView2 프로세스 오류: {e.ProcessFailedKind} ({e.Reason})");
        if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited)
            BeginInvoke(() => Program.Restart());   // 브라우저 엔진 자체가 꺼짐 → 앱을 통째로 다시 시작
        else
            BeginInvoke(() => { try { web.CoreWebView2?.Reload(); } catch (Exception ex) { Log.Error("새로고침 실패", ex); Program.Restart(); } });
    }

    void DailyReload()
    {
        var now = DateTime.Now;
        if (now.Hour != s.DailyReloadHour || lastDailyReload.Date == now.Date || server.Screen != "home") return;
        lastDailyReload = now;
        Log.Info("매일 정해진 시각 새로고침");
        web.CoreWebView2?.Reload();
    }

    void Fatal(string message, Exception ex)
    {
        Log.Error(message, ex);
        Controls.Clear();
        Controls.Add(new Label
        {
            Dock = DockStyle.Fill,
            ForeColor = Color.White,
            BackColor = Color.Black,
            Font = new Font("Malgun Gothic", 20),
            TextAlign = ContentAlignment.MiddleCenter,
            Text = $"{message}\n\n안내데스크에 알려 주세요.\n\n로그: {Log.Folder}",
        });
        allowClose = true;   // 오류 화면에서는 Alt+F4 로 닫을 수 있게
    }

    void OnFormClosing(object? sender, FormClosingEventArgs e)
    {
        // 키오스크 모드에서는 Alt+F4 등 사용자 닫기를 막고, 관리자 화면·윈도우 종료만 허용
        if (s.Kiosk && !allowClose && e.CloseReason == CloseReason.UserClosing)
        {
            e.Cancel = true;
            return;
        }
        server.Dispose();
        reader?.Dispose();
        NativeMethods.KeepAwake(false);
        Log.Info($"종료 ({e.CloseReason})");
    }

    public void Quit()
    {
        allowClose = true;
        Close();
    }
}
