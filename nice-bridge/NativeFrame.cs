using System.Text.RegularExpressions;

internal static class NativeFrame
{
    internal static bool Valid(string request)
    {
        var a = request.Split('\x1c');
        if (a.Length != 11 && a.Length != 15) return false;
        bool Digits(string s) => Regex.IsMatch(s, @"\A[0-9]{1,10}\z");
        if (a[1] != "10" || a[2] != "C" || a[5] != "0" || !Digits(a[3]) || !Digits(a[4])
            || !int.TryParse(a[3], out var amount) || amount <= 0 || !int.TryParse(a[4], out var vat)
            || !Regex.IsMatch(a[6], @"\A(00|0[2-9]|1[0-2])\z") || (a[6] != "00" && amount < 50000)
            || !Regex.IsMatch(a[9], @"\A[A-Za-z0-9]{10}\z") || a[10] != "") return false;
        int exempt = 0;
        if (a.Length == 15 && (a[11] != "" || a[12] != "" || !Digits(a[13]) || !int.TryParse(a[13],out exempt) || a[14] != "")) return false;
        if (exempt > amount || vat > amount - exempt) return false;
        return a[0] == "0200" && a[7] == "" && a[8] == "" ||
            a[0] == "0420" && Regex.IsMatch(a[7], @"\A[A-Za-z0-9]{1,12}\z") && Regex.IsMatch(a[8], @"\A[0-9]{6}\z");
    }
}
