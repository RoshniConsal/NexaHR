using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.Onboarding;

public sealed class OnboardingListQuery
{
    public Guid? EmployeeId { get; set; }

    public Guid? DepartmentId { get; set; }

    [StringLength(30)]
    public string? Status { get; set; }

    [StringLength(30)]
    public string? OwnerRole { get; set; }

    [Range(1, int.MaxValue)]
    public int Page { get; set; } = 1;

    [Range(1, 100)]
    public int PageSize { get; set; } = 20;
}
