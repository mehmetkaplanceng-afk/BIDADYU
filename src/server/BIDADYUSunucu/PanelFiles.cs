using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Net.Http.Headers;

namespace BIDADYUSunucu;

/// <summary>EXE'ye gömülü paneli sunar. Docker kurulumundaki docker/site.conf ile aynı kurallar: biri değişirse diğeri de değişmeli.</summary>
internal sealed class PanelFiles
{
    // Google adresleri yalnızca reCAPTCHA içindir. Ant Design stilleri sayfaya satır içi yazar.
    private const string Policy = "default-src 'self'; script-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/; frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/; connect-src 'self' https://www.google.com/recaptcha/; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
    private const string Prefix = "panel/";

    private sealed record Entry(byte[] Body, byte[]? Compressed, string Type, string Tag);

    private readonly Assembly _assembly = typeof(PanelFiles).Assembly;
    private readonly Dictionary<string, Lazy<Entry>> _files;

    public PanelFiles() => _files = _assembly.GetManifestResourceNames()
        .Where(name => name.StartsWith(Prefix, StringComparison.Ordinal))
        .ToDictionary(name => "/" + name[Prefix.Length..].Replace('\\', '/'), name => new Lazy<Entry>(() => Load(name)), StringComparer.Ordinal);

    public void Use(WebApplication app) => app.Use(async (context, next) =>
    {
        // Bu başlıkları Docker'da nginx yazar. Burada arada nginx yok; gelen değer uydurmadır.
        context.Request.Headers.Remove("X-Real-IP");
        context.Request.Headers.Remove("X-Forwarded-Proto");

        var headers = context.Response.Headers;
        headers.ContentSecurityPolicy = Policy;
        headers.XContentTypeOptions = "nosniff";
        headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
        headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";

        var path = context.Request.Path;
        if (path.StartsWithSegments("/api") || path.StartsWithSegments("/health")) await next();
        else await SendAsync(context, path.Value ?? "/");
    });

    private async Task SendAsync(HttpContext context, string path)
    {
        var response = context.Response;
        var isHead = HttpMethods.IsHead(context.Request.Method);
        if (!isHead && !HttpMethods.IsGet(context.Request.Method))
        {
            response.StatusCode = StatusCodes.Status405MethodNotAllowed;
            return;
        }

        var isAsset = path.StartsWith("/assets/", StringComparison.Ordinal);
        if (!_files.TryGetValue(path, out var file))
        {
            if (isAsset) // eksik asset için index.html değil 404 dönsün
            {
                response.StatusCode = StatusCodes.Status404NotFound;
                return;
            }
            file = _files["/index.html"];
        }

        var entry = file.Value;
        // Asset adları içeriğe göre değişir; diğerleri her açılışta yeniden denetlenir
        response.Headers.CacheControl = isAsset ? "public, max-age=31536000" : "no-cache";
        response.Headers.ETag = entry.Tag;
        if (entry.Compressed != null) response.Headers.Vary = HeaderNames.AcceptEncoding;
        if (context.Request.Headers.IfNoneMatch.ToString().Contains(entry.Tag, StringComparison.Ordinal))
        {
            response.StatusCode = StatusCodes.Status304NotModified;
            return;
        }

        var body = entry.Body;
        if (entry.Compressed != null && context.Request.Headers.AcceptEncoding.ToString().Contains("gzip", StringComparison.OrdinalIgnoreCase))
        {
            body = entry.Compressed;
            response.Headers.ContentEncoding = "gzip";
        }
        response.ContentType = entry.Type;
        response.ContentLength = body.Length;
        if (!isHead) await response.Body.WriteAsync(body, context.RequestAborted);
    }

    private Entry Load(string name)
    {
        using var stream = _assembly.GetManifestResourceStream(name)!;
        var body = new byte[stream.Length];
        stream.ReadExactly(body);
        if (!new FileExtensionContentTypeProvider().TryGetContentType(name, out var type)) type = "application/octet-stream";

        byte[]? compressed = null;
        if (body.Length >= 1024 && !type.StartsWith("image/png", StringComparison.Ordinal))
        {
            using var buffer = new MemoryStream();
            using (var gzip = new GZipStream(buffer, CompressionLevel.Optimal)) gzip.Write(body);
            compressed = buffer.ToArray();
        }
        if (type.StartsWith("text/", StringComparison.Ordinal)) type += "; charset=utf-8";
        return new(body, compressed, type, $"\"{Convert.ToHexString(SHA256.HashData(body), 0, 8)}\"");
    }
}
