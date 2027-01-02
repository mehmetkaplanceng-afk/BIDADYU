using BIDADYUAgent;
using System.Runtime.InteropServices;
using Microsoft.Extensions.Options;

if (args.Contains(InstallerService.RunArgument))
{
    await InstallerService.RunAsync(args);
    return 0;
}
if (args.Contains(InstallerService.InstallArgument) || args.Contains(InstallerService.RemoveArgument)) return InstallerService.Manage(args);

var updating = args.Contains(Updater.Argument); // eski kopya, bu kopya çalışana kadar açık kalır

// Aynı oturumda tek kopya çalışır; ikinci kez açılınca çalışan kopyanın penceresi öne gelir
EventWaitHandle showSignal;
try
{
    showSignal = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\BIDADYUAgent", out var isFirst);
    if (!isFirst && !updating)
    {
        AllowSetForegroundWindow(-1);
        showSignal.Set();
        return 0;
    }
}
catch (UnauthorizedAccessException)
{
    return 0; // çalışan kopya yönetici olarak açılmış
}

// Windows Forms + Background Service birlikte çalışacak şekilde Application başlatılır
Application.EnableVisualStyles();
Application.SetCompatibleTextRenderingDefault(false);

// Varsayılanlar konsol günlüğü ile dosya izleyicileri de açar; burada yalnızca uyarılar Windows olay günlüğüne yazılır
var builder = Host.CreateEmptyApplicationBuilder(new HostApplicationBuilderSettings { Args = args });
builder.Configuration.AddJsonFile(Path.Combine(AppContext.BaseDirectory, "appsettings.json"), optional: true);
builder.Logging.SetMinimumLevel(LogLevel.Warning).AddEventLog();
builder.Services.Configure<AppSettings>(builder.Configuration.GetSection("AppSettings"));
builder.Services.AddHttpClient();
builder.Services.ConfigureHttpClientDefaults(http => http.ConfigurePrimaryHttpMessageHandler(ServerTrust.CreateHandler).RemoveAllLoggers());
builder.Services.AddHostedService<Worker>();
builder.Services.AddHostedService<ScreenShare>();

var host = builder.Build();

// Tray uygulamasını ayrı Thread'de çalıştır (WinForms STA gerektirir)
SupportForm? supportForm = null;
NotifyIcon? trayIcon = null;

await host.StartAsync(); // ayarlar bu sırada yüklenir

var appSettings = host.Services.GetRequiredService<IOptions<AppSettings>>().Value;
var httpClient = host.Services.GetRequiredService<IHttpClientFactory>().CreateClient();

var trayThread = new Thread(() =>
{
    Application.SetHighDpiMode(HighDpiMode.SystemAware);

    Icon customIcon = SystemIcons.Information;
    try
    {
        string exePath = System.Diagnostics.Process.GetCurrentProcess().MainModule?.FileName ?? "";
        if (!string.IsNullOrEmpty(exePath) && File.Exists(exePath))
        {
            var extracted = Icon.ExtractAssociatedIcon(exePath);
            if (extracted != null) customIcon = extracted;
        }
    }
    catch { }

    trayIcon = new NotifyIcon
    {
        Text = $"BIDADYU Agent — {Environment.MachineName}",
        Visible = true,
        Icon = customIcon,
    };

    supportForm = new SupportForm(httpClient, appSettings, () =>
    {
        trayIcon.ShowBalloonTip(3000, "Talebiniz gönderildi", "Bilgi İşlem'e ulaştı.", ToolTipIcon.Info);
    }, (title, message) =>
    {
        trayIcon.ShowBalloonTip(4000, title, message, ToolTipIcon.Info);
    });

    void OpenMainWindow()
    {
        supportForm.Show();
        supportForm.WindowState = FormWindowState.Normal;
        supportForm.Activate();
    }

    var contextMenu = new ContextMenuStrip();
    contextMenu.Items.Add("Destek formunu aç", null, (s, e) =>
    {
        OpenMainWindow();
    });
    contextMenu.Items.Add("-");
    contextMenu.Items.Add("Bilgisayar bilgisi", null, (s, e) =>
    {
        string devIdShort = !string.IsNullOrEmpty(appSettings.DeviceId) && appSettings.DeviceId.Length >= 8 
            ? appSettings.DeviceId.Substring(0, 8).ToUpper() 
            : (appSettings.DeviceId?.ToUpper() ?? "YENİ");
        MessageBox.Show(
            $"Bilgisayar adı: {Environment.MachineName}\nCihaz ID: #{devIdShort}\nSunucu: {appSettings.ServerUrl}",
            "BİDADYU Agent", MessageBoxButtons.OK, MessageBoxIcon.Information);
    });
    var install = contextMenu.Items.Add("Program kurma hizmetini kur (yönetici)…", null, (s, e) => _ = Task.Run(() => InstallerService.Manage([InstallerService.InstallArgument])));
    contextMenu.Opening += (s, e) => install.Visible = !InstallerService.Ready;
    contextMenu.Items.Add("-");
    contextMenu.Items.Add("Çıkış", null, (s, e) =>
    {
        trayIcon.Visible = false;
        showSignal.Dispose(); // kapanış sürerken yeniden açılırsa yeni kopya başlayabilsin
        host.StopAsync();
        Application.Exit();
    });

    trayIcon.ContextMenuStrip = contextMenu;
    trayIcon.DoubleClick += (s, e) =>
    {
        OpenMainWindow();
    };

    if (!updating) OpenMainWindow();
    else _ = supportForm.Handle;
    var ui = new WindowsFormsSynchronizationContext();
    ThreadPool.RegisterWaitForSingleObject(showSignal, (_, _) => ui.Post(_ => OpenMainWindow(), null), null, Timeout.Infinite, executeOnlyOnce: false);
    host.Services.GetRequiredService<IHostApplicationLifetime>().ApplicationStopping.Register(() => trayIcon.Visible = false);
    if (!updating) trayIcon.ShowBalloonTip(2000, "BİDADYU Agent çalışıyor",
        "Arıza bildirmek veya program istemek için saatin yanındaki simgeye çift tıklayın.", ToolTipIcon.Info);

    Application.Run(); // WinForms mesaj döngüsü
});

trayThread.SetApartmentState(ApartmentState.STA);
trayThread.IsBackground = true;
trayThread.Start();

await host.WaitForShutdownAsync();
return 0;

[DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int processId);
