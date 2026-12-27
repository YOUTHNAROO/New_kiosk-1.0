using System.Text;

namespace MapoKiosk;

// Parse only the Mapo kiosk settings. Never import database, parking, launcher or other program credentials.
public static class GymusSettings
{
    public static KioskConfig Import(byte[] bytes, KioskConfig current)
    {
        if (bytes.Length is 0 or > 131072) throw new KioskException("Gymus.ini 파일 크기를 확인해 주세요.");
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        string text;
        if (bytes.AsSpan().StartsWith(Encoding.Unicode.GetPreamble())) text = Encoding.Unicode.GetString(bytes, 2, bytes.Length - 2);
        else
        {
            try { text = new UTF8Encoding(false, true).GetString(bytes).TrimStart('\uFEFF'); }
            catch (DecoderFallbackException) { text = Encoding.GetEncoding(949).GetString(bytes); }
        }
        var values = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        string section = "";
        foreach (var line in text.Split('\n'))
        {
            var t = line.Trim();
            if (t.Length == 0 || t[0] is ';' or '#') continue;
            if (t.StartsWith('[') && t.EndsWith(']')) { section = t[1..^1].Trim().ToUpperInvariant(); continue; }
            if (section is not ("SERVER" or "LAST_CONNECT" or "RECEIPT_PRINTER" or "MEMBER_CONFIRM" or "CREDIT_CARD" or "KIOSK_GOLF_CONFIG")) continue;
            int eq = t.IndexOf('=');
            if (eq < 1) continue;
            var name = section + "." + t[..eq].Trim();
            if (!values.TryAdd(name, t[(eq+1)..].Trim())) throw new KioskException("Gymus.ini에 중복 설정이 있어 적용하지 않았어요.");
        }
        string Value(string key) => values.TryGetValue(key, out var v) && v.Length > 0 ? v
            : throw new KioskException($"Gymus.ini의 {key} 설정을 확인해 주세요.");
        string Decode(string key)
        {
            try
            {
                var v = new UTF8Encoding(false, true).GetString(Convert.FromBase64String(Value(key)));
                if (string.IsNullOrWhiteSpace(v) || v.Any(char.IsControl) || v.Length > 4096) throw new FormatException();
                return v;
            }
            catch (Exception e) when (e is FormatException or DecoderFallbackException)
            { throw new KioskException($"Gymus.ini의 {key} 형식이 맞지 않아요."); }
        }
        bool Enabled(string key) => Value(key) switch { "Y" => true, "N" => false, _ => throw new KioskException($"{key} 값이 올바르지 않아요.") };
        int Int(string key, int min, int max) => int.TryParse(Value(key), out var n) && n >= min && n <= max
            ? n : throw new KioskException($"{key} 범위를 확인해 주세요.");
        (string port, int baud) Serial(string name)
        {
            var port = "COM" + Int(name + ".PORT", 1, 256);
            var baud = Int(name + ".BAUDRATE", 9600, 115200);
            if (!KioskConfig.Bauds.Contains(baud)) throw new KioskException("지원되지 않는 통신 속도예요.");
            return (port, baud);
        }

        var url = Decode("SERVER.IP").TrimEnd('/');
        var path = Value("SERVER.BASE_URI").TrimEnd('/');
        if (url is not ("http://platform.youth.seoul.kr" or "https://platform.youth.seoul.kr")
            || path != "/be.asp/ty.youth" || Value("LAST_CONNECT.CenterID") != "116")
            throw new KioskException("마포센터 통합플랫폼 주소와 센터 ID가 맞지 않아요.");
        var c = current.Clone();
        c.Member.Mode = "platform";
        var pf = c.Member.Platform ??= new();
        // Preserve an existing HTTPS configuration on repeat imports.
        pf.Url = pf.Url == "https://platform.youth.seoul.kr" ? pf.Url : url;
        pf.BasePath = path;
        pf.CenterId = "116";
        pf.ApiKey = Decode("SERVER.API_KEY");
        pf.UserId = "KIOSK";
        pf.Write = false;
        pf.AutoCancel = false;
        pf.Ip = "";
        if (Value("RECEIPT_PRINTER.TYPE") != "SERIAL" || Value("MEMBER_CONFIRM.TYPE") != "SERIAL"
            || Value("MEMBER_CONFIRM.KIND") != "BARCODE" || Value("CREDIT_CARD.TYPE") != "V")
            throw new KioskException("마포센터의 시리얼 프린터·바코드 리더·가상 결제기 구성인지 확인해 주세요.");
        c.Printer.Enabled = Enabled("RECEIPT_PRINTER.USE_YN") && Enabled("KIOSK_GOLF_CONFIG.RECEIPT_PRINTER_USE_YN");
        c.Printer.Connection = "serial";
        (c.Printer.Port, c.Printer.Baud) = Serial("RECEIPT_PRINTER");
        c.MemberCard.Mode = Enabled("MEMBER_CONFIRM.USE_YN") ? "reader" : "off";
        c.MemberCard.Input = "serial";
        (c.MemberCard.Port, c.MemberCard.Baud) = Serial("MEMBER_CONFIRM");
        c.Card.Mode = Enabled("CREDIT_CARD.USE_YN") ? "niceDll" : "off";
        c.Card.Van = "NICE";
        c.Card.VatPolicy = "item";
        c.Card.CultureSplit = false;
        c.Card.LocalCard = c.Card.SeoulPay.Enabled = c.Card.ZeroPay.Enabled = false;
        if (current.Member.Platform?.CenterId != pf.CenterId || current.Member.Platform.Url != pf.Url || current.Member.Platform.BasePath != pf.BasePath)
        {
            c.Card.LocalTerminalId = c.Card.CultureTerminalId = "";
            c.Card.SeoulPay = new();
            c.Card.ZeroPay = new() { Port = 8092 };
        }
        c.Card.TerminalId = "";
        c.Card.VanOther = "";
        (c.Card.ReaderPort, c.Card.ReaderBaud) = Serial("CREDIT_CARD");
        c.Screen.IdleSeconds = Int("KIOSK_GOLF_CONFIG.SECOND_AUTO_FORM_CLOSE", 20, 600);
        c.Screen.ResultSeconds = Int("KIOSK_GOLF_CONFIG.SECOND_AUTO_GOODBYEFORM_CLOSE", 3, 60);
        if (c.Validate() is { } error) throw new KioskException(error);
        return c;
    }
}
