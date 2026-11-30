using Microsoft.Extensions.Configuration;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Jira;

internal sealed class JiraEmployeeDisclosurePolicy
{
    private readonly IConfiguration _configuration;

    public JiraEmployeeDisclosurePolicy(
        IConfiguration configuration)
    {
        _configuration = configuration;
    }

    public bool IsApproved(JiraConnection connection)
    {
        var approvedCloudId =
            _configuration[
                "Jira:EmployeeDisclosure:CloudId"];

        var approvedProjectKey =
            _configuration[
                "Jira:EmployeeDisclosure:ProjectKey"];

        var approvedProjectId =
            _configuration[
                "Jira:EmployeeDisclosure:ProjectId"];

        var enabled = string.Equals(
            _configuration[
                "Jira:EmployeeDisclosure:Enabled"],
            "true",
            StringComparison.OrdinalIgnoreCase);

        return enabled &&
            connection.IsActive &&
            Guid.TryParse(
                approvedCloudId,
                out var expectedCloudId) &&
            expectedCloudId != Guid.Empty &&
            Guid.TryParse(
                connection.CloudId,
                out var actualCloudId) &&
            expectedCloudId == actualCloudId &&
            !string.IsNullOrWhiteSpace(
                approvedProjectKey) &&
            !string.IsNullOrWhiteSpace(
                approvedProjectId) &&
            string.Equals(
                approvedProjectKey,
                connection.ProjectKey,
                StringComparison.Ordinal) &&
            string.Equals(
                approvedProjectId,
                connection.ProjectId,
                StringComparison.Ordinal);
    }
}
