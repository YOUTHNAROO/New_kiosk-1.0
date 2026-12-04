using System.Reflection;

namespace MapoKiosk.StaffNotifier;

static class AppInfo
{
    public static string Version { get; } =
        typeof(AppInfo).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion.Split('+')[0]
        ?? typeof(AppInfo).Assembly.GetName().Version?.ToString(3) ?? "0.0.0";
}

static class Program
{
    public const string AppTitle = "마포청소년센터 직원 호출 알림";
    const string MutexName = @"Local\MapoKioskStaff.SingleInstance";

    [STAThread]
    static void Main(string[] args)
    {
        var cmd = CommandLine.Parse(args);

        // MapoKioskStaff.exe --exit : 실행 중인 앱을 끄고 끝나요 (업데이트·정리용)
        if (cmd.Exit)
        {
            bool sent = TrayApp.SignalExit();
            Log.Info(sent ? "--exit: 실행 중인 앱에 종료를 요청했어요" : "--exit: 실행 중인 앱이 없어요");
            return;
        }

        using var mutex = new Mutex(initiallyOwned: true, MutexName, out bool isFirst);
        if (!isFirst)
        {
            Log.Info("이미 실행 중이라 새로 시작하지 않아요");
            MessageBox.Show("직원 호출 알림이 이미 실행 중이에요.\n화면 오른쪽 아래 알림 영역의 종 아이콘을 확인해 주세요.",
                AppTitle, MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }

        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.SetDefaultFont(new Font(Theme.FontFace, 9f));
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
        Application.ThreadException += (_, e) => Log.Error("처리하지 못한 오류 (화면)", e.Exception);
        AppDomain.CurrentDomain.UnhandledException += (_, e) => Log.Error("처리하지 못한 오류", e.ExceptionObject as Exception);
        TaskScheduler.UnobservedTaskException += (_, e) =>
        {
            Log.Error("처리하지 못한 오류 (작업)", e.Exception);
            e.SetObserved();
        };

        Log.Info($"시작 v{AppInfo.Version} · {Environment.ProcessPath}");
        try
        {
            using var app = new TrayApp(cmd);
            Application.Run(app);
        }
        catch (Exception ex)
        {
            Log.Error("앱이 멈췄어요", ex);
            MessageBox.Show($"직원 호출 알림을 실행하지 못했어요.\n{ex.Message}", AppTitle, MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
        Log.Info("끝");
    }
}
