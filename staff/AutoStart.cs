using Microsoft.Win32;

namespace MapoKiosk.StaffNotifier;

/// <summary>윈도우 시작 시 자동 실행 (HKCU\Software\Microsoft\Windows\CurrentVersion\Run 의 MapoKioskStaff 값)</summary>
static class AutoStart
{
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    public const string ValueName = "MapoKioskStaff";

    static string ExePath => Environment.ProcessPath ?? Application.ExecutablePath;
    static string Command => $"\"{ExePath}\"";
    static string MarkerPath => Path.Combine(StaffSettings.DataDir, "autostart-initialized");

    static string? Current()
    {
        using var k = Registry.CurrentUser.OpenSubKey(RunKey);
        return k?.GetValue(ValueName) as string;
    }

    public static bool IsEnabled() => !string.IsNullOrWhiteSpace(Current());

    public static void Enable()
    {
        using var k = Registry.CurrentUser.CreateSubKey(RunKey);
        k.SetValue(ValueName, Command, RegistryValueKind.String);
    }

    public static void Disable()
    {
        using var k = Registry.CurrentUser.OpenSubKey(RunKey, writable: true);
        k?.DeleteValue(ValueName, throwOnMissingValue: false);
    }

    /// <summary>
    /// 처음 실행할 때 자동 실행 값이 없으면 넣어요. 그 뒤로는 사용자가 메뉴에서 끈 상태를 존중해요.
    /// 켜져 있는데 실행 파일 위치가 바뀌었으면 경로만 고쳐요.
    /// </summary>
    public static void InitOnStartup()
    {
        try
        {
            if (!File.Exists(MarkerPath))
            {
                if (!IsEnabled())
                {
                    Enable();
                    Log.Info($"처음 실행이라 윈도우 시작 시 자동 실행을 켰어요: {Command}");
                }
                Directory.CreateDirectory(StaffSettings.DataDir);
                File.WriteAllText(MarkerPath, DateTime.Now.ToString("o"));
            }
            else
            {
                var cur = Current();
                if (!string.IsNullOrWhiteSpace(cur) && !string.Equals(cur, Command, StringComparison.OrdinalIgnoreCase))
                {
                    Enable();
                    Log.Info($"실행 파일 위치가 바뀌어 자동 실행 경로를 고쳤어요: {cur} → {Command}");
                }
            }
        }
        catch (Exception ex)
        {
            Log.Warn($"자동 실행 설정 확인 실패: {ex.Message}");
        }
    }
}
