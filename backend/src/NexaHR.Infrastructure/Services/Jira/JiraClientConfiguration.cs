namespace NexaHR.Infrastructure.Services.Jira;

/// <summary>
/// Internal server-side Jira connection settings.
/// Never return this object through an API response.
/// </summary>
internal sealed class JiraClientConfiguration
{
    internal JiraClientConfiguration(
        Guid cloudId,
        Uri siteUri,
        string projectKey,
        string email,
        string apiToken)
    {
        CloudId = cloudId;
        SiteUri = siteUri;
        ProjectKey = projectKey;
        Email = email;
        ApiToken = apiToken;
    }

    internal Guid CloudId { get; }

    internal Uri SiteUri { get; }

    internal string ProjectKey { get; }

    internal IReadOnlySet<string> AuthorizedProjectKeys
    {
        get;
        init;
    } = new HashSet<string>(StringComparer.Ordinal);

    internal bool IsProjectAuthorized(string? projectKey)
    {
        return projectKey is not null &&
            (string.Equals(
                projectKey,
                ProjectKey,
                StringComparison.Ordinal)
             || AuthorizedProjectKeys.Contains(projectKey));
    }

    internal string Email { get; }

    internal string ApiToken { get; }

    internal Uri GatewayBaseUri =>
        new(
            $"https://api.atlassian.com/ex/jira/{CloudId:D}/");

    public override string ToString() =>
        "[Protected Jira configuration]";
}
