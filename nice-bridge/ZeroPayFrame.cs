using System;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

// NICE POS-to-DAEMON Barcode 1.18 and the dedicated ZeroPay VB sample.
// The only IPC input is a typed operation. A barcode is read in this process,
// inserted into a byte buffer and discarded before the process exits.
internal sealed class ZeroPayFrame
{
    const char FS = '\x1c';
    readonly string[] args;
    internal bool Refund => args[7].Length != 0;
    internal const string Probe = "ZRP?";
    internal const string Unknown = "REVIEW";

    ZeroPayFrame(string[] input) { args = input; }

    static bool Number(string s, int max, out int n)
    {
        n = 0;
        return s.Length > 0 && s.Length <= max && Regex.IsMatch(s, @"\A[0-9]+\z") &&
            int.TryParse(s, NumberStyles.None, CultureInfo.InvariantCulture, out n);
    }

    static bool Date(string s, string fmt) => DateTime.TryParseExact("20" + s, "yyyy" + fmt,
        CultureInfo.InvariantCulture, DateTimeStyles.None, out _);

    internal static bool Parse(string command, out ZeroPayFrame frame)
    {
        frame = null!;
        var a = command.Split('|');
        if (a.Length != 9 || a[0] != "ZRP" || (a[1] != "1" && a[1] != "2") ||
            !Number(a[2], 10, out int total) || total < 1 || !Number(a[3], 10, out int vat) ||
            !Number(a[4], 9, out int exempt) || exempt > total || vat > total - exempt ||
            !Regex.IsMatch(a[5], @"\A[A-Za-z0-9]{10}\z") || a[5] == "0000000000" ||
            !Regex.IsMatch(a[6], @"\A[0-9]{20}\z")) return false;
        if (a[7] != "" || a[8] != "")
        {
            if (a[7].Length != 6 || !Date(a[7], "MMdd") ||
                !Regex.IsMatch(a[8], @"\A[A-Za-z0-9]{12}\z")) return false;
        }
        frame = new ZeroPayFrame(a);
        return true;
    }

    // 25 data fields and a final FS. No generic PAYPRO routing and no 8-byte
    // truncation of the original 12-character approval number on refund.
    bool Fill(byte[] scan, byte[] send)
    {
        int size = Array.IndexOf(scan, (byte)0);
        if (size < 1 || size > 125) return false;
        for (int i = 0; i < size; i++) if (scan[i] < 33 || scan[i] > 126) return false;
        var fields = new string[25];
        fields[0] = Refund ? "0520" : "0300";
        fields[1] = Refund ? "P3" : "P1";
        fields[2] = "L";
        fields[3] = args[2]; fields[4] = args[3]; fields[5] = "0"; fields[6] = "00";
        fields[8] = args[7]; fields[9] = args[5];
        fields[13] = args[4] == "0" ? "" : args[4];
        fields[16] = args[6];
        fields[19] = "ZRP";
        fields[21] = args[8];
        int pos = 0;
        for (int i = 0; i < fields.Length; i++)
        {
            if (i == 12)
            {
                Buffer.BlockCopy(scan, 0, send, pos, size);
                pos += size;
            }
            else if (fields[i] != null) pos += Encoding.ASCII.GetBytes(fields[i], 0, fields[i].Length, send, pos);
            send[pos++] = (byte)FS;
        }
        return true;
    }

    // Only export a verified, minimal receipt. Do not decode message, card BIN,
    // barcode or other uninterpreted vendor fields into managed strings.
    string Result(byte[] raw)
    {
        int length = Array.IndexOf(raw, (byte)0);
        if (length <= 0 || length > 32768) return Unknown;
        int start = 0, index = 0;
        var a = new string[30];
        for (int i = 0; i <= length && index < a.Length; i++)
        {
            if (i < length && raw[i] != FS) continue;
            if (index <= 8 || index == 14 || index == 19 || index == 29)
                a[index] = Encoding.ASCII.GetString(raw, start, i - start).Trim(' ');
            index++; start = i + 1;
        }
        bool Same(string value, string expected) => Number(value, 12, out int n) &&
            n == int.Parse(expected, CultureInfo.InvariantCulture);
        if (index < 20 || a[0] != (Refund ? "0530" : "0310") || a[1] != (Refund ? "P3" : "P1") ||
            !Regex.IsMatch(a[2], @"\A[0-9]{4}\z") || !Same(a[3], args[2]) ||
            a[14] != args[5] || a[19] != args[6]) return Unknown;
        if (a[2] != "0000") return "DECLINED";
        if (!Same(a[4], args[3]) || !Same(a[5], "0") || !Same(a[6], "0") ||
            !Regex.IsMatch(a[7], @"\A[A-Za-z0-9]{12}\z") || a[8].Length != 12 ||
            !Date(a[8], "MMddHHmmss") ||
            (index >= 30 && a[29] != "" && !Same(a[29], "0") && !Same(a[29], args[2]))) return Unknown;
        return "OK|" + a[7] + "|" + a[8] + "|" + a[19];
    }

    internal string Execute(Func<byte[], byte[], int> scan, Func<byte[], byte[], int> transact)
    {
        var code = new byte[65536];
        var send = new byte[65536];
        var reply = new byte[65536];
        try
        {
            if (scan(new byte[] { (byte)args[1][0], 0 }, code) != 1 || !Fill(code, send)) return "NOSCAN";
            Array.Clear(code, 0, code.Length);
            // Never reissue a purchase or a refund after an ambiguous return.
            return transact(send, reply) == 1 ? Result(reply) : Unknown;
        }
        finally
        {
            Array.Clear(code, 0, code.Length);
            Array.Clear(send, 0, send.Length);
            Array.Clear(reply, 0, reply.Length);
        }
    }
}
