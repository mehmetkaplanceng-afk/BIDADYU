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

    public void SetConnection(bool connected, string text)
    {
        if (_connected == connected && _connection == text) return;
        _connected = connected;
        _connection = text;
        UpdateName();
        Invalidate();
    }

    private void UpdateName() => AccessibleName = $"BİDADYU Destek, {Environment.MachineName}, {_connection}";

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
        TextRenderer.DrawText(g, "BİDADYU Destek", _title, new Rectangle(S(84), S(16), textWidth, S(28)), Palette.OnNavy, flags);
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

/// <summary>Kart görünümlü seçenek. RadioButton olduğu için ok tuşları ve ekran okuyucu çalışır.</summary>
internal sealed class ChoiceCard : RadioButton
{
    private readonly string _glyph;
    private readonly string _description;
    private readonly Font _icon = new("Segoe MDL2 Assets", 16F);
    private readonly Font _title = new("Segoe UI Semibold", 10.5F);
    private readonly Font _small = new("Segoe UI", 8.5F);
    private bool _hover;

    public ChoiceCard(string glyph, string title, string description)
    {
        _glyph = glyph;
        _description = description;
        Text = title;
        AccessibleDescription = description;
        AutoSize = false;
        Cursor = Cursors.Hand;
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
    }

    protected override void OnMouseEnter(EventArgs e) { _hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { _hover = false; Invalidate(); base.OnMouseLeave(e); }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        float s = DeviceDpi / 96f;
        int S(float v) => (int)Math.Round(v * s);
        g.Clear(Palette.Ground);
        bool strong = Checked || _hover;
        Draw.Box(g, ClientRectangle, 11 * s, Checked ? Palette.Soft : Palette.Surface, strong ? Palette.Action : Palette.Line, (Checked ? 2 : 1) * s);

        const TextFormatFlags flags = TextFormatFlags.NoPadding | TextFormatFlags.WordBreak | TextFormatFlags.EndEllipsis;
        TextRenderer.DrawText(g, _glyph, _icon, new Point(S(14), S(14)), Palette.Action, TextFormatFlags.NoPadding);
        TextRenderer.DrawText(g, Text, _title, new Rectangle(S(14), S(46), Width - S(24), S(24)), Palette.Ink, flags);
        TextRenderer.DrawText(g, _description, _small, new Rectangle(S(14), S(70), Width - S(24), S(40)), Palette.Muted, flags);

        var ring = new RectangleF(Width - S(32), S(16), S(17), S(17));
        using var pen = new Pen(Checked ? Palette.Action : Palette.Muted, 1.6f * s);
        g.DrawEllipse(pen, ring);
        if (Checked)
        {
            ring.Inflate(-4 * s, -4 * s);
            using var brush = new SolidBrush(Palette.Action);
            g.FillEllipse(brush, ring);
        }
        if (Focused && ShowFocusCues) ControlPaint.DrawFocusRectangle(g, Rectangle.Inflate(ClientRectangle, -S(5), -S(5)));
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { _icon.Dispose(); _title.Dispose(); _small.Dispose(); }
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
    public bool Loading
    {
        get => !Enabled;
        set
        {
            Enabled = !value;
            Text = value ? "Gönderiliyor" : _caption;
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

/// <summary>Son talebin üç aşaması</summary>
internal sealed class StatusTracker : Control
{
    private static readonly string[] Steps = ["Gönderildi", "İlgileniliyor", "Tamamlandı"];
    private readonly Font _title = new("Segoe UI Semibold", 10F);
    private readonly Font _small = new("Segoe UI", 9F);
    private readonly Font _check = new("Segoe MDL2 Assets", 8F);
    private TicketStatusResponse? _ticket;

    public StatusTracker()
    {
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
        TabStop = false;
        AccessibleRole = AccessibleRole.StaticText;
        AccessibleName = "Henüz talep göndermediniz";
    }

    public void SetTicket(TicketStatusResponse ticket)
    {
        if (_ticket?.Status == ticket.Status && _ticket.Message == ticket.Message && _ticket.CreatedAt == ticket.CreatedAt) return;
        _ticket = ticket;
        AccessibleName = $"Son talebiniz: {Steps[Current]}. {ticket.Message}";
        Invalidate();
    }

    private int Current => _ticket?.Status switch { "InProgress" => 1, "Completed" => 2, _ => 0 };

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        float s = DeviceDpi / 96f;
        int S(float v) => (int)Math.Round(v * s);
        g.Clear(Palette.Ground);
        Draw.Box(g, ClientRectangle, 11 * s, Palette.Surface, Palette.Line, s);
        const TextFormatFlags line = TextFormatFlags.NoPadding | TextFormatFlags.EndEllipsis | TextFormatFlags.SingleLine;

        if (_ticket == null)
        {
            TextRenderer.DrawText(g, "Henüz talep göndermediniz.\nGönderdiğiniz son talebin durumu burada görünür.", _small, ClientRectangle, Palette.Muted,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.WordBreak);
            return;
        }

        var created = DateTime.SpecifyKind(_ticket.CreatedAt, DateTimeKind.Utc).ToLocalTime();
        string date = created.ToString("d MMMM HH:mm", new System.Globalization.CultureInfo("tr-TR"));
        var dateSize = TextRenderer.MeasureText(g, date, _small, Size.Empty, TextFormatFlags.NoPadding);
        TextRenderer.DrawText(g, "Son talebiniz", _title, new Point(S(16), S(12)), Palette.Ink, TextFormatFlags.NoPadding);
        TextRenderer.DrawText(g, date, _small, new Point(Width - S(16) - dateSize.Width, S(14)), Palette.Muted, TextFormatFlags.NoPadding);
        TextRenderer.DrawText(g, _ticket.Message.ReplaceLineEndings(" "), _small, new Rectangle(S(16), S(36), Width - S(32), S(20)), Palette.Muted, line);

        float column = (Width - S(32)) / 3f;
        float y = S(82);
        float r = 11 * s;
        float CenterOf(int i) => S(16) + column * (i + 0.5f);
        for (int i = 0; i < 2; i++)
        {
            using var pen = new Pen(i < Current ? Palette.Ok : Palette.Line, 2.4f * s);
            g.DrawLine(pen, CenterOf(i) + r, y, CenterOf(i + 1) - r, y);
        }
        for (int i = 0; i < 3; i++)
        {
            float x = CenterOf(i);
            bool done = i < Current || Current == 2 || i == 0;
            bool active = i == Current && Current == 1;
            var circle = new RectangleF(x - r, y - r, r * 2, r * 2);
            using var brush = new SolidBrush(active ? Palette.Action : done ? Palette.Ok : Palette.Surface);
            g.FillEllipse(brush, circle);
            if (!done && !active)
            {
                using var pen = new Pen(Palette.Line, 2 * s);
                g.DrawEllipse(pen, circle);
            }
            if (active)
            {
                using var white = new SolidBrush(Palette.OnAction);
                g.FillEllipse(white, x - 4 * s, y - 4 * s, 8 * s, 8 * s);
            }
            else if (done)
                TextRenderer.DrawText(g, "\uE73E", _check, Rectangle.Round(circle), Palette.OnAction,
                    TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
            TextRenderer.DrawText(g, Steps[i], i == Current ? _title : _small, new Rectangle((int)(x - column / 2), S(100), (int)column, S(24)),
                i == Current ? Palette.Ink : Palette.Muted, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { _title.Dispose(); _small.Dispose(); _check.Dispose(); }
        base.Dispose(disposing);
    }
}
