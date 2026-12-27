using System.IO.Ports;

namespace MapoKiosk;

internal static class SerialPaperPort
{
    // 한 번 연 포트에서 상태 확인과 인쇄를 이어서 처리한다.
    internal static PaperState Exchange(string name, int baud, bool check, byte[]? receipt = null)
    {
        using var port = new SerialPort(name, baud, Parity.None, 8, StopBits.One)
        {
            ReadTimeout = 450, WriteTimeout = 450, Handshake = Handshake.None
        };
        port.Open();
        var state = PaperState.Off;
        if (check)
        {
            port.DiscardInBuffer();
            port.Write(PaperStatus.Query, 0, PaperStatus.Query.Length);
            try { state = PaperStatus.Serial(port.ReadByte()); }
            catch (TimeoutException) { state = PaperState.Unknown; }
        }
        if (receipt != null && state != PaperState.Empty)
        {
            port.WriteTimeout = 5000;
            port.Write(receipt, 0, receipt.Length);
            port.BaseStream.Flush();
        }
        return state;
    }
}
