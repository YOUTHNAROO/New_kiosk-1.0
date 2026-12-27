using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

// One command per child process. The two inherited pipes are the entire API.
// No command-line transaction data, HTTP listener, COM configuration or logging.
internal static class Program
{
    // SHA-256 of the Gymus 32-bit DLL checked for this integration. Do not load arbitrary DLLs.
    internal const string Supported = "31825a54062550e69397afc432b5531084d9c803c8556a3b01b43a0e24f924b2";
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    static extern IntPtr LoadLibraryExW(string path, IntPtr reserved, uint flags);
    [DllImport("kernel32.dll", CharSet=CharSet.Ansi, ExactSpelling=true)]
    static extern IntPtr GetProcAddress(IntPtr module, string name);
    [DllImport("kernel32.dll")] static extern bool SetDefaultDllDirectories(uint flags);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int NiceVcat(IntPtr request, IntPtr response);

    [STAThread]
    static int Main()
    {
        try
        {
            if (IntPtr.Size != 4) return 10;
            if (!Console.IsInputRedirected && !Console.IsOutputRedirected)
            {
                // A double-click is a non-financial module check, never a transaction.
                Application.EnableVisualStyles();
                using var picker = new OpenFileDialog
                {
                    Title = "Gymus의 NVCAT.dll 선택 · 연결 점검", Filter = "NICE|NVCAT.dll",
                    RestoreDirectory = true, AddExtension = false, InitialDirectory = @"C:\Gymus"
                };
                if (picker.ShowDialog() != DialogResult.OK) return 0;
                int result;
                try { result = Run(picker.FileName, ""); } catch { result = 18; }
                var msg = result == 0 ? "32비트 DLL과 NICEVCAT 함수를 확인했습니다. 카드 승인과 단말기 통신은 진행하지 않았습니다." :
                    result == 13 ? "기존 Gymus에서 확인한 DLL과 다른 버전입니다." :
                    "원본 DLL과 실행 환경을 확인하세요. 점검 코드 " + result;
                MessageBox.Show(msg, "유스나루 NICE 연결 점검");
                return result;
            }
            if (!Console.IsInputRedirected || !Console.IsOutputRedirected) return 10;
            var input = new BinaryReader(Console.OpenStandardInput(), Encoding.UTF8);
            if (input.ReadInt32() != 0x31434E59) return 11;
            return Run(input.ReadString(), input.ReadString());
        }
        catch { return 18; }
    }

    static int Invoke(IntPtr proc, byte[] send, byte[] reply)
    {
        var execute = Marshal.GetDelegateForFunctionPointer<NiceVcat>(proc);
        var src = GCHandle.Alloc(send, GCHandleType.Pinned);
        var dst = GCHandle.Alloc(reply, GCHandleType.Pinned);
        try { return execute(src.AddrOfPinnedObject(), dst.AddrOfPinnedObject()); }
        finally { dst.Free(); src.Free(); }
    }

    static int Run(string path, string request)
    {
        try
        {
            bool direct = ZeroPayFrame.Parse(request, out var zero);
            bool probe = request == ZeroPayFrame.Probe;
            if (path.Length > 1024 || path.Length < 4 || path[1] != ':' || path[2] != '\\' ||
                !string.Equals(Path.GetFileName(path), "NVCAT.dll", StringComparison.OrdinalIgnoreCase) ||
                new DriveInfo(path.Substring(0,3)).DriveType != DriveType.Fixed || request.Length > 192 ||
                (request != "" && !direct && !probe && !NativeFrame.Valid(request))) return 12;
            using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
            using var sha = SHA256.Create();
            if (file.Length != 1972224 || BitConverter.ToString(sha.ComputeHash(file)).Replace("-", "").ToLowerInvariant() != Supported) return 13;
            const uint system32 = 0x800;
            if (!SetDefaultDllDirectories(system32)) return 14;
            var library = LoadLibraryExW(path, IntPtr.Zero, system32);
            if (library == IntPtr.Zero) return 14;
            var proc = GetProcAddress(library, "NICEVCAT");
            if (proc == IntPtr.Zero) return 15;
            if (request.Length == 0) return 0; // probe checks module and binding only
            using var gate = new Mutex(false, @"Local\Youthnaroo.NiceBridge32");
            if (!gate.WaitOne(0)) return 16;
            try
            {
                if (direct || probe)
                {
                    var scan = GetProcAddress(library, "REQ_BARCODE");
                    var pay = GetProcAddress(library, "NICEVCATB");
                    if (scan == IntPtr.Zero || pay == IntPtr.Zero) return 15;
                    string result = probe ? "READY" : zero.Execute(
                        (type, code) => Invoke(scan, type, code), (packet, response) => Invoke(pay, packet, response));
                    var data = Encoding.ASCII.GetBytes(result);
                    using var reply = new BinaryWriter(Console.OpenStandardOutput());
                    reply.Write(data.Length);
                    reply.Write(data);
                    return 0;
                }
                var execute = Marshal.GetDelegateForFunctionPointer<NiceVcat>(proc);
                var send = new byte[65536];
                var receive = new byte[65536];
                Encoding.ASCII.GetBytes(request, 0, request.Length, send, 0);
                var src = GCHandle.Alloc(send, GCHandleType.Pinned);
                var dst = GCHandle.Alloc(receive, GCHandleType.Pinned);
                try
                {
                    var rc = execute(src.AddrOfPinnedObject(), dst.AddrOfPinnedObject());
                    int n = Array.IndexOf(receive, (byte)0);
                    if (rc < 0 || n < 1 || n > 32768) return 17;
                    using var output = new BinaryWriter(Console.OpenStandardOutput());
                    output.Write(n);
                    output.Write(receive, 0, n);
                    return 0;
                }
                finally
                {
                    Array.Clear(send, 0, send.Length);
                    Array.Clear(receive, 0, receive.Length);
                    dst.Free();
                    src.Free();
                }
            }
            finally { gate.ReleaseMutex(); }
        }
        catch { return 18; }
    }
}
