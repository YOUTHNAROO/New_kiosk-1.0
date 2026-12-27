"""Exercise the Windows app's serial code on a local pseudo-terminal, without a printer."""
import os
from pathlib import Path
import pty
import select
import subprocess
import time
import tty


ROOT = Path(__file__).resolve().parent
DLL = ROOT / "bin/Release/net10.0/PrinterPortChecks.dll"
QUERY = b"\x10\x04\x04"


def check(mode, reply, expected):
    master, slave = pty.openpty()
    try:
        tty.setraw(slave)
        command = ["dotnet", str(DLL), os.ttyname(slave), mode]
        with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as proc:
            raw = b""
            deadline = time.monotonic() + 6
            while time.monotonic() < deadline:
                if select.select([master], [], [], 0.03)[0]:
                    raw += os.read(master, 64)
                    if raw == QUERY and reply is not None:
                        os.write(master, bytes([reply]))
                elif proc.poll() is not None:
                    break
            try:
                out, err = proc.communicate(timeout=2)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.communicate()
                raise
            assert proc.returncode == 0, err
            assert out.decode().strip() == expected, (expected, out)
            query = b"" if mode == "off" else QUERY
            receipt = b"" if expected == "Empty" or mode == "probe" else b"ABC\n"
            assert raw == query + receipt, (mode, reply, raw)
            print(mode, expected, "OK", len(raw), "bytes")
    finally:
        os.close(master)
        os.close(slave)


if __name__ == "__main__":
    subprocess.run(["dotnet", "build", "-c", "Release"], cwd=ROOT, check=True)
    for case in [
        ("print", 0x12, "Ready"),
        ("print", 0x1E, "Low"),
        ("print", 0x72, "Empty"),
        ("print", 0x7E, "Empty"),
        ("print", None, "Unknown"),
        ("print", 0x03, "Unknown"),
        ("probe", 0x1E, "Low"),
        ("off", None, "Off"),
    ]:
        check(*case)
