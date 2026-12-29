using System.Runtime.InteropServices;
using System.Threading.Channels;

namespace BIDADYUAgent;

/// <summary>
/// Bilgisayarın hoparlöre verdiği sesi okur (WASAPI loopback): 24 kHz, tek kanal, 16 bit.
/// Mikrofon açılmaz. Ses çalmıyorken veri üretmez.
/// </summary>
internal static class SystemAudio
{
    private const int Rate = 24000;
    private const int ChunkBytes = Rate * 2 / 5; // 200 ms

    public static ChannelReader<byte[]> Start(CancellationToken cancellationToken)
    {
        // Bağlantı yavaşsa eski ses atılır, gecikme büyümez
        var channel = Channel.CreateBounded<byte[]>(new BoundedChannelOptions(5) { FullMode = BoundedChannelFullMode.DropOldest });
        var thread = new Thread(() =>
        {
            while (!cancellationToken.IsCancellationRequested)
            {
                // Kulaklık takılınca aygıt değişir; yeni varsayılan aygıt yeniden açılır
                try { Capture(channel.Writer, cancellationToken); }
                catch (Exception ex) when (ex is COMException or InvalidCastException) { cancellationToken.WaitHandle.WaitOne(1000); }
            }
            channel.Writer.TryComplete();
        }) { IsBackground = true };
        thread.SetApartmentState(ApartmentState.MTA);
        thread.Start();
        return channel.Reader;
    }

    private static void Capture(ChannelWriter<byte[]> output, CancellationToken cancellationToken)
    {
        var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumerator();
        enumerator.GetDefaultAudioEndpoint(0, 0, out var device); // çalma aygıtı
        device.GetId(out var deviceId);
        var clientId = typeof(IAudioClient).GUID;
        device.Activate(ref clientId, 23, 0, out var clientObject);
        var client = (IAudioClient)clientObject;

        var format = new WaveFormat { Tag = 1, Channels = 1, Rate = Rate, BytesPerSecond = Rate * 2, BlockAlign = 2, Bits = 16 };
        const uint loopback = 0x00020000, convert = 0x80000000, quality = 0x08000000;
        client.Initialize(0, loopback | convert | quality, 5_000_000, 0, ref format, 0); // 500 ms arabellek
        var captureId = typeof(IAudioCaptureClient).GUID;
        client.GetService(ref captureId, out var captureObject);
        var capture = (IAudioCaptureClient)captureObject;

        client.Start();
        try
        {
            var chunk = new byte[ChunkBytes];
            var filled = 0;
            var checkedAt = Environment.TickCount64;
            while (!cancellationToken.WaitHandle.WaitOne(20))
            {
                capture.GetNextPacketSize(out var frames);
                if (frames == 0 && filled > 0)
                {
                    // Ses bitti: kalan parça bekletilmeden gönderilir
                    output.TryWrite(chunk[..filled]);
                    filled = 0;
                }
                while (frames > 0)
                {
                    capture.GetBuffer(out var data, out frames, out var flags, out _, out _);
                    var bytes = new byte[frames * 2];
                    if ((flags & 2) == 0) Marshal.Copy(data, bytes, 0, bytes.Length); // 2: sessiz paket
                    capture.ReleaseBuffer(frames);
                    for (var at = 0; at < bytes.Length;)
                    {
                        var count = Math.Min(bytes.Length - at, ChunkBytes - filled);
                        Buffer.BlockCopy(bytes, at, chunk, filled, count);
                        at += count;
                        filled += count;
                        if (filled < ChunkBytes) continue;
                        output.TryWrite(chunk);
                        chunk = new byte[ChunkBytes];
                        filled = 0;
                    }
                    capture.GetNextPacketSize(out frames);
                }
                if (Environment.TickCount64 - checkedAt < 2000) continue;
                checkedAt = Environment.TickCount64;
                enumerator.GetDefaultAudioEndpoint(0, 0, out var current);
                current.GetId(out var currentId);
                if (currentId != deviceId) return;
            }
        }
        finally
        {
            client.Stop();
        }
    }

    [StructLayout(LayoutKind.Sequential, Pack = 2)]
    private struct WaveFormat { public ushort Tag; public ushort Channels; public int Rate; public int BytesPerSecond; public ushort BlockAlign; public ushort Bits; public ushort Extra; }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    private class MMDeviceEnumerator;

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IMMDeviceEnumerator
    {
        void EnumAudioEndpoints(int flow, int stateMask, out nint devices);
        void GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IMMDevice
    {
        void Activate(ref Guid iid, int context, nint parameters, [MarshalAs(UnmanagedType.IUnknown)] out object result);
        void OpenPropertyStore(int access, out nint properties);
        void GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    }

    [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioClient
    {
        void Initialize(int shareMode, uint flags, long buffer, long period, ref WaveFormat format, nint session);
        void GetBufferSize(out int frames);
        void GetStreamLatency(out long latency);
        void GetCurrentPadding(out int frames);
        void IsFormatSupported(int shareMode, ref WaveFormat format, out nint closest);
        void GetMixFormat(out nint format);
        void GetDevicePeriod(out long normal, out long minimum);
        void Start();
        void Stop();
        void Reset();
        void SetEventHandle(nint handle);
        void GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object service);
    }

    [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioCaptureClient
    {
        void GetBuffer(out nint data, out int frames, out int flags, out long devicePosition, out long time);
        void ReleaseBuffer(int frames);
        void GetNextPacketSize(out int frames);
    }
}
