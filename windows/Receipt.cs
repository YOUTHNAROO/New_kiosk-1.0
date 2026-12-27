using System.Drawing.Imaging;
using System.Text.Json.Nodes;

namespace MapoKiosk;

/* --------------------------------------------------------------------------
   영수증 — 기존 짐어스 키오스크 영수증과 같은 내용을 같은 순서로 (고정폭 42칸, 58mm는 32칸)
     센터 로고(설정 printer.logo — 끄면 센터 이름 큰 글씨) · 영수증 종류
     (로고일 때 상호) · 사업자번호 · 대표자 · 주소 · 전화   (통합플랫폼이면 company_info, 아니면 설정 printer.business)
     회원 · 회원번호 · 거래번호
     품목 · 개월(수량) · 금액 / 할인 / 합계 · 과세 공급가 · 부가세
     [신용카드 매출전표] 카드종류 · 카드번호(가림) · 할부 · 승인번호 · 승인일시 · 승인금액 · 단말기
     상기 금액을 정히 영수합니다 · 발행 시각 · 키오스크 · 영수증 아래 문구
   시리얼 프린터는 ESC/POS(한글 2칸), 윈도우 프린터·미리보기는 고정폭 글꼴로 같은 줄을 그림.

   화면에서 보내는 영수증(JSON):
   { title, cancel?, receiptNo, member: { name, id }, items: [{ name, detail, qty, amount }],
     discount, total, supply, vat, taxFree, card: { name, no, installment, approvalNo, approvedAt, terminalId, amount }, business? }
   -------------------------------------------------------------------------- */
public sealed record RLine(string Text, char Align = 'L', bool Big = false, bool Bold = false, ReceiptLogo? Logo = null);

public static class Receipt
{
    public static int Cols(int paperWidth) => paperWidth == 58 ? 32 : 42;

    static bool Wide(char ch) => (ch >= 0x1100 && ch <= 0x115F) || (ch >= 0x2E80 && ch <= 0xA4CF) || (ch >= 0xAC00 && ch <= 0xD7A3)
        || (ch >= 0xF900 && ch <= 0xFAFF) || (ch >= 0xFF00 && ch <= 0xFF60) || (ch >= 0xFFE0 && ch <= 0xFFE6);
    /// <summary>고정폭 칸 수 (한글·전각 2칸)</summary>
    public static int W(string s) => s.Sum(ch => Wide(ch) ? 2 : 1);

    /// <summary>칸 수에 맞게 자르기</summary>
    static string Cut(string s, int cols)
    {
        var w = 0; var i = 0;
        for (; i < s.Length; i++) { var cw = Wide(s[i]) ? 2 : 1; if (w + cw > cols) break; w += cw; }
        return s[..i];
    }
    /// <summary>칸 수에 맞게 줄 나누기</summary>
    static IEnumerable<string> Wrap(string s, int cols)
    {
        s = s.Trim();
        while (W(s) > cols)
        {
            var part = Cut(s, cols);
            var sp = part.LastIndexOf(' ');
            if (sp > part.Length / 2 && part.Length < s.Length && s[part.Length] != ' ') part = part[..sp]; // 단어 중간에서 끊지 않게
            yield return part.TrimEnd();
            s = s[part.Length..].TrimStart();
        }
        if (s.Length > 0) yield return s;
    }
    /// <summary>왼쪽 이름 · 오른쪽 값 (넘치면 값을 다음 줄 오른쪽에)</summary>
    static IEnumerable<string> Row(string left, string right, int cols)
    {
        var gap = cols - W(left) - W(right);
        if (gap >= 1) { yield return left + new string(' ', gap) + right; yield break; }
        foreach (var l in Wrap(left, cols)) yield return l;
        yield return new string(' ', Math.Max(0, cols - W(right))) + Cut(right, cols);
    }
    static string Won(long n) => n.ToString("N0");
    /// <summary>표시 칸 수 기준 왼쪽 채우기 (오른쪽 정렬)</summary>
    static string PadL(string s, int w) => new string(' ', Math.Max(0, w - W(s))) + s;
    static string Right(string qty, string amount) => PadL(qty, 6) + "  " + PadL(amount, 10);
    static string Sep(char c, int cols) => new(c, cols);

    /// <summary>카드번호: 앞 6자리·뒤 4자리 말고는 가림 (이미 가린 번호면 그대로)</summary>
    public static string MaskCard(string? no)
    {
        if (string.IsNullOrWhiteSpace(no)) return "";
        var digits = no.Count(char.IsDigit);
        if (digits <= 10) return no.Trim();
        var seen = 0; var outp = new System.Text.StringBuilder();
        foreach (var ch in no.Trim())
        {
            if (!char.IsDigit(ch)) { outp.Append(ch); continue; }
            seen++;
            outp.Append(seen <= 6 || seen > digits - 4 ? ch : '*');
        }
        return outp.ToString();
    }

    static string MaskName(string? n)
    {
        n = (n ?? "").Trim();
        return n.Length switch { 0 => "", 1 => n, 2 => n[0] + "*", _ => n[0] + new string('*', n.Length - 2) + n[^1] };
    }

    static string S(JsonNode? n) => n is JsonValue v ? (v.TryGetValue<string>(out var s) ? s : v.ToJsonString().Trim('"')) : "";
    static long L(JsonNode? n) => long.TryParse(S(n).Replace(",", ""), out var x) ? x : 0;

    /// <summary>영수증 JSON → 줄. business: { name, number, ceo, address, tel }</summary>
    public static List<RLine> Build(JsonObject r, KioskConfig c, JsonObject? business)
    {
        var p = c.Printer;
        var cols = Cols(p.PaperWidth);
        var b = business ?? r["business"] as JsonObject;
        var bizName = S(b?["name"]) is { Length: > 0 } bn ? bn : p.Business.Name is { Length: > 0 } pn ? pn : "시립마포청소년센터";
        var cancel = r["cancel"] is JsonValue cv && cv.TryGetValue<bool>(out var cb) && cb;
        var outp = new List<RLine>();
        void Add(IEnumerable<string> lines, bool bold = false) { foreach (var l in lines) outp.Add(new RLine(l, 'L', false, bold)); }
        void Line(string s, char align = 'L', bool big = false, bool bold = false) => outp.Add(new RLine(s, align, big, bold));

        var logo = ReceiptLogo.For(p);
        if (logo != null) outp.Add(new RLine("", 'C', Logo: logo)); // 로고에 센터 이름이 들어 있어 큰 이름 줄 대신
        else Line(bizName, 'C', big: true, bold: true);
        Line((cancel ? "[취소] " : "") + (S(r["title"]) is { Length: > 0 } t ? t : "영수증"), 'C', bold: true);
        Line(Sep('=', cols));
        var number = S(b?["number"]) is { Length: > 0 } x1 ? x1 : p.Business.Number;
        var ceo = S(b?["ceo"]) is { Length: > 0 } x2 ? x2 : p.Business.Ceo;
        var addr = S(b?["address"]) is { Length: > 0 } x3 ? x3 : p.Business.Address;
        var tel = S(b?["tel"]) is { Length: > 0 } x4 ? x4 : p.Business.Tel;
        if (logo != null) Add(Row("상호", bizName, cols)); // 로고만으로는 상호를 글자로 남기지 않아서
        if (number.Length > 0 && ceo.Length > 0) Add(Row($"사업자번호 {number}", $"대표 {ceo}", cols));
        else if (number.Length > 0) Add(Row("사업자번호", number, cols));
        else if (ceo.Length > 0) Add(Row("대표", ceo, cols));
        if (addr.Length > 0) Add(Wrap(addr, cols));
        if (tel.Length > 0) Add(Row("전화", tel, cols));
        if (logo != null || number.Length + ceo.Length + addr.Length + tel.Length > 0) Line(Sep('-', cols));

        var m = r["member"] as JsonObject;
        if (m != null && S(m["name"]).Length > 0) Add(Row("회원", MaskName(S(m["name"])) + (S(m["id"]) is { Length: > 0 } mid ? $" ({mid})" : ""), cols));
        if (S(r["receiptNo"]) is { Length: > 0 } rn) Add(Row("거래번호", rn, cols));
        Line(Sep('=', cols));

        var items = r["items"] as JsonArray ?? [];
        if (items.Count > 0)
        {
            Add(Row("품목", Right("수량", "금액"), cols), bold: true);
            Line(Sep('-', cols));
            foreach (var it in items.OfType<JsonObject>())
            {
                var right = Right(S(it["qty"]), Won(L(it["amount"])));
                if (S(it["detail"]).Length == 0) { Add(Row(S(it["name"]), right, cols)); continue; } // 기간이 없으면 한 줄로
                Add(Wrap(S(it["name"]), cols));
                Add(Row("  " + S(it["detail"]), right, cols));
            }
            Line(Sep('-', cols));
        }
        var discount = L(r["discount"]);
        if (discount != 0) Add(Row("할인", "-" + Won(Math.Abs(discount)), cols));
        var total = L(r["total"]);
        Add(Row(cancel ? "취소 합계" : "합계", Won(total) + "원", cols), bold: true);
        if (r["supply"] != null || r["vat"] != null)
        {
            Add(Row("  과세 공급가", Won(L(r["supply"])), cols));
            Add(Row("  부가세", Won(L(r["vat"])), cols));
            if (L(r["taxFree"]) > 0) Add(Row("  면세", Won(L(r["taxFree"])), cols));
        }

        var slips = r["cards"] is JsonArray all ? all.OfType<JsonObject>().ToList() :
            r["card"] is JsonObject single ? [single] : new List<JsonObject>();
        foreach (var card in slips)
        {
            Line(Sep('=', cols));
            string method = S(r["paymentMethod"]) switch { "seoulPay" => "서울Pay+", "zeroPay" => "제로페이", "local" => "지역화폐 카드", _ => "신용카드" };
            Line(cancel ? $"[{method} 취소전표]" : $"[{method} 매출전표]", 'C', bold: true);
            if (slips.Count > 1 || (bool?)card["culture"] == true)
                Add(Row("결제 구분", (bool?)card["culture"] == true ? "문화비" : "일반", cols), bold: true);
            if (slips.Count > 1)
            {
                Add(Row("부가세", Won(L(card["vat"])) + "원", cols));
                Add(Row("면세", Won(L(card["exempt"])) + "원", cols));
            }
            if (S(card["name"]).Length > 0) Add(Row("카드종류", S(card["name"]), cols));
            if (MaskCard(S(card["no"])) is { Length: > 0 } no) Add(Row("카드번호", no, cols));
            var inst = (int)L(card["installment"]);
            if (!VoucherTerminal.Providers.Contains(S(r["paymentMethod"]))) Add(Row("할부", inst > 1 ? $"{inst}개월" : "일시불", cols));
            if (S(card["approvalNo"]).Length > 0) Add(Row(cancel ? "원승인번호" : "승인번호", S(card["approvalNo"]), cols));
            if (S(card["approvedAt"]).Length > 0) Add(Row("승인일시", S(card["approvedAt"]), cols));
            if (cancel) Add(Row("취소일시", DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"), cols));
            Add(Row(cancel ? "취소금액" : "승인금액", Won(L(card["amount"]) != 0 ? L(card["amount"]) : total) + "원", cols), bold: true);
            if (S(card["terminalId"]).Length > 0) Add(Row("단말기", S(card["terminalId"]), cols));
        }
        if (slips.Count == 0 && S(r["payNote"]) is { Length: > 0 } note) { Line(Sep('-', cols)); Add(Wrap(note, cols)); }

        Line(Sep('-', cols));
        Line(cancel ? "위 금액의 결제를 취소했습니다." : "상기 금액을 정히 영수합니다.", 'C');
        Add(Row("발행", $"{DateTime.Now:yyyy-MM-dd HH:mm:ss}", cols));
        Add(Row("키오스크", $"{c.Kiosk.Id} {c.Kiosk.Location}".Trim(), cols));
        if (!string.IsNullOrWhiteSpace(p.Footer)) { Line(""); foreach (var l in Wrap(p.Footer, cols)) Line(l, 'C'); }
        return outp;
    }

    /// <summary>예전 방식(문자열 줄): 첫 줄은 제목, 나머지는 그대로</summary>
    public static List<RLine> FromLines(IReadOnlyList<string> lines, KioskConfig c)
    {
        var cols = Cols(c.Printer.PaperWidth);
        var outp = new List<RLine>();
        if (ReceiptLogo.For(c.Printer) is { } logo) outp.Add(new RLine("", 'C', Logo: logo));
        for (int i = 0; i < lines.Count; i++)
        {
            if (i == 0) { outp.Add(new RLine(lines[0], 'C', true, true)); outp.Add(new RLine(Sep('=', cols))); continue; }
            foreach (var l in lines[i].Length == 0 ? [""] : Wrap(lines[i], cols)) outp.Add(new RLine(l));
        }
        outp.Add(new RLine(Sep('-', cols)));
        outp.Add(new RLine($"{DateTime.Now:yyyy-MM-dd HH:mm:ss}  {c.Kiosk.Id}"));
        if (!string.IsNullOrWhiteSpace(c.Printer.Footer)) outp.Add(new RLine(c.Printer.Footer, 'C'));
        return outp;
    }

    public static JsonObject Diagnostics() => new()
    {
        ["title"] = "프린터 점검 · 결제 효력 없음",
        ["items"] = new JsonArray(new JsonObject { ["name"] = "인쇄 상태 확인", ["amount"] = 0 }),
        ["total"] = 0
    };

    /* ---- 그리기: 윈도우 프린터 · 미리보기 (고정폭 글꼴) ---------------------- */
    /// <summary>줄을 그리고 마지막 y를 돌려줌 (높이 재기에도 씀)</summary>
    public static float Draw(Graphics g, List<RLine> lines, int cols, float left, float top, float width)
    {
        var family = FontFamily.Families.Any(f => f.Name == "GulimChe") ? "GulimChe" : "Consolas";
        // 한 칸 너비가 width/cols 가 되도록 글자 크기를 맞춤
        float size = 10f;
        using (var probe = new Font(family, size, GraphicsUnit.World))
        {
            var cw = g.MeasureString(new string('0', 20), probe, PointF.Empty, StringFormat.GenericTypographic).Width / 20f;
            size = size * (width / cols) / cw;
        }
        using var normal = new Font(family, size, GraphicsUnit.World);
        using var bold = new Font(family, size, FontStyle.Bold, GraphicsUnit.World);
        using var big = new Font(family, size * 1.7f, FontStyle.Bold, GraphicsUnit.World);
        var fmt = StringFormat.GenericTypographic;
        var printable = ReceiptLogo.PrintableDots(cols == 32 ? 58 : 80);
        float y = top;
        foreach (var l in lines)
        {
            if (l.Logo != null) { y += l.Logo.Draw(g, left, y, width, printable) + normal.GetHeight(g) * 0.5f; continue; }
            var f = l.Big ? big : l.Bold ? bold : normal;
            var text = l.Text.Length == 0 ? " " : l.Text;
            var sz = g.MeasureString(text, f, PointF.Empty, fmt);
            var x = l.Align switch { 'C' => left + Math.Max(0, (width - sz.Width) / 2), 'R' => left + Math.Max(0, width - sz.Width), _ => left };
            g.DrawString(text, f, Brushes.Black, x, y, fmt);
            y += f.GetHeight(g) * (l.Big ? 1.15f : 1.25f);
        }
        return y;
    }

    /// <summary>미리보기 PNG (80mm = 576점, 58mm = 384점 — 203dpi 감열 프린터 기준)</summary>
    public static string PreviewDataUrl(List<RLine> lines, int paperWidth)
    {
        var cols = Cols(paperWidth);
        var w = paperWidth == 58 ? 384 : 576;
        var margin = 16f;
        float h;
        using (var tmp = new Bitmap(w, 10)) using (var tg = Graphics.FromImage(tmp)) h = Draw(tg, lines, cols, margin, 0, w - margin * 2);
        using var bmp = new Bitmap(w, (int)Math.Ceiling(h + margin * 2));
        using (var g = Graphics.FromImage(bmp))
        {
            g.Clear(Color.White);
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
            Draw(g, lines, cols, margin, margin, w - margin * 2);
        }
        using var ms = new MemoryStream();
        bmp.Save(ms, ImageFormat.Png);
        return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
    }
}
