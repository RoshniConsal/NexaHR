using System.Net.Mail;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Configuration;

namespace NexaHR.Infrastructure.Services.Jira;

/// <summary>
/// Reads Jira credentials from server configuration.
/// Missing or invalid settings disable Jira access.
/// </summary>
public sealed class JiraClientConfigurationProvider
{
    private readonly IConfiguration _configuration;

    public JiraClientConfigurationProvider(
        IConfiguration configuration)
    {
        _configuration = configuration;
    }

    internal bool TryGetConfiguration(
        out JiraClientConfiguration? settings)
    {
        settings = null;

        var cloudIdText = Read(
            "Jira:CloudId", "JIRA_CLOUD_ID");

        var siteUrl = Read(
            "Jira:SiteUrl", "JIRA_SITE_URL");

        var projectKey = Read(
            "Jira:ProjectKey", "JIRA_PROJECT_KEY");

        var email = Read(
            "Jira:Email", "JIRA_EMAIL");

        var apiToken = Read(
            "Jira:ApiToken", "JIRA_API_TOKEN");

        if (!Guid.TryParse(cloudIdText, out var cloudId)
            || cloudId == Guid.Empty)
        {
            return false;
        }

        if (!TryValidateSite(siteUrl, out var siteUri))
        {
            return false;
        }

        if (string.IsNullOrWhiteSpace(projectKey)
            || !Regex.IsMatch(
                projectKey,
                @"\A[A-Z][A-Z0-9_]{0,99}\z",
                RegexOptions.CultureInvariant))
        {
            return false;
        }

        if (string.IsNullOrWhiteSpace(email)
            || email.Length > 320
            || email.Contains(':')
            || email.Any(char.IsControl)
            || !MailAddress.TryCreate(email, out var address)
            || !string.Equals(
                address.Address,
                email,
                StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        if (string.IsNullOrWhiteSpace(apiToken)
            || apiToken.Length > 8192
            || apiToken.Any(char.IsWhiteSpace)
            || apiToken.Any(char.IsControl))
        {
            return false;
        }

        var authorizedProjectKeys =
            new HashSet<string>(StringComparer.Ordinal)
            {
                projectKey
            };

        var additionalProjectKeys = Read(
            "Jira:AuthorizedProjectKeys",
            "JIRA_AUTHORIZED_PROJECT_KEYS");

        if (!string.IsNullOrWhiteSpace(
                additionalProjectKeys))
        {
            if (additionalProjectKeys.Length > 10000)
            {
                return false;
            }

            var keys = additionalProjectKeys.Split(
                ',',
                StringSplitOptions.TrimEntries);

            if (keys.Length > 100)
            {
                return false;
            }

            foreach (var key in keys)
            {
                if (!System.Text.RegularExpressions.Regex.IsMatch(
                        key,
                        @"\A[A-Z][A-Z0-9_]{0,99}\z"))
                {
                    return false;
                }

                authorizedProjectKeys.Add(key);
            }

            if (authorizedProjectKeys.Count > 100)
            {
                return false;
            }
        }

        settings = new JiraClientConfiguration(
            cloudId,
            siteUri!,
            projectKey,
            email,
            apiToken)
        {
            AuthorizedProjectKeys = authorizedProjectKeys
        };

        return true;
    }

    private string? Read(
        string configurationKey,
        string environmentKey)
    {
        var value = _configuration[configurationKey];

        if (string.IsNullOrWhiteSpace(value))
        {
            value = _configuration[environmentKey];
        }

        if (string.IsNullOrWhiteSpace(value))
        {
            value = Environment.GetEnvironmentVariable(
                environmentKey);
        }

        return value;
    }

    private static bool TryValidateSite(
        string? value,
        out Uri? siteUri)
    {
        siteUri = null;

        if (string.IsNullOrWhiteSpace(value)
            || value.Length > 500
            || !Uri.TryCreate(
                value,
                UriKind.Absolute,
                out var uri))
        {
            return false;
        }

        if (uri.Scheme != Uri.UriSchemeHttps
            || !uri.IsDefaultPort
            || uri.HostNameType != UriHostNameType.Dns
            || !string.IsNullOrEmpty(uri.UserInfo)
            || !string.IsNullOrEmpty(uri.Query)
            || !string.IsNullOrEmpty(uri.Fragment)
            || uri.AbsolutePath != "/")
        {
            return false;
        }

        if (!Regex.IsMatch(
                uri.IdnHost,
                @"\A[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.atlassian\.net\z",
                RegexOptions.IgnoreCase |
                RegexOptions.CultureInvariant))
        {
            return false;
        }

        siteUri = new Uri(
            uri.GetLeftPart(UriPartial.Authority) + "/");

        return true;
    }
}
