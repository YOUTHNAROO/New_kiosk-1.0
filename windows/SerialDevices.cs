using System.IO.Ports;
using System.Text;

namespace MapoKiosk;

/* --------------------------------------------------------------------------
   시리얼(COM) 기기 — 기존 짐어스 키오스크가 쓰던 연결 방식 그대로
   · 회원증 리더: COM2 · 9600bps (바코드·QR을 읽으면 줄바꿈까지 한 번에 보냄)
   · 영수증 프린터: COM1 · 115200bps (ESC/POS, 한글 CP949)
   설정: 관리자 화면 '회원증 연동 > 리더 종류: 시리얼(COM)' · '프린터 > 연결: 시리얼(COM)'
   -------------------------------------------------------------------------- */

/// <summary>COM 포트로 들어오는 회원증 번호를 화면에 'card.read' 알림으로 넘김.
/// 줄바꿈(CR/LF)이 오면 한 번 읽은 값으로 보고, 줄바꿈을 안 보내는 리더는 150ms 동안 더 안 들어오면 끝으로 봄</summary>
public sealed class SerialCardReader : IDisposable
{
    readonly SerialPort port;
    readonly Action<string> onRead;
    readonly StringBuilder buf = new();
    readonly System.Threading.Timer idle;
    readonly object gate = new();
    public string PortName { get; }

    public SerialCardReader(string portName, int baud, Action<string> onRead)
    {
        PortName = portName;
        this.onRead = onRead;
        idle = new System.Threading.Timer(_ => Flush(), null, Timeout.Infinite, Timeout.Infinite);
        port = new SerialPort(portName, baud, Parity.None, 8, StopBits.One) { Encoding = Encoding.ASCII, ReadTimeout = 500 };
        port.DataReceived += OnData;
        port.Open();
        Log.Info($"[회원증 리더] {portName} {baud}bps 열림");
    }

    void OnData(object sender, SerialDataReceivedEventArgs e)
    {
        string s;
        try { s = port.ReadExisting(); } catch (Exception ex) { Log.Error("회원증 리더 읽기 실패", ex); return; }
        lock (gate)
        {
            foreach (var ch in s)
            {
                if (ch is '\r' or '\n') { FlushLocked(); continue; }
                if (ch >= ' ' && ch < 0x7f) buf.Append(ch);
            }
            if (buf.Length > 0) idle.Change(150, Timeout.Infinite);
        }
    }

    void Flush() { lock (gate) FlushLocked(); }

    void FlushLocked()
    {
        idle.Change(Timeout.Infinite, Timeout.Infinite);
        var v = buf.ToString().Trim();
        buf.Clear();
        if (v.Length < 4) return; // 잡음
        try { onRead(v); } catch (Exception ex) { Log.Error("회원증 리더 값 전달 실패", ex); }
    }

    public void Dispose()
    {
        idle.Dispose();
        try { port.DataReceived -= OnData; if (port.IsOpen) port.Close(); } catch { }
        port.Dispose();
    }

    /// <summary>엔지니어 점검: 포트를 열 수 있는지</summary>
    public static TestResult Test(string portName, int baud)
    {
        var names = SerialPort.GetPortNames();
        if (!names.Contains(portName, StringComparer.OrdinalIgnoreCase))
            return new TestResult(false, $"{portName} 포트가 없어요. 이 PC의 포트: {(names.Length == 0 ? "없음" : string.Join(", ", names))}");
        return new TestResult(true, $"{portName} 포트가 있어요 ({baud}bps). 회원증을 대 보세요.");
    }

    public static string[] Ports() { try { return SerialPort.GetPortNames().OrderBy(x => x.Length).ThenBy(x => x).ToArray(); } catch { return []; } }
}

/// <summary>ESC/POS 영수증 프린터에 COM 포트로 직접 출력 (윈도우 프린터 드라이버 없이)</summary>
public static class SerialReceipt
{
    static readonly Encoding Ks;
    static SerialReceipt()
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        Ks = Encoding.GetEncoding(949);
    }

    /// <summary>ESC/POS 바이트 (미리보기·시험용으로도 씀)</summary>
    public static byte[] Bytes(KioskConfig.PrinterPart p, IReadOnlyList<RLine> lines)
    {
        var cols = Receipt.Cols(p.PaperWidth);
        var b = new List<byte> { 0x1B, 0x40 }; // ESC @ 초기화
        foreach (var l in lines)
        {
            if (l.Logo != null) { b.AddRange(l.Logo.EscPos()); continue; } // 로고 (래스터 그림)
            var big = l.Big && Receipt.W(l.Text) * 2 <= cols; // 2배 글자는 칸이 반이라 넘치면 굵게만
            b.AddRange([0x1B, 0x61, (byte)(l.Align == 'C' ? 1 : l.Align == 'R' ? 2 : 0)]); // 정렬
            b.AddRange([0x1D, 0x21, (byte)(big ? 0x11 : 0x00)]);                       // 글자 크기
            b.AddRange([0x1B, 0x45, (byte)(l.Bold || l.Big ? 1 : 0)]);                  // 굵게
            b.AddRange(Ks.GetBytes(l.Text));
            b.Add(0x0A);
        }
        b.AddRange([0x1D, 0x21, 0x00, 0x1B, 0x45, 0x00, 0x1B, 0x61, 0x00]);
        b.AddRange([0x1B, 0x64, (byte)Math.Clamp(p.FeedLines, 0, 20)]); // 용지 올리기
        b.AddRange([0x1D, 0x56, 0x42, 0x00]); // 부분 절단
        return b.ToArray();
    }

    public static void Print(KioskConfig.PrinterPart p, IReadOnlyList<RLine> lines)
    {
        var bytes = Bytes(p, lines);
        using var sp = new SerialPort(p.Port, p.Baud, Parity.None, 8, StopBits.One) { WriteTimeout = 5000, Handshake = Handshake.None };
        sp.Open();
        sp.Write(bytes, 0, bytes.Length);
        Thread.Sleep(Math.Min(3000, 200 + bytes.Length * 10_000 / Math.Max(1200, p.Baud))); // 다 보내기 전에 포트를 닫지 않게
    }
}
