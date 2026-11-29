using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.Attendance;

public sealed class ClockInRequest
{
    [Required]
    [StringLength(200)]
    public string Location { get; set; } = string.Empty;
}

public sealed class ClockOutRequest
{
    [Required]
    public Guid? AttendanceId { get; set; }

    [Required]
    [StringLength(100)]
    public string RowVersion { get; set; } = string.Empty;
}

public sealed class AttendanceQuery
{
    public Guid? EmployeeId { get; set; }

    public Guid? DepartmentId { get; set; }

    public DateOnly? FromDate { get; set; }

    public DateOnly? ToDate { get; set; }

    public bool? IsLate { get; set; }

    public bool? IsOpen { get; set; }

    public bool? IsAttendanceOnApprovedLeave { get; set; }

    [Range(1, int.MaxValue)]
    public int Page { get; set; } = 1;

    [Range(1, 100)]
    public int PageSize { get; set; } = 50;
}

public sealed class TeamTodayQuery
{
    public Guid? DepartmentId { get; set; }

    [StringLength(150)]
    public string? Search { get; set; }

    [StringLength(50)]
    public string? Status { get; set; }

    [Range(1, int.MaxValue)]
    public int Page { get; set; } = 1;

    [Range(1, 100)]
    public int PageSize { get; set; } = 50;
}
