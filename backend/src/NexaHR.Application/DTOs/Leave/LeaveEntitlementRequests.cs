using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.Leave;

public sealed class SetLeaveEntitlementRequest
{
    [Required]
    [Range(0, int.MaxValue)]
    public int? OpeningAllowanceDays { get; init; }

    [Required]
    [StringLength(500)]
    public string Reason { get; init; } = string.Empty;
}

public sealed class AdjustLeaveEntitlementRequest
{
    [Required]
    public int? DaysDelta { get; init; }

    [Required]
    [StringLength(500)]
    public string Reason { get; init; } = string.Empty;

    [Required]
    [StringLength(100)]
    public string RowVersion { get; init; } = string.Empty;
}

public sealed class LeaveEntitlementQuery
{
    [Range(1, 9999)]
    public int? Year { get; init; }

    public Guid? EmployeeId { get; init; }

    public Guid? LeaveTypeId { get; init; }

    public Guid? ApprovalRequestId { get; init; }

    public Guid? CancellationRequestId { get; init; }
}

public sealed class LeaveBalanceQuery
{
    [Range(1, 9999)]
    public int? Year { get; init; }

    public Guid? ApprovalRequestId { get; init; }

    public Guid? CancellationRequestId { get; init; }
}

public sealed class LeaveLedgerQuery
{
    [Range(1, 9999)]
    public int? Year { get; init; }

    public Guid? LeaveTypeId { get; init; }

    public Guid? ApprovalRequestId { get; init; }

    public Guid? CancellationRequestId { get; init; }

    [Range(1, int.MaxValue)]
    public int Page { get; init; } = 1;

    [Range(1, 100)]
    public int PageSize { get; init; } = 50;
}
