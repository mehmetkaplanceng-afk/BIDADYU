using System.Runtime.InteropServices;

namespace BIDADYUSunucu;

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        Application.SetHighDpiMode(HighDpiMode.SystemAware);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        // Tek kopya çalışır; ikinci kez açılınca çalışan kopyanın penceresi öne gelir
        using var showSignal = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\BIDADYUSunucu", out var isFirst);
        if (!isFirst)
        {
            AllowSetForegroundWindow(-1);
            showSignal.Set();
            return;
        }

        if (DockerServer.FindFolder(AppContext.BaseDirectory) is not { } folder)
        {
            MessageBox.Show("docker-compose.yml bulunamadı. BIDADYUSunucu.exe dosyasını BİDADYU proje klasörünün içine koyup oradan çalıştırın.", "BİDADYU Sunucu", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        using var tray = new NotifyIcon { Text = "BİDADYU Sunucu", Icon = Icon.ExtractAssociatedIcon(Environment.ProcessPath!), Visible = true };
        using var form = new ServerForm(new DockerServer(folder), (title, text, icon) => tray.ShowBalloonTip(4000, title, text, icon));

        void Open()
        {
            form.Show();
            form.WindowState = FormWindowState.Normal;
            form.Activate();
        }

        var menu = new ContextMenuStrip();
        menu.Items.Add("Durumu göster", null, (_, _) => Open());
        menu.Items.Add("Paneli aç", null, (_, _) => ServerForm.OpenPanel());
        menu.Items.Add("-");
        menu.Items.Add("Çıkış (sunucu çalışmaya devam eder)", null, (_, _) => Application.Exit());
        tray.ContextMenuStrip = menu;
        tray.DoubleClick += (_, _) => Open();

        _ = form.Handle; // pencere gizliyken de zamanlayıcı ve iletiler çalışsın
        var ui = SynchronizationContext.Current ?? new WindowsFormsSynchronizationContext();
        ThreadPool.RegisterWaitForSingleObject(showSignal, (_, _) => ui.Post(_ => Open(), null), null, Timeout.Infinite, executeOnlyOnce: false);

        if (!args.Contains("--sessiz")) Open();
        ui.Post(_ => _ = form.BeginAsync(), null);
        Application.Run();
        tray.Visible = false;
    }

    [DllImport("user32.dll")] private static extern bool AllowSetForegroundWindow(int processId);
}
