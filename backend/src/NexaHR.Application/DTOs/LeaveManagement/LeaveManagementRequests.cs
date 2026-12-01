using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.LeaveManagement;

public sealed class LeavePreviewRequest
{
    [Required]
    public Guid? LeaveTypeId { get; set; }

    [Required]
    public DateOnly? StartDate { get; set; }

    [Required]
    public DateOnly? EndDate { get; set; }
}

public sealed class CreateLeaveRequest
{
    [Required]
    public Guid? LeaveTypeId { get; set; }

    [Required]
    public DateOnly? StartDate { get; set; }

    [Required]
    public DateOnly? EndDate { get; set; }

    [StringLength(1000)]
    public string? Reason { get; set; }
}

public sealed class LeaveRequestQuery
{
    [StringLength(30)]
    public string? Scope { get; set; }

    public Guid? EmployeeId { get; set; }

    public Guid? LeaveTypeId { get; set; }

    [Range(1, 9999)]
    public int? Year { get; set; }

    [StringLength(30)]
    public string? Status { get; set; }

    public DateOnly? FromDate { get; set; }

    public DateOnly? ToDate { get; set; }

    public bool? RequiresRevalidation { get; set; }

    [Range(1, int.MaxValue)]
    public int Page { get; set; } = 1;

    [Range(1, 100)]
    public int PageSize { get; set; } = 50;
}

public sealed class LeaveRequestDecisionRequest
{
    [Required]
    [StringLength(30)]
    public string Decision { get; set; }
        = string.Empty;

    [StringLength(1000)]
    public string? Comment { get; set; }

    [Required]
    [StringLength(100)]
    public string RowVersion { get; set; }
        = string.Empty;

    [StringLength(128)]
    public string? IdempotencyKey { get; set; }
}

public sealed class PendingLeaveCancellationRequest
{
    [Required]
    [StringLength(100)]
    public string RowVersion { get; set; }
        = string.Empty;
}

public sealed class CreateLeaveCancellationRequest
{
    [Required]
    [StringLength(1000)]
    public string Reason { get; set; }
        = string.Empty;

    [Required]
    [StringLength(100)]
    public string RowVersion { get; set; }
        = string.Empty;
}

public sealed class LeaveCancellationDecisionRequest
{
    [Required]
    [StringLength(30)]
    public string Decision { get; set; }
        = string.Empty;

    [StringLength(1000)]
    public string? Comment { get; set; }

    [Required]
    [StringLength(100)]
    public string RowVersion { get; set; }
        = string.Empty;

    [StringLength(128)]
    public string? IdempotencyKey { get; set; }
}
