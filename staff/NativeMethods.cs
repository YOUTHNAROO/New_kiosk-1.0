using System.Runtime.InteropServices;

namespace MapoKiosk.StaffNotifier;

static class NativeMethods
{
    [StructLayout(LayoutKind.Sequential)]
    struct FLASHWINFO
    {
        public uint cbSize;
        public IntPtr hwnd;
        public uint dwFlags;
        public uint uCount;
        public uint dwTimeout;
    }

    const uint FLASHW_ALL = 0x3;        // 캡션 + 작업 표시줄 단추
    const uint FLASHW_TIMERNOFG = 0xC;  // 창이 앞으로 올 때까지 계속

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    static extern bool FlashWindowEx(ref FLASHWINFO pwfi);

    /// <summary>작업 표시줄 단추를 사용자가 볼 때까지 깜빡여요</summary>
    public static void Flash(IntPtr hwnd)
    {
        try
        {
            var info = new FLASHWINFO
            {
                cbSize = (uint)Marshal.SizeOf<FLASHWINFO>(),
                hwnd = hwnd,
                dwFlags = FLASHW_ALL | FLASHW_TIMERNOFG,
                uCount = uint.MaxValue,
                dwTimeout = 0,
            };
            FlashWindowEx(ref info);
        }
        catch (Exception ex)
        {
            Log.Warn($"작업 표시줄 깜빡임 실패: {ex.Message}");
        }
    }

    public const int WM_NCHITTEST = 0x0084;
    public const int HTCLIENT = 1;
    public const int HTCAPTION = 2;
    public const int CS_DROPSHADOW = 0x00020000;
}
