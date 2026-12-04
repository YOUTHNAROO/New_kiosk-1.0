using System.Drawing.Drawing2D;

namespace MapoKiosk;

/* --------------------------------------------------------------------------
   영수증 로고 — 영수증 맨 위에 찍는 그림 (설정 printer.logo)
     그림: 데이터 폴더의 receipt-logo.png (있으면) → 화면 폴더의 assets\mapo-logo.png (센터 로고)
     감열 프린터는 검은색만 찍으므로 흑백(1비트)으로 바꿔 씀 — 색 부분은 점 무늬(회색)로 나와요.
     크기: 인쇄 폭(80mm 576점 · 58mm 384점, 203dpi)의 70%, 높이는 160점까지.
   -------------------------------------------------------------------------- */
public sealed class ReceiptLogo
{
    /// <summary>가로 점 수 (203dpi)</summary>
    public int Width { get; }
    public int Height { get; }
    /// <summary>ESC/POS GS v 0 래스터 — 한 줄 (Width+7)/8 바이트, 검은 점 = 1</summary>
    public byte[] Raster { get; }
    readonly Bitmap bmp; // 흑백 그림 (윈도우 프린터 · 미리보기)

    /// <summary>용지별 인쇄 폭 (점)</summary>
    public static int PrintableDots(int paperWidth) => paperWidth == 58 ? 384 : 576;
    /// <summary>바꿔 쓸 로고 그림 자리</summary>
    public static string CustomFile => Path.Combine(KioskSettings.DataDir, "receipt-logo.png");

    ReceiptLogo(Bitmap bmp, byte[] raster)
    {
        this.bmp = bmp; Raster = raster; Width = bmp.Width; Height = bmp.Height;
    }

    static readonly object gate = new();
    static string? cacheKey;
    static ReceiptLogo? cacheLogo;

    public static string? FindFile()
    {
        var web = ServerClient.CurrentWeb().Folder;
        string?[] files = [CustomFile,
            web != null ? Path.Combine(web, "assets", "mapo-logo.png") : null,
            Path.Combine(AppContext.BaseDirectory, "web", "assets", "mapo-logo.png")];
        return files.FirstOrDefault(f => f != null && File.Exists(f));
    }

    /// <summary>설정에 맞는 로고 (끄거나 그림이 없으면 null). 같은 그림·용지면 한 번만 만듦</summary>
    public static ReceiptLogo? For(KioskConfig.PrinterPart p)
    {
        if (!p.Logo) return null;
        string? file = null;
        try
        {
            file = FindFile();
            if (file == null) return null;
            var key = $"{file}|{File.GetLastWriteTimeUtc(file).Ticks}|{p.PaperWidth}";
            lock (gate)
            {
                if (key == cacheKey) return cacheLogo;
                ReceiptLogo? logo = null;
                try { logo = Load(file, PrintableDots(p.PaperWidth)); }
                catch (Exception ex) { Log.Error($"영수증 로고 그림을 읽지 못했어요 ({Path.GetFileName(file)})", ex); }
                cacheKey = key; cacheLogo = logo; // 못 읽은 그림도 기억해서 출력마다 다시 읽지 않음
                return logo;
            }
        }
        catch (Exception ex) { Log.Error($"영수증 로고 찾기 실패 ({file})", ex); return null; }
    }

    static ReceiptLogo? Load(string file, int printable)
    {
        using var fs = File.OpenRead(file);
        using var src = new Bitmap(fs);
        if (src.Width < 1 || src.Height < 1) return null;
        var w = (int)Math.Round(printable * 0.7);
        var h = (int)Math.Round((double)w * src.Height / src.Width);
        if (h > 160) { h = 160; w = (int)Math.Round(160.0 * src.Width / src.Height); }
        w = Math.Clamp(w, 8, printable); h = Math.Max(1, h);

        // 흰 바탕에 줄여 그린 뒤 밝기로 흑백 나누기 (투명한 곳은 흰색)
        using var gray = new Bitmap(w, h);
        using (var g = Graphics.FromImage(gray))
        {
            g.Clear(Color.White);
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.DrawImage(src, new Rectangle(0, 0, w, h));
        }
        // 밝기 → 흑백. 색 부분만 오차 확산(Floyd–Steinberg)으로 점 무늬(회색)를 만들고,
        // 글자처럼 무채색인 곳은 반으로 딱 나눠서 글자 가장자리에 잔점이 생기지 않게 함
        var lum = new float[w, h];
        var plain = new float[w, h];
        var colored = new bool[w, h];
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
            {
                var c = gray.GetPixel(x, y);
                plain[x, y] = lum[x, y] = (float)(0.299 * c.R + 0.587 * c.G + 0.114 * c.B);
                colored[x, y] = Math.Max(c.R, Math.Max(c.G, c.B)) - Math.Min(c.R, Math.Min(c.G, c.B)) > 60;
            }
        var black = new bool[w, h];
        int top = h, bottom = -1;
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
            {
                if (!colored[x, y])
                {
                    if (plain[x, y] < 128) { black[x, y] = true; top = Math.Min(top, y); bottom = y; }
                    continue;
                }
                var old = lum[x, y];
                var on = old < 128;
                var err = old - (on ? 0 : 255);
                if (x + 1 < w) lum[x + 1, y] += err * 7 / 16;
                if (y + 1 < h)
                {
                    if (x > 0) lum[x - 1, y + 1] += err * 3 / 16;
                    lum[x, y + 1] += err * 5 / 16;
                    if (x + 1 < w) lum[x + 1, y + 1] += err * 1 / 16;
                }
                if (on) { black[x, y] = true; top = Math.Min(top, y); bottom = y; }
            }
        if (bottom < 0) return null; // 다 흰색
        var rows = bottom - top + 1; // 위아래 빈 줄은 잘라 냄

        var bw = new Bitmap(w, rows);
        var rowBytes = (w + 7) / 8;
        var raster = new byte[rowBytes * rows];
        for (int y = 0; y < rows; y++)
            for (int x = 0; x < w; x++)
            {
                var on = black[x, y + top];
                bw.SetPixel(x, y, on ? Color.Black : Color.White);
                if (on) raster[y * rowBytes + x / 8] |= (byte)(0x80 >> (x % 8));
            }
        return new ReceiptLogo(bw, raster);
    }

    /// <summary>ESC/POS: 가운데 정렬 + GS v 0 래스터 + 조금 띄우기</summary>
    public IEnumerable<byte> EscPos()
    {
        var rowBytes = (Width + 7) / 8;
        byte[] head = [0x1B, 0x61, 1, 0x1D, 0x76, 0x30, 0, (byte)(rowBytes & 0xFF), (byte)(rowBytes >> 8), (byte)(Height & 0xFF), (byte)(Height >> 8)];
        return head.Concat(Raster).Concat(new byte[] { 0x1B, 0x4A, 16 }); // ESC J 16점
    }

    /// <summary>윈도우 프린터 · 미리보기: 인쇄 폭에 비례한 크기로 가운데에 그리고 그린 높이를 돌려줌</summary>
    public float Draw(Graphics g, float left, float top, float width, int printable)
    {
        var dw = width * Width / printable;
        var dh = dw * Height / Width;
        lock (bmp)
        {
            var im = g.InterpolationMode; var po = g.PixelOffsetMode;
            g.InterpolationMode = InterpolationMode.NearestNeighbor; // 흑백 점이 흐려지지 않게
            g.PixelOffsetMode = PixelOffsetMode.Half;
            g.DrawImage(bmp, left + (width - dw) / 2, top, dw, dh);
            g.InterpolationMode = im; g.PixelOffsetMode = po;
        }
        return dh;
    }
}
