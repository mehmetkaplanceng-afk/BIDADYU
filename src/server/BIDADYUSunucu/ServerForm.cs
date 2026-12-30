using System.Diagnostics;
using BIDADYUAgent;
using Microsoft.Win32;

namespace BIDADYUSunucu;

/// <summary>Sunucunun durumu, adresi ve günlük işlemleri.</summary>
internal sealed class ServerForm : Form
{
    private const string RunKey = @"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run", RunName = "BIDADYUSunucu";

    private readonly LocalServer _server;
    private readonly Action<string, string, ToolTipIcon> _notify;
    private readonly HeaderPanel _header = new() { Title = "BİDADYU Sunucu" };
    private readonly SendButton _main = new();
    private readonly StatusList _status = new();
    private readonly Label _result = new();
    private readonly BackupStore _backups;
    private readonly Button _copy, _backup, _package, _restart, _empty;
    private readonly CheckBox _autoStart = new();
    private readonly System.Windows.Forms.Timer _timer = new() { Interval = 10000 };

    private ServerState _state = new(false, false);
    private CertificateState _certificate;
    private string? _ip;
    private bool _busy, _checking, _wasReady;
    private int _failures;
    private string? _failedRenewal;
    private FoundServer? _found;
    private bool _wasMoved;

    public ServerForm(LocalServer server, Action<string, string, ToolTipIcon> notify)
    {
        _server = server;
        _notify = notify;
        _certificate = ServerAddress.ReadCertificate(server.Certs);
        _copy = Secondary("Adresi kopyala", CopyAddress);
        _backups = new BackupStore(server);
        _backup = Secondary("Şimdi yedekle", () => { if (IsServer) _ = RunAsync("Yedek alınıyor", BackupAsync); else Restore(); });
        _package = Secondary("Agent zip'i hazırla", () => _ = RunAsync("Zip hazırlanıyor", PackageAsync));
        _restart = Secondary("Yeniden başlat", () => { if (IsServer) Restart(); else MoveHere(); });
        _empty = Secondary("Boş sunucu kur", CreateEmpty);
        BuildLayout();
        _timer.Tick += async (_, _) => await RefreshAsync();
        _timer.Start();
    }

    /// <summary>Uygulama açılınca bir kez çağrılır. Kurulum yapılmadıysa yalnızca seçenekler gösterilir.</summary>
    public async Task BeginAsync()
    {
        _wasMoved = _server.Move.NewAddress != null;
        await RefreshAsync();
        if (_server.Installed) await StartServerAsync();
        else await RunAsync("Ağda sunucu aranıyor", async () =>
        {
            _found = (await _server.FindOthersAsync()).FirstOrDefault();
            return _found is null ? "Ağda çalışan sunucu bulunamadı." : "Ağda çalışan sunucu bulundu. Günlük kullanım için paneli açmanız yeterli.";
        });
        if (IsServer && _state.Ready) await WarnAboutTwinAsync();
    }

    /// <summary>Bu bilgisayar kurumun etkin sunucusu mu? Kurulmamış veya taşınmış olabilir.</summary>
    private bool IsServer => _server.Installed && _server.Move.NewAddress is null;

    /// <summary>Aynı kökü kullanan ikinci bir sunucu varsa kayıtlar ikiye bölünür.</summary>
    private async Task WarnAboutTwinAsync()
    {
        if (await _server.FindTwinAsync(_server.Certs) is not { } twin) return;
        var text = $"Ağda aynı kayıtlarla ikinci bir sunucu çalışıyor: {twin.Name}. Birini durdurun, yoksa kayıtlar ikiye bölünür.";
        ShowResult(text, Palette.Bad);
        _notify("İki sunucu çalışıyor", text, ToolTipIcon.Warning);
    }

    private void MoveHere()
    {
        using var dialog = new MoveDialog(_server.Move.NewAddress ?? _found?.Url ?? "");
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        string address = dialog.Address, code = dialog.Code;
        _ = RunAsync("Taşıma başlıyor", async () =>
        {
            using var move = new MoveTarget(_server, address, code);
            await move.RunAsync(Progress, () => MessageBox.Show(this,
                "Eski sunucuya ulaşılamadığı için durduğu doğrulanamadı. Eski bilgisayardaki BİDADYU Sunucu penceresine bakın.\n\nOrada \"Taşındı\" yazıyorsa veya bilgisayar kapalıysa Evet'i seçin. Hayır'ı seçerseniz taşıma iptal edilir.",
                "Eski sunucu durdu mu?", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes);
            _found = null;
            _wasMoved = false;
            _notify("Taşıma tamamlandı", "Sunucu artık bu bilgisayarda.", ToolTipIcon.Info);
            return "Taşıma tamamlandı. E-posta gönderimi açıksa Ayarlar'daki panel adresini güncelleyin.";
        });
    }

    /// <summary>Yeni sunucu bozulduysa buradaki eski kayıtlarla devam eder.</summary>
    public void UndoMove()
    {
        if (_busy || _server.Move.NewAddress is not { } address) return;
        var text = $"Bu bilgisayar, taşımadan önceki kayıtlarla yeniden sunucu olur. Taşımadan sonra eklenenler burada bulunmaz.\n\nYalnızca yeni sunucu ({address}) kalıcı olarak kapandıysa devam edin.";
        if (MessageBox.Show(this, text, "Eski kayıtlarla devam edilsin mi?", MessageBoxButtons.OKCancel, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.OK) return;
        _ = RunAsync("Sunucu başlatılıyor", async () =>
        {
            if ((await _server.FindOthersAsync()).Any(found => found.Url == address)) throw new ServerException("Yeni sunucu hâlâ çalışıyor. Önce onu kapatın veya sunucuyu geri taşıyın.");
            _server.Move.Undo();
            _wasMoved = false;
            await _server.StartAsync();
            return "Bu bilgisayar yeniden sunucu oldu.";
        });
    }

    private Task StartServerAsync() => RunAsync("Sunucu başlatılıyor", async () =>
    {
        await _server.StartAsync();
        _notify("BİDADYU sunucusu hazır", "Panel açılabilir.", ToolTipIcon.Info);
        return "Sunucu hazır.";
    });

    private void MainAction()
    {
        if (_state.Ready || _found != null) OpenPanel();
        else if (_server.Installed) _ = StartServerAsync();
        else if (DockerImport.DockerInstalled) Import();
        else CreateEmpty();
    }

    private void Import()
    {
        const string text = "Docker'daki sunucu durdurulur; kayıtlar, yüklenen paketler, ayarlar ve sertifika bu uygulamaya kopyalanır. Agent'lar kendiliğinden yeniden bağlanır.\n\nDocker'daki kayıtlar silinmez. Aktarma tamamlanmazsa eski sunucu yeniden başlatılır.";
        if (MessageBox.Show(this, text, "Docker'daki sunucu aktarılsın mı?", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return;
        _ = RunAsync("Aktarma hazırlanıyor", async () =>
        {
            var users = await new DockerImport(_server).RunAsync(Progress);
            _notify("Aktarma tamamlandı", "Sunucu artık Docker'sız çalışıyor.", ToolTipIcon.Info);
            return $"Aktarma tamamlandı ({users} kullanıcı). Sunucu artık Docker'sız çalışıyor.";
        });
    }

    private void CreateEmpty()
    {
        const string text = "Bu bilgisayarda kayıtsız, yeni bir sunucu kurulur. Kurumda çalışan başka bir BİDADYU sunucusu varsa devam etmeyin; kayıtlar ikiye bölünür.";
        if (MessageBox.Show(this, text, "Boş sunucu kurulsun mu?", MessageBoxButtons.OKCancel, MessageBoxIcon.Warning) != DialogResult.OK) return;
        _ = RunAsync("Sunucu kuruluyor", async () =>
        {
            var password = await _server.CreateAsync();
            MessageBox.Show(this, $"Kullanıcı adı: admin\nİlk şifre: {password}\n\nŞifre bir daha gösterilmez. İlk girişte değiştirmeniz istenir. Bu pencerede Ctrl+C ile kopyalayabilirsiniz.", "Sunucu kuruldu", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return "Sunucu kuruldu. Panele admin kullanıcısıyla girin.";
        });
    }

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
            _certificate = ServerAddress.ReadCertificate(_server.Certs);

            _failures = state.Ready ? 0 : _failures + 1;
            if (_wasReady && _failures == 2)
            {
                _wasReady = false;
                _notify("BİDADYU sunucusu yanıt vermiyor", "Ayrıntı için simgeye çift tıklayın.", ToolTipIcon.Warning);
            }
            if (state.Ready) _wasReady = true;
            if (_server.Move.NewAddress is { } moved && !_wasMoved)
            {
                _wasMoved = true;
                ShowResult("Sunucu taşındı. Bu uygulama açık kaldıkça agent'ları yeni adrese yönlendirir.", Palette.Ok);
                _notify("Sunucu taşındı", $"Yeni adres: {moved}", ToolTipIcon.Info);
            }
            ShowState();
            if (state.Ready && _server.Move.Active) _ = BackupDailyAsync();

            var key = $"{ServerAddress.Name} {_ip}";
            if (state.Ready && _server.Move.Active && sameIp && _failedRenewal != key && _certificate.NeedsRenewal(ServerAddress.Name, ip))
            {
                _failedRenewal = key; // olmazsa her 10 saniyede bir yeniden denenmez
                _ = RunAsync("Sertifika yenileniyor", async () =>
                {
                    var names = _certificate.NextNames(ServerAddress.Name, ip).ToList();
                    await Task.Run(() => _server.RenewCertificate(names));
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

    private string PanelAddress => _server.Move.NewAddress ?? _found?.Url ?? _server.PublicUrl;

    private void ShowState()
    {
        var installed = _server.Installed;
        if (_server.Move.NewAddress is { } moved)
        {
            _header.SetConnection(false, "Taşındı");
            _main.Caption = "Yeni paneli aç";
            _status.SetRows(
            [
                new("Sunucu", "Başka bilgisayara taşındı", null),
                new("Yeni adres", moved, null),
                new("Yönlendirme", _state.Panel ? "Çalışıyor" : "Kapalı", _state.Panel),
                new("Eski kayıtlar", "Bu bilgisayarda saklanıyor", null),
                new("Veri klasörü", _server.Options.Root, null),
            ]);
            SetButtons();
            return;
        }
        if (!installed && _found is { } found)
        {
            _header.SetConnection(true, "Ağda sunucu var");
            _main.Caption = "Paneli aç";
            _status.SetRows(
            [
                new("Sunucu", found.Name, true),
                new("IP adresi", found.Address.ToString(), null),
                new("Panel adresi", found.Url, null),
                new("Sürüm", found.Version, null),
                new("Bu bilgisayar", "Sunucu değil", null),
            ]);
            SetButtons();
            return;
        }
        var moving = _state.Ready && !_server.Move.Active; // yeni sunucunun onayı bekleniyor
        _header.SetConnection(_state.Ready && !moving, !installed ? "Kurulmadı" : moving ? "Taşınıyor" : _state.Ready ? "Çalışıyor" : _state.Panel ? "Yanıt vermiyor" : "Kapalı");
        _main.Caption = _state.Ready ? "Paneli aç" : installed ? "Sunucuyu başlat" : DockerImport.DockerInstalled ? "Docker'daki sunucuyu aktar" : "Bu bilgisayarı sunucu yap";
        _status.SetRows(
        [
            new("Panel", !installed ? "Kurulmadı" : _state.Panel ? "Çalışıyor" : "Kapalı", installed ? _state.Panel : null),
            new("Veritabanı", !installed ? "Kurulmadı" : _state.Database ? "Çalışıyor" : "Yanıt vermiyor", installed ? _state.Database : null),
            new("HTTPS sertifikası", !_certificate.Exists ? "Kurulumda üretilir" : _certificate.HasRoot ? $"{_certificate.EndsOn:dd.MM.yyyy} tarihine kadar" : "Kök anahtar (ca.key) bulunamadı", _certificate.Exists ? _certificate.HasRoot : null),
            new("Panel adresi", PanelAddress, null),
            new("Güncel IP", _ip ?? "Ağ bağlı değil", null),
            new("Son yedek", _backups.Last is { } last ? $"{last:dd.MM.yyyy HH.mm}" : "Henüz yok", null),
        ]);
        SetButtons();
    }

    private void SetButtons()
    {
        var installed = _server.Installed;
        _package.Enabled = !_busy && IsServer;
        _backup.Enabled = !_busy && _found is null;
        _backup.Text = IsServer ? "Şimdi yedekle" : "Yedekten kur";
        _restart.Enabled = !_busy;
        _restart.Text = IsServer ? "Yeniden başlat" : installed ? "Sunucuyu geri taşı" : "Sunucuyu buraya taşı";
        _empty.Visible = !installed && _found is null && DockerImport.DockerInstalled;
        _empty.Enabled = !_busy;
        _autoStart.Enabled = installed || _autoStart.Checked;
    }

    private async Task<string> BackupAsync()
    {
        var file = await Task.Run(() => _backups.Create("yedek"));
        ShowInFolder(file);
        return $"Yedek alındı: {Path.GetFileName(file)}. Kayıtları ve kök anahtarı içerir, paylaşmayın.";
    }

    private bool _backingUp;

    private async Task BackupDailyAsync()
    {
        if (_backingUp) return;
        _backingUp = true;
        try { await _backups.RunDailyAsync(); }
        catch (Exception ex)
        {
            var message = ex is ServerException ? ex.Message : "Otomatik yedek alınamadı: " + ex.Message;
            ShowResult(message, Palette.Bad);
            _notify("Yedekleme sorunu", message, ToolTipIcon.Warning);
        }
        finally { _backingUp = false; }
    }

    private void Restore()
    {
        using var picker = new OpenFileDialog { Title = "BİDADYU yedeğini seçin", Filter = "BİDADYU yedeği (*.zip)|*.zip" };
        if (Directory.Exists(_server.Options.Backups)) picker.InitialDirectory = _server.Options.Backups;
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        RestoreFrom(picker.FileName);
    }

    private void RestoreFrom(string file)
    {
        var text = $"{Path.GetFileName(file)}\n\nBu bilgisayar, yedeğin alındığı andaki kayıtlarla sunucu olur. Sonradan eklenen kayıtlar ve yüklenen kurulum paketleri yedekte bulunmaz.\n\nYalnızca eski sunucu kalıcı olarak kapandıysa devam edin.";
        if (MessageBox.Show(this, text, "Sunucu yedekten kurulsun mu?", MessageBoxButtons.OKCancel, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.OK) return;
        _ = RunAsync("Yedek açılıyor", async () =>
        {
            await _backups.RestoreAsync(file, Progress);
            _wasMoved = false;
            return "Sunucu yedekten kuruldu. Kurulum paketlerini panelden yeniden yükleyin.";
        });
    }

    /// <summary>Otomatik yedeklerin ayrıca kopyalanacağı klasörü seçtirir veya kaldırır.</summary>
    public void ChooseSecondFolder()
    {
        if (!IsServer) return;
        if (_backups.SecondFolder is { } current
            && MessageBox.Show(this, $"Otomatik yedekler şuraya da kopyalanıyor:\n{current}\n\nKopyalama durdurulsun mu? Var olan yedekler silinmez.", "İkinci yedek klasörü", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes)
        {
            _backups.SecondFolder = null;
            ShowResult("İkinci klasöre kopyalama durduruldu.", Palette.Ok);
            return;
        }
        using var picker = new FolderBrowserDialog { UseDescriptionForTitle = true, Description = "Başka bir disk veya ağ klasörü seçin. Yedek kök anahtarı da içerir; klasörü yalnızca yöneticiler okuyabilmeli." };
        if (picker.ShowDialog(this) != DialogResult.OK) return;
        _backups.SecondFolder = picker.SelectedPath;
        ShowResult("Bundan sonraki otomatik yedekler bu klasöre de kopyalanacak.", Palette.Ok);
    }

    private async Task<string> PackageAsync()
    {
        var address = PanelAddress;
        var zip = await Task.Run(() => _server.CreateAgentZip(address));
        ShowInFolder(zip);
        return $"Hazır: {Path.GetFileName(zip)}. Diğer bilgisayarlara yalnızca bu dosyayı verin.";
    }

    private void Restart()
    {
        if (MessageBox.Show(this, "Panel ve agent bağlantıları birkaç saniye kesilir. Kayıtlar silinmez.", "Sunucu yeniden başlatılsın mı?", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return;
        _ = RunAsync("Yeniden başlatılıyor", async () =>
        {
            await _server.StartAsync();
            return "Sunucu yeniden başlatıldı.";
        });
    }

    private void ShowInFolder(string file)
    {
        if (!_server.Options.Trial) Process.Start("explorer.exe", $"/select,\"{file}\"")?.Dispose();
    }

    /// <summary>Çıkışta sunucu da durur; önce sorulur. İptal edilirse false döner.</summary>
    public async Task<bool> StopForExitAsync()
    {
        if (_busy) return false;
        if (_state.Panel && IsServer && MessageBox.Show(this, "Uygulama kapanınca panel ve agent bağlantıları da durur. Yalnızca pencereyi kapatmak için çarpıyı kullanın.", "Sunucu durdurulsun mu?", MessageBoxButtons.OKCancel, MessageBoxIcon.Warning) != DialogResult.OK) return false;
        _timer.Stop();
        await _server.StopAsync();
        return true;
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

    public void OpenPanel() => Process.Start(new ProcessStartInfo(IsServer ? _server.PanelUrl : PanelAddress) { UseShellExecute = true })?.Dispose();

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
        ClientSize = new Size(520, 620);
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
        foreach (var height in new[] { 46, 226, 48, 48, 44 }) body.RowStyles.Add(new RowStyle(SizeType.Absolute, height));
        body.RowStyles.Add(new RowStyle(SizeType.Percent, 100));

        void Wide(Control control, int row, Padding margin)
        {
            control.Dock = DockStyle.Fill;
            control.Margin = margin;
            body.Controls.Add(control, 0, row);
            body.SetColumnSpan(control, 2);
        }

        _main.Caption = "Sunucuyu başlat";
        _main.Click += (_, _) => MainAction();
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
        if (_server.Options.Trial) _autoStart.Visible = false;
        _autoStart.CheckedChanged += (_, _) => SetAutoStart(_autoStart.Checked);
        body.Controls.Add(_autoStart, 0, 4);
        body.Controls.Add(_empty, 1, 4);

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
