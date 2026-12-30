using System.Drawing;
using System.Drawing.Drawing2D;
using System.Net;
using System.Net.Http.Json;

namespace BIDADYUAgent;

/// <summary>Bilgisayarı kullanan kişinin arıza bildirdiği veya program istediği pencere.</summary>
public class SupportForm : Form
{
    private const int MaxMessage = 2000;

    private readonly HttpClient _httpClient;
    private readonly AppSettings _appSettings;
    private readonly Action _onTicketSent;
    private readonly Action<string, string>? _showBalloonNotification;
    private string _lastTicketStatus = "";

    private readonly HeaderPanel _header = new();
    private readonly ChoiceCard _issue = new("\uE90F", "Arıza bildir", "Bilgisayar, yazıcı, ekran veya internet sorunu");
    private readonly ChoiceCard _software = new("\uE896", "Yazılım talep et", "Kurulmasını istediğiniz bir program");
    private readonly Label _question = new();
    private readonly TextBox _message = new();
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
        ClientSize = new Size(520, 652);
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
            RowCount = 6,
            Padding = new Padding(20, 16, 20, 18),
            BackColor = Palette.Ground,
        };
        body.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        body.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        body.RowStyles.Add(new RowStyle(SizeType.Absolute, 122));
        body.RowStyles.Add(new RowStyle(SizeType.Absolute, 34));
        body.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        body.RowStyles.Add(new RowStyle(SizeType.Absolute, 58));
        body.RowStyles.Add(new RowStyle(SizeType.Absolute, 44));
        body.RowStyles.Add(new RowStyle(SizeType.Absolute, 142));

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

        _question.Dock = DockStyle.Fill;
        _question.Margin = Padding.Empty;
        _question.TextAlign = ContentAlignment.BottomLeft;
        _question.Font = new Font("Segoe UI Semibold", 10F);
        _question.TabIndex = 2;
        body.Controls.Add(_question, 0, 1);
        body.SetColumnSpan(_question, 2);

        _message.Dock = DockStyle.Fill;
        _message.Multiline = true;
        _message.AcceptsReturn = true;
        _message.ScrollBars = ScrollBars.Vertical;
        _message.BorderStyle = BorderStyle.None;
        _message.MaxLength = MaxMessage;
        _message.BackColor = Color.White;
        _message.ForeColor = Palette.Ink;
        _message.TabIndex = 0;
        var box = new RoundedPanel { Dock = DockStyle.Fill, Margin = new Padding(0, 6, 0, 0), Padding = new Padding(12, 10, 6, 10), TabIndex = 3 };
        box.Controls.Add(_message);
        _message.GotFocus += (_, _) => box.Highlighted = true;
        _message.LostFocus += (_, _) => box.Highlighted = false;
        body.Controls.Add(box, 0, 2);
        body.SetColumnSpan(box, 2);

        _send.Dock = DockStyle.Fill;
        _send.Margin = new Padding(0, 12, 0, 0);
        _send.TabIndex = 4;
        _send.Click += async (_, _) => await SendTicketAsync();
        body.Controls.Add(_send, 0, 3);
        body.SetColumnSpan(_send, 2);

        _result.Dock = DockStyle.Fill;
        _result.Margin = Padding.Empty;
        _result.TextAlign = ContentAlignment.MiddleLeft;
        _result.Font = new Font("Segoe UI", 9F);
        body.Controls.Add(_result, 0, 4);
        body.SetColumnSpan(_result, 2);

        _tracker.Dock = DockStyle.Fill;
        _tracker.Margin = Padding.Empty;
        body.Controls.Add(_tracker, 0, 5);
        body.SetColumnSpan(_tracker, 2);

        Controls.Add(body);
        Controls.Add(_header);
        UpdateQuestion();
        ResumeLayout(true);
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
        string text = _message.Text.Trim();
        if (text.Length == 0)
        {
            ShowResult(_issue.Checked ? "Önce sorunu yazın." : "Önce istediğiniz programın adını yazın.", Palette.Bad);
            _message.Focus();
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
                Message = text
            });
            using var response = await _httpClient.SendAsync(request);
            if (response.IsSuccessStatusCode)
            {
                _message.Clear();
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
        _message.ReadOnly = sending;
        _issue.Enabled = _software.Enabled = !sending;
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
