using System.Collections.Concurrent;
using BIDADYUManagement.Domain.Entities.System;
using BIDADYUManagement.Infrastructure.Data;

namespace BIDADYUManagement.Api.Security;

public enum ScreenState { Requested, Active, Ended }

/// <summary>İzlemeye ek izinler: kullanıcı her birine ayrıca onay verir.</summary>
public enum ScreenGrant { Off, Requested, On, Refused }

public enum ScreenExtra { Control, Audio }

/// <summary>Fare veya klavye olayı; alanların anlamı agent'taki InputEvent'te yazılı.</summary>
public record ScreenInput(string T, double X, double Y, int B, int D, string? C);

/// <summary>Bir bilgisayarın ekranını izleme oturumu. Yalnızca bellekte durur; görüntü hiçbir yere yazılmaz.</summary>
public class ScreenSession
{
    private readonly object _lock = new();
    private TaskCompletionSource _changed = NewSignal();
    private TaskCompletionSource _taken = NewSignal();
    private byte[]? _frame;
    private int _frameNo;

    public Guid Id { get; } = Guid.NewGuid();
    public required Guid ComputerId { get; init; }
    public required Guid UserId { get; init; }
    public required string UserName { get; init; }
    public required string RequestedBy { get; init; }
    public string? IpAddress { get; init; }
    public DateTime RequestedAt { get; } = DateTime.UtcNow;
    public DateTime? StartedAt { get; private set; }
    public ScreenState State { get; private set; } = ScreenState.Requested;
    public string? EndReason { get; private set; }
    public bool Blocked { get; private set; }
    /// <summary>Panelin düğmeleri için: kontrol, ses, agent bağlantısı, ekran sayısı</summary>
    public string Extras => $"{Control},{Audio},{(AgentIsPrivate switch { null => "old", true => "private", _ => "open" })},{Screens}";
    public DateTime ViewerSeenAt { get; set; } = DateTime.UtcNow;
    public DateTime AgentSeenAt { get; set; } = DateTime.UtcNow;

    // Fare/klavye ve ses
    private const int MaxInputs = 500;
    private const int MaxAudioChunks = 10; // 2 saniye
    private TaskCompletionSource _extrasChanged = NewSignal();
    private TaskCompletionSource _audioArrived = NewSignal();
    private readonly List<ScreenInput> _inputs = [];
    private readonly Queue<(int No, byte[] Data)> _audio = new();
    private int _audioNo;
    private int _extrasVersion;

    public ScreenGrant Control { get; private set; }
    public ScreenGrant Audio { get; private set; }
    public int Screens { get; set; } = 1;
    /// <summary>null: agent bu özelliği tanımıyor (1.4.0 öncesi)</summary>
    public bool? AgentIsPrivate { get; private set; }

    private ScreenGrant Get(ScreenExtra extra) => extra == ScreenExtra.Control ? Control : Audio;

    /// <summary>İzin durumunu değiştirir; oturum açık değilse veya geçiş anlamsızsa false.</summary>
    public bool SetGrant(ScreenExtra extra, ScreenGrant grant)
    {
        lock (_lock)
        {
            var current = Get(extra);
            if (State != ScreenState.Active || current == grant) return false;
            // İzni yalnızca bekleyen bir istek açabilir
            if (grant == ScreenGrant.On && current != ScreenGrant.Requested) return false;
            if (grant == ScreenGrant.Requested && current == ScreenGrant.On) return false;
            if (extra == ScreenExtra.Control)
            {
                Control = grant;
                _inputs.Clear();
            }
            else
            {
                Audio = grant;
                _audio.Clear();
            }
            _extrasVersion++;
            ExtrasChanged();
            Changed();
            return true;
        }
    }

    private void ExtrasChanged()
    {
        _extrasChanged.TrySetResult();
        _extrasChanged = NewSignal();
    }

    public bool AddInputs(IReadOnlyCollection<ScreenInput> inputs)
    {
        lock (_lock)
        {
            if (State != ScreenState.Active || Control != ScreenGrant.On || _inputs.Count + inputs.Count > MaxInputs) return false;
            _inputs.AddRange(inputs);
            ExtrasChanged();
            return true;
        }
    }

    /// <summary>Agent'a yeni izin durumunu veya biriken fare/klavye olaylarını verir; oturum bittiyse null.</summary>
    public async Task<(int Version, ScreenGrant Control, ScreenGrant Audio, ScreenInput[] Inputs)?> WaitExtrasAsync(int known, bool isPrivate, CancellationToken cancellationToken)
    {
        var timeout = Task.Delay(TimeSpan.FromSeconds(10), cancellationToken);
        while (true)
        {
            Task changed;
            lock (_lock)
            {
                if (State != ScreenState.Active) return null;
                if (AgentIsPrivate != isPrivate)
                {
                    AgentIsPrivate = isPrivate;
                    Changed();
                }
                if (_extrasVersion != known || _inputs.Count > 0 || timeout.IsCompleted)
                {
                    ScreenInput[] inputs = [.. _inputs];
                    _inputs.Clear();
                    return (_extrasVersion, Control, Audio, inputs);
                }
                changed = _extrasChanged.Task;
            }
            await Task.WhenAny(changed, timeout);
            cancellationToken.ThrowIfCancellationRequested();
        }
    }

    public bool PutAudio(byte[] data)
    {
        lock (_lock)
        {
            if (State != ScreenState.Active || Audio != ScreenGrant.On) return false;
            if (_audio.Count == MaxAudioChunks) _audio.Dequeue();
            _audio.Enqueue((++_audioNo, data));
            _audioArrived.TrySetResult();
            _audioArrived = NewSignal();
            return true;
        }
    }

    public async Task<(int No, byte[] Data)> WaitAudioAsync(int after, CancellationToken cancellationToken)
    {
        var timeout = Task.Delay(TimeSpan.FromSeconds(8), cancellationToken);
        while (true)
        {
            Task arrived;
            lock (_lock)
            {
                byte[][] fresh = [.. _audio.Where(a => a.No > after).Select(a => a.Data)];
                if (fresh.Length > 0 || timeout.IsCompleted || State != ScreenState.Active) return (_audioNo, [.. fresh.SelectMany(d => d)]);
                arrived = _audioArrived.Task;
            }
            await Task.WhenAny(arrived, timeout);
        }
    }

    private static TaskCompletionSource NewSignal() => new(TaskCreationOptions.RunContinuationsAsynchronously);

    private void Changed()
    {
        _changed.TrySetResult();
        _changed = NewSignal();
    }

    public bool Accept()
    {
        lock (_lock)
        {
            if (State != ScreenState.Requested) return false;
            State = ScreenState.Active;
            StartedAt = AgentSeenAt = DateTime.UtcNow;
            Changed();
            return true;
        }
    }

    public bool End(string reason)
    {
        lock (_lock)
        {
            if (State == ScreenState.Ended) return false;
            State = ScreenState.Ended;
            EndReason = reason;
            _frame = null;
            _taken.TrySetResult();
            _inputs.Clear();
            _audio.Clear();
            _audioArrived.TrySetResult();
            ExtrasChanged();
            Changed();
            return true;
        }
    }

    /// <summary>Yeni kareyi yerleştirir ve izleyen alana kadar bekler; böylece yavaş bağlantıda kare birikmez.</summary>
    public async Task<bool> PutFrameAsync(byte[]? frame, bool blocked, CancellationToken cancellationToken)
    {
        Task taken;
        lock (_lock)
        {
            if (State != ScreenState.Active) return false;
            AgentSeenAt = DateTime.UtcNow;
            if (frame == null && blocked == Blocked) return true;
            Blocked = blocked;
            if (frame != null)
            {
                _frame = frame;
                _frameNo++;
                _taken = NewSignal();
            }
            taken = frame != null ? _taken.Task : Task.CompletedTask;
            Changed();
        }
        await Task.WhenAny(taken, Task.Delay(TimeSpan.FromSeconds(3), cancellationToken));
        return State == ScreenState.Active;
    }

    /// <summary>İzleyenin gördüğünden yeni bir kare veya durum değişikliği olana kadar bekler.</summary>
    public async Task<(ScreenState State, byte[]? Frame, int FrameNo, bool Blocked)> WaitAsync(int after, ScreenState known, bool knownBlocked, string knownExtras, CancellationToken cancellationToken)
    {
        var timeout = Task.Delay(TimeSpan.FromSeconds(8), cancellationToken);
        while (true)
        {
            Task changed;
            lock (_lock)
            {
                ViewerSeenAt = DateTime.UtcNow;
                var fresh = _frame != null && _frameNo != after;
                if (fresh) _taken.TrySetResult();
                if (fresh || State != known || Blocked != knownBlocked || Extras != knownExtras || timeout.IsCompleted)
                    return (State, fresh ? _frame : null, _frameNo, Blocked);
                changed = _changed.Task;
            }
            await Task.WhenAny(changed, timeout);
        }
    }
}

/// <summary>Açık izleme oturumlarını tutar, yanıtsız kalanları kapatır ve her birini denetim kaydına yazar.</summary>
public class ScreenSessions(IServiceScopeFactory scopes, ILogger<ScreenSessions> logger) : BackgroundService
{
    private static readonly TimeSpan AnswerTime = TimeSpan.FromSeconds(60);
    private static readonly TimeSpan Silence = TimeSpan.FromSeconds(20);

    private readonly ConcurrentDictionary<Guid, ScreenSession> _byComputer = new();
    private readonly ConcurrentDictionary<Guid, ScreenSession> _byId = new();
    private readonly ConcurrentDictionary<Guid, DateTime> _listening = new();
    private readonly ConcurrentDictionary<Guid, TaskCompletionSource> _waiters = new();

    /// <summary>Agent son yarım dakikada istek bekliyor muydu? Eski sürümler hiç beklemez.</summary>
    public bool IsListening(Guid computerId) =>
        _listening.TryGetValue(computerId, out var at) && DateTime.UtcNow - at < TimeSpan.FromSeconds(35);

    public bool TryStart(ScreenSession session)
    {
        var added = _byComputer.TryAdd(session.ComputerId, session);
        if (!added) return false;
        _byId[session.Id] = session;
        if (_waiters.TryRemove(session.ComputerId, out var waiter)) waiter.TrySetResult();
        return true;
    }

    public ScreenSession? Find(Guid id) => _byId.GetValueOrDefault(id);

    public async Task<ScreenSession?> WaitForRequestAsync(Guid computerId, CancellationToken cancellationToken)
    {
        _listening[computerId] = DateTime.UtcNow;
        var waiter = _waiters.GetOrAdd(computerId, _ => new(TaskCreationOptions.RunContinuationsAsynchronously));
        if (Pending(computerId) is { } ready) return ready;
        await Task.WhenAny(waiter.Task, Task.Delay(TimeSpan.FromSeconds(25), cancellationToken));
        return Pending(computerId);
    }

    private ScreenSession? Pending(Guid computerId) =>
        _byComputer.GetValueOrDefault(computerId) is { State: ScreenState.Requested } session ? session : null;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(2));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            foreach (var session in _byComputer.Values)
            {
                var now = DateTime.UtcNow;
                if (now - session.ViewerSeenAt > Silence) session.End("Panel bağlantısı koptu.");
                else if (session.State == ScreenState.Requested && now - session.RequestedAt > AnswerTime) session.End("Kullanıcı yanıt vermedi.");
                else if (session.State == ScreenState.Active && now - session.AgentSeenAt > Silence) session.End("Bilgisayarla bağlantı koptu.");

                if (session.State != ScreenState.Ended) continue;
                try
                {
                    await AuditAsync(session);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    logger.LogError(ex, "Ekran izleme kaydı yazılamadı, yeniden denenecek.");
                    continue;
                }
                _byComputer.TryRemove(new(session.ComputerId, session));
                // İzleyen kapanış nedenini okuyabilsin diye biraz daha tutulur
                _ = Task.Delay(TimeSpan.FromSeconds(30), CancellationToken.None).ContinueWith(_ => _byId.TryRemove(session.Id, out var _), TaskScheduler.Default);
            }
        }
    }

    private async Task AuditAsync(ScreenSession session)
    {
        using var scope = scopes.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        context.AuditLogs.Add(new AuditLog
        {
            UserId = session.UserId,
            UserName = session.UserName,
            Action = session.StartedAt == null ? "SCREEN_VIEW_NOT_STARTED" : "SCREEN_VIEW_ENDED",
            EntityType = "Computer",
            EntityId = session.ComputerId.ToString(),
            NewValues = session.StartedAt is { } start ? $"{(int)(DateTime.UtcNow - start).TotalSeconds} sn. {session.EndReason}" : session.EndReason,
            IpAddress = session.IpAddress
        });
        await context.SaveChangesAsync();
    }
}
