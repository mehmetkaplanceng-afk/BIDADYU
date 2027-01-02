using System.Drawing;
using System.Drawing.Drawing2D;

namespace BIDADYUAgent;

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
        TextRenderer.DrawText(g, Text, _title, new Rectangle(S(46), S(15), Width - S(84), S(24)), Palette.Ink, flags);
        TextRenderer.DrawText(g, _description, _small, new Rectangle(S(14), S(45), Width - S(24), S(20)), Palette.Muted, flags);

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

/// <summary>Arıza türü düğmesi; anahtar sunucudaki TicketCategories ile aynıdır.</summary>
internal sealed class CategoryButton : RadioButton
{
    private bool _hover;

    public CategoryButton(string key, string text)
    {
        Key = key;
        Text = text;
        AutoSize = false;
        Cursor = Cursors.Hand;
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
    }

    public string Key { get; }

    protected override void OnMouseEnter(EventArgs e) { _hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { _hover = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnCheckedChanged(EventArgs e) { Invalidate(); base.OnCheckedChanged(e); }

    protected override void OnPaint(PaintEventArgs e)
    {
        float s = DeviceDpi / 96f;
        e.Graphics.Clear(Palette.Ground);
        Draw.Box(e.Graphics, ClientRectangle, 8 * s, Checked ? Palette.Soft : Palette.Surface, Checked || _hover ? Palette.Action : Palette.Line, (Checked ? 2 : 1) * s);
        TextRenderer.DrawText(e.Graphics, Text, Font, ClientRectangle, Checked ? Palette.Action : Palette.Ink,
            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding | TextFormatFlags.EndEllipsis);
        if (Focused && ShowFocusCues) ControlPaint.DrawFocusRectangle(e.Graphics, Rectangle.Inflate(ClientRectangle, (int)(-4 * s), (int)(-4 * s)));
    }
}

/// <summary>Kaydırma çubuğu yalnızca yazı sığmayınca görünen çok satırlı kutu</summary>
internal sealed class MessageBoxText : TextBox
{
    private const int LineCount = 0xBA; // EM_GETLINECOUNT
    private bool _checking;

    public MessageBoxText()
    {
        Multiline = true;
        AcceptsReturn = true;
        BorderStyle = BorderStyle.None;
    }

    protected override void OnTextChanged(EventArgs e) { base.OnTextChanged(e); CheckScrollBar(); }
    protected override void OnSizeChanged(EventArgs e) { base.OnSizeChanged(e); CheckScrollBar(); }

    /// <summary>Çubuğu değiştirmek pencereyi yeniden oluşturur; bu yüzden süren tuş işlemi bittikten sonra yapılır.</summary>
    private void CheckScrollBar()
    {
        if (_checking || !IsHandleCreated) return;
        _checking = true;
        BeginInvoke(() =>
        {
            try
            {
                var lines = (int)SendMessage(Handle, LineCount, 0, 0);
                var bars = lines * TextRenderer.MeasureText("Ağ", Font).Height > ClientSize.Height ? ScrollBars.Vertical : ScrollBars.None;
                if (bars == ScrollBars) return;
                ScrollBars = bars;
                ScrollToCaret();
            }
            finally
            {
                _checking = false;
            }
        });
    }

    [System.Runtime.InteropServices.DllImport("user32.dll")]
    private static extern nint SendMessage(nint window, int message, nint wParam, nint lParam);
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
            TextRenderer.DrawText(g, "Gönderdiğiniz son talebin durumu burada görünür.", _small, ClientRectangle, Palette.Muted,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.WordBreak);
            return;
        }

        var created = DateTime.SpecifyKind(_ticket.CreatedAt, DateTimeKind.Utc).ToLocalTime();
        string date = created.ToString("d MMMM HH:mm", new System.Globalization.CultureInfo("tr-TR"));
        var dateSize = TextRenderer.MeasureText(g, date, _small, Size.Empty, TextFormatFlags.NoPadding);
        TextRenderer.DrawText(g, "Son talebiniz", _title, new Point(S(16), S(9)), Palette.Ink, TextFormatFlags.NoPadding);
        TextRenderer.DrawText(g, date, _small, new Point(Width - S(16) - dateSize.Width, S(11)), Palette.Muted, TextFormatFlags.NoPadding);
        TextRenderer.DrawText(g, _ticket.Message.ReplaceLineEndings(" "), _small, new Rectangle(S(16), S(30), Width - S(32), S(18)), Palette.Muted, line);

        float column = (Width - S(32)) / 3f;
        float y = S(66);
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
            TextRenderer.DrawText(g, Steps[i], i == Current ? _title : _small, new Rectangle((int)(x - column / 2), S(81), (int)column, S(22)),
                i == Current ? Palette.Ink : Palette.Muted, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { _title.Dispose(); _small.Dispose(); _check.Dispose(); }
        base.Dispose(disposing);
    }
}
