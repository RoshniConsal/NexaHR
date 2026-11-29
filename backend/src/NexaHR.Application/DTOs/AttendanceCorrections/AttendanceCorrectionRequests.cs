using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.AttendanceCorrections;

public sealed class CreateAttendanceCorrectionRequest
{
    [Required]
    public DateOnly? BusinessDate { get; init; }

    public Guid? AttendanceId { get; init; }

    [StringLength(100)]
    public string? OriginalAttendanceRowVersion { get; init; }

    [Required]
    public DateTimeOffset? ProposedClockInAt { get; init; }

    public DateTimeOffset? ProposedClockOutAt { get; init; }

    [Required]
    [StringLength(200)]
    public string Location { get; init; } = string.Empty;

    [Required]
    [StringLength(1000)]
    public string Reason { get; init; } = string.Empty;
}

public sealed class AttendanceCorrectionQuery
{
    [StringLength(30)]
    public string? Scope { get; init; }

    public Guid? EmployeeId { get; init; }

    [StringLength(30)]
    public string? Status { get; init; }

    public DateOnly? FromDate { get; init; }

    public DateOnly? ToDate { get; init; }

    [Range(1, int.MaxValue)]
    public int Page { get; init; } = 1;

    [Range(1, 100)]
    public int PageSize { get; init; } = 50;
}

public sealed class AttendanceCorrectionDecisionRequest
{
    [Required]
    [StringLength(30)]
    public string Decision { get; init; } = string.Empty;

    [StringLength(1000)]
    public string? Comment { get; init; }

    [Required]
    [StringLength(100)]
    public string RowVersion { get; init; } = string.Empty;

    [StringLength(128)]
    public string? IdempotencyKey { get; init; }
}
