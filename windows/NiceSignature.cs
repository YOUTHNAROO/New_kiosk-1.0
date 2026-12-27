using Microsoft.Win32;

namespace MapoKiosk;

internal static class NiceSignature
{
    internal static TestResult Explain(string status) => status switch
    {
        "screen" => new(true, "NICE 화면 서명 설정과 서명창 파일을 확인했습니다. 실제 서명은 승인 요청 시 확인하세요."),
        "pad" => new(true, "NICE 서명패드 설정을 확인했습니다. 실제 장치 연결은 별도로 확인하세요."),
        "pending" => new(false, "처음 화면에서 서명 설정을 다시 확인합니다."),
        "noPort" => new(false, "NICE 환경설정에서 서명패드 포트와 통신 속도를 먼저 확인하세요."),
        "size" => new(false, "서명창이 화면을 벗어납니다. Windows 해상도와 화면 배율을 확인하세요."),
        "access" => new(false, "NICE 서명 설정을 저장할 수 없습니다. Windows 설치 계정과 설정 폴더 권한을 확인하세요."),
        "layout" => new(false, "NVCAT.ini에서 서명창 설정을 확인하지 못했습니다. NICE 설치본을 확인하세요."),
        "conflict" => new(false, "제로페이 스캐너가 서명패드로 설정되어 있습니다. 서명 방식과 스캐너를 함께 확인하세요."),
        "setup" => new(false, "NICE 환경설정에서 터치스크린 또는 서명패드 하나를 선택해 저장한 뒤 다시 확인하세요."),
        _ => new(false, "NICE 설치 및 서명 설정을 확인하세요.")
    };

    internal static string Apply(KioskConfig.CardPart card, int width, int height)
    {
        if (!card.IsNice) return "off";
        if (card.SignatureMode == "screen" && card.ZeroPay.Enabled && card.ZeroPayReader == "pad") return "conflict";
        try
        {
            using var gate = new Mutex(false, @"Local\Youthnaroo.NiceBridge32");
            try { if (!gate.WaitOne(0)) return "pending"; }
            catch (AbandonedMutexException) { gate.ReleaseMutex(); return "pending"; }
            try
            {
                string root = SignatureProfile.Root;
                if (!File.Exists(Path.Combine(root, "NICEVCAT.exe")) ||
                    !File.Exists(Path.Combine(root, "NICEPOSICV105.dll"))) return "missing";
                using var user = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry32);
                const string path = @"NicePos\Settings";
                using var key = user.OpenSubKey(path, false);
                if (key == null) return "setup";
                object? Read(string name)
                {
                    var value = key.GetValue(name, null, RegistryValueOptions.DoNotExpandEnvironmentNames);
                    if (value == null || key.GetValueKind(name) is not (RegistryValueKind.DWord or RegistryValueKind.String)) return null;
                    return value;
                }
                void Write(string name, object value)
                {
                    using var dest = user.OpenSubKey(path, true) ?? throw new UnauthorizedAccessException();
                    dest.SetValue(name, value, value is int ? RegistryValueKind.DWord : RegistryValueKind.String);
                }
                bool Set(string name) => Read(name)?.ToString()?.Trim() is { Length: > 0 } v && v != "0";
                Action Install()
                {
                    var ini = File.ReadAllBytes(Path.Combine(root, "NVCAT.ini"));
                    var plan = SignatureProfile.Layout(width, height, ini) ?? throw new ArgumentOutOfRangeException();
                    return SignatureProfile.Install(root, plan, ini);
                }
                return SignatureProfile.Apply(card.SignatureMode, Read, Write, Install, Set("SignPort") && Set("SignBaud"));
            }
            finally { gate.ReleaseMutex(); }
        }
        catch (UnauthorizedAccessException) { return "access"; }
        catch (InvalidDataException) { return "layout"; }
        catch (ArgumentOutOfRangeException) { return "size"; }
        catch (Exception ex)
        {
            Log.Warn("[NICE 서명] 설정 확인 실패 " + ex.GetType().Name);
            return "check";
        }
    }
}
