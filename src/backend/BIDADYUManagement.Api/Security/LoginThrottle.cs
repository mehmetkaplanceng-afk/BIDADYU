using Microsoft.Extensions.Caching.Memory;

namespace BIDADYUManagement.Api.Security;

/// <summary>
/// Hesap başına hatalı giriş sayacı. Var olmayan kullanıcı adları da sayılır;
/// böylece kilitlenme mesajı hangi hesapların bulunduğunu ele vermez.
/// </summary>
public class LoginThrottle
{
    public const int LockMinutes = 15;
    private const int MaxFailures = 5;

    private readonly IMemoryCache _cache;

    public LoginThrottle(IMemoryCache cache) => _cache = cache;

    private sealed class Counter
    {
        public int Failures;
    }

    private static string Key(string account) => "login:" + account;

    public bool IsLocked(string account) =>
        _cache.TryGetValue(Key(account), out Counter? counter) && Volatile.Read(ref counter!.Failures) >= MaxFailures;

    /// <summary>Hatalı denemeyi sayar; bu deneme hesabı kilitlediyse true döner.</summary>
    public bool RegisterFailure(string account)
    {
        var counter = _cache.GetOrCreate(Key(account), entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(LockMinutes);
            return new Counter();
        })!;
        return Interlocked.Increment(ref counter.Failures) == MaxFailures;
    }

    public void Reset(string account) => _cache.Remove(Key(account));
}
