namespace MapoKiosk;

/// <summary>정상 응답을 받지 못한 경우와 용지 소진을 구별한다.</summary>
internal enum PaperState { Unknown, Off, Ready, Low, Empty, Fault }

internal static class PaperStatus
{
    internal static readonly byte[] Query = [0x10, 0x04, 0x04]; // ESC/POS DLE EOT 4

    internal static PaperState Serial(int b)
    {
        // 0xx1xx10. 각 센서의 두 비트가 일치하는 표준 응답만 사용한다.
        if (b is < 0 or > 255 || (b & 0x93) != 0x12) return PaperState.Unknown;
        if ((b & 0x60) == 0x60) return PaperState.Empty;
        if ((b & 0x60) != 0) return PaperState.Unknown;
        return (b & 0x0c) switch { 12 => PaperState.Low, 0 => PaperState.Ready, _ => PaperState.Unknown };
    }

    // Win32_Printer.DetectedErrorState, ExtendedDetectedErrorState 및 PrinterState
    internal static PaperState Driver(int error, int extended, int flags, bool offline)
    {
        if (error == 4 || extended == 4 || (flags & 0x10) != 0) return PaperState.Empty;
        if (offline || (flags & (0x02 | 0x08 | 0x40 | 0x80 | 0x1000 | 0x400000)) != 0 ||
            error >= 5 || extended >= 5) return PaperState.Fault;
        if (error == 3 || extended == 3) return PaperState.Low;
        return error == 2 || extended == 2 ? PaperState.Ready : PaperState.Unknown;
    }

    internal static string Code(this PaperState state) => state switch
    {
        PaperState.Empty => "paperEmpty", PaperState.Low => "paperLow", PaperState.Ready => "ok",
        PaperState.Fault => "error", PaperState.Off => "off", _ => "paperUnknown"
    };

    internal static string Message(this PaperState state) => state switch
    {
        PaperState.Empty => "영수증 용지가 소진됐어요. 용지를 교체한 뒤 다시 출력하세요.",
        PaperState.Low => "영수증 용지가 부족해요. 새 용지를 준비하세요.",
        PaperState.Ready => "용지 부족·소진 신호가 없습니다.",
        PaperState.Fault => "프린터 연결이나 덮개·용지 걸림을 확인하세요.",
        PaperState.Off => "영수증 출력 또는 용지 감지가 꺼져 있어요.",
        _ => "용지 상태를 알 수 없어요. 센서와 양방향 통신을 확인하세요."
    };
}
