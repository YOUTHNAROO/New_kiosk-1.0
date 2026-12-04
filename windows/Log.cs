namespace MapoKiosk;

/// <summary>%LOCALAPPDATA%\MapoKiosk\logs\yyyy-MM-dd.log 에 남기는 간단한 운영 로그 (30일 보관)</summary>
public static class Log
{
    static readonly object Gate = new();
    public static string Folder { get; } = Path.Combine(KioskSettings.DataDir, "logs");

    static Log()
    {
        try
        {
            Directory.CreateDirectory(Folder);
            foreach (var f in Directory.GetFiles(Folder, "*.log"))
                if (File.GetLastWriteTime(f) < DateTime.Now.AddDays(-30)) File.Delete(f);
        }
        catch { /* 로그 폴더 문제로 앱이 멈추면 안 됨 */ }
    }

    public static void Info(string message) => Write("INFO", message);
    public static void Warn(string message) => Write("WARN", message);
    public static void Error(string message, Exception? ex = null) => Write("ERROR", ex == null ? message : $"{message}: {ex}");

    public static void Write(string level, string message)
    {
        try
        {
            var line = $"{DateTime.Now:yyyy-MM-dd HH:mm:ss.fff} [{level}] {message}{Environment.NewLine}";
            lock (Gate) File.AppendAllText(Path.Combine(Folder, $"{DateTime.Now:yyyy-MM-dd}.log"), line);
        }
        catch { }
    }
}
