using MapoKiosk;

if (args.Length != 2 || !(args[0].StartsWith("/dev/ttys") || args[0].StartsWith("/dev/pts/")) ||
    args[1] is not ("print" or "off" or "probe"))
    throw new ArgumentException("Run check.py on a virtual terminal.");

Console.WriteLine(SerialPaperPort.Exchange(args[0], 115200, args[1] != "off",
    args[1] == "probe" ? null : "ABC\n"u8.ToArray()));
