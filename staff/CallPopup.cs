using System.ComponentModel;
using System.Drawing.Drawing2D;

namespace MapoKiosk.StaffNotifier;

public enum PopupCloseKind { None, AckedHere, Dismissed, AckedElsewhere, AppExit }

/// <summary>
/// 호출 하나를 보여 주는 맨 위 창. 화면 오른쪽 아래(작업 표시줄 위)에 뜨고, 놓치지 않게 크게 보여 줘요.
/// 포커스를 빼앗지 않아서(입력 중이던 글자가 이 창으로 들어오지 않게) 작업 표시줄 단추를 깜빡여 알려요.
/// 크기는 모니터 DPI에 맞춰 직접 계산해요 (논리 크기 460 × 300 이상).
/// </summary>
sealed class CallPopup : Form
{
    const int LogicalWidth = 460;
    const int LogicalMinHeight = 300;
    const TextFormatFlags Wrap = TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding;
    const TextFormatFlags OneLine = TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding |
                                    TextFormatFlags.EndEllipsis | TextFormatFlags.VerticalCenter;

    readonly Func<StaffCall, Task<AckResult>> _ack;
    readonly PopupButton _btnAck;
    readonly PopupButton _btnClose;
    readonly System.Windows.Forms.Timer _clock = new() { Interval = 15_000 };

    float _scale = 1f;
    float _fontScale;
    Font? _fHead, _fHeadSub, _fPlace, _fCalled, _fLabel, _fValue, _fMsg, _fErr, _fBtn;
    int _headerH;
    RectangleF _rBell;
    Rectangle _rHeadText, _rHeadSub, _rPlace, _rCalled, _rLbl1, _rVal1, _rLbl2, _rVal2, _rMsgBox, _rMsg, _rErr;
    string? _error;
    bool _busy;

    public StaffCall Call { get; }
    public PopupCloseKind CloseKind { get; private set; }
    public bool UserMoved { get; private set; }
    public float ScaleFactor => _scale;

    /// <summary>사용자가 단추를 눌렀을 때 (소리를 바로 멈추려고)</summary>
    public event Action<CallPopup>? Interacted;

    public CallPopup(StaffCall call, Func<StaffCall, Task<AckResult>> ack, Icon? icon)
    {
        Call = call;
        _ack = ack;

        Text = $"직원 호출 · {call.Place}";
        AccessibleName = Text;
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        ShowInTaskbar = true;
        TopMost = true;
        MaximizeBox = false;
        MinimizeBox = false;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = Theme.Surface;
        DoubleBuffered = true;
        SetStyle(ControlStyles.ResizeRedraw | ControlStyles.OptimizedDoubleBuffer | ControlStyles.AllPaintingInWmPaint, true);
        if (icon != null) Icon = icon;

        _btnAck = new PopupButton { Text = "확인했어요", Primary = true, AccessibleName = "확인했어요", TabIndex = 0 };
        _btnClose = new PopupButton { Text = "닫기", Primary = false, AccessibleName = "닫기", TabIndex = 1 };
        _btnAck.Click += async (_, _) => await AckAsync();
        _btnClose.Click += (_, _) => Dismiss();
        Controls.Add(_btnAck);
        Controls.Add(_btnClose);
        CancelButton = _btnClose; // Esc = 닫기

        _clock.Tick += (_, _) => Invalidate(); // "방금 전 → 1분 전" 갱신

        ApplyDpi(DeviceDpi);
    }

    protected override bool ShowWithoutActivation => true;

    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ClassStyle |= NativeMethods.CS_DROPSHADOW;
            return cp;
        }
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        ApplyDpi(DeviceDpi); // 창이 만들어진 모니터의 DPI
    }

    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        _clock.Start();
        NativeMethods.Flash(Handle);
    }

    protected override void OnDpiChanged(DpiChangedEventArgs e)
    {
        base.OnDpiChanged(e);
        ApplyDpi(e.DeviceDpiNew);
        Invalidate(true);
    }

    /// <summary>머리띠(파란 부분)를 끌어서 창을 옮길 수 있어요</summary>
    protected override void WndProc(ref Message m)
    {
        base.WndProc(ref m);
        if (m.Msg == NativeMethods.WM_NCHITTEST && (int)m.Result == NativeMethods.HTCLIENT)
        {
            long lp = m.LParam.ToInt64();
            var pt = PointToClient(new Point((short)(lp & 0xFFFF), (short)((lp >> 16) & 0xFFFF)));
            if (pt.Y >= 0 && pt.Y < _headerH) m.Result = NativeMethods.HTCAPTION;
        }
    }

    protected override void OnResizeEnd(EventArgs e)
    {
        base.OnResizeEnd(e);
        UserMoved = true; // 사용자가 옮긴 창은 자동 정렬에서 빼요
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (CloseKind == PopupCloseKind.None) CloseKind = PopupCloseKind.Dismissed; // Alt+F4 등
        base.OnFormClosing(e);
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        _clock.Stop();
        base.OnFormClosed(e);
    }

    public void CloseWith(PopupCloseKind kind)
    {
        if (IsDisposed || CloseKind != PopupCloseKind.None) return;
        CloseKind = kind;
        Close();
    }

    void Dismiss()
    {
        Interacted?.Invoke(this);
        CloseWith(PopupCloseKind.Dismissed);
    }

    async Task AckAsync()
    {
        if (_busy || CloseKind != PopupCloseKind.None) return;
        Interacted?.Invoke(this);
        _busy = true;
        _error = null;
        _btnAck.Enabled = false;
        _btnAck.Text = "보내는 중…";
        ApplyDpi(DeviceDpi);
        Invalidate();

        AckResult r;
        try { r = await _ack(Call); }
        catch (Exception ex) { r = new AckResult(false, ex.Message); }

        if (IsDisposed || CloseKind != PopupCloseKind.None) return; // 그 사이 staffCallAck 으로 이미 닫힘
        _busy = false;
        if (r.Ok)
        {
            CloseWith(PopupCloseKind.AckedHere);
            return;
        }

        _error = "확인한 것을 서버에 알리지 못했어요. 다시 눌러 주세요." +
                 (string.IsNullOrWhiteSpace(r.Error) ? "" : $"\n({r.Error})");
        _btnAck.Text = "확인했어요";
        _btnAck.Enabled = true;
        ApplyDpi(DeviceDpi); // 오류 문장만큼 창이 길어질 수 있어요
        Invalidate();
    }

    int S(float logical) => (int)Math.Round(logical * _scale);

    Font F(float px, FontStyle style = FontStyle.Regular) => new(Theme.FontFace, px * _scale, style, GraphicsUnit.Pixel);

    static int H(string text, Font? f, int width) =>
        TextRenderer.MeasureText(text, f, new Size(Math.Max(1, width), int.MaxValue), Wrap).Height;

    void ApplyDpi(int dpi)
    {
        _scale = Math.Max(1f, dpi / 96f);

        // 글꼴은 배율이 바뀔 때만 새로 만들어요.
        // (Control.Font 는 Equals 로 같은 글꼴이면 바꾸지 않아서, 같은 크기로 새로 만들어 넣고 옛것을 버리면 단추가 버린 글꼴을 쓰게 돼요)
        if (_fBtn == null || Math.Abs(_fontScale - _scale) > 0.001f)
        {
            var old = new[] { _fHead, _fHeadSub, _fPlace, _fCalled, _fLabel, _fValue, _fMsg, _fErr, _fBtn };
            _fHead = F(15, FontStyle.Bold);
            _fHeadSub = F(13);
            _fPlace = F(32, FontStyle.Bold);
            _fCalled = F(22, FontStyle.Bold);
            _fLabel = F(15);
            _fValue = F(16, FontStyle.Bold);
            _fMsg = F(16);
            _fErr = F(14);
            _fBtn = F(17, FontStyle.Bold);
            _btnAck.Font = _fBtn;
            _btnClose.Font = _fBtn;
            _fontScale = _scale;
            foreach (var f in old) f?.Dispose();
        }

        int width = S(LogicalWidth);
        int pad = S(24);
        int inner = width - pad * 2;

        // 머리띠: 종 + "직원 호출" + 키오스크 이름
        _headerH = S(44);
        float bell = 20 * _scale;
        _rBell = new RectangleF(pad, (_headerH - bell) / 2f, bell, bell);
        int headTextX = pad + S(30);
        int headTextW = TextRenderer.MeasureText(HeadTitle, _fHead, new Size(int.MaxValue, int.MaxValue),
            TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding).Width + S(4);
        _rHeadText = new Rectangle(headTextX, 0, headTextW, _headerH);
        int subX = headTextX + headTextW + S(12);
        _rHeadSub = new Rectangle(subX, 0, Math.Max(0, width - pad - subX), _headerH);

        int y = _headerH + S(18);

        // 장소 (크게)
        int h = H(Call.Place, _fPlace, inner);
        _rPlace = new Rectangle(pad, y, inner, h);
        y += h + S(2);

        h = H("직원을 불렀어요", _fCalled, inner);
        _rCalled = new Rectangle(pad, y, inner, h);
        y += h + S(16);

        // 이용 화면 / 부른 시각
        int labelW = S(80);
        int valueX = pad + labelW + S(8);
        int valueW = width - pad - valueX;
        h = Math.Max(H("이용 화면", _fLabel, labelW), H(Call.WhereText, _fValue, valueW));
        _rLbl1 = new Rectangle(pad, y + S(1), labelW, h);
        _rVal1 = new Rectangle(valueX, y, valueW, h);
        y += h + S(6);
        h = Math.Max(H("부른 시각", _fLabel, labelW), H("오전 12:00 · 59분 전", _fValue, valueW));
        _rLbl2 = new Rectangle(pad, y + S(1), labelW, h);
        _rVal2 = new Rectangle(valueX, y, valueW, h);
        y += h + S(16);

        // 호출 메시지 (옅은 파란 상자)
        int msgPadX = S(14), msgPadY = S(11);
        h = H(Call.MessageText, _fMsg, inner - msgPadX * 2);
        _rMsgBox = new Rectangle(pad, y, inner, h + msgPadY * 2);
        _rMsg = new Rectangle(pad + msgPadX, y + msgPadY, inner - msgPadX * 2, h);
        y += _rMsgBox.Height;

        if (_error != null)
        {
            y += S(10);
            h = H(_error, _fErr, inner);
            _rErr = new Rectangle(pad, y, inner, h);
            y += h;
        }
        else _rErr = Rectangle.Empty;

        // 단추
        int btnH = S(50), gap = S(10), bottom = S(20);
        y += S(20);
        int height = Math.Max(S(LogicalMinHeight), y + btnH + bottom);
        int btnY = height - bottom - btnH;
        int ackW = S(170), closeW = S(110);
        _btnAck.Bounds = new Rectangle(width - pad - ackW, btnY, ackW, btnH);
        _btnClose.Bounds = new Rectangle(_btnAck.Left - gap - closeW, btnY, closeW, btnH);

        ClientSize = new Size(width, height);
    }

    /// <summary>
    /// 창 핸들을 만든 뒤 한 번 더 크기를 맞춰요.
    /// (WinForms가 창을 만들 때 잠깐 테두리 있는 상태로 크기를 보정해서, 그대로 두면 아래가 남아요)
    /// </summary>
    public void Relayout()
    {
        ApplyDpi(DeviceDpi);
        Invalidate(true);
    }

    string HeadTitle => Call.IsTest ? "직원 호출 · 테스트" : "직원 호출";

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.Clear(Theme.Surface);

        using (var b = new SolidBrush(Theme.Brand)) g.FillRectangle(b, 0, 0, ClientSize.Width, _headerH);
        BellIcon.DrawBell(g, _rBell, Color.White);
        TextRenderer.DrawText(g, HeadTitle, _fHead, _rHeadText, Color.White, OneLine | TextFormatFlags.Left);
        TextRenderer.DrawText(g, Call.KioskTitle, _fHeadSub, _rHeadSub, Theme.HeaderSub, OneLine | TextFormatFlags.Right);

        TextRenderer.DrawText(g, Call.Place, _fPlace, _rPlace, Theme.Ink, Wrap);
        TextRenderer.DrawText(g, "직원을 불렀어요", _fCalled, _rCalled, Theme.Brand, Wrap);

        TextRenderer.DrawText(g, "이용 화면", _fLabel, _rLbl1, Theme.Muted, Wrap);
        TextRenderer.DrawText(g, Call.WhereText, _fValue, _rVal1, Theme.Ink, Wrap);
        TextRenderer.DrawText(g, "부른 시각", _fLabel, _rLbl2, Theme.Muted, Wrap);
        TextRenderer.DrawText(g, Call.TimeText, _fValue, _rVal2, Theme.Ink, Wrap);

        g.SmoothingMode = SmoothingMode.AntiAlias;
        using (var path = Theme.RoundRect(_rMsgBox, 10 * _scale))
        using (var tint = new SolidBrush(Theme.Tint))
            g.FillPath(tint, path);
        g.SmoothingMode = SmoothingMode.None;
        TextRenderer.DrawText(g, Call.MessageText, _fMsg, _rMsg, Theme.Ink, Wrap);

        if (_error != null) TextRenderer.DrawText(g, _error, _fErr, _rErr, Theme.Danger, Wrap);

        using (var pen = new Pen(Theme.Border)) g.DrawRectangle(pen, 0, 0, ClientSize.Width - 1, ClientSize.Height - 1);
        base.OnPaint(e);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _clock.Dispose();
        }
        base.Dispose(disposing);
        if (disposing)
        {
            // 자식 단추가 먼저 정리된 뒤에 글꼴을 버려요
            foreach (var f in new[] { _fHead, _fHeadSub, _fPlace, _fCalled, _fLabel, _fValue, _fMsg, _fErr, _fBtn }) f?.Dispose();
        }
    }
}

/// <summary>둥근 모서리 단추 (브랜드 색). Button 을 상속해서 키보드·접근성 동작은 그대로예요.</summary>
sealed class PopupButton : Button
{
    bool _hover, _down;

    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public bool Primary { get; set; }

    public PopupButton()
    {
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
        FlatStyle = FlatStyle.Flat;
        FlatAppearance.BorderSize = 0;
        UseVisualStyleBackColor = false;
        Cursor = Cursors.Hand;
    }

    protected override void OnMouseEnter(EventArgs e) { _hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { _hover = false; _down = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnMouseDown(MouseEventArgs e) { if (e.Button == MouseButtons.Left) { _down = true; Invalidate(); } base.OnMouseDown(e); }
    protected override void OnMouseUp(MouseEventArgs e) { _down = false; Invalidate(); base.OnMouseUp(e); }
    protected override void OnEnabledChanged(EventArgs e) { base.OnEnabledChanged(e); Invalidate(); }
    protected override void OnTextChanged(EventArgs e) { base.OnTextChanged(e); Invalidate(); }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.Clear(Parent?.BackColor ?? Theme.Surface);
        g.SmoothingMode = SmoothingMode.AntiAlias;

        Color bg, fg;
        if (Primary)
        {
            bg = !Enabled ? Theme.BrandDisabled : _down ? Theme.BrandDown : _hover ? Theme.BrandHover : Theme.Brand;
            fg = Color.White;
        }
        else
        {
            bg = _down ? Color.FromArgb(0xDA, 0xDF, 0xEA) : _hover ? Color.FromArgb(0xE6, 0xE9, 0xF1) : Color.FromArgb(0xF1, 0xF3, 0xF8);
            fg = Enabled ? Theme.Ink : Theme.Muted;
        }

        var r = new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f);
        float radius = Height * 0.24f;
        using (var path = Theme.RoundRect(r, radius))
        {
            using (var b = new SolidBrush(bg)) g.FillPath(b, path);
            if (!Primary)
            {
                using var pen = new Pen(Color.FromArgb(0xD3, 0xD8, 0xE5));
                g.DrawPath(pen, path);
            }
        }
        if (Focused && ShowFocusCues)
        {
            float inset = Math.Max(3f, Height * 0.08f);
            using var ring = Theme.RoundRect(RectangleF.Inflate(r, -inset, -inset), Math.Max(1f, radius - inset));
            using var pen = new Pen(Primary ? Color.White : Theme.Brand, Math.Max(1.5f, Height / 30f)) { DashStyle = DashStyle.Dot };
            g.DrawPath(pen, ring);
        }
        g.SmoothingMode = SmoothingMode.None;
        TextRenderer.DrawText(g, Text, Font, ClientRectangle, fg,
            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix);
    }
}
