using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.Jira;

internal sealed class JiraHttpTransport
{
    private const int MaximumResponseBytes =
        4 * 1024 * 1024;

    private static readonly HashSet<string> AllowedPaths =
        new(StringComparer.Ordinal)
        {
            "project",
            "user",
            "user/search",
            "search/jql"
        };

    private readonly HttpClient _httpClient;

    internal JiraHttpTransport(HttpClient httpClient)
    {
        _httpClient = httpClient;
    }

    internal async Task<JiraClientResult<JsonDocument>>
        GetAsync(
            JiraClientConfiguration configuration,
            string endpoint,
            string? pathSegment,
            IReadOnlyDictionary<string, string?> query,
            CancellationToken cancellationToken)
    {
        if (!AllowedPaths.Contains(endpoint))
        {
            return Failure(
                JiraErrorCodes.InvalidResponse);
        }

        if (endpoint == "project")
        {
            if (!configuration.IsProjectAuthorized(pathSegment))
            {
                return Failure(
                    JiraErrorCodes.Forbidden);
            }
        }
        else if (pathSegment is not null)
        {
            return Failure(
                JiraErrorCodes.InvalidResponse);
        }

        var relativePath = "rest/api/3/" + endpoint;

        if (pathSegment is not null)
        {
            relativePath += "/" +
                Uri.EscapeDataString(pathSegment);
        }

        var queryString = string.Join(
            "&",
            query
                .Where(item => item.Value is not null)
                .Select(item =>
                    Uri.EscapeDataString(item.Key)
                    + "="
                    + Uri.EscapeDataString(item.Value!)));

        if (queryString.Length > 0)
        {
            relativePath += "?" + queryString;
        }

        var uri = new Uri(
            configuration.GatewayBaseUri,
            relativePath);

        if (uri.Scheme != Uri.UriSchemeHttps
            || uri.Host != "api.atlassian.com"
            || !uri.IsDefaultPort
            || !uri.AbsolutePath.StartsWith(
                $"/ex/jira/{configuration.CloudId:D}/rest/api/3/",
                StringComparison.Ordinal))
        {
            return Failure(
                JiraErrorCodes.InvalidResponse);
        }

        var maximumAttempts =
            JiraIntegrationLimits.MaximumRetryAttempts;

        for (var attempt = 1;
             attempt <= maximumAttempts;
             attempt++)
        {
            cancellationToken.ThrowIfCancellationRequested();

            TimeSpan? retryDelay = null;

            using var timeout =
                CancellationTokenSource
                    .CreateLinkedTokenSource(
                        cancellationToken);

            timeout.CancelAfter(
                TimeSpan.FromSeconds(
                    JiraIntegrationLimits
                        .RequestTimeoutSeconds));

            try
            {
                using var request =
                    new HttpRequestMessage(
                        HttpMethod.Get, uri);

                var credentialBytes =
                    Encoding.UTF8.GetBytes(
                        configuration.Email + ":" +
                        configuration.ApiToken);

                try
                {
                    request.Headers.Authorization =
                        new AuthenticationHeaderValue(
                            "Basic",
                            Convert.ToBase64String(
                                credentialBytes));
                }
                finally
                {
                    System.Security.Cryptography
                        .CryptographicOperations
                        .ZeroMemory(credentialBytes);
                }

                request.Headers.Accept.Add(
                    new MediaTypeWithQualityHeaderValue(
                        "application/json"));

                using var response =
                    await _httpClient.SendAsync(
                        request,
                        HttpCompletionOption
                            .ResponseHeadersRead,
                        timeout.Token);

                var status = (int)response.StatusCode;

                if (response.IsSuccessStatusCode)
                {
                    return await ReadResponseAsync(
                        response,
                        timeout.Token);
                }

                if (response.StatusCode ==
                    HttpStatusCode.Unauthorized)
                {
                    return Failure(
                        JiraErrorCodes.AuthenticationFailed,
                        status);
                }

                if (response.StatusCode ==
                    HttpStatusCode.Forbidden)
                {
                    return Failure(
                        JiraErrorCodes.Forbidden,
                        status);
                }

                var retryable =
                    status == 429 ||
                    status == 502 ||
                    status == 503 ||
                    status == 504;

                if (!retryable ||
                    attempt == maximumAttempts)
                {
                    return Failure(
                        status == 429
                            ? JiraErrorCodes.RateLimited
                            : JiraErrorCodes.Unavailable,
                        status);
                }

                retryDelay = GetRetryDelay(
                    response,
                    attempt);

                if (retryDelay >
                    TimeSpan.FromSeconds(
                        JiraIntegrationLimits
                            .MaximumRetryDelaySeconds))
                {
                    return Failure(
                        status == 429
                            ? JiraErrorCodes.RateLimited
                            : JiraErrorCodes.Unavailable,
                        status);
                }
            }
            catch (OperationCanceledException)
                when (!cancellationToken
                    .IsCancellationRequested)
            {
                if (attempt == maximumAttempts)
                {
                    return Failure(
                        JiraErrorCodes.Timeout);
                }

                retryDelay = DefaultDelay(attempt);
            }
            catch (HttpRequestException)
            {
                if (attempt == maximumAttempts)
                {
                    return Failure(
                        JiraErrorCodes.Unavailable);
                }

                retryDelay = DefaultDelay(attempt);
            }
            catch (IOException)
            {
                if (attempt == maximumAttempts)
                {
                    return Failure(
                        JiraErrorCodes.Unavailable);
                }

                retryDelay = DefaultDelay(attempt);
            }
            catch (JsonException)
            {
                return Failure(
                    JiraErrorCodes.InvalidResponse);
            }

            if (retryDelay.HasValue)
            {
                await Task.Delay(
                    retryDelay.Value,
                    cancellationToken);
            }
        }

        return Failure(
            JiraErrorCodes.Unavailable);
    }

    private static async
        Task<JiraClientResult<JsonDocument>>
        ReadResponseAsync(
            HttpResponseMessage response,
            CancellationToken cancellationToken)
    {
        var contentType =
            response.Content.Headers.ContentType
                ?.MediaType;

        if (contentType is null ||
            !(contentType.Equals(
                "application/json",
                StringComparison.OrdinalIgnoreCase)
              || contentType.EndsWith(
                "+json",
                StringComparison.OrdinalIgnoreCase)))
        {
            return Failure(
                JiraErrorCodes.InvalidResponse);
        }

        if (response.Content.Headers.ContentLength
            is > MaximumResponseBytes)
        {
            return Failure(
                JiraErrorCodes.InvalidResponse);
        }

        await using var stream =
            await response.Content.ReadAsStreamAsync(
                cancellationToken);

        using var buffer = new MemoryStream();

        var chunk = new byte[8192];

        while (true)
        {
            var count = await stream.ReadAsync(
                chunk.AsMemory(),
                cancellationToken);

            if (count == 0)
            {
                break;
            }

            if (buffer.Length + count >
                MaximumResponseBytes)
            {
                return Failure(
                    JiraErrorCodes.InvalidResponse);
            }

            buffer.Write(chunk, 0, count);
        }

        buffer.Position = 0;

        var document =
            await JsonDocument.ParseAsync(
                buffer,
                new JsonDocumentOptions
                {
                    MaxDepth = 32
                },
                cancellationToken);

        return JiraClientResult<JsonDocument>
            .Success(document);
    }

    private static TimeSpan GetRetryDelay(
        HttpResponseMessage response,
        int attempt)
    {
        var retryAfter =
            response.Headers.RetryAfter;

        if (retryAfter?.Delta is TimeSpan delta)
        {
            return delta > TimeSpan.Zero
                ? delta
                : TimeSpan.Zero;
        }

        if (retryAfter?.Date is DateTimeOffset date)
        {
            var remaining =
                date - DateTimeOffset.UtcNow;

            return remaining > TimeSpan.Zero
                ? remaining
                : TimeSpan.Zero;
        }

        return DefaultDelay(attempt);
    }

    private static TimeSpan DefaultDelay(int attempt)
    {
        return TimeSpan.FromSeconds(
            Math.Min(
                Math.Pow(2, attempt - 1),
                JiraIntegrationLimits
                    .MaximumRetryDelaySeconds));
    }

    private static JiraClientResult<JsonDocument>
        Failure(
            string code,
            int? status = null)
    {
        return JiraClientResult<JsonDocument>
            .Failure(code, status);
    }
}
