using System.Drawing.Printing;
using System.Runtime.InteropServices;

namespace MapoKiosk;

internal static class PrinterSensor
{
    internal static PaperState Read(KioskConfig.PrinterPart printer)
    {
        if (!printer.Enabled || !printer.PaperCheck) return PaperState.Off;
        if (printer.Connection == "serial")
            return SerialPaperPort.Exchange(printer.Port, printer.Baud, true);
        string name = string.IsNullOrWhiteSpace(printer.Name) ? new PrinterSettings().PrinterName : printer.Name;
        object? locator = null, services = null, rows = null;
        try
        {
            locator = Activator.CreateInstance(Type.GetTypeFromProgID("WbemScripting.SWbemLocator", true)!);
            services = ((dynamic)locator!).ConnectServer(".", @"root\cimv2");
            rows = ((dynamic)services).ExecQuery("SELECT Name, DetectedErrorState, ExtendedDetectedErrorState, PrinterState, WorkOffline FROM Win32_Printer");
            foreach (dynamic row in (dynamic)rows)
            {
                try
                {
                    if (!string.Equals((string)row.Name, name, StringComparison.OrdinalIgnoreCase)) continue;
                    return PaperStatus.Driver(Convert.ToInt32(row.DetectedErrorState), Convert.ToInt32(row.ExtendedDetectedErrorState),
                        Convert.ToInt32(row.PrinterState), Convert.ToBoolean(row.WorkOffline));
                }
                finally { Release(row); }
            }
            return PaperState.Fault;
        }
        finally { Release(rows); Release(services); Release(locator); }
    }

    static void Release(object? value)
    {
        if (value != null && Marshal.IsComObject(value)) Marshal.ReleaseComObject(value);
    }
}
