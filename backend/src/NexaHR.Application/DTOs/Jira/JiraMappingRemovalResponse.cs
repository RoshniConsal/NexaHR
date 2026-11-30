namespace NexaHR.Application.DTOs.Jira;

public sealed record JiraMappingRemovalResponse(
    Guid MappingId,
    Guid EmployeeId,
    long MappingVersion,
    bool IsActive,
    DateTime RemovedAtUtc);
