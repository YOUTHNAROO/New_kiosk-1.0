using System.Text.Json.Serialization;

namespace MapoKiosk.Server;

// ---- 키오스크 (data\kiosks.json) -------------------------------------------

public sealed class KiosksData
{
    public JsonObject? ExitPlan { get; set; }
    public int NextCommandId { get; set; } = 1;
    public List<KioskRecord> Items { get; set; } = [];
}

public sealed class KioskRecord
{
    public JsonObject? UpdateStatus { get; set; }
    public string KioskId { get; set; } = "";
    public string Name { get; set; } = "";
    public string Location { get; set; } = "";
    public string AppVersion { get; set; } = "";
    public string WebVersion { get; set; } = "";
    public string Screen { get; set; } = "";
    public long UptimeSec { get; set; }
    public DateTimeOffset? LastSeen { get; set; }
    public DateTimeOffset FirstSeen { get; set; }
    public JsonObject? Devices { get; set; }
    /// <summary>서버 사본 KioskSettings. 비밀값은 언제나 빈 문자열로 저장.</summary>
    public JsonObject? Settings { get; set; }
    /// <summary>키오스크가 마지막 heartbeat에서 알려 준 settings.revision</summary>
    public long ReportedRevision { get; set; }
    /// <summary>관리 웹이 새로 정한 비밀값 (예: "screen.adminPin"). 키오스크가 받아 적용하면 지움.</summary>
    public Dictionary<string, string> PendingSecrets { get; set; } = [];
    public List<KioskCommand> Commands { get; set; } = [];
}

public sealed class KioskCommand
{
    public string Id { get; set; } = "";
    public string Type { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>GET /api/kiosks 항목 = SSE kioskStatus</summary>
public sealed record KioskSummary(
    string KioskId, string Name, string Location, string AppVersion, string WebVersion, string Screen,
    long UptimeSec, DateTimeOffset? LastSeen, bool Online, JsonObject? Devices, JsonObject? Settings,
    bool SettingsPending, JsonObject? UpdateStatus);

public sealed record CommandOut(string Id, string Type);

public sealed record HeartbeatResponse(
    DateTimeOffset ServerTime, JsonObject? Settings, List<CommandOut> Commands, string AdsVersion, List<UpdateInfo> Updates, string? RoomPhotoVersion);

// ---- 광고 (data\ads.json) --------------------------------------------------

public sealed class AdsData
{
    public int NextId { get; set; } = 1;
    public List<Ad> Items { get; set; } = [];
}

public sealed class Ad
{
    public string Id { get; set; } = "";
    public string Type { get; set; } = "image";
    public string Url { get; set; } = "";
    public string FileName { get; set; } = "";
    public int Width { get; set; }
    public int Height { get; set; }
    public string Alt { get; set; } = "";
    public string? Action { get; set; }
    public int Duration { get; set; } = 8;
    public DateTimeOffset? StartAt { get; set; }
    public DateTimeOffset? EndAt { get; set; }
    public bool Enabled { get; set; } = true;
    public List<string> Targets { get; set; } = [];
    public int Order { get; set; }
    public DateTimeOffset CreatedAt { get; set; }

    public Ad Copy()
    {
        var c = (Ad)MemberwiseClone();
        c.Targets = [.. Targets];
        return c;
    }
}

public sealed record KioskAd(string Id, string Type, string Url, string Alt, string? Action, int Duration);

public sealed record AdsResponse(string Version, List<KioskAd> Ads);

// ---- 환불 신청 (data\refunds.json) -----------------------------------------

public sealed class RefundsData
{
    public int NextId { get; set; } = 1;
    public List<Refund> Items { get; set; } = [];
}

public sealed class Refund
{
    public string Id { get; set; } = "";
    public string KioskId { get; set; } = "";
    public string? KioskName { get; set; }
    public string LocalId { get; set; } = "";
    public string? ReceiptNo { get; set; }
    public JsonNode? Member { get; set; }
    public JsonNode? Program { get; set; }
    public long Amount { get; set; }
    public long Fee { get; set; }
    public string? Rule { get; set; }
    public string? Reason { get; set; }
    public string? PaidBy { get; set; }
    public DateTimeOffset? CreatedAt { get; set; }
    public DateTimeOffset ReceivedAt { get; set; }
    public string Status { get; set; } = "received";
    public string Memo { get; set; } = "";
    public DateTimeOffset UpdatedAt { get; set; }

    /// <summary>키오스크가 보낸 그 밖의 항목은 그대로 보관</summary>
    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Extra { get; set; }

    public Refund Copy() => (Refund)MemberwiseClone();
}

public sealed record KioskRefundStatus(string Id, string LocalId, string? ReceiptNo, string Status, string Memo, DateTimeOffset UpdatedAt);

// ---- 직원 호출 (data\staffcalls.json) --------------------------------------

public sealed class StaffCallsData
{
    public int NextId { get; set; } = 1;
    public List<StaffCall> Items { get; set; } = [];
}

public sealed class StaffCall
{
    public string Id { get; set; } = "";
    public string KioskId { get; set; } = "";
    public string KioskName { get; set; } = "";
    public string Location { get; set; } = "";
    public string? Screen { get; set; }
    public string? Service { get; set; }
    public string Message { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public string? AckBy { get; set; }
    public DateTimeOffset? AckAt { get; set; }

    public StaffCall Copy() => (StaffCall)MemberwiseClone();
}

public sealed record StaffCallAck(string Id, string? AckBy, DateTimeOffset? AckAt);

// ---- 릴리스 (data\releases.json + data\releases\*.zip) ----------------------

public sealed class ReleasesData
{
    public int NextId { get; set; } = 1;
    public List<Release> Items { get; set; } = [];
}

public sealed record Rollout(long Seq, DateTimeOffset At, List<string>? Targets);
public sealed class Release
{
    public List<Rollout> Rollouts { get; set; } = [];
    public bool Paused { get; set; }
    public string Id { get; set; } = "";
    /// <summary>web | app</summary>
    public string Kind { get; set; } = "";
    public string Version { get; set; } = "";
    public string Notes { get; set; } = "";
    public string FileName { get; set; } = "";
    public long Size { get; set; }
    public string Sha256 { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public bool Deployed { get; set; }
    public DateTimeOffset? DeployedAt { get; set; }
    /// <summary>null = 모든 키오스크</summary>
    public List<string>? Targets { get; set; }

    public string Url => $"/api/kiosk/releases/{Id}/download";

    public Release Copy()
    {
        var c = (Release)MemberwiseClone();
        c.Rollouts = [.. Rollouts];
        c.Targets = Targets is null ? null : [.. Targets];
        return c;
    }
}

public sealed record UpdateInfo(string Id, string Kind, string Version, string Url, string Sha256, long Generation);

// ---- 콤마 방명록 (data\guestbook.json) ----------------------------------------

public sealed class GuestbookData
{
    public int NextId { get; set; } = 1;
    public List<GuestbookEntry> Items { get; set; } = [];
}

public sealed class GuestbookEntry
{
    public string Id { get; set; } = "";
    public string KioskId { get; set; } = "";
    public string? KioskName { get; set; }
    public string LocalId { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset ReceivedAt { get; set; }
    public string Name { get; set; } = "";
    public string? Gender { get; set; }
    public int? Age { get; set; }
    public string? Birth { get; set; }
    public string? Phone { get; set; }
    /// <summary>하고 싶은 것 (보통 문자열 배열). 키오스크가 보낸 모양 그대로.</summary>
    public JsonNode? Want { get; set; }
    public JsonNode? Wish { get; set; }
    public JsonNode? Day { get; set; }
    public JsonNode? Rental { get; set; }
    /// <summary>설문 답 { 문항 id: 답 } — 키오스크가 보낸 그대로</summary>
    public JsonNode? Answers { get; set; }
    /// <summary>만 guardian.underAge세 미만 신규 가입자의 보호자 연락처</summary>
    public string? GuardianPhone { get; set; }
    public bool Consent { get; set; }
    public string? MemberId { get; set; }
    public string? Via { get; set; }
    public string? CardType { get; set; }
    /// <summary>구글 스프레드시트로 보낸 시각. null이면 아직 안 보냄.</summary>
    public DateTimeOffset? SyncedAt { get; set; }

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Extra { get; set; }

    public GuestbookEntry Copy() => (GuestbookEntry)MemberwiseClone();
}

// ---- 연동 설정 (data\integrations.json, 서버에만 보관) ------------------------

public sealed class IntegrationsData
{
    public GoogleSheetsConfig GoogleSheets { get; set; } = new();
}

public sealed class GoogleSheetsConfig
{
    public bool Enabled { get; set; }
    public string WebAppUrl { get; set; } = "";
    /// <summary>Apps Script의 TOKEN과 같은 값. 관리 웹에는 절대 돌려주지 않음.</summary>
    public string Token { get; set; } = "";
    public DateTimeOffset? LastSyncAt { get; set; }
    public string? LastError { get; set; }
    public DateTimeOffset? LastErrorAt { get; set; }
}

/// <summary>GET /api/integrations/google-sheets 응답</summary>
public sealed record GoogleSheetsStatus(
    bool Enabled, string WebAppUrl, bool HasToken, DateTimeOffset? LastSyncAt, string? LastError, int Pending,
    DateTimeOffset? LastErrorAt, DateTimeOffset? NextRetryAt);

// ---- 엔지니어 파일 (data\engineer-files.json + data\engineer-files\*) -----------

public sealed class EngineerFilesData
{
    public int NextId { get; set; } = 1;
    public List<EngineerFile> Items { get; set; } = [];
}

public sealed class EngineerFile
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    /// <summary>올릴 때의 원래 파일 이름(경로·제어 문자 뺌). 디스크에는 id로 저장.</summary>
    public string FileName { get; set; } = "";
    /// <summary>driver · installer · firmware · config · doc · etc</summary>
    public string Category { get; set; } = "etc";
    public string Notes { get; set; } = "";
    public long Size { get; set; }
    public string Sha256 { get; set; } = "";
    public DateTimeOffset UploadedAt { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
    /// <summary>빈 목록 = 모든 키오스크</summary>
    public List<string> Targets { get; set; } = [];

    public string Url => $"/api/kiosk/engineer-files/{Id}/download";

    public EngineerFile Copy()
    {
        var c = (EngineerFile)MemberwiseClone();
        c.Targets = [.. Targets];
        return c;
    }
}

/// <summary>GET /api/kiosk/engineer-files 항목 (CONTRACT.md 3장)</summary>
public sealed record KioskEngineerFile(string Id, string Name, string FileName, string Category, string Notes, long Size, string Sha256, DateTimeOffset UploadedAt, string Url);

/// <summary>GET /api/kiosk/releases 항목 (CONTRACT.md 3장)</summary>
public sealed record KioskReleaseItem(string Id, string Kind, string Version, string Notes, DateTimeOffset CreatedAt, long Size, string Sha256, string Url, bool Deployed);

// ---- 관리 웹 비밀번호 (data\auth.json) ---------------------------------------

public sealed class AuthData
{
    public string Algorithm { get; set; } = "PBKDF2-SHA256";
    public int Iterations { get; set; }
    public string Salt { get; set; } = "";
    public string Hash { get; set; } = "";
    /// <summary>비밀번호를 바꿀 때마다 새로 정함 → 다른 곳의 로그인은 풀림</summary>
    public string Stamp { get; set; } = "";
    public DateTimeOffset ChangedAt { get; set; }
}
