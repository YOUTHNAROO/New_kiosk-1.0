using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace MapoKiosk;

public sealed record Staged(string Id, string Kind, string Version, long Generation, string Folder);

public sealed partial class ServerClient
{
    readonly SemaphoreSlim updateGate = new(1,1);
    readonly Dictionary<(string,long), DateTime> retryAfter = [];
    volatile Staged? pending;
    volatile object? report;
    public event Action<Staged>? Ready;
    static string UpdateDir => Path.Combine(KioskSettings.DataDir, "update");
    static string FailedApp => Path.Combine(UpdateDir, "failed.txt");
    public static bool Trusted(string url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var uri) && string.IsNullOrEmpty(uri.UserInfo)
        && (uri.Scheme == "https" || uri.Scheme == "http" && uri.IsLoopback);

    public Task<string> InstallReleaseAsync(JsonObject release) => ApplyUpdateAsync(release,true);

    async Task<string> ApplyUpdateAsync(JsonObject item, bool force = false)
    {
        var id = (string?)item["id"] ?? "";
        var kind = (string?)item["kind"] ?? "";
        var version = (string?)item["version"] ?? "";
        var generation = (long?)item["generation"] ?? 0;
        if (!await updateGate.WaitAsync(0)) {
            if (force) throw new KioskException("다른 업데이트가 진행 중입니다.");
            return "";
        }
        string? temp=null, dest=null;
        try
        {
            if (pending != null) {
                if (force) throw new KioskException("적용을 기다리는 버전이 있어요.");
                return "";
            }
            if (!force)
            {
                if (Screen != "home") return "";
                if (retryAfter.TryGetValue((id,generation),out var next) && DateTime.UtcNow<next) return "";
                if (kind=="app" && File.Exists(FailedApp) && File.ReadAllText(FailedApp)==$"{id}/{generation}") {
                    Report(id,generation,"failed","앱 설치 실패 · 이전 버전 복구 상태 확인 필요");
                    return "";
                }
            }
            var hash=(string?)item["sha256"] ?? "";
            if (!Regex.IsMatch(id,@"\Ar-[0-9]+\z") || !ReleasePackage.ValidVersion(version) ||
                kind is not ("web" or "app") || !Regex.IsMatch(hash,@"\A[0-9a-fA-F]{64}\z"))
                throw new InvalidDataException("배포 정보를 확인하세요.");
            Report(id,generation,"receiving","파일 확인 중");
            Directory.CreateDirectory(UpdateDir);
            temp=Path.Combine(UpdateDir,Guid.NewGuid().ToString("N")+".zip");
            using var cts=new CancellationTokenSource(TimeSpan.FromMinutes(12));
            await DownloadToFileAsync($"/api/kiosk/releases/{id}/download",temp,hash,cts.Token,ReleasePackage.MaxBytes);
            if(ReleasePackage.Validate(temp,kind) is string error) throw new InvalidDataException(error);
            dest=Path.Combine(kind=="web" ? WebDir : UpdateDir,Guid.NewGuid().ToString("N"));
            ZipFile.ExtractToDirectory(temp,dest);
            if(kind=="app")
            {
                var exe=Path.Combine(dest,"MapoKiosk.exe");
                if(FileVersionInfo.GetVersionInfo(exe).ProductVersion?.Split('+')[0]!=version)
                    throw new InvalidDataException("앱 파일의 제품 버전과 배포 버전이 다릅니다.");
            }
            var staged=new Staged(id,kind,version,generation,dest);
            pending=staged;
            Report(id,generation,"staged","처음 화면 대기");
            Ready?.Invoke(staged);
            dest=null;
            return "처음 화면으로 돌아가면 적용합니다.";
        }
        catch(Exception ex)
        {
            var msg=ex is InvalidDataException or KioskException ? ex.Message : "내려받기 실패 · 2분 후 다시 확인";
            retryAfter[(id,generation)]=DateTime.UtcNow.AddMinutes(2);
            Report(id,generation,"failed",msg);
            Log.Error("업데이트 준비 실패",ex);
            if(force)throw new KioskException(msg);
            return "";
        }
        finally
        {
            updateGate.Release();
            try {
                if(temp!=null){File.Delete(temp);File.Delete(temp+".part");}
                if(dest!=null && Directory.Exists(dest))Directory.Delete(dest,true);
            }catch(Exception e){Log.Warn(e.Message);}
        }
    }

    void Report(string id,long generation,string state,string message) =>
        report=new {id,generation,state,message};

    public void Finish(Staged staged,bool success)
    {
        if(success && staged.Kind=="web")
        {
            Directory.CreateDirectory(WebDir);
            var tmp=Path.Combine(WebDir,"current.tmp");
            File.WriteAllText(tmp,new JsonObject{["version"]=staged.Version,["folder"]=Path.GetFileName(staged.Folder)}.ToJsonString());
            File.Move(tmp,Path.Combine(WebDir,"current.json"),true);
        }
        if(!success) {
            retryAfter[(staged.Id,staged.Generation)]=DateTime.MaxValue;
            Report(staged.Id,staged.Generation,"failed","실행 확인 실패 · 이전 버전 유지");
        } else report=null;
        pending=null;
        Kick();
    }

    // 앱은 동일 디렉터리의 기존 실행 파일 사본이 교체한다. 설정과 웹 버전은 건드리지 않는다.
    static string Install(string name) => Path.Combine(AppContext.BaseDirectory,name);
    static string Health(int pid) => Path.Combine(UpdateDir,$"started-{pid}");
    static bool awaitingHealth = Environment.GetCommandLineArgs().Contains("--updated");
    public static void MarkStarted()
    {
        if (!awaitingHealth) return;
        try {
            File.WriteAllText(Health(Environment.ProcessId),"ready");
            awaitingHealth = false;
        } catch(IOException e) { Log.Warn(e.Message); }
    }

    public static void StartUpdater(Staged stage)
    {
        var helper=Install("MapoKiosk.updater.exe");
        var next=Install("MapoKiosk.next.exe");
        File.Copy(Path.Combine(stage.Folder,"MapoKiosk.exe"),next,true);
        File.Copy(Environment.ProcessPath!,helper,true);
        File.WriteAllText(FailedApp,$"{stage.Id}/{stage.Generation}");
        var psi=new ProcessStartInfo(helper){UseShellExecute=false};
        psi.ArgumentList.Add("--apply-release");
        psi.ArgumentList.Add(Environment.ProcessId.ToString());
        if(Process.Start(psi)==null)throw new IOException("업데이트 도우미를 시작하지 못했습니다.");
    }

    internal static void ReplaceApp(int pid)
    {
        if(!string.Equals(Environment.ProcessPath,Install("MapoKiosk.updater.exe"),StringComparison.OrdinalIgnoreCase))return;
        var current=Install("MapoKiosk.exe");
        var previous=Install("MapoKiosk.previous.exe");
        var changed=false;
        try
        {
            try { using var old=Process.GetProcessById(pid); if(!old.WaitForExit(30000))return; }
            catch(ArgumentException) { /* 종료됨 */ }
            File.Replace(Install("MapoKiosk.next.exe"),current,previous);
            changed=true;
            using var child=Process.Start(new ProcessStartInfo(current,"--updated"){UseShellExecute=false})!;
            var marker=Health(child.Id);
            for(int sec=0;sec<90 && !child.WaitForExit(1000);sec++)
            {
                if(!File.Exists(marker))continue;
                try { File.Delete(marker); File.Delete(FailedApp); } catch(Exception e){ Log.Warn(e.Message); }
                return;
            }
            if(!child.HasExited){child.Kill(true);child.WaitForExit();}
        }
        catch(Exception ex){Log.Error("앱 교체 실패",ex);}
        try
        {
            if(changed)File.Replace(previous,current,null);
            Process.Start(new ProcessStartInfo(current){UseShellExecute=false});
        }
        catch(Exception ex){Log.Error("앱 복구 실패",ex);}
    }
}
