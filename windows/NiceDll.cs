using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;

namespace MapoKiosk;

// Start a short-lived x86 process. Its executable travels in the x64 app update.
// The vendor DLL remains at its original local path and is never uploaded.
internal sealed class NiceDll(string configuredPath)
{
    const string Child = "MapoKiosk.NiceBridge32.exe";
    static readonly object ExtractLock = new();
    static string Extract()
    {
        lock (ExtractLock)
        {
            using var stream = typeof(NiceDll).Assembly.GetManifestResourceStream(Child) ?? throw new IOException();
            byte[] expected = SHA256.HashData(stream);
            string dir = Path.Combine(KioskSettings.DataDir, "bridge", Convert.ToHexString(expected));
            Directory.CreateDirectory(dir);
            string path = Path.Combine(dir, Child);
            if (!File.Exists(path))
            {
                string tmp = Path.Combine(dir, Path.GetRandomFileName());
                stream.Position = 0;
                using (var file = new FileStream(tmp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    stream.CopyTo(file);
                    file.Flush(true);
                }
                File.Move(tmp, path);
            }
            using var existing = File.OpenRead(path);
            if (!SHA256.HashData(existing).AsSpan().SequenceEqual(expected)) throw new IOException();
            return path;
        }
    }

    internal async Task<byte[]> CallAsync(string request, CancellationToken ct)
    {
        var path = string.IsNullOrWhiteSpace(configuredPath) ? @"C:\Gymus\NVCAT.dll" : configuredPath;
        if (!OperatingSystem.IsWindows() || !Path.IsPathFullyQualified(path) || path.StartsWith(@"\\") || !File.Exists(path))
            throw new KioskException("이 PC의 Gymus 폴더에서 NVCAT.dll을 찾을 수 없어요. 엔지니어 설정에서 파일을 지정하세요.");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(request.Length == 0 ? 10 : 130));
        var exe = Extract();
        using var worker = new Process { StartInfo = new ProcessStartInfo
        {
            FileName = exe, WorkingDirectory = Path.GetDirectoryName(path)!,
            UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true
        }};
        if (!worker.Start()) throw new IOException();
        try
        {
            using (var writer = new BinaryWriter(worker.StandardInput.BaseStream, Encoding.UTF8, leaveOpen:true))
            {
                writer.Write(0x31434E59);
                writer.Write(path);
                writer.Write(request);
            }
            worker.StandardInput.Close();
            var ct2 = timeout.Token;
            byte[] response = [];
            if (request.Length > 0)
            {
                var output = worker.StandardOutput.BaseStream;
                byte[] prefix = new byte[4];
                await output.ReadExactlyAsync(prefix, ct2);
                int n = System.Buffers.Binary.BinaryPrimitives.ReadInt32LittleEndian(prefix);
                if (n is < 1 or > 32768) throw new InvalidDataException();
                response = new byte[n];
                await output.ReadExactlyAsync(response, ct2);
            }
            await worker.WaitForExitAsync(ct2);
            if (worker.ExitCode != 0) throw new KioskException(worker.ExitCode == 13 ?
                "확인한 Gymus NVCAT.dll과 다른 파일입니다. 원본 버전을 확인해 주세요." :
                "32비트 NICE 모듈을 열 수 없어요. 원본 DLL과 .NET Framework 4.8을 확인하세요.");
            return response;
        }
        finally
        {
            if (!worker.HasExited) try { worker.Kill(); } catch { }
        }
    }
}
