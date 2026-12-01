using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Reports;
using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.Reports;

public sealed partial class ReportService
{
    private static readonly string[] AllowedStages =
    [
        ApplicationStatuses.Applied,
        ApplicationStatuses.UnderReview,
        ApplicationStatuses.Shortlisted,
        ApplicationStatuses.Interview,
        ApplicationStatuses.OfferSent,
        ApplicationStatuses.OfferAccepted,
        ApplicationStatuses.Hired,
        ApplicationStatuses.Rejected,
        ApplicationStatuses.Withdrawn,
        ApplicationStatuses.OfferDeclined
    ];

    private static readonly string[] WorkforceStatuses =
    [
        "Active",
        "Inactive"
    ];

    private static string? NormalizeAllowedValue(
        string? value,
        IEnumerable<string> allowed)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        return allowed.FirstOrDefault(
            x => string.Equals(
                x,
                value.Trim(),
                StringComparison.OrdinalIgnoreCase));
    }

    private async Task<ReportOperationResult<ReportContext>>
        PrepareContextAsync(
            Guid actorUserId,
            string reportType,
            ReportQuery query,
            CancellationToken cancellationToken)
    {
        var role = await GetActorRoleAsync(
            actorUserId,
            cancellationToken);

        if (role is null)
        {
            return Fail<ReportContext>(
                "Forbidden",
                "Report access is not permitted.");
        }

        var type = reportType?.Trim().ToLowerInvariant();

        if (type is not (
            HiringReport or
            WorkforceReport or
            AttendanceReport or
            LeaveReport))
        {
            return Fail<ReportContext>(
                "ValidationError",
                "Unsupported report type.");
        }

        if (query is null)
        {
            return Fail<ReportContext>(
                "ValidationError",
                "Report filters are required.");
        }

        if (query.Page < 1 ||
            query.PageSize < 1 ||
            query.PageSize > 100)
        {
            return Fail<ReportContext>(
                "ValidationError",
                "Invalid report pagination.");
        }

        var offset =
            ((long)query.Page - 1) * query.PageSize;

        if (offset > int.MaxValue)
        {
            return Fail<ReportContext>(
                "ValidationError",
                "Report pagination offset is too large.");
        }

        if (query.DepartmentId == Guid.Empty ||
            query.VacancyId == Guid.Empty)
        {
            return Fail<ReportContext>(
                "ValidationError",
                "Filter identifiers cannot be empty.");
        }

        if (query.FromDate.HasValue &&
            query.ToDate.HasValue &&
            query.FromDate.Value > query.ToDate.Value)
        {
            return Fail<ReportContext>(
                "ValidationError",
                "FromDate must not be after ToDate.");
        }

        if (query.FromDate == DateOnly.MinValue ||
            query.ToDate == DateOnly.MinValue ||
            query.FromDate == DateOnly.MaxValue ||
            query.ToDate == DateOnly.MaxValue)
        {
            return Fail<ReportContext>(
                "ValidationError",
                "Report date is outside the supported range.");
        }

        if (query.Stage?.Length > 50 ||
            query.Status?.Length > 50 ||
            query.Stage?.Any(char.IsControl) == true ||
            query.Status?.Any(char.IsControl) == true)
        {
            return Fail<ReportContext>(
                "ValidationError",
                "Invalid report stage or status.");
        }

        var hasStage =
            !string.IsNullOrWhiteSpace(query.Stage);

        var hasStatus =
            !string.IsNullOrWhiteSpace(query.Status);

        if (type != HiringReport &&
            (query.VacancyId.HasValue || hasStage))
        {
            return Fail<ReportContext>(
                "ValidationError",
                "Vacancy and stage filters apply only to hiring.");
        }

        string? stage = null;

        string? status = null;

        if (type == HiringReport)
        {
            stage = NormalizeAllowedValue(
                query.Stage,
                AllowedStages);

            if (hasStage && stage is null)
            {
                return Fail<ReportContext>(
                    "ValidationError",
                    "Unsupported application stage.");
            }

            // Hiring rows use current application stage.
            // Do not silently interpret a second status filter.
            if (hasStatus)
            {
                return Fail<ReportContext>(
                    "ValidationError",
                    "Use the stage filter for hiring reports.");
            }
        }

        if (type == WorkforceReport)
        {
            status = NormalizeAllowedValue(
                query.Status,
                WorkforceStatuses);

            if (hasStatus && status is null)
            {
                return Fail<ReportContext>(
                    "ValidationError",
                    "Unsupported workforce status.");
            }
        }

        if (type == AttendanceReport)
        {
            status = NormalizeAllowedValue(
                query.Status,
                AttendanceReportStatuses);

            if (hasStatus && status is null)
            {
                return Fail<ReportContext>(
                    "ValidationError",
                    "Unsupported attendance report status.");
            }
        }

        if (type == LeaveReport)
        {
            status = NormalizeAllowedValue(
                query.Status,
                LeaveReportStatuses);

            if (hasStatus && status is null)
            {
                return Fail<ReportContext>(
                    "ValidationError",
                    "Unsupported leave report status.");
            }
        }

        if (query.DepartmentId.HasValue &&
            !await _db.Departments
                .AsNoTracking()
                .AnyAsync(
                    x => x.Id == query.DepartmentId.Value,
                    cancellationToken))
        {
            return Fail<ReportContext>(
                "NotFound",
                "Department filter was not found.");
        }

        if (query.VacancyId.HasValue &&
            !await _db.Vacancies
                .AsNoTracking()
                .AnyAsync(
                    x => x.Id == query.VacancyId.Value,
                    cancellationToken))
        {
            return Fail<ReportContext>(
                "NotFound",
                "Vacancy filter was not found.");
        }

        var now = DateTime.UtcNow;

        var zone = TimeZoneInfo.FindSystemTimeZoneById(
            BusinessTimeZone);

        var today = DateOnly.FromDateTime(
            TimeZoneInfo.ConvertTimeFromUtc(now, zone));

        DateTime? fromUtc = null;

        DateTime? toUtcExclusive = null;

        try
        {
            if (query.FromDate.HasValue)
            {
                fromUtc = TimeZoneInfo.ConvertTimeToUtc(
                    query.FromDate.Value.ToDateTime(
                        TimeOnly.MinValue,
                        DateTimeKind.Unspecified),
                    zone);
            }

            if (query.ToDate.HasValue)
            {
                toUtcExclusive =
                    TimeZoneInfo.ConvertTimeToUtc(
                        query.ToDate.Value.AddDays(1)
                            .ToDateTime(
                                TimeOnly.MinValue,
                                DateTimeKind.Unspecified),
                        zone);
            }
        }
        catch (ArgumentException)
        {
            return Fail<ReportContext>(
                "ValidationError",
                "Invalid business timezone date range.");
        }

        var filters = new ReportFilterResponse
        {
            FromDate = query.FromDate,
            ToDate = query.ToDate,
            DepartmentId = query.DepartmentId,
            VacancyId = query.VacancyId,
            Stage = stage,
            Status = status
        };

        return Ok(
            new ReportContext(
                actorUserId,
                role,
                type,
                GetProjection(role),
                now,
                today,
                fromUtc,
                toUtcExclusive,
                filters,
                query.Page,
                query.PageSize,
                (int)offset));
    }
}
