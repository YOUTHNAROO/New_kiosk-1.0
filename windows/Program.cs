using System.Diagnostics;

namespace MapoKiosk;

internal static class Program
{
    const string MutexName = @"Local\MapoKiosk.SingleInstance";
    static string[] startArgs = [];

    [STAThread]
    static void Main(string[] args)
    {
        if(args.Length == 2 && args[0] == "--apply-release" && int.TryParse(args[1],out int pid))
        {
            ServerClient.ReplaceApp(pid);
            return;
        }
        startArgs = args.Where(a => a != "--restarted" && a != "--updated").ToArray();

        // 한 대에 한 개만 실행. 재시작 중이면 이전 프로세스가 끝날 때까지 잠깐 기다림
        using var mutex = new Mutex(true, MutexName, out bool first);
        if (!first)
        {
            if (!args.Contains("--restarted")) return;
            try { if (!mutex.WaitOne(TimeSpan.FromSeconds(15))) return; }
            catch (AbandonedMutexException) { /* 이전 프로세스가 비정상 종료 — 소유권은 넘어옴 */ }
        }

        var settings = KioskSettings.Load(args);

        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
        Application.ThreadException += (_, e) => Log.Error("화면 처리 중 예외", e.Exception);
        AppDomain.CurrentDomain.UnhandledException += (_, e) =>
        {
            Log.Error("처리되지 않은 예외로 앱을 다시 시작합니다", e.ExceptionObject as Exception);
            if (settings.Kiosk) Restart();
        };

        ApplicationConfiguration.Initialize();
        if (args.Contains("--import-gymus"))
        {
            try
            {
                if (GymusImport.Choose(null, new ConfigStore(settings)) == null) return;
            }
            catch (Exception ex)
            {
                MessageBox.Show(ex is KioskException ? ex.Message : "설정을 가져오지 못했습니다. 파일과 저장 권한을 확인해 주세요.", "Gymus");
                return;
            }
            startArgs = startArgs.Where(a => a != "--import-gymus").ToArray();
        }
        Application.Run(new MainForm(settings));
    }

    /// <summary>같은 인자로 새 프로세스를 띄우고 지금 프로세스는 끝냄</summary>
    public static void Restart()
    {
        try
        {
            var psi = new ProcessStartInfo(Environment.ProcessPath!) { UseShellExecute = false };
            foreach (var a in startArgs) psi.ArgumentList.Add(a);
            psi.ArgumentList.Add("--restarted");
            Process.Start(psi);
        }
        catch (Exception ex) { Log.Error("재시작 실패", ex); }
        Environment.Exit(1);
    }
}
