using BIDADYUAgent;

namespace BIDADYUSunucu;

/// <summary>Eski sunucunun adresini ve panelden alınan taşıma kodunu sorar.</summary>
internal sealed class MoveDialog : Form
{
    private readonly TextBox _address = new(), _code = new();

    public string Address => _address.Text;
    public string Code => _code.Text;

    public MoveDialog(string address)
    {
        AutoScaleDimensions = new SizeF(96F, 96F);
        AutoScaleMode = AutoScaleMode.Dpi;
        Text = "Sunucuyu bu bilgisayara taşı";
        Font = new Font("Segoe UI", 9.5F);
        BackColor = Palette.Surface;
        ForeColor = Palette.Ink;
        ClientSize = new Size(460, 356);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        StartPosition = FormStartPosition.CenterParent;
        MaximizeBox = MinimizeBox = ShowInTaskbar = false;

        var body = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(20, 16, 20, 16), ColumnCount = 1, RowCount = 6 };
        foreach (var height in new[] { 142, 24, 36, 24, 36 }) body.RowStyles.Add(new RowStyle(SizeType.Absolute, height));
        body.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        body.Controls.Add(new Label
        {
            Dock = DockStyle.Fill,
            Text = "1. Panele SuperAdmin hesabıyla girin.\n2. Ayarlar > Sunucuyu taşı bölümünden kod alın.\n3. Kodu buraya yazın.\n\nTaşıma sırasında panel birkaç dakika kapalı kalır. Bittiğinde eski sunucu durur, kayıtları orada da saklanır.",
        });
        body.Controls.Add(new Label { Text = "Eski sunucunun adresi", Dock = DockStyle.Fill });
        _address.Text = address;
        _address.Dock = DockStyle.Top;
        _address.AccessibleName = "Eski sunucunun adresi";
        body.Controls.Add(_address);
        body.Controls.Add(new Label { Text = "Taşıma kodu", Dock = DockStyle.Fill });
        _code.Dock = DockStyle.Top;
        _code.CharacterCasing = CharacterCasing.Upper;
        _code.AccessibleName = "Taşıma kodu";
        body.Controls.Add(_code);

        var buttons = new FlowLayoutPanel { Dock = DockStyle.Bottom, FlowDirection = FlowDirection.RightToLeft, Height = 38 };
        var ok = new Button { Text = "Taşı", DialogResult = DialogResult.OK, Size = new Size(110, 32) };
        var cancel = new Button { Text = "Vazgeç", DialogResult = DialogResult.Cancel, Size = new Size(110, 32) };
        buttons.Controls.Add(ok);
        buttons.Controls.Add(cancel);
        body.Controls.Add(buttons);
        Controls.Add(body);
        AcceptButton = ok;
        CancelButton = cancel;
        Shown += (_, _) => (address.Length > 0 ? _code : _address).Focus();
    }
}
