using System.Text.Json.Serialization;
using BIDADYUManagement.Infrastructure.Services;

namespace BIDADYUManagement.Api.Security;

public enum RecaptchaResult { Passed, Failed, InvalidSecret, Unavailable }

/// <summary>Google reCAPTCHA v2 doğrulaması. Panelde anahtar kayıtlı değilse kapalıdır.</summary>
public class RecaptchaVerifier
{
    private readonly HttpClient _httpClient;
    private readonly SettingsStore _settings;
    private readonly ILogger<RecaptchaVerifier> _logger;
    private readonly bool _disabled;

    public RecaptchaVerifier(HttpClient httpClient, SettingsStore settings, IConfiguration configuration, ILogger<RecaptchaVerifier> logger)
    {
        _httpClient = httpClient;
        _settings = settings;
        _logger = logger;
        // Anahtarlar bozulursa panele girilemez; bu ayar dışarıdan kapatmak içindir
        _disabled = configuration.GetValue<bool>("Recaptcha:Disabled");
    }

    /// <summary>Kapalıysa null</summary>
    public async Task<RecaptchaSettings?> GetSettingsAsync() => _disabled ? null : await _settings.GetAsync<RecaptchaSettings>();

    public async Task<RecaptchaResult> VerifyAsync(string? response) =>
        await GetSettingsAsync() is { } settings ? await VerifyAsync(settings.SecretKey, response) : RecaptchaResult.Passed;

    public async Task<RecaptchaResult> VerifyAsync(string secretKey, string? response)
    {
        if (string.IsNullOrWhiteSpace(response)) return RecaptchaResult.Failed;
        try
        {
            using var content = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["secret"] = secretKey,
                ["response"] = response
            });
            using var reply = await _httpClient.PostAsync("https://www.google.com/recaptcha/api/siteverify", content);
            reply.EnsureSuccessStatusCode();
            var body = await reply.Content.ReadFromJsonAsync<SiteVerifyResponse>();
            if (body?.Success == true) return RecaptchaResult.Passed;

            var errors = body?.ErrorCodes ?? [];
            _logger.LogWarning("reCAPTCHA reddedildi: {Errors}", string.Join(", ", errors));
            return errors.Contains("invalid-input-secret") ? RecaptchaResult.InvalidSecret : RecaptchaResult.Failed;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        {
            _logger.LogError(ex, "reCAPTCHA hizmetine ulaşılamadı.");
            return RecaptchaResult.Unavailable;
        }
    }

    private sealed record SiteVerifyResponse(
        [property: JsonPropertyName("success")] bool Success,
        [property: JsonPropertyName("error-codes")] string[]? ErrorCodes);
}
