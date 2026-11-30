using System.Net;

namespace NexaHR.Infrastructure.Services.Jira;

internal static class JiraHttpClientFactory
{
    internal static HttpClientHandler CreateHandler()
    {
        return new HttpClientHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            UseProxy = false,
            AutomaticDecompression =
                DecompressionMethods.GZip |
                DecompressionMethods.Deflate |
                DecompressionMethods.Brotli
        };
    }
}
