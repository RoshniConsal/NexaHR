using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.Reports;

public sealed class ReportQuery
{
    public DateOnly? FromDate { get; set; }

    public DateOnly? ToDate { get; set; }

    public Guid? DepartmentId { get; set; }

    public Guid? VacancyId { get; set; }

    [StringLength(50)]
    public string? Stage { get; set; }

    [StringLength(50)]
    public string? Status { get; set; }

    [Range(1, int.MaxValue)]
    public int Page { get; set; } = 1;

    [Range(1, 100)]
    public int PageSize { get; set; } = 20;
}
