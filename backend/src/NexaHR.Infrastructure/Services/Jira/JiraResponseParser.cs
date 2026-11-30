using System.Globalization;
using System.Text.Json;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.Jira;

internal static class JiraResponseParser
{
    internal static JiraProjectInfo ParseProject(
        JsonElement root)
    {
        return new JiraProjectInfo(
            RequiredString(root, "id", 100),
            RequiredString(root, "key", 100),
            RequiredString(root, "name", 500));
    }

    internal static JiraAccountInfo ParseAccount(
        JsonElement root)
    {
        return new JiraAccountInfo(
            RequiredString(root, "accountId", 255),
            RequiredString(root, "displayName", 500),
            RequiredBoolean(root, "active"),
            OptionalString(root, "accountType", 100));
    }

    internal static JiraAccountPage ParseAccounts(
        JsonElement root,
        int startAt)
    {
        if (root.ValueKind != JsonValueKind.Array)
        {
            throw new JsonException();
        }

        if (root.GetArrayLength() >
            JiraIntegrationLimits.AccountSearchPageSize)
        {
            throw new JsonException();
        }

        var accounts = new List<JiraAccountInfo>();

        var seen = new HashSet<string>(
            StringComparer.Ordinal);

        foreach (var item in root.EnumerateArray())
        {
            var account = ParseAccount(item);

            if (seen.Add(account.AccountId))
            {
                accounts.Add(account);
            }
        }

        return new JiraAccountPage(
            accounts,
            startAt,
            root.GetArrayLength() ==
                JiraIntegrationLimits.AccountSearchPageSize);
    }

    internal static JiraIssuePage ParseIssues(
        JsonElement root,
        string expectedProjectKey,
        string? expectedAccountId)
    {
        var issuesElement = RequiredProperty(
            root, "issues");

        if (issuesElement.ValueKind !=
            JsonValueKind.Array)
        {
            throw new JsonException();
        }

        if (issuesElement.GetArrayLength() >
            JiraIntegrationLimits.PageSize)
        {
            throw new JsonException();
        }

        var issues = new List<JiraIssueInfo>();

        foreach (var item in
            issuesElement.EnumerateArray())
        {
            var fields = RequiredProperty(
                item, "fields");

            var project = RequiredProperty(
                fields, "project");

            var projectKey = RequiredString(
                project, "key", 100);

            if (!string.Equals(
                    projectKey,
                    expectedProjectKey,
                    StringComparison.Ordinal))
            {
                throw new JsonException();
            }

            var status = RequiredProperty(
                fields, "status");

            string? priority = null;

            if (fields.TryGetProperty(
                    "priority", out var priorityValue)
                && priorityValue.ValueKind !=
                    JsonValueKind.Null)
            {
                priority = RequiredString(
                    priorityValue, "name", 100);
            }

            string? assigneeAccountId = null;

            if (fields.TryGetProperty(
                    "assignee", out var assignee)
                && assignee.ValueKind !=
                    JsonValueKind.Null)
            {
                assigneeAccountId = RequiredString(
                    assignee, "accountId", 255);
            }

            if (expectedAccountId is not null &&
                !string.Equals(
                    expectedAccountId,
                    assigneeAccountId,
                    StringComparison.Ordinal))
            {
                throw new JsonException();
            }

            DateOnly? dueDate = null;

            var dueDateText = OptionalString(
                fields, "duedate", 10);

            if (dueDateText is not null)
            {
                if (!DateOnly.TryParseExact(
                        dueDateText,
                        "yyyy-MM-dd",
                        CultureInfo.InvariantCulture,
                        DateTimeStyles.None,
                        out var parsedDate))
                {
                    throw new JsonException();
                }

                dueDate = parsedDate;
            }

            issues.Add(
                new JiraIssueInfo(
                    RequiredString(item, "id", 100),
                    RequiredString(item, "key", 100),
                    RequiredString(
                        fields, "summary", 1000),
                    RequiredString(status, "name", 200),
                    priority,
                    RequiredString(project, "id", 100),
                    projectKey,
                    assigneeAccountId,
                    dueDate));
        }

        var nextPageToken = OptionalString(
            root, "nextPageToken", 8192);

        var isLast = RequiredBoolean(
            root, "isLast");

        if (!isLast &&
            string.IsNullOrWhiteSpace(nextPageToken))
        {
            throw new JsonException();
        }

        return new JiraIssuePage(
            issues,
            isLast ? null : nextPageToken,
            isLast);
    }

    private static JsonElement RequiredProperty(
        JsonElement element,
        string name)
    {
        if (element.ValueKind !=
                JsonValueKind.Object ||
            !element.TryGetProperty(
                name, out var property))
        {
            throw new JsonException();
        }

        return property;
    }

    private static string RequiredString(
        JsonElement element,
        string name,
        int maximumLength)
    {
        var property = RequiredProperty(
            element, name);

        if (property.ValueKind !=
            JsonValueKind.String)
        {
            throw new JsonException();
        }

        var value = property.GetString();

        if (string.IsNullOrWhiteSpace(value) ||
            value.Length > maximumLength)
        {
            throw new JsonException();
        }

        return value;
    }

    private static string? OptionalString(
        JsonElement element,
        string name,
        int maximumLength)
    {
        if (element.ValueKind !=
            JsonValueKind.Object)
        {
            throw new JsonException();
        }

        if (!element.TryGetProperty(
                name, out var property) ||
            property.ValueKind == JsonValueKind.Null)
        {
            return null;
        }

        if (property.ValueKind !=
            JsonValueKind.String)
        {
            throw new JsonException();
        }

        var value = property.GetString();

        if (value is null ||
            value.Length > maximumLength)
        {
            throw new JsonException();
        }

        return value;
    }

    private static bool RequiredBoolean(
        JsonElement element,
        string name)
    {
        var property = RequiredProperty(
            element, name);

        return property.ValueKind switch
        {
            JsonValueKind.True => true,
            JsonValueKind.False => false,
            _ => throw new JsonException()
        };
    }
}
