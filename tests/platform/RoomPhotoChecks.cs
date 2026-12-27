using MapoKiosk;
internal static class RoomPhotoChecks
{
    static void Check(bool b)
    {
        if (!b) throw new Exception("room photo check failed");
    }
    public static async Task Run()
    {
        var folder = Directory.CreateTempSubdirectory("room-photos");
        try
        {
            RoomPhotoCache Open() => new(folder.FullName,"media.kiosk");
            var cache = Open();
            string version = Guid.NewGuid().ToString("N");
            var root = new DirectoryInfo(AppContext.BaseDirectory);
            while (root != null && !File.Exists(Path.Combine(root.FullName, "kiosk.html"))) root = root.Parent;
            byte[] picture = File.ReadAllBytes(Path.Combine(root!.FullName,"assets","room-comma.jpg"));
            var hash = RoomPhotoManifest.Digest(picture);
            const string key = "v2-1F-9";
            const string second = "v2-1F-11";
            var data = new RoomPhotoManifest(version,new() { [key]=hash, [second]="" });
            Check(!new RoomPhotoManifest(version,new() { ["v2-B1-5"]=hash }).Valid());
            Check(!new RoomPhotoManifest(version,new() { [key]="../x" }).Valid());
            int downloads = 0;
            Task<byte[]> Fetch(string id, string digest)
            {
                Check(id==key && digest==hash);
                ++downloads;
                return Task.FromResult(picture);
            }
            await cache.UpdateAsync(data, Fetch);
            cache = Open();
            Check(cache.Version == version && cache.Sources()[key] == $"https://media.kiosk/rooms/{hash}.jpg" && cache.Sources()[second]=="");
            await cache.UpdateAsync(data, Fetch);
            Check(downloads==1);
            var invalid = new RoomPhotoManifest(Guid.NewGuid().ToString("N"),new() { [key]=new string('F',64) });
            try { await cache.UpdateAsync(invalid, (_,_)=>Task.FromResult(picture)); Check(false); }
            catch (InvalidDataException) {}
            Check(Open().Version == version);
            await cache.UpdateAsync(new(Guid.NewGuid().ToString("N"),new()), Fetch);
            Check(Open().Sources().Count==0 && Directory.GetFiles(folder.FullName,"*.jpg",SearchOption.AllDirectories).Length==0);
        }
        finally { folder.Delete(true); }
        Console.WriteLine("Room photo cache, integrity, restart, incremental refresh and removal OK");
    }
}
