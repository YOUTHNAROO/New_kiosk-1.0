using System.Security.Cryptography;
using System.Text;

namespace MapoKiosk;

internal static class GymusImport
{
    internal static KioskConfig? SelectDll(IWin32Window owner, ConfigStore store)
    {
        using var picker = new OpenFileDialog
        {
            Title = "이 PC의 Gymus 원본 NVCAT.dll", Filter = "NICE 가상 단말기|NVCAT.dll",
            RestoreDirectory = true, CheckFileExists = true, AddToRecent = false,
            InitialDirectory = Directory.Exists(@"C:\Gymus") ? @"C:\Gymus" : ""
        };
        if (picker.ShowDialog(owner) != DialogResult.OK) return null;
        if (!Path.GetFileName(picker.FileName).Equals("NVCAT.dll", StringComparison.OrdinalIgnoreCase)
            || picker.FileName.StartsWith(@"\\"))
            throw new KioskException("로컬 디스크의 NVCAT.dll을 선택해 주세요.");
        var c = store.Current.Clone();
        c.Card.LocalDll = picker.FileName;
        c.Card.Mode = "niceDll";
        c.Card.Van = "NICE";
        c.Card.TerminalId = "";
        c.Member.Platform.Write = false;
        c.Member.Platform.AutoCancel = false;
        c.Card.CultureSplit = false;
        c.Card.LocalCard = c.Card.SeoulPay.Enabled = c.Card.ZeroPay.Enabled = false;
        return store.SaveLocal(c);
    }

    internal static KioskConfig? Choose(IWin32Window? owner, ConfigStore store)
    {
        using var picker = new OpenFileDialog
        {
            Title = "이 PC에서 기존 Gymus.ini 선택", Filter = "Gymus 설정|Gymus.ini|설정 파일|*.ini",
            CheckFileExists = true, Multiselect = false, RestoreDirectory = true, AddToRecent = false,
            InitialDirectory = Directory.Exists(@"C:\Gymus") ? @"C:\Gymus" : ""
        };
        if (picker.ShowDialog(owner) != DialogResult.OK) return null;
        var file = new FileInfo(picker.FileName);
        if (file.Length > 131072 || !file.Name.Equals("Gymus.ini", StringComparison.OrdinalIgnoreCase))
            throw new KioskException("기존 PC의 Gymus.ini를 선택해 주세요.");
        var before = store.Current;
        var c = GymusSettings.Import(File.ReadAllBytes(file.FullName), before);
        var printer = c.Printer.Enabled ? $"{c.Printer.Port} · {c.Printer.Baud}bps" : "꺼짐";
        var reader = c.MemberCard.Mode == "reader" ? $"{c.MemberCard.Port} · {c.MemberCard.Baud}bps" : "꺼짐";
        c.Card.LocalDll = Path.Combine(file.DirectoryName!, "NVCAT.dll");
        var card = c.Card.IsNice ? $"NICE DLL 32비트 · {c.Card.ReaderPort} · {c.Card.ReaderBaud}bps (원본 설정 유지)" : "꺼짐";
        var warning = c.Member.Platform.Url.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
            ? "\n기존 주소는 HTTP입니다. 기관에서 승인한 보호 회선에서만 적용하세요. 적용하면 조회가 시작됩니다.\n" : "";
        var message = $"시립마포청소년센터 · 116\n통합플랫폼 {c.Member.Platform.Url}\n영수증 {printer}\n회원증 {reader}\n카드 {card}\n" +
            $"화면 복귀 {c.Screen.IdleSeconds}초 · 완료 {c.Screen.ResultSeconds}초\n{warning}\n" +
            "기존 회원 연동 및 장비 설정을 변경합니다. API 키는 이 PC의 Windows 계정으로 보호합니다. 플랫폼 저장은 꺼집니다. 기존 프로그램을 종료한 뒤 적용하세요.";
        if (MessageBox.Show(owner, message, "Gymus 설정 가져오기", MessageBoxButtons.OKCancel,
            MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.OK) return null;
        if (!ReferenceEquals(before, store.Current)) throw new KioskException("설정이 변경됐어요. 다시 열어 주세요.");
        return store.SaveLocal(c);
    }
}

internal static class LocalPlatformKey
{
    const string Prefix = "dpapi:v1:";
    internal static string Protect(string key) => key.Length == 0 ? "" : Prefix + Convert.ToBase64String(
        ProtectedData.Protect(Encoding.UTF8.GetBytes(key), null, DataProtectionScope.CurrentUser));
    internal static string Restore(string stored)
    {
        if (!stored.StartsWith(Prefix, StringComparison.Ordinal)) return "";
        try { return Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(stored[Prefix.Length..]), null, DataProtectionScope.CurrentUser)); }
        catch (Exception e) when (e is FormatException or CryptographicException)
        {
            Log.Warn("보호된 설정을 열지 못했습니다. 설치 계정에서 연동 설정을 다시 확인하세요.");
            return "";
        }
    }
}
