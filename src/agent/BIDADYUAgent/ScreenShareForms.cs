using System.Drawing;

namespace BIDADYUAgent;

internal static class UiThread
{
    /// <summary>Pencereyi kendi iş parçacığında açar; destek formu meşgulken de yanıt verir.</summary>
    public static Task Run(Func<Form> create)
    {
        var done = new TaskCompletionSource();
        var thread = new Thread(() =>
        {
            try
            {
                using var form = create();
                Application.Run(form);
                done.SetResult();
            }
            catch (Exception ex) { done.SetException(ex); }
        }) { IsBackground = true };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        return done.Task;
    }

    public static Button Button(string text, bool primary, float scale)
    {
        var button = new Button
        {
            Text = text,
            AutoSize = true,
            MinimumSize = new Size((int)(120 * scale), (int)(40 * scale)),
            Padding = new Padding((int)(12 * scale), 0, (int)(12 * scale), 0),
            Margin = new Padding((int)(8 * scale), 0, 0, 0),
            FlatStyle = FlatStyle.Flat,
            Font = new Font("Segoe UI Semibold", 10F),
            BackColor = primary ? Palette.Action : Palette.Surface,
            ForeColor = primary ? Palette.OnAction : Palette.Ink,
            Cursor = Cursors.Hand
        };
        button.FlatAppearance.BorderColor = primary ? Palette.Action : Palette.Line;
        return button;
    }
}

/// <summary>"Ekranınız izlensin mi?" sorusu. Yanıt verilmezse izin verilmemiş sayılır.</summary>
internal sealed class ScreenPrompt : Form
{
    private int _seconds = 45;
    private bool _accepted;

    public static async Task<bool> AskAsync(string requestedBy)
    {
        ScreenPrompt? prompt = null;
        await UiThread.Run(() => prompt = new ScreenPrompt(requestedBy));
        return prompt!._accepted;
    }

    private ScreenPrompt(string requestedBy)
    {
        float s = DeviceDpi / 96f;
        int P(int v) => (int)(v * s);

        Text = "BİDADYU";
        Font = new Font("Segoe UI", 10F);
        BackColor = Palette.Ground;
        ForeColor = Palette.Ink;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        TopMost = true;
        StartPosition = FormStartPosition.CenterScreen;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;

        Label Line(string text, Font font, Color color, int bottom) => new()
        {
            Text = text, Font = font, ForeColor = color, AutoSize = true, UseMnemonic = false,
            MaximumSize = new Size(P(420), 0), Margin = new Padding(0, 0, 0, P(bottom))
        };

        var countdown = Line("", Font, Palette.Muted, 16);
        void ShowCountdown() => countdown.Text = $"{_seconds} saniye içinde yanıt vermezseniz istek reddedilir.";
        ShowCountdown();

        var refuse = UiThread.Button("İzin verme", false, s);
        var accept = UiThread.Button("İzin ver", true, s);
        refuse.Click += (_, _) => Close();
        accept.Click += (_, _) => { _accepted = true; Close(); };
        CancelButton = refuse;

        var buttons = new FlowLayoutPanel { FlowDirection = FlowDirection.RightToLeft, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Dock = DockStyle.Fill, Margin = Padding.Empty };
        buttons.Controls.Add(accept);
        buttons.Controls.Add(refuse);

        var body = new TableLayoutPanel { AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, ColumnCount = 1, Padding = new Padding(P(24), P(22), P(24), P(20)) };
        body.Controls.Add(Line("Ekranınız izlensin mi?", new Font("Segoe UI Semibold", 15F), Palette.Ink, 10));
        body.Controls.Add(Line($"Bilgi İşlem'den {requestedBy}, size yardımcı olmak için ekranınızı görmek istiyor.", Font, Palette.Ink, 10));
        body.Controls.Add(Line("Yalnızca izler; fare ve klavyenizi kullanamaz. Açık kalan özel belgelerinizi önce kapatın. İstediğiniz an bağlantıyı kesebilirsiniz.", Font, Palette.Muted, 10));
        body.Controls.Add(countdown);
        body.Controls.Add(buttons);
        Controls.Add(body);

        var timer = new System.Windows.Forms.Timer { Interval = 1000, Enabled = true };
        timer.Tick += (_, _) =>
        {
            _seconds--;
            ShowCountdown();
            if (_seconds <= 0) Close();
        };
        FormClosed += (_, _) => timer.Dispose();
        // Yazı yazarken basılan Enter veya boşluk yanlışlıkla izin vermesin
        Shown += (_, _) => { Activate(); ActiveControl = refuse; };
    }
}

/// <summary>İzleme boyunca ekranın üstünde duran uyarı.</summary>
internal sealed class ScreenBanner : Form
{
    private readonly Action _stop;
    private bool _finished;

    public static IDisposable Show(string viewer, Action stop)
    {
        var ready = new ManualResetEventSlim();
        ScreenBanner? banner = null;
        _ = UiThread.Run(() =>
        {
            banner = new ScreenBanner(viewer, stop);
            banner.Shown += (_, _) => ready.Set();
            return banner;
        });
        // Uyarı görünmeden görüntü gönderilmez
        if (!ready.Wait(TimeSpan.FromSeconds(10))) throw new InvalidOperationException("İzleme uyarısı gösterilemedi.");
        return new Closer(banner!);
    }

    private sealed class Closer(ScreenBanner banner) : IDisposable
    {
        public void Dispose()
        {
            if (banner.IsDisposed) return;
            try { banner.BeginInvoke(() => { banner._finished = true; banner.Close(); }); }
            catch (InvalidOperationException) { } // pencere bu sırada kapandı
        }
    }

    private ScreenBanner(string viewer, Action stop)
    {
        _stop = stop;
        float s = DeviceDpi / 96f;
        int P(int v) => (int)(v * s);

        Text = "Ekranınız izleniyor";
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        BackColor = Palette.Bad;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;

        var stopButton = UiThread.Button("Bağlantıyı kes", false, s);
        stopButton.MinimumSize = new Size(0, P(32));
        stopButton.Click += (_, _) => Close();
        var row = new FlowLayoutPanel { AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, WrapContents = false, Padding = new Padding(P(16), P(7), P(8), P(7)) };
        row.Controls.Add(new Label
        {
            Text = $"Ekranınız izleniyor: {viewer}",
            UseMnemonic = false,
            AutoSize = true,
            Font = new Font("Segoe UI Semibold", 10F),
            ForeColor = SystemInformation.HighContrast ? SystemColors.Window : Color.White,
            Anchor = AnchorStyles.Left,
            Margin = new Padding(0, 0, P(10), 0)
        });
        row.Controls.Add(stopButton);
        Controls.Add(row);

        Load += (_, _) =>
        {
            var area = Screen.PrimaryScreen!.WorkingArea;
            Location = new Point(area.X + (area.Width - Width) / 2, area.Y);
        };
        // Alt+F4 ile kapatmak da bağlantıyı keser; uyarısız izleme kalmaz
        FormClosed += (_, _) => { if (!_finished) _stop(); };
    }

    // Çalışılan pencerenin odağını almaz
    protected override bool ShowWithoutActivation => true;
}
