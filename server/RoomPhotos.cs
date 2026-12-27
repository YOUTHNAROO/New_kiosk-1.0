namespace MapoKiosk.Server;

// The browser sends just the thumbnail. The original file never leaves the operator's computer.
public sealed class RoomPhotos
{
    sealed record Photo(string Hash, byte[] Bytes);
    sealed record State(string Version, Dictionary<string,Photo> Items)
    {
        public RoomPhotoManifest Manifest() => new(Version, Items.ToDictionary(p => p.Key, p => p.Value.Hash));
    }

    readonly string path;
    readonly object gate = new();
    volatile State current = new("0", new());
    readonly bool unavailable;
    static IResult Unavailable() => Http.Error(503, "공간 사진 저장 파일을 읽지 못했습니다. 서버의 room-photos.json을 확인하세요.");

    public RoomPhotos(AppPaths paths, ILogger log)
    {
        path = Path.Combine(paths.Data, "room-photos.json");
        if (!File.Exists(path)) return;
        try
        {
            var disk = JsonSerializer.Deserialize<State>(File.ReadAllBytes(path), Json.Disk);
            if (disk?.Items == null || disk.Items.Values.Any(p => p?.Bytes == null ||
                (p.Hash == "" ? p.Bytes.Length != 0 : !IsThumbnail(p.Bytes) || RoomPhotoManifest.Digest(p.Bytes) != p.Hash))
                || !disk.Manifest().Valid()) throw new InvalidDataException();
            current = disk;
        }
        catch (Exception ex) when (ex is JsonException or IOException or InvalidDataException or UnauthorizedAccessException)
        {
            // Preserve the file and the kiosks' last snapshot. Other services stay available.
            unavailable = true;
            log.LogError("공간 사진 파일 읽기 실패 ({Type})", ex.GetType().Name);
        }
    }

    public string? Version => unavailable ? null : current.Version;

    static bool IsThumbnail(byte[] bytes)
    {
        if (bytes.Length is < 32 or > RoomPhotoManifest.MaxBytes || bytes[0] != 0xff ||
            bytes[1] != 0xd8 || bytes[2] != 0xff || bytes[^2] != 0xff || bytes[^1] != 0xd9) return false;
        using var s = new MemoryStream(bytes) { Position = 2 };
        try { return ImageInfo.Jpeg(s) is (> 0 and <= 1152, > 0 and <= 1152); }
        catch (IOException) { return false; }
    }

    async Task<IResult> Save(string id, HttpContext ctx)
    {
        if (unavailable) return Unavailable();
        if (!RoomPhotoManifest.Known(id)) return Http.Error(400,"도면에서 등록할 수 있는 공간을 선택하세요.");
        if (ctx.Request.ContentLength is null or > 180000) return Http.Error(413,"사진 크기를 확인해 주세요.");
        var body = await Http.ReadObject(ctx.Request);
        var action = J.Str(body?["action"]);
        Photo? next;
        if (action == "upload")
        {
            byte[] bytes;
            try { bytes = Convert.FromBase64String(J.Str(body?["image"]) ?? ""); }
            catch (FormatException) { return Http.Error(400,"사진을 읽지 못했습니다."); }
            if (!IsThumbnail(bytes)) return Http.Error(400,"긴 변 1,152픽셀, 96KB 이하의 JPEG 사진이 필요합니다.");
            next = new(RoomPhotoManifest.Digest(bytes),bytes);
        }
        else if (action == "hide") next = new("",[]);
        else if (action == "reset") next = null;
        else return Http.Error(400,"사진 등록, 숨김 또는 복원을 선택하세요.");

        lock (gate)
        {
            if (J.Str(body?["version"]) != current.Version)
                return Http.Error(409,"다른 관리자가 사진을 변경했습니다. 새로고침 후 다시 확인하세요.");
            var items = new Dictionary<string,Photo>(current.Items);
            if (next == null) items.Remove(id);
            else items[id] = next;
            var updated = new State(Guid.NewGuid().ToString("N"), items);
            AtomicFile.Write(path,JsonSerializer.SerializeToUtf8Bytes(updated,Json.Disk));
            current = updated;
            return Results.Json(updated.Manifest());
        }
    }

    public static void Register(RouteGroupBuilder group, bool admin)
    {
        group.MapGet("/room-photos", (Stores stores) => stores.RoomPhotos.unavailable
            ? Unavailable() : Results.Json(stores.RoomPhotos.current.Manifest()));
        group.MapGet("/room-photos/{id}/{hash}", (string id, string hash, Stores stores, HttpContext ctx) =>
        {
            ctx.Response.Headers.CacheControl = "private, no-store";
            if (stores.RoomPhotos.unavailable) return Unavailable();
            if (!stores.RoomPhotos.current.Items.TryGetValue(id,out var photo) || hash != photo.Hash || photo.Bytes.Length == 0)
                return Http.Error(404,"사진이 변경되었거나 없습니다.");
            return Results.Bytes(photo.Bytes, "image/jpeg");
        });
        if (admin) group.MapPut("/room-photos/{id}", (string id, HttpContext ctx, Stores stores) => stores.RoomPhotos.Save(id,ctx));
    }
}
