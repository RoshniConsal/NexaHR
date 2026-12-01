namespace NexaHR.Application.DTOs.Jira;

public sealed record JiraMappingListResponse(
    IReadOnlyList<JiraEmployeeMappingDto> Mappings,
    int Page,
    int PageSize,
    int TotalCount);
