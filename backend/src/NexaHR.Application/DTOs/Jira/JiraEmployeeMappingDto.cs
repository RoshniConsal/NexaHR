namespace NexaHR.Application.DTOs.Jira;

public sealed record JiraEmployeeMappingDto(
    Guid MappingId,
    Guid EmployeeId,
    string EmployeeNumber,
    bool EmployeeIsActive,
    string JiraAccountId,
    string VerificationMethod,
    Guid VerifiedByUserId,
    DateTime VerifiedAtUtc,
    long MappingVersion,
    long ConfigurationVersion,
    bool IsActive);
