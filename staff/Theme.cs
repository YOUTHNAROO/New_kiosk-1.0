using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;

namespace MapoKiosk.StaffNotifier;

/// <summary>센터 브랜드 색 (키오스크 화면과 같은 값)</summary>
static class Theme
{
    public static readonly Color Brand = Color.FromArgb(0x2F, 0x55, 0xE4);
    public static readonly Color BrandHover = Color.FromArgb(0x26, 0x47, 0xCC);
    public static readonly Color BrandDown = Color.FromArgb(0x1E, 0x3C, 0xB8);
    public static readonly Color BrandDisabled = Color.FromArgb(0x93, 0xA6, 0xEE);
    public static readonly Color Ink = Color.FromArgb(0x16, 0x1A, 0x2C);
    public static readonly Color Muted = Color.FromArgb(0x5B, 0x61, 0x78);
    public static readonly Color Surface = Color.White;
    public static readonly Color Tint = Color.FromArgb(0xEE, 0xF2, 0xFE);
    public static readonly Color Border = Color.FromArgb(0xC9, 0xD0, 0xE2);
    public static readonly Color HeaderSub = Color.FromArgb(0xD6, 0xDF, 0xFF);
    public static readonly Color Danger = Color.FromArgb(0xD1, 0x24, 0x2F);
    public static readonly Color Offline = Color.FromArgb(0x8A, 0x90, 0xA2);
    public static readonly Color Badge = Color.FromArgb(0xE5, 0x48, 0x4D);
    public const string FontFace = "Malgun Gothic";

    public static GraphicsPath RoundRect(RectangleF r, float radius)
    {
        var p = new GraphicsPath();
        float d = Math.Min(radius * 2, Math.Min(r.Width, r.Height));
        if (d <= 0.5f) { p.AddRectangle(r); return p; }
        p.AddArc(r.X, r.Y, d, d, 180, 90);
        p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
        p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
        p.CloseFigure();
        return p;
    }
}

/// <summary>종 모양 아이콘을 그때그때 그려요 (이미지 파일 없음)</summary>
static class BellIcon
{
    static readonly int[] Sizes = { 16, 20, 24, 32, 40, 48, 64 };

    /// <summary>알림 영역·작업 표시줄용 아이콘. online=false 면 회색, badge=true 면 빨간 점.</summary>
    public static Icon Create(bool online, bool badge, Size size)
    {
        var images = Sizes.Select(s => Render(s, online, badge)).ToArray();
        try
        {
            using var ms = new MemoryStream();
            WriteIco(ms, images);
            ms.Position = 0;
            return new Icon(ms, size);
        }
        finally
        {
            foreach (var b in images) b.Dispose();
        }
    }

    static Bitmap Render(int s, bool online, bool badge)
    {
        var bmp = new Bitmap(s, s, PixelFormat.Format32bppArgb);
        using var g = Graphics.FromImage(bmp);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.Clear(Color.Transparent);

        using (var b = new SolidBrush(online ? Theme.Brand : Theme.Offline))
            g.FillEllipse(b, 0.25f, 0.25f, s - 0.5f, s - 0.5f);
        DrawBell(g, new RectangleF(s * 0.20f, s * 0.17f, s * 0.60f, s * 0.66f), Color.White);

        if (badge)
        {
            float d = s * 0.44f;
            var r = new RectangleF(s - d - 0.25f, 0.25f, d, d);
            using var white = new SolidBrush(Color.White);
            g.FillEllipse(white, RectangleF.Inflate(r, s * 0.04f, s * 0.04f));
            using var red = new SolidBrush(Theme.Badge);
            g.FillEllipse(red, r);
        }
        return bmp;
    }

    /// <summary>r 안에 종을 그려요 (꼭지 · 몸통 · 추)</summary>
    public static void DrawBell(Graphics g, RectangleF r, Color color)
    {
        PointF P(float x, float y) => new(r.X + x * r.Width, r.Y + y * r.Height);
        var oldMode = g.SmoothingMode;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        using var brush = new SolidBrush(color);
        using var body = new GraphicsPath();
        body.AddLine(P(0.04f, 0.80f), P(0.17f, 0.62f));
        body.AddLine(P(0.17f, 0.62f), P(0.17f, 0.45f));
        body.AddArc(r.X + 0.17f * r.Width, r.Y + 0.12f * r.Height, 0.66f * r.Width, 0.66f * r.Height, 180, 180);
        body.AddLine(P(0.83f, 0.45f), P(0.83f, 0.62f));
        body.AddLine(P(0.83f, 0.62f), P(0.96f, 0.80f));
        body.CloseFigure();
        g.FillPath(brush, body);
        // 꼭지
        g.FillEllipse(brush, r.X + 0.42f * r.Width, r.Y, 0.16f * r.Width, 0.16f * r.Height);
        // 추
        g.FillEllipse(brush, r.X + 0.37f * r.Width, r.Y + 0.80f * r.Height, 0.26f * r.Width, 0.20f * r.Height);
        g.SmoothingMode = oldMode;
    }

    /// <summary>32비트 DIB 항목들로 .ico 를 메모리에 써요</summary>
    static void WriteIco(Stream s, Bitmap[] images)
    {
        var blobs = images.Select(ToDib).ToArray();
        using var w = new BinaryWriter(s, Encoding.UTF8, leaveOpen: true);
        w.Write((short)0);
        w.Write((short)1);
        w.Write((short)images.Length);
        int offset = 6 + 16 * images.Length;
        for (int i = 0; i < images.Length; i++)
        {
            w.Write((byte)(images[i].Width >= 256 ? 0 : images[i].Width));
            w.Write((byte)(images[i].Height >= 256 ? 0 : images[i].Height));
            w.Write((byte)0);
            w.Write((byte)0);
            w.Write((short)1);
            w.Write((short)32);
            w.Write(blobs[i].Length);
            w.Write(offset);
            offset += blobs[i].Length;
        }
        foreach (var b in blobs) w.Write(b);
    }

    static byte[] ToDib(Bitmap bmp)
    {
        int width = bmp.Width, height = bmp.Height;
        int maskStride = (width + 31) / 32 * 4;
        var data = bmp.LockBits(new Rectangle(0, 0, width, height), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        try
        {
            var px = new byte[data.Stride * height];
            Marshal.Copy(data.Scan0, px, 0, px.Length);
            using var ms = new MemoryStream();
            using var w = new BinaryWriter(ms);
            w.Write(40);
            w.Write(width);
            w.Write(height * 2);
            w.Write((short)1);
            w.Write((short)32);
            w.Write(0);
            w.Write(width * height * 4 + maskStride * height);
            w.Write(0);
            w.Write(0);
            w.Write(0);
            w.Write(0);
            for (int y = height - 1; y >= 0; y--) w.Write(px, y * data.Stride, width * 4);
            w.Write(new byte[maskStride * height]);
            w.Flush();
            return ms.ToArray();
        }
        finally
        {
            bmp.UnlockBits(data);
        }
    }
}
