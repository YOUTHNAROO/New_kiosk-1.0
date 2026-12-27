using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;

namespace MapoKiosk;

/// <summary>화면에 그대로 보여 줄 수 있는 이유가 분명한 오류</summary>
public sealed class KioskException(string message) : Exception(message);

/// <summary>
/// 화면(JS) ↔ 앱(C#) 통로. JS: KioskKit.native.call(cmd, args)
/// 요청 {id, cmd, args} → 응답 {id, ok, result | error}. 앱이 먼저 보내는 알림은 {event, data}.
/// </summary>
public sealed class KioskBridge(MainForm form, CoreWebView2 core, KioskSettings app, ConfigStore cfg, Func<Devices> devices, RefundStore refunds, GuestbookStore guestbook, PaymentStore payments, ServerClient server)
{
    static readonly JsonSerializerOptions Json = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };
    internal bool PaymentActive { get; private set; }
    int failedPins;
    // 엔지니어 설정: 고정 엔지니어 QR이 맞으면 60분 동안 engineer.* 명령 허용
    DateTime engineerUntil = DateTime.MinValue, engineerLocked = DateTime.MinValue;
    int engineerFails;
    DateTime adminUntil = DateTime.MinValue, accessUntil = DateTime.MinValue;
    void EndSession() => engineerUntil = adminUntil = accessUntil = DateTime.MinValue;
    DateTime lockedUntil = DateTime.MinValue;

    public async void OnMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        string? id = null;
        try
        {
            if (!Uri.TryCreate(e.Source, UriKind.Absolute, out var src) || src.Scheme != "https" || !src.IsDefaultPort || !src.Host.Equals(app.HostName, StringComparison.OrdinalIgnoreCase))
                return; // 우리 화면에서 온 메시지만
            var msg = JsonNode.Parse(e.WebMessageAsJson)?.AsObject() ?? throw new KioskException("잘못된 요청이에요.");
            id = (string?)msg["id"];
            string cmd = (string?)msg["cmd"] ?? "";
            bool payment = cmd is "platform.retakePay" or "payment.cancel" or "payment.resyncMember";
            if (payment && PaymentActive) throw new KioskException("다른 결제를 처리하고 있습니다.");
            if (payment) PaymentActive = true;
            try
            {
                var result = await HandleAsync(cmd, msg["args"] as JsonObject ?? []);
                Reply(id, true, result, null);
            }
            finally { if (payment) PaymentActive = false; }
        }
        catch (KioskException ex) { Reply(id, false, null, ex.Message); }
        catch (PlatformException ex) { Log.Warn($"통합플랫폼 오류 {ex.Code}: {ex.Message}"); Reply(id, false, null, ex.Message); }
        catch (Exception ex)
        {
            Log.Error("브리지 처리 오류", ex);
            Reply(id, false, null, "앱에서 오류가 났어요. 직원을 불러 주세요.");
        }
    }

    /// <summary>앱 → 화면 알림 (UI 스레드에서 호출)</summary>
    public void PushEvent(string name, object? data)
    {
        try { core.PostWebMessageAsJson(JsonSerializer.Serialize(new { @event = name, data }, Json)); }
        catch (Exception ex) { Log.Error("화면 알림 전송 실패", ex); }
    }

    async Task<object?> HandleAsync(string cmd, JsonObject a)
    {
        using var cts = new CancellationTokenSource(TimeSpan.FromMinutes(cmd == "platform.retakePay" ? 8 : cmd == "payment.cancel" ? 4 : 3));
        var ct = cts.Token;
        var c = cfg.Current;
        if (cmd.StartsWith("engineer.")) return await EngineerAsync(cmd["engineer.".Length..], a, c);
        if (cmd is "settings.save" or "refund.list" or "payment.list" or "payment.cancel" or "payment.resyncMember"
            or "payment.reprint" or "payment.verifyVoucher" or "device.test" or "device.receiptPreview" or "printers.list" or "serial.ports" or "app.restart" or "app.reload")
        {
            if (DateTime.Now >= adminUntil && DateTime.Now >= engineerUntil)
                throw new KioskException("관리자 인증이 필요해요.");
            if (DateTime.Now < adminUntil) adminUntil = DateTime.Now.AddMinutes(10);
        }
        switch (cmd)
        {
            case "admin.close":
                EndSession();
                return null;
            case "staff.verify":
            {
                var code = ((string?)a["code"] ?? "").Trim();
                if (code.Length == 0) return null;
                var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(code)));
                var staff = c.StaffQr.Codes.FirstOrDefault(x=>x.Enabled && hash.Equals(x.Hash,StringComparison.OrdinalIgnoreCase));
                if (staff == null) return null;
                if ((bool?)a["admin"] == true) adminUntil=DateTime.Now.AddMinutes(10);
                else accessUntil=DateTime.Now.AddMinutes(5);
                return new { id = staff.Id, name = staff.Name };
            }
            case "access.save":
            {
                if (DateTime.Now >= accessUntil) throw new KioskException("직원 QR을 다시 확인해 주세요.");
                var next = c.Clone();
                next.Access.Blocks = a["blocks"]?.Deserialize<List<KioskConfig.AccessBlock>>(KioskConfig.Json)
                    ?? throw new KioskException("이용 제한을 확인하세요.");
                var result=cfg.SaveLocal(next);
                return new { ok = true, settings = result.Masked() };
            }
            /* ---- 앱 ---- */
            case "app.info":
                return new
                {
                    version = ServerClient.AppVersion,
                    webVersion = ServerClient.CurrentWeb().Version,
                    machine = Environment.MachineName,
                    kioskId = c.Kiosk.Id,
                    server = server.Status,
                    lastSync = server.LastSync?.ToString("M.d HH:mm:ss"),
                    logFolder = Log.Folder,
                };
            case "app.state":
                server.Screen = (string?)a["screen"] ?? "boot";
                if(server.Screen == "home") accessUntil=DateTime.MinValue;
                form.OnScreenChanged(server.Screen);
                return null;
            case "app.verifyPin":
                var auth = CheckPin((string?)a["pin"]);
                if(auth.Ok) adminUntil=DateTime.Now.AddMinutes(10);
                return auth;
            case "app.quit":
                if (!CheckPin((string?)a["pin"]).Ok) throw new KioskException("PIN이 맞지 않아요.");
                Log.Info("관리자 화면에서 앱 종료");
                form.Quit();
                return null;
            case "app.restart":
                Log.Info("관리자 화면에서 앱 다시 시작");
                form.BeginInvoke(() => Program.Restart());
                return null;
            case "app.reload":
                core.Reload();
                return null;
            case "app.log":
                Log.Write(((string?)a["level"] ?? "info").ToUpperInvariant(), $"[화면] {(string?)a["message"]} {a["data"]?.ToJsonString()}");
                return null;

            /* ---- 설정 (관리자 화면) ---- */
            case "settings.get":
                return c.Masked();
            case "settings.save":
            {
                var incoming = a.Deserialize<KioskConfig>(KioskConfig.Json) ?? throw new KioskException("설정 형식이 올바르지 않아요.");
                var saved = cfg.SaveLocal(incoming);
                return new { ok = true, settings = saved.Masked() };
            }
            case "serial.ports":
                return SerialCardReader.Ports();
            case "printers.list":
                return ReceiptPrinter.Installed();
            case "device.test":
            {
                var t = (a["settings"] as JsonObject)?.Deserialize<KioskConfig>(KioskConfig.Json) ?? c.Clone();
                t.KeepSecretsFrom(c); // 비워 둔 비밀값은 저장된 값으로 시험
                if ((string?)a["target"] == "parkingImage")
                {
                    // 입차 사진 시험: '보여 주기'를 꺼 두었어도 사진이 오는지는 확인
                    var last4 = (string?)a["last4"] ?? "";
                    if (last4.Length != 4 || !last4.All(char.IsDigit)) throw new KioskException("차량 번호 뒤 4자리를 눌러 주세요.");
                    var showing = t.Parking.ShowImage;
                    t.Parking.ShowImage = true;
                    var list = await Devices.Create(t).Parking.FindAsync(last4, ct);
                    var withPhoto = list.Count(v => !string.IsNullOrEmpty(v.Image));
                    var msg = list.Count == 0 ? $"입차 기록이 없어요 (뒤 4자리 {last4})."
                        : withPhoto == 0 ? $"입차 기록 {list.Count}건을 찾았지만 입차 사진이 없어요. 주차관제 API가 imageUrl 또는 image를 주는지 확인해 주세요."
                        : $"{list.Count}대 중 {withPhoto}대의 입차 사진을 받았어요." + (showing ? "" : " ('입차 사진 보여 주기'가 꺼져 있어 화면에는 나오지 않아요.)");
                    return new { ok = withPhoto > 0, message = msg, vehicles = list };
                }
                if ((string?)a["target"] == "signature")
                {
                    if (t.Card.SignatureMode != c.Card.SignatureMode || t.Card.Mode != c.Card.Mode)
                        return new { ok = false, message = "서명 방식을 저장한 뒤 확인하세요." };
                    form.ApplySignature();
                    var status = NiceSignature.Explain(devices().SignatureStatus);
                    return new { ok = status.Ok, message = status.Message };
                }
                var d = Devices.Create(t);
                var r = (string?)a["target"] switch
                {
                    "server" => await ServerClient.TestAsync(t),
                    "printer" => await d.Printer.TestAsync(ct),
                    "paper" => await d.Printer.CheckPaperAsync(ct),
                    "card" => await d.Payment.TestAsync(ct),
                    "seoulPay" or "zeroPay" => await new VoucherTerminal(t, (string)a["target"]!).CheckAsync(ct),
                    "parking" => await d.Parking.TestAsync(ct),
                    "staff" => await d.Staff.TestAsync(ct),
                    "member" => t.Member.Mode == "platform" ? await d.Platform.TestAsync(ct) : await d.Member.TestAsync(ct),
                    "groupDb" => await d.Group.TestAsync(ct),
                    "platform" => await d.Platform.TestAsync(ct),
                    "cardReader" => t.MemberCard.Mode != "reader" ? new TestResult(false, "회원증 연동을 '카드 리더'로 해 두어야 시험할 수 있어요.")
                        : t.MemberCard.Input == "serial" ? SerialCardReader.Test(t.MemberCard.Port, t.MemberCard.Baud)
                        : new TestResult(true, "키보드 입력식 리더예요. 회원증을 대면 번호가 바로 들어와요."),
                    _ => new TestResult(false, "알 수 없는 시험이에요."),
                };
                return new { ok = r.Ok, message = r.Message };
            }

            /* ---- 환불 신청 ---- */
            case "refund.submit":
                refunds.Add((JsonObject)a.DeepClone(), c.Kiosk.Id);
                server.Kick();
                return new { ok = true };
            case "refund.list":
                return refunds.List();

            /* ---- 콤마 방명록 ---- */
            case "guestbook.submit":
                guestbook.Add((JsonObject)a.DeepClone(), c.Kiosk.Id);
                server.Kick();
                return new { ok = true };

            /* ---- 결제·영수증 ---- */
            case "payment.list":
                return payments.List();
            case "payment.cancel":
            {
                var p = payments.Get((string?)a["id"] ?? "") ?? throw new KioskException("결제 기록을 찾지 못했어요.");
                if ((string?)p["status"] != "approved") throw new KioskException("이미 취소된 결제예요.");
                int amt = (int?)p["amount"] ?? 0;
                if ((bool?)p["cancelPending"] == true) throw new KioskException("취소 진행 또는 결과 미확인 거래입니다. 단말기에서 상태를 확인해 주세요.");
                VoucherTerminal? voucher = null;
                if (p["voucher"] is JsonObject originalVoucher)
                {
                    voucher = new VoucherTerminal(c, (string?)p["paymentMethod"] ?? "");
                    if (!await voucher.CanCancelAsync(originalVoucher, ct))
                        throw new KioskException("원승인 상품권 가맹점과 연결을 확인해 주세요.");
                }
                if (voucher == null && (p["nice"] != null) != c.Card.IsNice) throw new KioskException("원승인과 같은 연결 방식에서 취소해 주세요.");
                var pid = (string?)p["id"] ?? "";
                var terminal = devices().Payment;
                if (p["nice"] is JsonObject origin && ((string?)origin["mode"] ?? "niceVcat") != c.Card.Mode)
                    throw new KioskException("원승인 때 사용한 NICE 연동 방식에서 취소해 주세요.");
                if (voucher == null && terminal is NiceVcat nv && !(await nv.TestAsync(ct)).Ok) throw new KioskException("NICE 연결을 확인해 주세요.");
                if (!payments.BeginCancellation(pid)) throw new KioskException("취소 상태를 확인하지 못했습니다. 단말기에서 확인해 주세요.");
                CancelResult cr;
                var top = form.TopMost;
                try
                {
                    if (voucher != null || terminal is NiceVcat) form.TopMost = false;
                    cr = voucher != null ? await voucher.CancelAsync(p, ct) : await terminal.CancelAsync((string?)p["approvalNo"] ?? "", amt, (string?)p["approvedAt"] ?? "", ct, p);
                }
                finally { if (!form.IsDisposed && (voucher != null || terminal is NiceVcat)) form.TopMost = top; }
                if (!cr.Uncertain && !cr.Cancelled) payments.Set(pid, new JsonObject { ["cancelPending"] = false });
                if (cr.Uncertain || !cr.Cancelled) throw new KioskException(cr.Message ?? "결제를 취소하지 못했어요.");
                payments.MarkCancelled(pid, cr.NativeReceipt);
                Log.Info("관리자 화면에서 결제 취소 완료");
                // 취소전표: 결제 때 영수증이 남아 있으면 같은 내용으로, 없으면 결제 기록으로
                var cr2 = ((bool?)p["split"] == true ? null : p["receipt"]?.DeepClone() as JsonObject) ?? new JsonObject
                {
                    ["title"] = "결제 영수증", ["receiptNo"] = (string?)p["receiptNo"],
                    ["member"] = new JsonObject { ["name"] = (string?)p["memberName"], ["id"] = (string?)p["memberId"] },
                    ["items"] = new JsonArray(new JsonObject { ["name"] = (string?)p["item"], ["qty"] = "1", ["amount"] = amt }), ["total"] = amt,
                    ["card"] = new JsonObject { ["approvalNo"] = (string?)p["approvalNo"], ["approvedAt"] = DateTimeOffset.TryParse((string?)p["approvedAt"], out var at) ? at.ToString("yyyy-MM-dd HH:mm:ss") : "", ["amount"] = amt, ["installment"] = (int?)p["installment"] ?? 0 },
                };
                cr2["paymentMethod"] = p["paymentMethod"]?.DeepClone();
                if ((p["nice"] ?? p["voucher"]) is JsonObject original)
                {
                    cr2["vat"] = (int?)original["vat"] ?? 0;
                    cr2["taxFree"] = (int?)original["exempt"] ?? 0;
                    cr2["supply"] = amt - (int)cr2["vat"]! - (int)cr2["taxFree"]!;
                    cr2["card"]!["culture"] = (bool?)original["culture"] == true;
                }
                cr2["cancel"] = true;
                _ = devices().Printer.PrintAsync(cr2, null, CancellationToken.None);
                var sync = await NotifyMemberCancelAsync(payments.Get((string?)p["id"] ?? "") ?? p, c, ct);
                server.Kick(); // 관리 웹 '결제 현황'에 바로 반영
                return new { ok = true, message = $"{cr.Message ?? "결제를 취소했어요."} {sync}".Trim() };
            }
            case "payment.verifyVoucher":
            {
                string pid = (string?)a["id"] ?? "";
                var record = payments.Get(pid);
                if (record == null || (bool?)record["platformSaved"] != false || c.Member.Mode != "platform" ||
                    record["voucher"] is not JsonObject info || (string?)info["kiosk"] != c.Kiosk.Id ||
                    !await devices().Platform.ConfirmVoucherAsync(record, ct))
                    throw new KioskException("원승인과 일치하는 수납 전표를 확인하지 못했습니다. 재결제하지 말고 가맹점과 짐어스 내역을 확인하세요.");
                if (!payments.ConfirmVoucher(pid, record)) throw new KioskException("거래 상태가 바뀌었거나 저장되지 않았습니다. 내역을 다시 확인하세요.");
                server.Kick();
                return new { ok = true, message = "원승인과 통합플랫폼 수납 내역이 일치합니다." };
            }
            case "payment.reprint":
            {
                var p = payments.Get((string?)a["id"] ?? "") ?? throw new KioskException("결제 기록을 찾지 못했어요.");
                var r = (p["receipt"] as JsonObject)?.DeepClone() as JsonObject ?? throw new KioskException("이 결제는 영수증 내용이 남아 있지 않아요.");
                if ((string?)p["status"] == "cancelled") r["cancel"] = true;
                r["title"] = ((string?)r["title"] ?? "영수증") + " (재발행)";
                return new { printed = await devices().Printer.PrintAsync(r, null, ct) };
            }
            case "payment.resyncMember":
            {
                var p = payments.Get((string?)a["id"] ?? "") ?? throw new KioskException("결제 기록을 찾지 못했어요.");
                if ((string?)p["status"] != "cancelled") throw new KioskException("취소한 결제만 다시 알릴 수 있어요.");
                var message = await NotifyMemberCancelAsync(p, c, ct);
                server.Kick();
                return new { ok = true, message };
            }
            case "device.printReceipt":
            {
                if (a["receipt"] is JsonObject rj) return new { printed = await devices().Printer.PrintAsync(rj, null, ct) };
                var lines = (a["lines"] as JsonArray)?.Select(n => (string?)n ?? "").ToList() ?? [];
                return new { printed = await devices().Printer.PrintAsync(lines, ct) };
            }
            case "device.receiptPreview":
            {
                // 엔지니어 설정 '영수증 미리보기': 지금 입력한 프린터 설정(용지 폭·사업장 정보·문구)으로 그림
                var t = (a["settings"] as JsonObject)?.Deserialize<KioskConfig>(KioskConfig.Json) ?? c.Clone();
                var r = a["receipt"] as JsonObject ?? Receipt.Diagnostics();
                var lines = Receipt.Build(r, t, null);
                return new { image = Receipt.PreviewDataUrl(lines, t.Printer.PaperWidth), text = string.Join("\n", lines.Select(l => l.Text)) };
            }

            /* ---- 주차 ---- */
            case "parking.findVehicles":
            {
                var last4 = (string?)a["last4"] ?? "";
                if (last4.Length != 4 || !last4.All(char.IsDigit)) throw new KioskException("차량 번호 뒤 4자리를 눌러 주세요.");
                return await devices().Parking.FindAsync(last4, ct);
            }
            case "parking.register":
            {
                var v = a["vehicle"]?.Deserialize<Vehicle>(Json) ?? throw new KioskException("차량을 골라 주세요.");
                var p = a["purpose"] as JsonObject ?? [];
                // 회원증으로 등록: 무료 시간은 화면이 보낸 값이 아니라 이 키오스크 설정(parking.memberMinutes)
                var pid = (string?)p["id"] ?? "member";
                var minutes = pid == "member" ? c.Parking.MemberMinutes : (int?)p["minutes"] ?? c.Parking.MemberMinutes;
                var until = await devices().Parking.RegisterAsync(v, pid, minutes, ct);
                return new { until };
            }

            /* ---- 회원 (회원관리 시스템 · 활동단 회원 DB) ---- */
            case "member.sendCode":
                return await devices().Member.SubmitAsync("/auth/send-code", a, ct);
            case "member.verifyCode":
                return await devices().Member.SubmitAsync("/auth/verify-code", a, ct);
            case "member.issueCard":
                return await devices().Member.SubmitAsync("/mobile-cards", a, ct);
            case "rooms.list":
            case "rooms.slots":
            case "rooms.reserve":
                return await devices().Group.RoomsAsync(cmd, a, ct);
            case "member.find":
            {
                var group = (string?)a["db"] == "group";
                var api = group ? devices().Group : devices().Member;
                var cardId = (string?)a["cardId"];
                var found = await api.FindAsync((string?)a["phone"], cardId, group, ct);
                if (!string.IsNullOrWhiteSpace(cardId) && (string?)found?["cardType"] == "staff")
                    accessUntil=DateTime.Now.AddMinutes(5);
                return found;
            }
            case "member.verifyPin":
                return await devices().Member.VerifyPinAsync((string?)a["memberId"] ?? "", (string?)a["phone"], (string?)a["pin"] ?? "", ct);
            case "member.register":
            {
                // 화면에서 먼저 막지만, 회원관리 시스템에 보내기 전에 만 나이 상한을 한 번 더 확인
                var birth = (string?)a["birth"] ?? "";
                if (!DateTime.TryParseExact(birth, "yyyyMMdd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var bd))
                    throw new KioskException("생년월일을 다시 확인해 주세요.");
                var today = DateTime.Today;
                var age = today.Year - bd.Year - (today < bd.AddYears(today.Year - bd.Year) ? 1 : 0);
                if (age > c.Comma.MaxAge) throw new KioskException($"만 {c.Comma.MaxAge}세가 넘으면 콤마 회원으로 가입할 수 없어요.");
                return await devices().Member.RegisterAsync(a, ct);
            }
            case "member.setPin":
                return await devices().Member.SetPinAsync((string?)a["memberId"] ?? "", (string?)a["pin"] ?? "", ct);
            case "member.sendPass":
                return await devices().Member.SendPassAsync((string?)a["memberId"] ?? "", (string?)a["phone"], ct);

            /* ---- 서울시 청소년시설 통합플랫폼 (회원 연동 방식 'platform') ---- */
            case "platform.info":
                return await devices().Platform.InfoAsync(ct);
            case "platform.find":
                return await devices().Platform.FindAsync((string?)a["cardId"], (string?)a["phone"], (string?)a["memberNo"], (string?)a["menu"] ?? "MEMBER_REG", ct);
            case "platform.retakeList":
                return await devices().Platform.RetakeListAsync((string?)a["memberCode"] ?? "", ct);
            case "platform.retakeQuote":
            {
                var d = devices();
                var quotes = await d.Platform.RetakeQuoteAsync((string?)a["memberCode"] ?? "", a["items"] as JsonArray ?? [], ct);
                var methods = new JsonArray();
                bool regular = (int?)quotes[0]?["paymentPlan"]?["culture"] == 0;
                if (d.Payment is not OffPaymentTerminal && (d.Payment is not NiceVcat vcat || (await vcat.TestAsync(ct)).Ok))
                {
                    methods.Add("card");
                    if (regular && c.Card.IsNice && c.Card.LocalCard) methods.Add("local");
                }
                if (regular && c.Card.IsNice)
                {
                    var checks = VoucherTerminal.Providers.Where(id => c.Card.Provider(id).Enabled)
                        .Select(async id => (id, ready: (await new VoucherTerminal(c, id).CheckAsync(ct)).Ok));
                    foreach (var check in await Task.WhenAll(checks))
                        if (check.ready) methods.Add(check.id);
                }
                quotes[0]!["paymentMethods"] = methods;
                return quotes;
            }
            case "platform.retakePay":
            {
                var member = a["member"] as JsonObject ?? throw new KioskException("회원 정보가 없어요.");
                var items = a["items"] as JsonArray ?? [];
                if (items.Count == 0) throw new KioskException("강좌를 골라 주세요.");
                var inst = (int?)a["installment"] ?? 0;
                var title = items.Count == 1 ? (string?)items[0]?["name"] ?? "수강료" : $"{(string?)items[0]?["name"]} 외 {items.Count - 1}건";
                var d = devices();
                var route = PaymentRoute.Choose(c, (string?)a["paymentMethod"] ?? "", inst);
                if (route.Voucher is { } voucher && !(await voucher.CheckAsync(ct)).Ok)
                    throw new KioskException("모바일 상품권을 이용할 수 없어요. 다른 결제 방법을 선택해 주세요.");
                if (route.Voucher == null && d.Payment is NiceVcat vcat && !(await vcat.TestAsync(ct)).Ok)
                    throw new KioskException("카드 단말기에 연결할 수 없어요. 안내데스크에서 신청해 주세요.");
                var ids = new List<string>();
                string registration = "";
                string registrationGroup = Guid.NewGuid().ToString("N");
                int current = 0, count = 0;
                async Task<bool> ReverseFirst()
                {
                    if (ids.Count != 1 || d.Payment is not NiceVcat || payments.Get(ids[0]) is not JsonObject first ||
                        !payments.BeginCancellation(ids[0])) return false;
                    var wasTop = form.TopMost;
                    try
                    {
                        PushEvent("payment.progress", new { reversing = true });
                        form.TopMost = false;
                        var answer = await d.Payment.CancelAsync((string)first["approvalNo"]!, (int)first["amount"]!,
                            (string)first["approvedAt"]!, ct, first);
                        if (answer.Cancelled && !answer.Uncertain) payments.MarkCancelled(ids[0]);
                        else if (!answer.Uncertain) payments.Set(ids[0], new JsonObject { ["cancelPending"] = false });
                        return answer.Cancelled && !answer.Uncertain;
                    }
                    finally { if (!form.IsDisposed) form.TopMost = wasTop; }
                }
                var res = await d.Platform.RetakePayAsync(member, items, inst, (int?)a["expectedTotal"] ?? -1,
                    async (amount, installment, sale) =>
                    {
                        var top = form.TopMost;
                        PaymentResult r;
                        try
                        {
                            if (sale != null) form.TopMost = false;
                            PushEvent("payment.progress", new { current, count, amount, signature = d.SignatureStatus, method = route.Method, culture = sale?.Culture == true });
                            r = route.Voucher != null ? await route.Voucher.ApproveAsync(registration, amount, sale!, ct)
                                : await d.Payment.ApproveAsync(amount, title, ct, installment, sale);
                        }
                        finally { if (!form.IsDisposed && sale != null) form.TopMost = top; }
                        if (r.Approved)
                        {
                            var label = sale?.Culture == true ? "문화비" : count > 1 ? "일반" : "";
                            var method = route.Label;
                            var rec = payments.Add(r.ApprovalNo ?? "", amount, title, label == "" ? method : method + " · " + label,
                                new JsonObject { ["id"] = (string?)member["id"], ["name"] = (string?)member["name"] },
                                new JsonObject { ["name"] = title }, new JsonObject
                                {
                                    ["registrationGroup"] = registrationGroup, ["registrationTotal"] = (int?)a["expectedTotal"],
                                    ["originalKiosk"] = c.Kiosk.Id, ["centerId"] = c.Member.Platform.CenterId,
                                    ["platformOrigin"] = c.Member.Platform.Origin,
                                    ["receiptNo"] = registration, ["platformSaved"] = false, ["split"] = count > 1,
                                    ["installment"] = installment, ["platform"] = true, ["cardName"] = (string?)r.Detail?["cardName"] ?? "",
                                    ["paymentMethod"] = route.Method,
                                    ["voucher"] = route.Voucher?.Metadata(r, sale!),
                                    ["nice"] = sale == null || route.Voucher != null ? null : new JsonObject
                                    {
                                        ["terminal"] = sale.Terminal, ["vat"] = sale.Vat, ["exempt"] = sale.Exempt,
                                        ["date"] = (string?)r.Detail?["approvalDate"], ["mode"] = c.Card.Mode, ["culture"] = sale.Culture
                                    }
                                });
                            ids.Add((string)rec["id"]!);
                        }
                        return r;
                    },
                    (receipt, business) => d.Printer.PrintAsync(receipt, business, CancellationToken.None), ct,
                    a["paymentPlan"] as JsonObject, ReverseFirst, (number, index, length) => { registration = number; current = index; count = length; }, route);
                foreach (var id in ids)
                {
                    var fields = new JsonObject { ["platformSaved"] = (bool?)res["saved"] ?? false };
                    if (res["receipt"] != null) fields["receipt"] = res["receipt"]!.DeepClone();
                    payments.Set(id, fields);
                }
                server.Kick();
                res["printerStatus"] = d.Printer.Status;
                res.Remove("receipt");
                return res;
            }
            case "platform.cancelPending":
                await devices().Platform.CancelPendingAsync(ct);
                return new { ok = true };
            case "platform.enrollments":
                return await devices().Platform.EnrollmentsAsync((string?)a["memberCode"] ?? "", ct);
            case "platform.refundCodes":
                return await devices().Platform.RefundCodesAsync(ct);
            case "platform.refund":
                return await devices().Platform.RefundAsync(a, ct);
            case "platform.enter":
                return await devices().Platform.EnterAsync((string?)a["memberCode"] ?? "", (string?)a["gender"] ?? "", (string?)a["space"] ?? "01", ct);

            /* ---- 광고·직원 호출 ---- */

            case "roomGuide.get":
                return await server.ReadGuideAsync();
            case "roomPhotos.get":
                return server.RoomPhotos.Sources();
            case "ads.get":
                return server.CachedAds();
            case "staff.call":
                await devices().Staff.CallAsync((string?)a["screen"] ?? server.Screen, (string?)a["service"], null, ct);
                return new { ok = true };

            default:
                throw new KioskException($"알 수 없는 명령이에요: {cmd}");
        }
    }

    /// <summary>결제 취소를 회원관리 시스템에 알리고 결과를 결제 기록에 남김 (화면에 보여 줄 문장을 돌려줌)</summary>
    async Task<string> NotifyMemberCancelAsync(JsonObject p, KioskConfig c, CancellationToken ct)
    {
        var id = (string?)p["id"] ?? "";
        if ((bool?)p["platform"] == true)
            return await new EnrollmentCancel(payments, Http.Long, server.SendCancellationAsync).SyncAsync(id, c, ct);
        switch (c.Member.Mode)
        {
            case "off":
                payments.SetMemberSync(id, "off", null);
                return "회원관리 시스템 연동이 꺼져 있어 수강 취소는 회원관리 시스템에서 직접 해 주세요.";
        }
        try
        {
            await devices().Member.CancelPaymentAsync(p, c.Kiosk.Id, ct);
            payments.SetMemberSync(id, "done", null);
            return "회원관리 시스템에도 알렸어요.";
        }
        catch (Exception ex)
        {
            var msg = ex is KioskException ? ex.Message : "회원관리 시스템에 연결하지 못했어요.";
            payments.SetMemberSync(id, "failed", msg);
            Log.Warn($"[결제 취소] 회원관리 시스템에 알리지 못함: {msg}");
            return $"회원관리 시스템에는 알리지 못했어요({msg}). 결제 내역에서 '다시 알리기'를 눌러 주세요.";
        }
    }

    /* ---- 엔지니어 설정 ------------------------------------------------------ */
    async Task<object?> EngineerAsync(string cmd, JsonObject a, KioskConfig c)
    {
        if (cmd == "verify")
        {
            if (DateTime.Now < engineerLocked) return new { ok = false, message = "여러 번 틀려서 1분 동안 잠겼어요." };
            var code = ((string?)a["code"] ?? "").Trim();
            var hash = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(code))).ToLowerInvariant();
            var ok = code.Length > 0 && (hash == (app.EngineerQrHash ?? "").Trim().ToLowerInvariant());
            if (!ok)
            {
                if (code.StartsWith("MAPO-ENG", StringComparison.OrdinalIgnoreCase)) Log.Warn("엔지니어 QR 틀림");
                if (++engineerFails >= 5) { engineerLocked = DateTime.Now.AddMinutes(1); engineerFails = 0; }
                return new { ok = false, message = "엔지니어 QR이 아니에요." };
            }
            engineerFails = 0;
            engineerUntil = DateTime.Now.AddMinutes(60);
            Log.Info("[엔지니어] 엔지니어 설정에 들어옴");
            return new { ok = true };
        }
        if (DateTime.Now >= engineerUntil) throw new KioskException("엔지니어 인증이 끝났어요. 엔지니어 QR로 다시 들어와 주세요.");
        engineerUntil = DateTime.Now.AddMinutes(60);
        using var cts = new CancellationTokenSource(TimeSpan.FromMinutes(30));
        var kid = Uri.EscapeDataString(c.Kiosk.Id);
        switch (cmd)
        {
            case "info":
                string? wv = null;
                try { wv = CoreWebView2Environment.GetAvailableBrowserVersionString(); } catch { }
                return EngineerTools.Info(wv);
            case "releases":
                return await server.GetJsonAsync($"/api/kiosk/releases?kioskId={kid}") ?? new JsonArray();
            case "install":
            {
                var id = (string?)a["id"] ?? "";
                var list = await server.GetJsonAsync($"/api/kiosk/releases?kioskId={kid}") as JsonArray ?? [];
                var u = list.OfType<JsonObject>().FirstOrDefault(x => (string?)x["id"] == id) ?? throw new KioskException("그 배포 버전을 찾지 못했어요. 목록을 새로 불러와 주세요.");
                Log.Info($"[엔지니어] 배포 버전 설치: {(string?)u["kind"]} {(string?)u["version"]}");
                return new { ok = true, message = await server.InstallReleaseAsync((JsonObject)u.DeepClone()) };
            }
            case "resetWeb":
                server.UseBundledWeb(app.ResolvedWebRoot);
                return new { ok = true };
            case "syncNow":
                server.Kick();
                return new { ok = true };
            case "files":
            {
                var list = await server.GetJsonAsync($"/api/kiosk/engineer-files?kioskId={kid}") as JsonArray ?? [];
                foreach (var f in list.OfType<JsonObject>())
                    try { f["local"] = EngineerTools.LocalStatus((string?)f["fileName"] ?? (string?)f["name"], (string?)f["sha256"]); } catch { }
                return new { folder = EngineerTools.FilesDir, files = list };
            }
            case "download":
            {
                var id = (string?)a["id"] ?? "";
                var list = await server.GetJsonAsync($"/api/kiosk/engineer-files?kioskId={kid}") as JsonArray ?? [];
                var f = list.OfType<JsonObject>().FirstOrDefault(x => (string?)x["id"] == id) ?? throw new KioskException("그 파일을 찾지 못했어요. 목록을 새로 불러와 주세요.");
                var dest = EngineerTools.SafeFile((string?)f["fileName"] ?? (string?)f["name"]);
                await server.DownloadToFileAsync((string?)f["url"] ?? $"/api/kiosk/engineer-files/{Uri.EscapeDataString(id)}/download", dest, (string?)f["sha256"], cts.Token);
                Log.Info($"[엔지니어] 파일 받음: {Path.GetFileName(dest)}");
                return new { ok = true, path = dest };
            }
            case "openFile": EngineerTools.OpenFile((string?)a["file"]); return new { ok = true };
            case "deleteFile": EngineerTools.DeleteFile((string?)a["file"]); return new { ok = true };
            case "openFolder": EngineerTools.OpenFolder((string?)a["which"]); return new { ok = true };
            case "appSettings": return KioskSettings.ReadEditable();
            case "saveAppSettings": KioskSettings.SaveEditable(a); return new { ok = true };
            case "logFiles": return EngineerTools.LogFiles();
            case "logs": return new { text = EngineerTools.Tail((string?)a["file"], (int?)a["lines"] ?? 300) };
            case "queues":
                return new { refunds = refunds.Counts(), guestbook = guestbook.Counts(), payments = payments.Counts(), ads = server.CachedAds().Count, server = server.Status, dataDir = KioskSettings.DataDir };
            case "selectNiceDll":
            {
                await Task.Yield();
                var updated = GymusImport.SelectDll(form, cfg);
                return new { ok = true, settings = updated?.Masked() };
            }
            case "importGymus":
            {
                await Task.Yield();
                var incoming = GymusImport.Choose(form, cfg);
                return new { ok = true, settings = incoming?.Masked() };
            }
            case "exportSettings":
                return new { ok = true, path = EngineerTools.ExportSettings(c.Masked()) };
            case "resetSettings":
            {
                var fresh = new KioskConfig();
                fresh.Kiosk.Id = c.Kiosk.Id; fresh.Kiosk.Name = c.Kiosk.Name; fresh.Kiosk.Location = c.Kiosk.Location;
                fresh.Server.Url = c.Server.Url; // 비밀값은 비워 두면 SaveLocal 이 지금 값을 그대로 둠
                var saved = cfg.SaveLocal(fresh);
                Log.Info("[엔지니어] 설정 초기화");
                return new { ok = true, settings = saved.Masked() };
            }
            case "clearCache":
                await core.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.DiskCache | CoreWebView2BrowsingDataKinds.CacheStorage);
                Log.Info("[엔지니어] 화면 캐시 지움");
                _ = Task.Delay(600).ContinueWith(_ => form.BeginInvoke(() => core.Reload()));
                return new { ok = true };
            case "power":
                switch ((string?)a["action"])
                {
                    case "appRestart": Log.Info("[엔지니어] 앱 다시 시작"); _ = Task.Delay(500).ContinueWith(_ => form.BeginInvoke(() => Program.Restart())); break;
                    case "appQuit": Log.Info("[엔지니어] 앱 종료"); _ = Task.Delay(500).ContinueWith(_ => form.BeginInvoke(() => form.Quit())); break;
                    case "pcRestart": EngineerTools.PcPower(true); break;
                    case "pcShutdown": EngineerTools.PcPower(false); break;
                    default: throw new KioskException("알 수 없는 전원 명령이에요.");
                }
                return new { ok = true };
            default:
                throw new KioskException($"알 수 없는 엔지니어 명령이에요: {cmd}");
        }
    }

    sealed record PinResult(bool Ok, string? Message);

    PinResult CheckPin(string? pin)
    {
        var want = cfg.Current.Screen.AdminPin;
        if (string.IsNullOrEmpty(want)) return new PinResult(false, "관리자 PIN이 정해지지 않았어요. appsettings.json의 AdminPin을 확인해 주세요.");
        if (DateTime.Now < lockedUntil) return new PinResult(false, "PIN을 여러 번 틀려서 1분 동안 잠겼어요.");
        var ok = pin != null && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(pin), Encoding.UTF8.GetBytes(want));
        if (ok) { failedPins = 0; return new PinResult(true, null); }
        Log.Warn("관리자 PIN 틀림");
        if (++failedPins >= 5) { failedPins = 0; lockedUntil = DateTime.Now.AddMinutes(1); }
        return new PinResult(false, "PIN이 맞지 않아요.");
    }

    void Reply(string? id, bool ok, object? result, string? error)
    {
        if (id == null) return;
        try
        {
            var payload = new JsonObject
            {
                ["id"] = id, ["ok"] = ok, ["error"] = error,
                // JsonNode는 다른 문서에 붙어 있을 수 있어 복사본을 넣음
                ["result"] = result == null ? null : result is JsonNode n ? n.DeepClone() : JsonSerializer.SerializeToNode(result, result is KioskConfig ? KioskConfig.Json : Json),
            };
            core.PostWebMessageAsJson(payload.ToJsonString());
        }
        catch (Exception ex) { Log.Error("응답 전송 실패", ex); }
    }
}
