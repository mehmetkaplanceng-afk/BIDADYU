using System.Drawing;
using System.Runtime.InteropServices;

namespace BIDADYUAgent;

/// <summary>Panelden gelen bir fare veya klavye olayı</summary>
/// <param name="T">m: hareket, d: tuş indi, u: tuş kalktı, w: tekerlek, k: klavye indi, r: klavye kalktı, s: sonraki ekran</param>
internal sealed record InputEvent(string T, double X, double Y, int B, int D, string? C);

/// <summary>Kullanıcının izin verdiği sürece panelden gelen fare ve klavye olaylarını uygular.</summary>
internal sealed class RemoteInput : IDisposable
{
    private readonly HashSet<string> _keys = [];
    private readonly HashSet<int> _buttons = [];

    /// <summary>Açık izin penceresi sayısı: izin sorulurken uzaktan tıklama ve tuş uygulanmaz, onayı yalnızca kullanıcı verebilir.</summary>
    private static int _prompts;
    public static IDisposable Suspend() { Interlocked.Increment(ref _prompts); return new Resume(); }
    private sealed class Resume : IDisposable { public void Dispose() => Interlocked.Decrement(ref _prompts); }

    public void Apply(InputEvent e)
    {
        if (Volatile.Read(ref _prompts) > 0)
        {
            Release();
            return;
        }
        switch (e.T)
        {
            case "m": Move(e); break;
            case "d" when e.B is >= 0 and <= 2: Move(e); Button(e.B, true); break;
            case "u" when _buttons.Contains(e.B): Move(e); Button(e.B, false); break;
            case "w" when e.D is >= -1200 and <= 1200: Move(e); Send(new MouseInput { Data = e.D, Flags = 0x0800 }); break;
            case "k" when e.C != null && ScanCodes.ContainsKey(e.C): Key(e.C, true); break;
            case "r" when e.C != null && _keys.Contains(e.C): Key(e.C, false); break;
            case "s": NextScreen(); break;
        }
    }

    /// <summary>Kontrol biterken basılı kalan tuş bırakılır.</summary>
    public void Release()
    {
        foreach (var key in _keys.ToArray()) Key(key, false);
        foreach (var button in _buttons.ToArray()) Button(button, false);
    }

    public void Dispose() => Release();

    private static void Move(InputEvent e)
    {
        var area = ScreenCapture.Area;
        if (area.IsEmpty || !double.IsFinite(e.X) || !double.IsFinite(e.Y)) return;
        SetCursorPos(
            area.X + (int)Math.Round(Math.Clamp(e.X, 0, 1) * (area.Width - 1)),
            area.Y + (int)Math.Round(Math.Clamp(e.Y, 0, 1) * (area.Height - 1)));
        // İmleci taşımak yetmez; bazı programlar hareketi ancak fare olayıyla görür
        Send(new MouseInput { Flags = 0x0001 });
    }

    private static void NextScreen()
    {
        var screens = Screen.AllScreens;
        var next = screens[(Array.FindIndex(screens, s => s.Bounds == ScreenCapture.Area) + 1) % screens.Length].Bounds;
        SetCursorPos(next.X + next.Width / 2, next.Y + next.Height / 2);
    }

    private void Button(int button, bool down)
    {
        if (!(down ? _buttons.Add(button) : _buttons.Remove(button))) return;
        // Tarayıcıda 0 sol, 1 orta, 2 sağ
        uint flag = button switch { 0 => 0x0002u, 1 => 0x0020u, _ => 0x0008u };
        Send(new MouseInput { Flags = down ? flag : flag << 1 });
    }

    private void Key(string code, bool down)
    {
        // Basılı tutulan tuş tekrar gelir, bu yüzden Add sonucu denetlenmez
        if (down) _keys.Add(code);
        else _keys.Remove(code);
        var scan = ScanCodes[code];
        var input = new Input { Type = 1 };
        input.Data.Keyboard = new KeyboardInput
        {
            Scan = (ushort)(scan & 0xFF),
            Flags = 0x0008u | (scan > 0xFF ? 0x0001u : 0) | (down ? 0 : 0x0002u)
        };
        SendInput(1, [input], Marshal.SizeOf<Input>());
    }

    private static void Send(MouseInput mouse)
    {
        var input = new Input();
        input.Data.Mouse = mouse;
        SendInput(1, [input], Marshal.SizeOf<Input>());
    }

    // Tuşun klavyedeki yeri gönderilir; hangi harf olduğuna bu bilgisayarın klavye düzeni karar verir.
    // 0xE0 ile başlayanlar uzatılmış tuşlardır.
    private static readonly Dictionary<string, int> ScanCodes = new()
    {
        ["Escape"] = 0x01, ["Digit1"] = 0x02, ["Digit2"] = 0x03, ["Digit3"] = 0x04, ["Digit4"] = 0x05, ["Digit5"] = 0x06, ["Digit6"] = 0x07,
        ["Digit7"] = 0x08, ["Digit8"] = 0x09, ["Digit9"] = 0x0A, ["Digit0"] = 0x0B, ["Minus"] = 0x0C, ["Equal"] = 0x0D, ["Backspace"] = 0x0E,
        ["Tab"] = 0x0F, ["KeyQ"] = 0x10, ["KeyW"] = 0x11, ["KeyE"] = 0x12, ["KeyR"] = 0x13, ["KeyT"] = 0x14, ["KeyY"] = 0x15, ["KeyU"] = 0x16,
        ["KeyI"] = 0x17, ["KeyO"] = 0x18, ["KeyP"] = 0x19, ["BracketLeft"] = 0x1A, ["BracketRight"] = 0x1B, ["Enter"] = 0x1C, ["ControlLeft"] = 0x1D,
        ["KeyA"] = 0x1E, ["KeyS"] = 0x1F, ["KeyD"] = 0x20, ["KeyF"] = 0x21, ["KeyG"] = 0x22, ["KeyH"] = 0x23, ["KeyJ"] = 0x24, ["KeyK"] = 0x25,
        ["KeyL"] = 0x26, ["Semicolon"] = 0x27, ["Quote"] = 0x28, ["Backquote"] = 0x29, ["ShiftLeft"] = 0x2A, ["Backslash"] = 0x2B, ["KeyZ"] = 0x2C,
        ["KeyX"] = 0x2D, ["KeyC"] = 0x2E, ["KeyV"] = 0x2F, ["KeyB"] = 0x30, ["KeyN"] = 0x31, ["KeyM"] = 0x32, ["Comma"] = 0x33, ["Period"] = 0x34,
        ["Slash"] = 0x35, ["ShiftRight"] = 0x36, ["NumpadMultiply"] = 0x37, ["AltLeft"] = 0x38, ["Space"] = 0x39, ["CapsLock"] = 0x3A,
        ["F1"] = 0x3B, ["F2"] = 0x3C, ["F3"] = 0x3D, ["F4"] = 0x3E, ["F5"] = 0x3F, ["F6"] = 0x40, ["F7"] = 0x41, ["F8"] = 0x42, ["F9"] = 0x43,
        ["F10"] = 0x44, ["F11"] = 0x57, ["F12"] = 0x58, ["ScrollLock"] = 0x46, ["Numpad7"] = 0x47, ["Numpad8"] = 0x48, ["Numpad9"] = 0x49,
        ["NumpadSubtract"] = 0x4A, ["Numpad4"] = 0x4B, ["Numpad5"] = 0x4C, ["Numpad6"] = 0x4D, ["NumpadAdd"] = 0x4E, ["Numpad1"] = 0x4F,
        ["Numpad2"] = 0x50, ["Numpad3"] = 0x51, ["Numpad0"] = 0x52, ["NumpadDecimal"] = 0x53, ["IntlBackslash"] = 0x56,
        ["NumpadEnter"] = 0xE01C, ["ControlRight"] = 0xE01D, ["NumpadDivide"] = 0xE035, ["PrintScreen"] = 0xE037, ["AltRight"] = 0xE038,
        ["NumLock"] = 0xE045, ["Home"] = 0xE047, ["ArrowUp"] = 0xE048, ["PageUp"] = 0xE049, ["ArrowLeft"] = 0xE04B, ["ArrowRight"] = 0xE04D,
        ["End"] = 0xE04F, ["ArrowDown"] = 0xE050, ["PageDown"] = 0xE051, ["Insert"] = 0xE052, ["Delete"] = 0xE053, ["MetaLeft"] = 0xE05B,
        ["MetaRight"] = 0xE05C, ["ContextMenu"] = 0xE05D
    };

    [StructLayout(LayoutKind.Sequential)]
    private struct Input { public uint Type; public InputData Data; }

    [StructLayout(LayoutKind.Explicit)]
    private struct InputData
    {
        [FieldOffset(0)] public MouseInput Mouse;
        [FieldOffset(0)] public KeyboardInput Keyboard;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MouseInput { public int X; public int Y; public int Data; public uint Flags; public uint Time; public nint Extra; }

    [StructLayout(LayoutKind.Sequential)]
    private struct KeyboardInput { public ushort Key; public ushort Scan; public uint Flags; public uint Time; public nint Extra; }

    [DllImport("user32.dll", SetLastError = true)] private static extern uint SendInput(uint count, Input[] inputs, int size);
    [DllImport("user32.dll")] private static extern bool SetCursorPos(int x, int y);
}
