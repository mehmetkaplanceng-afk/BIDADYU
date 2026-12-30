using System.Globalization;
using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace BIDADYUSunucu;

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        // Sunucu kodu Docker'daki gibi kültürden bağımsız çalışsın (Türkçe'de I/ı dönüşümü farklıdır)
        CultureInfo.CurrentCulture = CultureInfo.DefaultThreadCurrentCulture = CultureInfo.InvariantCulture;
        var options = HostOptions.Parse(args);

        Application.SetHighDpiMode(HighDpiMode.SystemAware);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        // Tek kopya çalışır; ikinci kez açılınca çalışan kopyanın penceresi öne gelir
        using var showSignal = new EventWaitHandle(false, EventResetMode.AutoReset, $@"Local\{options.InstanceName}", out var isFirst);
        if (!isFirst)
        {
            AllowSetForegroundWindow(-1);
            showSignal.Set();
            return;
        }

        var server = new LocalServer(options);
        using var tray = new NotifyIcon { Text = "BİDADYU Sunucu", Icon = Icon.ExtractAssociatedIcon(Environment.ProcessPath!), Visible = true };
        using var form = new ServerForm(server, (title, text, icon) => tray.ShowBalloonTip(4000, title, text, icon));

        void Open()
        {
            form.Show();
            form.WindowState = FormWindowState.Normal;
            form.Activate();
        }

        var menu = new ContextMenuStrip();
        menu.Items.Add("Durumu göster", null, (_, _) => Open());
        menu.Items.Add("Paneli aç", null, (_, _) => form.OpenPanel());
        var undo = menu.Items.Add("Taşımadan önceki kayıtlarla devam et…", null, (_, _) =>
        {
            Open();
            form.UndoMove();
        });
        var second = menu.Items.Add("İkinci yedek klasörü…", null, (_, _) =>
        {
            Open();
            form.ChooseSecondFolder();
        });
        menu.Opening += (_, _) =>
        {
            undo.Visible = server.Move.NewAddress != null;
            second.Visible = server.Installed && !undo.Visible;
        };
        menu.Items.Add("-");
        menu.Items.Add("Sunucuyu durdur ve çık", null, async (_, _) =>
        {
            Open();
            if (await form.StopForExitAsync()) Application.Exit();
        });
        tray.ContextMenuStrip = menu;
        tray.DoubleClick += (_, _) => Open();

        _ = form.Handle; // pencere gizliyken de zamanlayıcı ve iletiler çalışsın
        var ui = SynchronizationContext.Current ?? new WindowsFormsSynchronizationContext();
        ThreadPool.RegisterWaitForSingleObject(showSignal, (_, _) => ui.Post(_ => Open(), null), null, Timeout.Infinite, executeOnlyOnce: false);

        // Windows kapanırken veritabanı düzgün kapansın
        SystemEvents.SessionEnding += (_, _) => Task.Run(server.StopAsync).Wait(TimeSpan.FromSeconds(4));

        if (!args.Contains("--sessiz")) Open();
        ui.Post(_ => _ = form.BeginAsync(), null);
        Application.Run();
        tray.Visible = false;
    }

    [DllImport("user32.dll")] private static extern bool AllowSetForegroundWindow(int processId);
}
