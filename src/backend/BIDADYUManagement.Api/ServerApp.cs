using System.Threading.RateLimiting;
using BIDADYUManagement.Api.Controllers;
using BIDADYUManagement.Api.Security;
using BIDADYUManagement.Application.Auth.Services;
using BIDADYUManagement.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Serilog;
using Serilog.Settings.Configuration;

namespace BIDADYUManagement.Api;

/// <summary>Sunucunun tamamı. Docker'da Program.cs, ana bilgisayarda BİDADYU Sunucu uygulaması bunu çalıştırır.</summary>
public static class ServerApp
{
    /// <param name="configureFirst">Tüm ara katmanlardan önce çalışacak ekler (panel dosyaları, güvenlik başlıkları)</param>
    public static async Task<WebApplication> CreateAsync(
        WebApplicationBuilder builder,
        Action<LoggerConfiguration>? configureLogging = null,
        Action<WebApplication>? configureFirst = null)
    {
        // 1. Configure Serilog
        var logging = new LoggerConfiguration()
            .ReadFrom.Configuration(builder.Configuration, new ConfigurationReaderOptions(typeof(ConsoleLoggerConfigurationExtensions).Assembly))
            .Enrich.FromLogContext()
            .WriteTo.Console();
        configureLogging?.Invoke(logging);
        Log.Logger = logging.CreateLogger();

        builder.Host.UseSerilog();

        // 2. Add services to the container
        builder.Services.AddControllers().AddJsonOptions(options =>
        {
            options.JsonSerializerOptions.ReferenceHandler = System.Text.Json.Serialization.ReferenceHandler.IgnoreCycles;
        });
        builder.Services.AddEndpointsApiExplorer();
        builder.Services.AddSwaggerGen();

        builder.Services.AddScoped<BIDADYUManagement.Application.Auth.Services.ITokenService, BIDADYUManagement.Infrastructure.Services.TokenService>();
        builder.Services.AddScoped<BIDADYUManagement.Application.Auth.Services.IPasswordService, BIDADYUManagement.Infrastructure.Services.PasswordService>();
        builder.Services.AddScoped<BIDADYUManagement.Application.Common.Interfaces.IStorageService, BIDADYUManagement.Infrastructure.Services.LocalStorageService>();

        // Configure JWT Authentication
        var jwtSecret = builder.Configuration["JwtSettings:Secret"];
        if (string.IsNullOrWhiteSpace(jwtSecret) && builder.Environment.IsDevelopment())
        {
            // Geliştirmede her başlatmada yeni anahtar: oturumlar yeniden başlatınca kapanır.
            jwtSecret = Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(48));
            builder.Configuration["JwtSettings:Secret"] = jwtSecret;
        }
        if (jwtSecret is null || jwtSecret.Length < 32)
        {
            throw new InvalidOperationException("JwtSettings:Secret tanımlı değil veya 32 karakterden kısa.");
        }
        var key = System.Text.Encoding.UTF8.GetBytes(jwtSecret);

        builder.Services.AddAuthentication(Microsoft.AspNetCore.Authentication.JwtBearer.JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options =>
            {
                options.TokenValidationParameters = new Microsoft.IdentityModel.Tokens.TokenValidationParameters
                {
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = new Microsoft.IdentityModel.Tokens.SymmetricSecurityKey(key),
                    ValidateIssuer = true,
                    ValidIssuer = builder.Configuration["JwtSettings:Issuer"],
                    ValidateAudience = true,
                    ValidAudience = builder.Configuration["JwtSettings:Audience"],
                    ValidateLifetime = true,
                    ClockSkew = TimeSpan.Zero
                };
                // Kapatılan hesap ve değişen yetki, token süresinin dolmasını beklemeden geçerli olsun.
                // 401 alan panel oturumu yeniler; hesap açıksa yeni yetkileriyle devam eder.
                options.Events = new Microsoft.AspNetCore.Authentication.JwtBearer.JwtBearerEvents
                {
                    OnTokenValidated = async context =>
                    {
                        var principal = context.Principal!;
                        var userId = principal.GetUserId();
                        var user = await context.HttpContext.RequestServices.GetRequiredService<ApplicationDbContext>().Users
                            .Where(u => u.Id == userId && u.IsActive)
                            .Select(u => new { u.MustChangePassword, Roles = u.UserRoles.Select(ur => ur.Role.Name).ToList() })
                            .FirstOrDefaultAsync();
                        var tokenRoles = principal.FindAll(System.Security.Claims.ClaimTypes.Role).Select(c => c.Value);
                        if (user == null || !user.Roles.ToHashSet().SetEquals(tokenRoles)
                            || (user.MustChangePassword && !principal.HasClaim(ITokenService.MustChangePasswordClaim, "true")))
                        {
                            context.Fail("Hesap kapatılmış veya yetkileri değişmiş.");
                        }
                    }
                };
            });

        // 3. Configure Database
        builder.Services.AddDbContext<ApplicationDbContext>(options =>
        {
            options.UseSqlite(builder.Configuration.GetConnectionString("DefaultConnection"));
        });

        // 4. Giriş güvenliği. CORS bilerek kapalı: panel API'ye aynı adres üzerinden erişir.
        builder.Services.AddMemoryCache();
        builder.Services.AddSingleton<AgentPackages>();
        builder.Services.TryAddSingleton(new ServerMove()); // taşımayı yalnızca BİDADYU Sunucu uygulaması açar
        builder.Services.AddSingleton<LoginThrottle>();
        builder.Services.AddSingleton<ScreenSessions>();
        builder.Services.AddHostedService(services => services.GetRequiredService<ScreenSessions>());
        builder.Services.AddScoped<BIDADYUManagement.Infrastructure.Services.SettingsStore>();
        builder.Services.AddScoped<BIDADYUManagement.Infrastructure.Services.EmailSender>();
        builder.Services.AddHttpClient<RecaptchaVerifier>(client => client.Timeout = TimeSpan.FromSeconds(10));
        builder.Services.AddRateLimiter(options =>
        {
            options.AddPolicy(AuthController.RateLimitPolicy, context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 30, Window = TimeSpan.FromMinutes(1) }));
            options.AddPolicy(AgentController.RegisterPolicy, context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 30, Window = TimeSpan.FromMinutes(1) }));
            options.OnRejected = async (context, cancellationToken) =>
            {
                context.HttpContext.Response.StatusCode = StatusCodes.Status429TooManyRequests;
                await context.HttpContext.Response.WriteAsJsonAsync(
                    new { Message = "Çok fazla istek gönderildi. Bir dakika sonra yeniden deneyin." }, cancellationToken);
            };
        });

        var app = builder.Build();
        configureFirst?.Invoke(app);

        // 5. Configure the HTTP request pipeline
        if (app.Environment.IsDevelopment())
        {
            app.UseSwagger();
            app.UseSwaggerUI();
        }

        // Ekran izleme ve durum denetimi sık istek yapar; hatasız olanları günlüğü doldurmasın
        app.UseSerilogRequestLogging(options => options.GetLevel = (context, _, error) =>
            error != null || context.Response.StatusCode >= 500 ? Serilog.Events.LogEventLevel.Error
            : context.Request.Path.StartsWithSegments("/health") || context.Request.Path.StartsWithSegments("/api/Screen") || context.Request.Path.StartsWithSegments("/api/Agent/screen") ? Serilog.Events.LogEventLevel.Debug
            : Serilog.Events.LogEventLevel.Information);

        app.UseRateLimiter();
        app.UseAuthentication();

        // Kurulum şifresiyle açılan oturum, şifre değişene kadar yalnızca hesap işlemlerini yapabilir
        app.Use(async (context, next) =>
        {
            if (context.User.HasClaim(ITokenService.MustChangePasswordClaim, "true") && !context.Request.Path.StartsWithSegments("/api/Auth"))
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                await context.Response.WriteAsJsonAsync(new { Message = "Devam etmek için önce şifrenizi değiştirin." });
                return;
            }
            await next();
        });
        app.UseAuthorization();

        app.MapControllers();
        // Veritabanı okunamıyorsa da sağlıksız sayılır
        app.MapGet("/health", async (ApplicationDbContext db, CancellationToken cancellationToken) =>
        {
            try
            {
                await db.Users.AnyAsync(cancellationToken);
                return Results.Ok(new { status = "Healthy" });
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                return Results.Json(new { status = "Unhealthy" }, statusCode: StatusCodes.Status503ServiceUnavailable);
            }
        });

        // Apply migrations automatically on startup
        using (var scope = app.Services.CreateScope())
        {
            var services = scope.ServiceProvider;
            try
            {
                var context = services.GetRequiredService<ApplicationDbContext>();
                if (context.Database.IsRelational())
                {
                    context.Database.Migrate();
                }

                // Seed initial data
                await BIDADYUManagement.Infrastructure.Data.Seeders.DataSeeder.SeedAsync(
                    context,
                    builder.Configuration["Admin:InitialPassword"],
                    services.GetRequiredService<ILogger<WebApplication>>());
            }
            catch (Exception ex)
            {
                var logger = services.GetRequiredService<ILogger<WebApplication>>();
                logger.LogError(ex, "An error occurred while migrating the database.");
            }
        }

        return app;
    }
}
