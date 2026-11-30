using Microsoft.Extensions.Configuration;

namespace NexaHR.Infrastructure.Services.Jira;

public sealed class JiraIntegrationPermission
{
    private readonly IConfiguration _configuration;

    public JiraIntegrationPermission(
        IConfiguration configuration)
    {
        _configuration = configuration;
    }

    public bool IsGranted(Guid userId)
    {
        if (userId == Guid.Empty)
        {
            return false;
        }

        var configured = _configuration[
            "Jira:Authorization:AllowedHrManagerUserIds"];

        if (string.IsNullOrWhiteSpace(configured))
        {
            return false;
        }

        var entries = configured.Split(
            ',',
            StringSplitOptions.TrimEntries |
            StringSplitOptions.RemoveEmptyEntries);

        if (entries.Length == 0 ||
            entries.Length > 100)
        {
            return false;
        }

        var allowed = new HashSet<Guid>();

        foreach (var entry in entries)
        {
            if (!Guid.TryParse(entry, out var id) ||
                id == Guid.Empty)
            {
                return false;
            }

            allowed.Add(id);
        }

        return allowed.Contains(userId);
    }
}
