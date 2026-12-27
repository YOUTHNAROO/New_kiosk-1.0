using System.Text.Json;

namespace MapoKiosk;

// Nested under the virtual media host. Only publish a snapshot once every file is ready.
internal sealed class RoomPhotoCache
{
    readonly string folder;
    readonly string manifestPath;
    readonly string prefix;
    volatile RoomPhotoManifest active = new("0", new());

    public RoomPhotoCache(string mediaFolder, string mediaHost)
    {
        folder = Path.Combine(mediaFolder, "rooms");
        manifestPath = Path.Combine(folder, "index.json");
        prefix = $"https://{mediaHost}/rooms/";
        try
        {
            if (!File.Exists(manifestPath)) return;
            var disk = JsonSerializer.Deserialize<RoomPhotoManifest>(File.ReadAllBytes(manifestPath), JsonSerializerOptions.Web);
            if (disk?.Valid() == true && disk.Photos.Values.All(h => h == "" || Ready(h))) active = disk;
        }
        catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException)
        {
            // Packaged photos stay available. A subsequent heartbeat restores the cache.
        }
    }

    public string Version => active.Version;
    public Dictionary<string,string> Sources() => active.Photos.ToDictionary(
        p => p.Key, p => p.Value == "" ? "" : prefix + p.Value + ".jpg");

    string ImagePath(string hash) => Path.Combine(folder, hash + ".jpg");
    bool Ready(string hash)
    {
        var file = new FileInfo(ImagePath(hash));
        return file.Exists && file.Length <= RoomPhotoManifest.MaxBytes &&
            RoomPhotoManifest.Digest(File.ReadAllBytes(file.FullName)) == hash;
    }

    public async Task UpdateAsync(RoomPhotoManifest next, Func<string,string,Task<byte[]>> fetch)
    {
        if (!next.Valid()) throw new InvalidDataException("공간 사진 목록 형식이 다릅니다.");
        Directory.CreateDirectory(folder);
        var keep = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var (id, hash) in next.Photos)
        {
            if (hash == "") continue;
            var path = ImagePath(hash);
            if (!keep.Add(path) || Ready(hash)) continue;
            var bytes = await fetch(id, hash);
            if (bytes.Length is < 4 or > RoomPhotoManifest.MaxBytes || bytes[0] != 0xff || bytes[1] != 0xd8 ||
                bytes[^2] != 0xff || bytes[^1] != 0xd9 || RoomPhotoManifest.Digest(bytes) != hash)
                throw new InvalidDataException("공간 사진의 크기 또는 내용이 다릅니다.");
            await ReplaceAsync(path, bytes);
        }
        await ReplaceAsync(manifestPath, JsonSerializer.SerializeToUtf8Bytes(next, JsonSerializerOptions.Web));
        active = next;
        try
        {
            foreach (var path in Directory.GetFiles(folder, "*.jpg"))
                if (!keep.Contains(path)) File.Delete(path);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
    }

    static async Task ReplaceAsync(string path, byte[] bytes)
    {
        var temp = path + ".tmp";
        try
        {
            await File.WriteAllBytesAsync(temp,bytes);
            File.Move(temp,path,true);
        }
        finally { if (File.Exists(temp)) File.Delete(temp); }
    }
}
