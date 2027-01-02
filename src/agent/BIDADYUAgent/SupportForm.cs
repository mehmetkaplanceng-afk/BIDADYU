using System.Drawing;
using System.Drawing.Drawing2D;
using System.Net;
using System.Net.Http.Json;

namespace BIDADYUAgent;

/// <summary>Bilgisayarı kullanan kişinin arıza bildirdiği veya program istediği pencere.</summary>
public class SupportForm : Form
{
    private const int MaxMessage = 2000;
    private const int CategoryHeight = 104;

    private readonly HttpClient _httpClient;
    private readonly AppSettings _appSettings;
    private readonly Action _onTicketSent;
    private readonly Action<string, string>? _showBalloonNotification;
    private string _lastTicketStatus = "";

    private readonly HeaderPanel _header = new();
    private readonly ChoiceCard _issue = new("\uE90F", "Arıza bildir", "Çalışmayan veya sorun çıkaran bir şey");
    private readonly ChoiceCard _software = new("\uE896", "Yazılım talep et", "Kurulmasını istediğiniz bir program");
    private readonly CategoryButton[] _categories =
    [
        new("Network", "Ağ ve internet"), new("Hardware", "Bilgisayar donanımı"), new("Printer", "Yazıcı"),
        new("Software", "Program ve Windows"), new("Account", "Hesap ve e-posta"), new("Other", "Diğer"),
    ];
    private readonly TableLayoutPanel _categoryRow = new();
    private RowStyle _categoryHeight = null!;
    private float _fullCategoryHeight; // ekran ölçeğine göre büyütülmüş değer, gizlenirken saklanır
    private readonly Label _question = new();
    private readonly MessageBoxText _message = new();
    private readonly TextBox _name = new() { PlaceholderText = "Adınız ve soyadınız", AccessibleName = "Adınız ve soyadınız" };
    private readonly TextBox _contact = new() { PlaceholderText = "Oda veya telefon", AccessibleName = "Oda veya telefon" };
    private RowStyle _trackerHeight = null!;
    private readonly SendButton _send = new();
    private readonly Label _result = new();
    private readonly StatusTracker _tracker = new();
    private readonly System.Windows.Forms.Timer _statusTimer = new() { Interval = 5000 };
    private bool _checking;

    public SupportForm(HttpClient httpClient, AppSettings appSettings, Action onTicketSent, Action<string, string>? showBalloonNotification = null)
    {
        _httpClient = httpClient;
        _appSettings = appSettings;
        _onTicketSent = onTicketSent;
        _showBalloonNotification = showBalloonNotification;

        BuildLayout();

        _statusTimer.Tick += async (_, _) => await FetchCurrentTicketStatus();
        _statusTimer.Start();
    }

    /// <summary>Pencere kapalıyken durum yalnızca bildirim için, daha seyrek sorulur.</summary>
    protected override void OnVisibleChanged(EventArgs e)
    {
        base.OnVisibleChanged(e);
        AgentUse.WindowOpen = Visible;
        _statusTimer.Interval = Visible ? 5000 : 30000;
        if (Visible) _ = FetchCurrentTicketStatus();
    }

    private void BuildLayout()
    {
        SuspendLayout();
        AutoScaleDimensions = new SizeF(96F, 96F);
        AutoScaleMode = AutoScaleMode.Dpi;
        Text = "BİDADYU Destek";
        Font = new Font("Segoe UI", 10F);
        BackColor = Palette.Ground;
        ForeColor = Palette.Ink;
        ClientSize = new Size(520, 692); // 1366x768 ekrana sığar
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        LoadIcon();

        _header.Dock = DockStyle.Top;
        _header.Height = 84;

        var body = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 2,
            RowCount = 9,
            Padding = new Padding(20, 16, 20, 18),
            BackColor = Palette.Ground,
        };
        body.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        body.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        body.RowStyles.Add(new RowStyle(SizeType.Absolute, 74));
        body.RowStyles.Add(_categoryHeight = new RowStyle(SizeType.Absolute, CategoryHeight));
        body.RowStyles.Add(new RowStyle(SizeType.Absolute, 34));
        body.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        body.RowStyles.Add(new RowStyle(SizeType.Absolute, 32));
        body.RowStyles.Add(new RowStyle(SizeType.Absolute, 42));
        body.RowStyles.Add(new RowStyle(SizeType.Absolute, 58));
        body.RowStyles.Add(new RowStyle(SizeType.Absolute, 38));
        body.RowStyles.Add(_trackerHeight = new RowStyle(SizeType.Absolute, 48)); // talep gelince büyür

        _issue.Dock = DockStyle.Fill;
        _issue.Margin = new Padding(0, 0, 6, 0);
        _issue.Checked = true;
        _issue.TabIndex = 0;
        _software.Dock = DockStyle.Fill;
        _software.Margin = new Padding(6, 0, 0, 0);
        _software.TabIndex = 1;
        _issue.CheckedChanged += (_, _) => UpdateQuestion();
        body.Controls.Add(_issue, 0, 0);
        body.Controls.Add(_software, 1, 0);

        _categoryRow.Dock = DockStyle.Fill;
        _categoryRow.Margin = Padding.Empty;
        _categoryRow.ColumnCount = 3;
        _categoryRow.RowCount = 3;
        _categoryRow.TabIndex = 2;
        _categoryRow.AccessibleName = "Arıza türü";
        for (int i = 0; i < 3; i++) _categoryRow.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f / 3));
        _categoryRow.RowStyles.Add(new RowStyle(SizeType.Absolute, 32));
        _categoryRow.RowStyles.Add(new RowStyle(SizeType.Percent, 50));
        _categoryRow.RowStyles.Add(new RowStyle(SizeType.Percent, 50));
        var caption = new Label { Text = "Arıza türü", Dock = DockStyle.Fill, Margin = Padding.Empty, TextAlign = ContentAlignment.BottomLeft, Font = new Font("Segoe UI Semibold", 10F) };
        _categoryRow.Controls.Add(caption, 0, 0);
        _categoryRow.SetColumnSpan(caption, 3);
        for (int i = 0; i < _categories.Length; i++)
        {
            var button = _categories[i];
            button.Dock = DockStyle.Fill;
            button.Font = new Font("Segoe UI", 9F);
            button.Margin = new Padding(i % 3 == 0 ? 0 : 3, 6, i % 3 == 2 ? 0 : 3, 0);
            button.TabIndex = i + 1;
            button.CheckedChanged += (_, _) => { if (button.Checked) ShowResult("", Palette.Muted); };
            _categoryRow.Controls.Add(button, i % 3, 1 + i / 3);
        }
        body.Controls.Add(_categoryRow, 0, 1);
        body.SetColumnSpan(_categoryRow, 2);

        _question.Dock = DockStyle.Fill;
        _question.Margin = Padding.Empty;
        _question.TextAlign = ContentAlignment.BottomLeft;
        _question.Font = new Font("Segoe UI Semibold", 10F);
        _question.TabIndex = 3;
        body.Controls.Add(_question, 0, 2);
        body.SetColumnSpan(_question, 2);

        _message.Dock = DockStyle.Fill;
        _message.MaxLength = MaxMessage;
        _message.BackColor = Color.White;
        _message.ForeColor = Palette.Ink;
        _message.TabIndex = 0;
        var box = new RoundedPanel { Dock = DockStyle.Fill, Margin = new Padding(0, 6, 0, 0), Padding = new Padding(12, 10, 6, 10), TabIndex = 4 };
        box.Controls.Add(_message);
        _message.GotFocus += (_, _) => box.Highlighted = true;
        _message.LostFocus += (_, _) => box.Highlighted = false;
        body.Controls.Add(box, 0, 3);
        body.SetColumnSpan(box, 2);

        var who = new Label { Text = "Size nasıl ulaşalım?", Dock = DockStyle.Fill, Margin = Padding.Empty, TextAlign = ContentAlignment.BottomLeft, Font = new Font("Segoe UI Semibold", 10F) };
        body.Controls.Add(who, 0, 4);
        body.SetColumnSpan(who, 2);
        var saved = ContactInfo.Load();
        body.Controls.Add(Field(_name, saved.Name, new Padding(0, 6, 6, 0), 5), 0, 5);
        body.Controls.Add(Field(_contact, saved.Contact, new Padding(6, 6, 0, 0), 6), 1, 5);

        _send.Dock = DockStyle.Fill;
        _send.Margin = new Padding(0, 12, 0, 0);
        _send.TabIndex = 7;
        _send.Click += async (_, _) => await SendTicketAsync();
        body.Controls.Add(_send, 0, 6);
        body.SetColumnSpan(_send, 2);

        _result.Dock = DockStyle.Fill;
        _result.Margin = Padding.Empty;
        _result.TextAlign = ContentAlignment.MiddleLeft;
        _result.Font = new Font("Segoe UI", 9F);
        body.Controls.Add(_result, 0, 7);
        body.SetColumnSpan(_result, 2);

        _tracker.Dock = DockStyle.Fill;
        _tracker.Margin = Padding.Empty;
        body.Controls.Add(_tracker, 0, 8);
        body.SetColumnSpan(_tracker, 2);

        Controls.Add(body);
        Controls.Add(_header);
        UpdateQuestion();
        ResumeLayout(true);
    }

    private static RoundedPanel Field(TextBox input, string text, Padding margin, int tabIndex)
    {
        input.Dock = DockStyle.Fill;
        input.BorderStyle = BorderStyle.None;
        input.MaxLength = ContactInfo.MaxLength;
        input.BackColor = Color.White;
        input.ForeColor = Palette.Ink;
        input.Text = text;
        var box = new RoundedPanel { Dock = DockStyle.Fill, Margin = margin, Padding = new Padding(12, 9, 10, 6), TabIndex = tabIndex, Cursor = Cursors.IBeam };
        box.Controls.Add(input);
        box.Click += (_, _) => input.Focus();
        input.GotFocus += (_, _) => box.Highlighted = true;
        input.LostFocus += (_, _) => box.Highlighted = false;
        return box;
    }

    private void LoadIcon()
    {
        try
        {
            string exePath = Environment.ProcessPath ?? "";
            if (File.Exists(exePath) && Icon.ExtractAssociatedIcon(exePath) is { } icon) Icon = icon;
            string iconFile = Path.Combine(AppContext.BaseDirectory, "app.ico");
            if (File.Exists(iconFile))
            {
                using var large = new Icon(iconFile, 128, 128);
                _header.Logo = large.ToBitmap();
            }
            else _header.Logo = Icon?.ToBitmap();
        }
        catch
        {
            // Logo gösterilemese de form kullanılabilir
        }
    }

    private void UpdateQuestion()
    {
        _question.Text = _issue.Checked ? "Sorunu kısaca anlatın" : "Hangi programa ihtiyacınız var?";
        _message.PlaceholderText = _issue.Checked ? "Örneğin: Yazıcı çıktı almıyor" : "Örneğin: AutoCAD 2026";
        _message.AccessibleName = _question.Text;
        _categoryRow.Visible = _issue.Checked;
        if (!_issue.Checked && _categoryHeight.Height > 0)
        {
            _fullCategoryHeight = _categoryHeight.Height;
            _categoryHeight.Height = 0;
        }
        else if (_issue.Checked && _categoryHeight.Height == 0) _categoryHeight.Height = _fullCategoryHeight;
    }

    private void ShowResult(string text, Color color)
    {
        _result.ForeColor = color;
        _result.Text = text;
    }

    /// <summary>İstemci başlıklarını değiştirmez; durum sorgusu ile gönderim aynı anda çalışabilir.</summary>
    private HttpRequestMessage CreateRequest(HttpMethod method, string path)
    {
        var request = new HttpRequestMessage(method, $"{_appSettings.ServerUrl}/api/Agent/{path}");
        request.Headers.Add("X-Agent-Token", _appSettings.Token);
        return request;
    }

    private async Task SendTicketAsync()
    {
        var category = _categories.FirstOrDefault(c => c.Checked);
        if (_issue.Checked && category == null)
        {
            ShowResult("Önce arıza türünü seçin.", Palette.Bad);
            return;
        }
        string text = _message.Text.Trim();
        if (text.Length == 0)
        {
            ShowResult(_issue.Checked ? "Önce sorunu yazın." : "Önce istediğiniz programın adını yazın.", Palette.Bad);
            _message.Focus();
            return;
        }
        var contact = new ContactInfo(_name.Text.Trim(), _contact.Text.Trim());
        if (contact.Name.Length == 0 || contact.Contact.Length == 0)
        {
            ShowResult(contact.Name.Length == 0 ? "Adınızı ve soyadınızı yazın." : "Oda numaranızı veya telefonunuzu yazın.", Palette.Bad);
            (contact.Name.Length == 0 ? _name : _contact).Focus();
            return;
        }
        if (string.IsNullOrEmpty(_appSettings.Token))
        {
            ShowResult("Bu bilgisayar henüz Bilgi İşlem tarafından onaylanmadı. Onaylanınca gönderebilirsiniz.", Palette.Bad);
            return;
        }

        SetSending(true);
        ShowResult("", Palette.Muted);
        try
        {
            using var request = CreateRequest(HttpMethod.Post, "ticket");
            request.Content = JsonContent.Create(new
            {
                TicketType = _issue.Checked ? "HardwareIssue" : "SoftwareRequest",
                Category = _issue.Checked ? category?.Key : null,
                Message = text,
                ReporterName = contact.Name,
                ReporterContact = contact.Contact
            });
            using var response = await _httpClient.SendAsync(request);
            if (response.IsSuccessStatusCode)
            {
                contact.Save();
                _message.Clear();
                foreach (var button in _categories) button.Checked = false;
                _send.Caption = SendButton.DefaultCaption;
                ShowResult("Talebiniz Bilgi İşlem'e ulaştı. Durumunu aşağıdan izleyebilirsiniz.", Palette.Ok);
                _onTicketSent?.Invoke();
                await FetchCurrentTicketStatus();
            }
            else
            {
                _send.Caption = "Yeniden dene";
                ShowResult(response.StatusCode == HttpStatusCode.Unauthorized
                    ? "Bu bilgisayar henüz onaylı değil. Yazdıklarınız duruyor, onaydan sonra yeniden deneyin."
                    : "Gönderilemedi. Yazdıklarınız duruyor, biraz sonra yeniden deneyin.", Palette.Bad);
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            _send.Caption = "Yeniden dene";
            _header.SetConnection(false, "Sunucuya ulaşılamıyor");
            ShowResult("Sunucuya ulaşılamadı. Ağ bağlantınızı kontrol edip yeniden deneyin. Yazdıklarınız duruyor.", Palette.Bad);
        }
        finally
        {
            SetSending(false);
        }
    }

    private void SetSending(bool sending)
    {
        _send.Loading = sending;
        _message.ReadOnly = _name.ReadOnly = _contact.ReadOnly = sending;
        _issue.Enabled = _software.Enabled = _categoryRow.Enabled = !sending;
    }

    private async Task FetchCurrentTicketStatus()
    {
        if (_checking) return;
        if (string.IsNullOrEmpty(_appSettings.Token))
        {
            _header.SetConnection(false, "Onay bekleniyor");
            return;
        }

        _checking = true;
        try
        {
            using var request = CreateRequest(HttpMethod.Get, "ticket-status");
            using var response = await _httpClient.SendAsync(request);
            if (!response.IsSuccessStatusCode)
            {
                _header.SetConnection(false, response.StatusCode == HttpStatusCode.Unauthorized ? "Onay bekleniyor" : "Sunucu yanıt vermiyor");
                return;
            }

            _header.SetConnection(true, "Bağlı");
            var result = await response.Content.ReadFromJsonAsync<TicketStatusResponse>();
            if (result is not { HasTicket: true }) return;

            _trackerHeight.Height = LogicalToDeviceUnits(108);
            _tracker.SetTicket(result);
            if (result.Status == _lastTicketStatus) return;

            // İlk sorguda eski durum bilinmez, bildirim gösterilmez
            bool known = _lastTicketStatus.Length > 0;
            _lastTicketStatus = result.Status;
            if (!known) return;
            if (result.Status == "InProgress")
                _showBalloonNotification?.Invoke("Talebinizle ilgileniliyor", "Bilgi İşlem talebinizi aldı.");
            else if (result.Status == "Completed")
                _showBalloonNotification?.Invoke("Talebiniz tamamlandı", "Sorun sürüyorsa yeni bir talep gönderebilirsiniz.");
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        {
            _header.SetConnection(false, "Sunucuya ulaşılamıyor");
        }
        finally
        {
            _checking = false;
        }
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        // Görev Yöneticisi'nin kapatma isteği de pencereyi yalnızca gizler; yoksa pencere bir daha açılamaz
        if (e.CloseReason is CloseReason.UserClosing or CloseReason.TaskManagerClosing)
        {
            e.Cancel = true;
            Hide(); // X düğmesi uygulamayı kapatmaz, saat yanındaki simge kalır
        }
        base.OnFormClosing(e);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _statusTimer.Dispose();
        base.Dispose(disposing);
    }
}

public class TicketStatusResponse
{
    public bool HasTicket { get; set; }
    public string Title { get; set; } = "";
    public string Message { get; set; } = "";
    public string Status { get; set; } = "";
    public DateTime CreatedAt { get; set; }
}
