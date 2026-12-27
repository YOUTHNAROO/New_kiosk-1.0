namespace MapoKiosk.Server;

/// <summary>data 폴더의 JSON 저장소 모음. 처음 실행이면 기본 광고 3개를 넣음.</summary>
public sealed class Stores
{
    public JsonStore<KiosksData> Kiosks { get; }
    public RoomGuide Guide { get; }
    public RoomPhotos RoomPhotos { get; }
    public JsonStore<AdsData> Ads { get; }
    public JsonStore<RefundsData> Refunds { get; }
    public JsonStore<StaffCallsData> StaffCalls { get; }
    public JsonStore<ReleasesData> Releases { get; }
    public JsonStore<GuestbookData> Guestbook { get; }
    public JsonStore<IntegrationsData> Integrations { get; }
    public JsonStore<EngineerFilesData> EngineerFiles { get; }
    public JsonStore<KioskLogsData> KioskLogs { get; }
    public JsonStore<PaymentsData> Payments { get; }

    public Stores(AppPaths paths, ILogger<Stores> log)
    {
        string F(string name) => Path.Combine(paths.Data, name);

        var adsPath = F("ads.json");
        var firstRun = !File.Exists(adsPath);

        Kiosks = new(F("kiosks.json"), log);
        Ads = new(adsPath, log);
        RoomPhotos = new(paths, log);
        Guide = new(paths, log);
        Refunds = new(F("refunds.json"), log);
        StaffCalls = new(F("staffcalls.json"), log);
        Releases = new(F("releases.json"), log);
        Guestbook = new(F("guestbook.json"), log);
        Integrations = new(F("integrations.json"), log);
        EngineerFiles = new(F("engineer-files.json"), log);
        KioskLogs = new(F("kiosk-logs.json"), log);
        Payments = new(F("payments.json"), log);

        if (firstRun) SeedAds(paths, log);
    }

    void SeedAds(AppPaths paths, ILogger log)
    {
        (string Name, string Alt, string? Action)[] seeds =
        [
            ("ad-enroll.jpg", "온라인·오프라인 접수 운영 — 재접수 매월 20–25일, 신규접수 매월 26일–익월 7일", "retake"),
            ("ad-iaa.jpg", "국제청소년성취포상제 안내 (한국청소년활동진흥원)", null),
            ("ad-seobuk.jpg", "서북권 청소년종합지원센터 안내", null),
        ];
        var now = Clock.Now();
        var added = 0;
        Ads.Mutate(d =>
        {
            foreach (var seed in seeds)
            {
                var src = Path.Combine(paths.Seed, seed.Name);
                if (!File.Exists(src))
                {
                    log.LogWarning("기본 광고 파일이 없어서 건너뛰어요: {Path}", src);
                    continue;
                }
                var id = $"ad-{d.NextId++}";
                var fileName = id + Path.GetExtension(seed.Name).ToLowerInvariant();
                var dest = Path.Combine(paths.Media, fileName);
                File.Copy(src, dest, overwrite: true);
                var size = ImageInfo.TryRead(dest);
                d.Items.Add(new Ad
                {
                    Id = id,
                    Type = "image",
                    Url = "/media/" + fileName,
                    FileName = seed.Name,
                    Width = size?.Width ?? 0,
                    Height = size?.Height ?? 0,
                    Alt = seed.Alt,
                    Action = seed.Action,
                    Duration = 8,
                    Enabled = true,
                    Targets = [],
                    Order = d.Items.Count + 1,
                    CreatedAt = now,
                });
                added++;
            }
        });
        log.LogInformation("처음 실행이라 기본 광고 {Count}개를 넣었어요.", added);
    }
}
