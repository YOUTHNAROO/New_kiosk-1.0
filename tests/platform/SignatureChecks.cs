using System.Text;
using System.Text.Json;
using MapoKiosk;

internal static class SignatureChecks
{
    static void Check(bool ok)
    {
        if (!ok) throw new Exception("Signature profile check failed");
    }

    static void Reject<T>(Action fn) where T : Exception
    {
        try { fn(); }
        catch (T) { return; }
        throw new Exception($"Expected {typeof(T).Name}");
    }

    public static void Run()
    {
        var card = JsonSerializer.Deserialize<KioskConfig.CardPart>("""{"mode":"niceDll","zeroPayReader":"pad","zeroPay":{"enabled":true}}""", KioskConfig.Json)!;
        Check(card.SignatureMode == "pad" && new KioskConfig.CardPart().SignatureMode == "screen");
        Check(SignatureProfile.Current("N","Y") == "pad" && SignatureProfile.Current(1,0) == "screen");
        Check(SignatureProfile.Current("0",1) == "setup" && SignatureProfile.Current("1","1") == "setup");

        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        var enc = Encoding.GetEncoding(949);
        string source = "[Settings]\r\nCUSTUM=N\r\nCUSTUMCASH=N\r\n; 고정 항목\r\n";
        foreach (string section in new[] {"Skin", "SignDlg", "ButtonOK", "ButtonRetry", "ButtonCancel"})
        {
            source += $"[{section}]\r\nX =0\r\nY =0\r\nWidth =1\r\nHeight =1\r\n";
            if (section != "SignDlg") source += @"ImagePath =C:\\NICEVCAT\\default.jpg" + "\r\n";
        }
        source += "[BACKUP]\r\nX=10\r\n;한글\r\n";
        var bytes = enc.GetBytes(source);
        var plan = SignatureProfile.Layout(1080, 1920, bytes)!;
        Check(plan.Images.Count == 4 && plan.Regions["Skin"] == new SignatureProfile.Rect(60,552,960,816));
        string result = enc.GetString(plan.Content);
        Check(result.Contains("CUSTUM=Y\r\nCUSTUMCASH=N\r\n; 고정 항목\r\n"));
        Check(result.Contains(@"ImagePath =C:\\NICEVCAT\\YN") && result.EndsWith("[BACKUP]\r\nX=10\r\n;한글\r\n"));
        foreach (var (width,n) in new[] {(1080,7),(880,6),(750,5),(620,4)})
        {
            var boxes = SignatureProfile.Layout(width, 1200, bytes)!.Regions;
            var skin = boxes["Skin"];
            var sign = boxes["SignDlg"];
            Check(sign.Width==128*n && sign.Height==64*n && skin.Width<=width);
            foreach (var btn in new[] {boxes["ButtonOK"],boxes["ButtonCancel"],boxes["ButtonRetry"]})
                Check(sign.Y + sign.Height < btn.Y && btn.Y + btn.Height <= skin.Height && btn.X + btn.Width <= skin.Width);
        }
        Check(SignatureProfile.Layout(420,1920,bytes) == null && SignatureProfile.Layout(1080,400,bytes) == null);
        Reject<InvalidDataException>(() => SignatureProfile.Layout(1080,1920,enc.GetBytes(source.Replace("[Skin]", "[Other]"))));
        Reject<InvalidDataException>(() => SignatureProfile.Layout(1080,1920,enc.GetBytes(source+"[Settings]\r\nCUSTUM=Y")));
        Reject<InvalidDataException>(() => SignatureProfile.Layout(1080,1920,Encoding.Unicode.GetBytes(source)));
        var utf8 = Encoding.UTF8.GetBytes("\ufeff" + source);
        Check(Encoding.UTF8.GetString(SignatureProfile.Layout(1080,1920,utf8)!.Content).StartsWith("\ufeff[Settings]\r\nCUSTUM=Y"));
        var folder = Directory.CreateTempSubdirectory("kiosk-signature-");
        try
        {
            string file = Path.Combine(folder.FullName, "NVCAT.ini");
            File.WriteAllBytes(file,bytes);
            var flags = new Dictionary<string,object>();
            object? Read(string key) => flags.GetValueOrDefault(key);
            void Write(string key,object value) => flags[key] = value;
            int count = 0;
            Action Install()
            {
                ++count;
                var before = File.ReadAllBytes(file);
                var next = SignatureProfile.Layout(1080,1920,before)!;
                return SignatureProfile.Install(folder.FullName,next,before);
            }
            Check(SignatureProfile.Apply("screen",Read,Write,Install,true)=="setup" && flags.Count==0);
            flags["TOUCHSCREEN"]="N"; flags["SignUse"]="Y";
            Check(SignatureProfile.Apply("invalid",Read,Write,Install,true)=="setup" && count==0);
            void Fail(string key,object value)
            {
                if (key=="TOUCHSCREEN") throw new IOException();
                Write(key,value);
            }
            Reject<IOException>(() => SignatureProfile.Apply("screen",Read,Fail,Install,true));
            Check((string)flags["SignUse"]=="Y" && (string)flags["TOUCHSCREEN"]=="N" && bytes.SequenceEqual(File.ReadAllBytes(file)));
            Check(SignatureProfile.Apply("screen",Read,Write,Install,false)=="screen");
            Check((string)flags["SignUse"]=="N" && (string)flags["TOUCHSCREEN"]=="Y");
            Check(File.ReadAllBytes(file+".youthnaroo.bak").SequenceEqual(bytes));
            Check(SignatureProfile.Apply("screen",Read,Fail,Install,true)=="screen" && plan.Content.SequenceEqual(File.ReadAllBytes(file)));
            Check(SignatureProfile.Apply("pad",Read,Write,Install,false)=="noPort");
            Check(SignatureProfile.Apply("pad",Read,Write,Install,true)=="pad" && count==3);
            Check((string)flags["SignUse"]=="Y" && (string)flags["TOUCHSCREEN"]=="N");
            File.WriteAllBytes(file,bytes);
            var restore = Install();
            File.WriteAllBytes(file,utf8);
            restore();
            Check(utf8.SequenceEqual(File.ReadAllBytes(file)));
            Reject<IOException>(()=>SignatureProfile.Install(folder.FullName,plan,bytes));
        }
        finally { folder.Delete(true); }
        Console.WriteLine("NICE signature defaults, layouts, rollback and pad selection OK");
    }
}
