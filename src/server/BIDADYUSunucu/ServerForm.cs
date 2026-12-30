using System.Diagnostics;
using BIDADYUAgent;
using Microsoft.Win32;

namespace BIDADYUSunucu;

/// <summary>Sunucunun durumu, adresi ve günlük işlemleri.</summary>
internal sealed class ServerForm : Form
{
    private const string RunKey = @"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run", RunName = "BIDADYUSunucu";

    private readonly DockerServer _server;
    private readonly Action<string, string, ToolTipIcon> _notify;
    private readonly HeaderPanel _header = new() { Title = "BİDADYU Sunucu" };
    private readonly SendButton _main = new();
    private readonly StatusList _status = new();
    private readonly Label _result = new();
    private readonly Button _copy, _backup, _package, _restart, _https;
    private readonly CheckBox _autoStart = new();
    private readonly System.Windows.Forms.Timer _timer = new() { Interval = 10000 };

    private ServerState _state = new(false, false, false);
    private CertificateState _certificate;
    private string? _ip;
    private bool _busy, _checking, _wasReady;
    private int _failures;
    private string? _failedRenewal;

    public ServerForm(DockerServer server, Action<string, string, ToolTipIcon> notify)
    {
        _server = server;
        _notify = notify;
        _certificate = ServerAddress.ReadCertificate(server.Folder);
        _copy = Secondary("Adresi kopyala", CopyAddress);
        _backup = Secondary("Veritabanını yedekle", () => _ = RunAsync("Yedek alınıyor", BackupAsync));
        _package = Secondary("Agent zip'i hazırla", () => _ = RunAsync("Zip hazırlanıyor", PackageAsync));
        _restart = Secondary("Yeniden başlat", Restart);
        _https = Secondary("HTTPS'i kur", InstallHttps);
        BuildLayout();
        _timer.Tick += async (_, _) => await RefreshAsync();
        _timer.Start();
    }

    /// <summary>Uygulama açılınca bir kez çağrılır. Sonradan kapatılan Docker kendiliğinden yeniden açılmaz.</summary>
    public async Task BeginAsync()
    {
        await RefreshAsync();
        if (!_state.Ready) await StartServerAsync();
    }

    private Task StartServerAsync() => RunAsync("Sunucu başlatılıyor", async () =>
    {
        await _server.StartAsync(Progress);
        _notify("BİDADYU sunucusu hazır", "Panel açılabilir.", ToolTipIcon.Info);
        return "Sunucu hazır.";
    });

    private void Progress(string text)
    {
        _main.LoadingText = text;
        _main.Loading = true;
        _header.SetConnection(false, text);
    }

    /// <summary>Aynı anda tek işlem çalışır; sonucu veya hatayı pencerede gösterir.</summary>
    private async Task RunAsync(string text, Func<Task<string>> action)
    {
        if (_busy) return;
        _busy = true;
        SetButtons();
        Progress(text);
        ShowResult("", Palette.Muted);
        try
        {
            ShowResult(await action(), Palette.Ok);
        }
        catch (Exception ex)
        {
            var message = ex is ServerException ? ex.Message : "Beklenmeyen hata: " + ex.Message;
            ShowResult(message, Palette.Bad);
            if (!Visible) _notify("BİDADYU Sunucu", message, ToolTipIcon.Warning);
        }
        finally
        {
            _busy = false;
            _failures = 0;
            _main.Loading = false;
        }
        await RefreshAsync();
    }

    private async Task RefreshAsync()
    {
        if (_busy || _checking) return;
        _checking = true;
        try
        {
            var state = await _server.CheckAsync();
            if (_busy) return; // bu sırada bir işlem başladı, eski sonuç gösterilmez
            _state = state;
            var ip = ServerAddress.CurrentIp();
            var sameIp = ip?.ToString() == _ip; // ağ değişirken geçici adresle sertifika üretilmesin
            _ip = ip?.ToString();
            _certificate = ServerAddress.ReadCertificate(_server.Folder);

            _failures = state.Ready ? 0 : _failures + 1;
            if (_wasReady && _failures == 2)
            {
                _wasReady = false;
                _notify("BİDADYU sunucusu durdu", state.Docker ? "Panel yanıt vermiyor. Ayrıntı için simgeye çift tıklayın." : "Docker kapalı. Başlatmak için simgeye çift tıklayın.", ToolTipIcon.Warning);
            }
            if (state.Ready) _wasReady = true;
            ShowState();

            var key = $"{ServerAddress.Name} {_ip}";
            if (state.Ready && sameIp && _failedRenewal != key && _certificate.NeedsRenewal(ServerAddress.Name, ip))
            {
                _failedRenewal = key; // olmazsa her 10 saniyede bir yeniden denenmez
                _ = RunAsync("Sertifika yenileniyor", async () =>
                {
                    await _server.RenewCertificateAsync(_certificate.NextNames(ServerAddress.Name, ip));
                    _failedRenewal = null;
                    return $"Sertifika yeni adres için yenilendi: {_ip ?? ServerAddress.Name}";
                });
            }
        }
        finally
        {
            _checking = false;
        }
    }

    private string AgentAddress => _certificate.Exists ? ServerAddress.SecureUrl : ServerAddress.Name;
    private string PanelAddress => _certificate.Exists ? ServerAddress.SecureUrl : $"http://{ServerAddress.Name}:5173";

    private void ShowState()
    {
        _header.SetConnection(_state.Ready, _state.Ready ? "Çalışıyor" : _state.Docker ? "Yanıt vermiyor" : "Kapalı");
        _main.Caption = _state.Ready ? "Paneli aç" : "Sunucuyu başlat";
        _status.SetRows(
        [
            new("Docker", _state.Docker ? "Açık" : "Kapalı", _state.Docker),
            new("Panel", _state.Panel ? "Çalışıyor" : "Yanıt vermiyor", _state.Panel),
            new("Sunucu ve veritabanı", _state.Api ? "Çalışıyor" : "Yanıt vermiyor", _state.Api),
            new("HTTPS sertifikası", !_certificate.Exists ? "Kurulu değil" : _certificate.HasRoot ? $"{_certificate.EndsOn:dd.MM.yyyy} tarihine kadar" : "Kök anahtar (ca.key) bulunamadı", _certificate is { Exists: true, HasRoot: true }),
            new("Panel adresi", PanelAddress, null),
            new("Güncel IP", _ip ?? "Ağ bağlı değil", null),
        ]);
        SetButtons();
    }

    private void SetButtons()
    {
        _backup.Enabled = _restart.Enabled = !_busy && _state.Docker;
        _package.Enabled = !_busy;
        _https.Visible = !_certificate.Exists;
        _https.Enabled = !_busy && _state.Ready;
    }

    private async Task<string> BackupAsync()
    {
        var file = await _server.BackupAsync();
        return $"Yedek alındı: yedekler\\{Path.GetFileName(file)}";
    }

    private async Task<string> PackageAsync()
    {
        var address = AgentAddress;
        var zip = await Task.Run(() => _server.CreateAgentZip(address));
        Process.Start("explorer.exe", $"/select,\"{zip}\"")?.Dispose();
        return $"Hazır: {Path.GetFileName(zip)}. Diğer bilgisayarlara yalnızca bu dosyayı verin.";
    }

    private void Restart()
    {
        if (MessageBox.Show(this, "Panel ve agent bağlantıları yaklaşık yarım dakika kesilir. Kayıtlar silinmez.", "Sunucu yeniden başlatılsın mı?", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return;
        _ = RunAsync("Yeniden başlatılıyor", async () =>
        {
            await _server.RestartAsync(Progress);
            return "Sunucu yeniden başlatıldı.";
        });
    }

    private void InstallHttps()
    {
        var text = "Bu sunucu için bir kök sertifika üretilir. Ardından agent zip'ini yeniden hazırlayıp bilgisayarlara dağıtın.\n\ncerts\\ca.key dosyasını yedekleyin ve kimseyle paylaşmayın.";
        if (File.Exists(Path.Combine(_server.Folder, "certs", "bidadyu-ca.crt")) && !_certificate.HasRoot)
            text = "Eski kök anahtar (certs\\ca.key) bulunamadı. Yeni kök üretilirse HTTPS ile bağlanan mevcut agent'lar yeni zip kurulana kadar bağlanamaz. Yedeğiniz varsa önce onu geri koyun.\n\n" + text;
        if (MessageBox.Show(this, text, "HTTPS kurulsun mu?", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return;
        _ = RunAsync("Sertifika üretiliyor", async () =>
        {
            await _server.RenewCertificateAsync(_certificate.NextNames(ServerAddress.Name, ServerAddress.CurrentIp()));
            return "HTTPS kuruldu. Agent zip'ini yeniden hazırlayın.";
        });
    }

    private void CopyAddress()
    {
        try
        {
            Clipboard.SetText(PanelAddress);
            ShowResult("Panel adresi kopyalandı.", Palette.Ok);
        }
        catch (System.Runtime.InteropServices.ExternalException)
        {
            ShowResult("Kopyalanamadı, pano başka bir programda. Yeniden deneyin.", Palette.Bad);
        }
    }

    public static void OpenPanel() => Process.Start(new ProcessStartInfo(DockerServer.PanelUrl) { UseShellExecute = true })?.Dispose();

    private void ShowResult(string text, Color color)
    {
        _result.ForeColor = color;
        _result.Text = text;
    }

    private Button Secondary(string text, Action click)
    {
        var button = new Button
        {
            Text = text,
            Dock = DockStyle.Fill,
            Margin = new Padding(0, 8, 8, 0),
            FlatStyle = FlatStyle.Flat,
            BackColor = Palette.Surface,
            ForeColor = Palette.Ink,
            Cursor = Cursors.Hand,
        };
        button.FlatAppearance.BorderColor = Palette.Line;
        button.FlatAppearance.MouseOverBackColor = Palette.Soft;
        button.Click += (_, _) => click();
        return button;
    }

    private void BuildLayout()
    {
        SuspendLayout();
        AutoScaleDimensions = new SizeF(96F, 96F);
        AutoScaleMode = AutoScaleMode.Dpi;
        Text = "BİDADYU Sunucu";
        Font = new Font("Segoe UI", 9.5F);
        BackColor = Palette.Ground;
        ForeColor = Palette.Ink;
        ClientSize = new Size(520, 604);
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        if (Environment.ProcessPath is { } path && System.Drawing.Icon.ExtractAssociatedIcon(path) is { } icon)
        {
            Icon = icon;
            _header.Logo = icon.ToBitmap();
        }
        _header.Dock = DockStyle.Top;
        _header.Height = 84;

        var body = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, RowCount = 6, Padding = new Padding(20, 18, 12, 12) };
        body.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        body.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        foreach (var height in new[] { 46, 226, 48, 48, 36 }) body.RowStyles.Add(new RowStyle(SizeType.Absolute, height));
        body.RowStyles.Add(new RowStyle(SizeType.Percent, 100));

        void Wide(Control control, int row, Padding margin)
        {
            control.Dock = DockStyle.Fill;
            control.Margin = margin;
            body.Controls.Add(control, 0, row);
            body.SetColumnSpan(control, 2);
        }

        _main.Caption = "Sunucuyu başlat";
        _main.Click += (_, _) => { if (_state.Ready) OpenPanel(); else _ = StartServerAsync(); };
        Wide(_main, 0, new Padding(0, 0, 8, 0));
        Wide(_status, 1, new Padding(0, 12, 8, 4));
        body.Controls.Add(_copy, 0, 2);
        body.Controls.Add(_backup, 1, 2);
        body.Controls.Add(_package, 0, 3);
        body.Controls.Add(_restart, 1, 3);

        _autoStart.Text = "Windows açılınca başlat";
        _autoStart.Dock = DockStyle.Fill;
        _autoStart.Margin = new Padding(2, 8, 0, 0);
        _autoStart.Checked = Registry.GetValue(RunKey, RunName, null) is string saved && saved.Contains(Environment.ProcessPath!, StringComparison.OrdinalIgnoreCase);
        _autoStart.CheckedChanged += (_, _) => SetAutoStart(_autoStart.Checked);
        body.Controls.Add(_autoStart, 0, 4);
        body.Controls.Add(_https, 1, 4);

        _result.TextAlign = ContentAlignment.MiddleLeft;
        _result.AutoEllipsis = true;
        Wide(_result, 5, new Padding(0, 4, 8, 0));

        Controls.Add(body);
        Controls.Add(_header);
        ShowState();
        ResumeLayout(true);
    }

    private static void SetAutoStart(bool enabled)
    {
        using var key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run");
        if (enabled) key.SetValue(RunName, $"\"{Environment.ProcessPath}\" --sessiz");
        else key.DeleteValue(RunName, throwOnMissingValue: false);
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (e.CloseReason is CloseReason.UserClosing or CloseReason.TaskManagerClosing)
        {
            e.Cancel = true;
            Hide(); // saat yanındaki simge izlemeyi sürdürür
        }
        base.OnFormClosing(e);
    }

    protected override void OnVisibleChanged(EventArgs e)
    {
        base.OnVisibleChanged(e);
        _timer.Interval = Visible ? 10000 : 30000;
        if (Visible) _ = RefreshAsync();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _timer.Dispose();
        base.Dispose(disposing);
    }
}

/// <summary>Good null ise satır yalnızca bilgidir, renkli nokta çizilmez.</summary>
internal sealed record StatusRow(string Label, string Value, bool? Good);

internal sealed class StatusList : Control
{
    private readonly Font _strong = new("Segoe UI Semibold", 9.5F);
    private IReadOnlyList<StatusRow> _rows = [];

    public StatusList()
    {
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
        TabStop = false;
        AccessibleRole = AccessibleRole.StaticText;
    }

    public void SetRows(IReadOnlyList<StatusRow> rows)
    {
        if (rows.SequenceEqual(_rows)) return;
        _rows = rows;
        AccessibleName = string.Join(", ", rows.Select(r => $"{r.Label}: {r.Value}"));
        Invalidate();
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        float s = DeviceDpi / 96f;
        int S(float v) => (int)Math.Round(v * s);
        g.Clear(Palette.Ground);
        Draw.Box(g, ClientRectangle, 11 * s, Palette.Surface, Palette.Line, s);
        if (_rows.Count == 0) return;
        const TextFormatFlags flags = TextFormatFlags.NoPadding | TextFormatFlags.EndEllipsis | TextFormatFlags.SingleLine | TextFormatFlags.VerticalCenter;
        var height = (Height - S(12)) / _rows.Count;
        for (var i = 0; i < _rows.Count; i++)
        {
            var row = _rows[i];
            var top = S(6) + i * height;
            TextRenderer.DrawText(g, row.Label, Font, new Rectangle(S(16), top, S(150), height), Palette.Muted, flags);
            TextRenderer.DrawText(g, row.Value, _strong, new Rectangle(S(188), top, Width - S(200), height), Palette.Ink, flags);
            if (row.Good is not { } good) continue;
            using var brush = new SolidBrush(good ? Palette.Ok : Palette.Bad);
            g.FillEllipse(brush, S(172), top + height / 2f - S(4), S(8), S(8));
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _strong.Dispose();
        base.Dispose(disposing);
    }
}
