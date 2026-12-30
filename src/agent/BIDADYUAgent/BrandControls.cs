using System.Drawing;
using System.Drawing.Drawing2D;

namespace BIDADYUAgent;

/// <summary>Panelle aynı renkler; Windows yüksek karşıtlık kullanıyorsa sistem renklerine döner.</summary>
internal static class Palette
{
    private static Color Pick(int rgb, Color system) => SystemInformation.HighContrast ? system : Color.FromArgb(255, Color.FromArgb(rgb));

    public static Color Navy => Pick(0x0F2747, SystemColors.Window);
    public static Color OnNavy => Pick(0xFFFFFF, SystemColors.WindowText);
    public static Color OnNavySoft => Pick(0xBCD0EA, SystemColors.WindowText);
    public static Color Ink => Pick(0x142033, SystemColors.WindowText);
    public static Color Muted => Pick(0x52647A, SystemColors.WindowText);
    public static Color Ground => Pick(0xF4F7FB, SystemColors.Window);
    public static Color Surface => Pick(0xFFFFFF, SystemColors.Window);
    public static Color Line => Pick(0xC9D4E1, SystemColors.WindowText);
    public static Color Action => Pick(0x1B4F8F, SystemColors.Highlight);
    public static Color ActionHover => Pick(0x163F73, SystemColors.Highlight);
    public static Color OnAction => Pick(0xFFFFFF, SystemColors.HighlightText);
    public static Color Soft => Pick(0xE8F0FB, SystemColors.Window);
    public static Color Ok => Pick(0x15803D, SystemColors.WindowText);
    public static Color Bad => Pick(0xC62828, SystemColors.WindowText);
}

internal static class Draw
{
    public static GraphicsPath Rounded(RectangleF r, float radius)
    {
        float d = radius * 2;
        var path = new GraphicsPath();
        path.AddArc(r.X, r.Y, d, d, 180, 90);
        path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
        path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    public static void Box(Graphics g, RectangleF r, float radius, Color fill, Color? border = null, float width = 1)
    {
        g.SmoothingMode = SmoothingMode.AntiAlias;
        r.Inflate(-width / 2, -width / 2);
        using var path = Rounded(r, radius);
        using var brush = new SolidBrush(fill);
        g.FillPath(brush, path);
        if (border is not { } color) return;
        using var pen = new Pen(color, width);
        g.DrawPath(pen, path);
    }
}

internal sealed class RoundedPanel : Panel
{
    private bool _highlighted;

    public RoundedPanel() => DoubleBuffered = ResizeRedraw = true;

    [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
    public bool Highlighted
    {
        get => _highlighted;
        set { _highlighted = value; Invalidate(); }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        float s = DeviceDpi / 96f;
        Draw.Box(e.Graphics, ClientRectangle, 9 * s, Palette.Surface, _highlighted ? Palette.Action : Palette.Line, (_highlighted ? 2 : 1) * s);
    }
}

internal sealed class HeaderPanel : Panel
{
    private readonly Font _title = new("Segoe UI Semibold", 13F);
    private readonly Font _small = new("Segoe UI", 9F);
    private string _connection = "Bağlanıyor";
    private bool? _connected;

    public HeaderPanel()
    {
        DoubleBuffered = ResizeRedraw = true;
        AccessibleRole = AccessibleRole.StaticText;
        UpdateName();
    }

    [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
    public Image? Logo { get; set; }

    [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
    public string Title { get; init; } = "BİDADYU Destek";

    public void SetConnection(bool connected, string text)
    {
        if (_connected == connected && _connection == text) return;
        _connected = connected;
        _connection = text;
        UpdateName();
        Invalidate();
    }

    private void UpdateName() => AccessibleName = $"{Title}, {Environment.MachineName}, {_connection}";

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        float s = DeviceDpi / 96f;
        int S(float v) => (int)Math.Round(v * s);
        g.Clear(Palette.Navy);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        if (Logo != null) g.DrawImage(Logo, new Rectangle(S(20), S(18), S(48), S(48)));

        const TextFormatFlags flags = TextFormatFlags.NoPadding | TextFormatFlags.EndEllipsis | TextFormatFlags.SingleLine | TextFormatFlags.VerticalCenter;
        var state = TextRenderer.MeasureText(g, _connection, _small, Size.Empty, TextFormatFlags.NoPadding);
        int stateLeft = Width - S(20) - state.Width;
        int textWidth = stateLeft - S(30) - S(84);
        TextRenderer.DrawText(g, Title, _title, new Rectangle(S(84), S(16), textWidth, S(28)), Palette.OnNavy, flags);
        TextRenderer.DrawText(g, Environment.MachineName, _small, new Rectangle(S(84), S(45), textWidth, S(20)), Palette.OnNavySoft, flags);
        TextRenderer.DrawText(g, _connection, _small, new Rectangle(stateLeft, 0, state.Width, Height), Palette.OnNavy, flags);

        var dot = _connected switch { true => Color.FromArgb(74, 222, 128), false => Color.FromArgb(251, 191, 36), _ => Palette.OnNavySoft };
        using var brush = new SolidBrush(dot);
        g.FillEllipse(brush, stateLeft - S(16), Height / 2f - S(4), S(9), S(9));
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { _title.Dispose(); _small.Dispose(); Logo?.Dispose(); }
        base.Dispose(disposing);
    }
}

internal sealed class SendButton : Button
{
    public const string DefaultCaption = "Gönder";
    private readonly System.Windows.Forms.Timer _spin = new() { Interval = 40 };
    private string _caption = DefaultCaption;
    private float _angle;
    private bool _hover;

    public SendButton()
    {
        Text = DefaultCaption;
        Font = new Font("Segoe UI Semibold", 11F);
        Cursor = Cursors.Hand;
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
        _spin.Tick += (_, _) => { _angle = (_angle + 14) % 360; Invalidate(); };
    }

    [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
    public string Caption
    {
        get => _caption;
        set { _caption = value; if (Enabled) Text = value; Invalidate(); }
    }

    [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
    public string LoadingText { get; set; } = "Gönderiliyor";

    [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
    public bool Loading
    {
        get => !Enabled;
        set
        {
            Enabled = !value;
            Text = value ? LoadingText : _caption;
            // Yalnızca gönderim sürerken çalışır
            _spin.Enabled = value && SystemInformation.UIEffectsEnabled;
            Invalidate();
        }
    }

    protected override void OnMouseEnter(EventArgs e) { _hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { _hover = false; Invalidate(); base.OnMouseLeave(e); }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        float s = DeviceDpi / 96f;
        g.Clear(Palette.Ground);
        Draw.Box(g, ClientRectangle, 9 * s, _hover && Enabled ? Palette.ActionHover : Palette.Action);
        var size = TextRenderer.MeasureText(g, Text, Font, Size.Empty, TextFormatFlags.NoPadding);
        int spinner = Loading ? (int)(26 * s) : 0;
        int left = (Width - size.Width - spinner) / 2;
        if (Loading)
        {
            using var pen = new Pen(Palette.OnAction, 2.2f * s);
            g.DrawArc(pen, left, (Height - 16 * s) / 2, 16 * s, 16 * s, _angle, 270);
        }
        TextRenderer.DrawText(g, Text, Font, new Point(left + spinner, (Height - size.Height) / 2), Palette.OnAction, TextFormatFlags.NoPadding);
        if (Focused && ShowFocusCues) ControlPaint.DrawFocusRectangle(g, Rectangle.Inflate(ClientRectangle, -(int)(4 * s), -(int)(4 * s)));
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _spin.Dispose();
        base.Dispose(disposing);
    }
}
