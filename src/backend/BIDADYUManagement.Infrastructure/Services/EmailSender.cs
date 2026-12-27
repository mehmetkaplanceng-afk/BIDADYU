using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Logging;
using MimeKit;

namespace BIDADYUManagement.Infrastructure.Services;

/// <summary>Panelde kayıtlı SMTP ayarlarıyla düz metin e-posta gönderir; ayar yoksa kapalıdır.</summary>
public class EmailSender
{
    private readonly SettingsStore _settings;
    private readonly ILogger<EmailSender> _logger;

    public EmailSender(SettingsStore settings, ILogger<EmailSender> logger)
    {
        _settings = settings;
        _logger = logger;
    }

    public Task<EmailSettings?> GetSettingsAsync() => _settings.GetAsync<EmailSettings>();

    /// <summary>
    /// Arka planda gönderir. İstek beklemez; böylece yanıt süresi adresin kayıtlı olup olmadığını göstermez.
    /// </summary>
    public async Task QueueAsync(string to, string subject, string body)
    {
        if (string.IsNullOrWhiteSpace(to) || await GetSettingsAsync() is not { } settings) return;
        _ = Task.Run(async () =>
        {
            try
            {
                await SendAsync(settings, to, subject, body);
                _logger.LogInformation("E-posta gönderildi: {Subject}", subject);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "E-posta gönderilemedi: {Subject}", subject);
            }
        });
    }

    public async Task SendAsync(EmailSettings settings, string to, string subject, string body)
    {
        using var message = new MimeMessage();
        message.From.Add(new MailboxAddress("BİDADYU", settings.From));
        message.To.Add(MailboxAddress.Parse(to));
        message.Subject = subject;
        message.Body = new TextPart("plain") { Text = body };

        // Şifre gönderilecekse bağlantı mutlaka şifreli olmalı
        var security = settings.Port == 465 ? SecureSocketOptions.SslOnConnect
            : settings.Username.Length == 0 ? SecureSocketOptions.StartTlsWhenAvailable
            : SecureSocketOptions.StartTls;

        using var client = new SmtpClient { Timeout = 15_000 };
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        await client.ConnectAsync(settings.Host, settings.Port, security, timeout.Token);
        if (settings.Username.Length > 0) await client.AuthenticateAsync(settings.Username, settings.Password, timeout.Token);
        await client.SendAsync(new MailKit.SendRequest(message), timeout.Token);
        await client.DisconnectAsync(true, timeout.Token);
    }
}
