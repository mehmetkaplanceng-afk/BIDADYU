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

internal enum PromptKind { View, Control, Audio }

/// <summary>Ekran, fare/klavye ve ses için ayrı ayrı sorulan izin. Yanıt verilmezse izin verilmemiş sayılır.</summary>
internal sealed class ScreenPrompt : Form
{
    private int _seconds = 45;
    private bool _accepted;

    public static async Task<bool> AskAsync(PromptKind kind, string requestedBy, CancellationToken cancellationToken)
    {
        // Uzaktan kontrol açıkken yeni izni izleyen kişi kendisi onaylayamasın
        using var suspended = RemoteInput.Suspend();
        ScreenPrompt? prompt = null;
        await UiThread.Run(() => prompt = new ScreenPrompt(kind, requestedBy, cancellationToken));
        return prompt!._accepted && !cancellationToken.IsCancellationRequested;
    }

    private static (string Title, string Reason, string Note) Texts(PromptKind kind, string name) => kind switch
    {
        PromptKind.Control => (
            "Fare ve klavyeniz kullanılsın mı?",
            $"Bilgi İşlem'den {name}, sorunu çözmek için bilgisayarınızı uzaktan kullanmak istiyor.",
            "Yaptıklarını ekranda görürsünüz ve üstteki kırmızı çubuktan istediğiniz an durdurabilirsiniz. Bu sırada şifre yazmayın."),
        PromptKind.Audio => (
            "Bilgisayarınızın sesi duyulsun mu?",
            $"Bilgi İşlem'den {name}, bilgisayarınızda çalan sesi duymak istiyor.",
            "Mikrofonunuz açılmaz. Açık bir görüşme veya video varsa onun sesi de duyulur. Üstteki kırmızı çubuktan istediğiniz an kapatabilirsiniz."),
        _ => (
            "Ekranınız izlensin mi?",
            $"Bilgi İşlem'den {name}, size yardımcı olmak için ekranınızı görmek istiyor.",
            "Açık kalan özel belgelerinizi önce kapatın. Fare, klavye ve ses için ayrıca izniniz istenir. İstediğiniz an bağlantıyı kesebilirsiniz.")
    };

    private ScreenPrompt(PromptKind kind, string requestedBy, CancellationToken cancellationToken)
    {
        var (title, reason, note) = Texts(kind, requestedBy);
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
        body.Controls.Add(Line(title, new Font("Segoe UI Semibold", 15F), Palette.Ink, 10));
        body.Controls.Add(Line(reason, Font, Palette.Ink, 10));
        body.Controls.Add(Line(note, Font, Palette.Muted, 10));
        body.Controls.Add(countdown);
        body.Controls.Add(buttons);
        Controls.Add(body);

        var timer = new System.Windows.Forms.Timer { Interval = 1000, Enabled = true };
        timer.Tick += (_, _) =>
        {
            _seconds--;
            ShowCountdown();
            if (_seconds <= 0 || cancellationToken.IsCancellationRequested) Close();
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
    private Action<PromptKind> _revoke = _ => { };
    private bool _finished;
    private Action<bool, bool> _update = (_, _) => { };

    public static Remote Show(string viewer, Action stop)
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
        return new Remote(banner!);
    }

    public sealed class Remote(ScreenBanner banner) : IDisposable
    {
        private (bool, bool) _shown;

        /// <summary>Kullanıcı çubuktan kontrolü veya sesi durdurunca çağrılır</summary>
        public Action<PromptKind> Revoke { set => banner._revoke = value; }

        public void Update(bool controlling, bool listening)
        {
            if (_shown == (controlling, listening) || banner.IsDisposed) return;
            _shown = (controlling, listening);
            try { banner.BeginInvoke(() => banner._update(controlling, listening)); }
            catch (InvalidOperationException) { } // pencere bu sırada kapandı
        }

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
        var label = new Label
        {
            Text = $"Ekranınız izleniyor: {viewer}",
            UseMnemonic = false,
            AutoSize = true,
            Font = new Font("Segoe UI Semibold", 10F),
            ForeColor = SystemInformation.HighContrast ? SystemColors.Window : Color.White,
            Anchor = AnchorStyles.Left,
            Margin = new Padding(0, 0, P(10), 0)
        };
        row.Controls.Add(label);
        Button Extra(string text, PromptKind kind)
        {
            var button = UiThread.Button(text, false, s);
            button.MinimumSize = new Size(0, P(32));
            button.Visible = false;
            button.Click += (_, _) => _revoke(kind);
            row.Controls.Add(button);
            return button;
        }
        var stopControl = Extra("Kontrolü durdur", PromptKind.Control);
        var stopAudio = Extra("Sesi kapat", PromptKind.Audio);
        row.Controls.Add(stopButton);
        Controls.Add(row);

        void Place()
        {
            var area = Screen.PrimaryScreen!.WorkingArea;
            Location = new Point(area.X + (area.Width - Width) / 2, area.Y);
        }
        _update = (controlling, listening) =>
        {
            label.Text = (controlling, listening) switch
            {
                (true, true) => $"Ekranınız, fare, klavye ve ses kullanılıyor: {viewer}",
                (true, false) => $"Fare ve klavyeniz kullanılıyor: {viewer}",
                (false, true) => $"Ekranınız ve sesiniz izleniyor: {viewer}",
                _ => $"Ekranınız izleniyor: {viewer}"
            };
            stopControl.Visible = controlling;
            stopAudio.Visible = listening;
            PerformLayout();
            Place();
        };

        Load += (_, _) => Place();
        // Alt+F4 ile kapatmak da bağlantıyı keser; uyarısız izleme kalmaz
        FormClosed += (_, _) => { if (!_finished) _stop(); };
    }

    // Çalışılan pencerenin odağını almaz
    protected override bool ShowWithoutActivation => true;
}
