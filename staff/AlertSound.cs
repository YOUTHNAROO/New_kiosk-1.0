using System.Media;

namespace MapoKiosk.StaffNotifier;

/// <summary>
/// 확인 안 된 호출이 있는 동안 RepeatSoundSeconds 마다 경고음을 울려요.
/// 호출마다 StopSoundAfterSeconds 가 지나면 그 호출 소리는 멈춰요. 호출이 여러 개여도 한 번에 한 번만 울려요.
/// </summary>
sealed class AlertSound : IDisposable
{
    readonly System.Windows.Forms.Timer _timer = new();
    readonly Dictionary<string, (DateTime Until, int Plays)> _active = new();
    int _repeatSeconds;
    int _stopAfterSeconds;

    public AlertSound(StaffSettings s)
    {
        Configure(s);
        _timer.Tick += (_, _) => OnTick();
    }

    public void Configure(StaffSettings s)
    {
        _repeatSeconds = s.RepeatSoundSeconds;
        _stopAfterSeconds = s.StopSoundAfterSeconds;
    }

    public void Start(string id)
    {
        Play();
        if (_repeatSeconds <= 0 || _stopAfterSeconds <= 0)
        {
            Log.Info($"소리 한 번 울림 id={id} (반복 안 함)");
            return;
        }
        _active[id] = (DateTime.Now.AddSeconds(_stopAfterSeconds), 1);
        _timer.Stop();
        _timer.Interval = _repeatSeconds * 1000;
        _timer.Start();
        Log.Info($"소리 시작 id={id} ({_repeatSeconds}초마다, 최대 {_stopAfterSeconds}초)");
    }

    public void Stop(string id, string reason)
    {
        if (!_active.Remove(id, out var st)) return;
        Log.Info($"소리 멈춤 id={id} ({reason}, {st.Plays}번 울림)");
        if (_active.Count == 0) _timer.Stop();
    }

    void OnTick()
    {
        var now = DateTime.Now;
        foreach (var (id, st) in _active.ToArray())
        {
            if (now >= st.Until)
            {
                _active.Remove(id);
                Log.Info($"소리 멈춤 id={id} ({_stopAfterSeconds}초 지남, {st.Plays}번 울림)");
            }
        }
        if (_active.Count == 0) { _timer.Stop(); return; }
        foreach (var id in _active.Keys.ToArray()) _active[id] = (_active[id].Until, _active[id].Plays + 1);
        Play();
    }

    static void Play()
    {
        try { SystemSounds.Exclamation.Play(); }
        catch (Exception ex) { Log.Warn($"소리 재생 실패: {ex.Message}"); }
    }

    public void Dispose()
    {
        _timer.Stop();
        _timer.Dispose();
        _active.Clear();
    }
}
