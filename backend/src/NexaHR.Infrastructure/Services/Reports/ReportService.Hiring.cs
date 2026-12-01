using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Reports;
using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.Reports;

public sealed partial class ReportService
{
    private async Task<ReportOperationResult<ReportResponse>>
        BuildHiringReportAsync(
            ReportContext context,
            bool export,
            CancellationToken cancellationToken)
    {
        var filters = context.Filters;

        // Applications retain their exact vacancy revision.
        var applications =
            from application in _db.CandidateApplications
                .AsNoTracking()
            join revision in _db.VacancyRevisions
                .AsNoTracking()
                on application.VacancyRevisionId equals revision.Id
            join department in _db.Departments
                .AsNoTracking()
                on revision.DepartmentId equals department.Id
            where application.VacancyId == revision.VacancyId
            select new
            {
                ApplicationId = application.Id,
                application.CandidateUserId,
                application.VacancyId,
                application.VacancyRevisionId,
                revision.DepartmentId,
                DepartmentName = department.Name,
                VacancyTitle = revision.Title,
                application.Stage,
                application.AppliedAtUtc,
                application.UpdatedAtUtc
            };

        if (filters.DepartmentId.HasValue)
        {
            applications = applications.Where(
                x => x.DepartmentId ==
                    filters.DepartmentId.Value);
        }

        if (filters.VacancyId.HasValue)
        {
            applications = applications.Where(
                x => x.VacancyId ==
                    filters.VacancyId.Value);
        }

        if (filters.Stage is not null)
        {
            applications = applications.Where(
                x => x.Stage == filters.Stage);
        }

        if (context.FromUtc.HasValue)
        {
            applications = applications.Where(
                x => x.AppliedAtUtc >=
                    context.FromUtc.Value);
        }

        if (context.ToUtcExclusive.HasValue)
        {
            applications = applications.Where(
                x => x.AppliedAtUtc <
                    context.ToUtcExclusive.Value);
        }

        applications = applications.Where(
            x => x.AppliedAtUtc <= context.AsOfUtc);

        var applicationCount =
            await applications.CountAsync(
                cancellationToken);

        var stageCounts = await applications
            .GroupBy(x => x.Stage)
            .Select(group => new
            {
                Stage = group.Key,
                Count = group.Count()
            })
            .ToDictionaryAsync(
                x => x.Stage,
                x => x.Count,
                cancellationToken);

        // Count actual interview rounds, not applications
        // whose current stage happens to be Interview.
        var scheduledRounds = await (
            from round in _db.InterviewRounds.AsNoTracking()
            join application in applications
                on round.ApplicationId equals
                    application.ApplicationId
            where round.Status == InterviewStatuses.Scheduled
            select round.Id
        ).CountAsync(cancellationToken);

        // Current published capacity uses the exact
        // approved revision and vacancy-wide allocations.
        var vacancies =
            from vacancy in _db.Vacancies.AsNoTracking()
            join revision in _db.VacancyRevisions.AsNoTracking()
                on vacancy.PublishedRevisionId equals
                    (Guid?)revision.Id
            where vacancy.Status == VacancyStatuses.Published
                && revision.VacancyId == vacancy.Id
                && revision.ClosingDate >= context.Today
                && _db.VacancyDecisions.Any(decision =>
                    decision.VacancyRevisionId == revision.Id
                    && decision.ApproverRole == AppRoles.CEO
                    && decision.Decision ==
                        VacancyDecisionTypes.Approved)
            select new
            {
                VacancyId = vacancy.Id,
                revision.DepartmentId,
                revision.Openings,
                Allocated = _db.EmployeeActivations.Count(
                    activation =>
                        activation.VacancyId == vacancy.Id)
            };

        if (filters.DepartmentId.HasValue)
        {
            vacancies = vacancies.Where(
                x => x.DepartmentId ==
                    filters.DepartmentId.Value);
        }

        if (filters.VacancyId.HasValue)
        {
            vacancies = vacancies.Where(
                x => x.VacancyId ==
                    filters.VacancyId.Value);
        }

        var capacity = await vacancies
            .ToListAsync(cancellationToken);

        var openVacancies = capacity.Count(
            x => x.Openings > x.Allocated);

        var unfilledOpenings = capacity.Sum(
            x => Math.Max(
                0L,
                (long)x.Openings - x.Allocated));

        var metrics = new List<ReportMetricResponse>
        {
            Metric(
                "totalApplications",
                "Total applications",
                applicationCount,
                "Applications matching all supplied filters."),

            Metric(
                "scheduledInterviewRounds",
                "Scheduled interview rounds",
                scheduledRounds,
                "Currently scheduled rounds belonging to filtered applications."),

            Metric(
                "openVacancies",
                "Open vacancies",
                openVacancies,
                "Currently published, approved vacancies within closing date and with remaining capacity. Department and vacancy filters apply."),

            Metric(
                "unfilledOpenings",
                "Unfilled openings",
                unfilledOpenings,
                "Current approved published openings minus vacancy-wide employee activations. Department and vacancy filters apply.")
        };

        foreach (var stage in AllowedStages)
        {
            metrics.Add(
                Metric(
                    $"stage_{stage}",
                    stage,
                    stageCounts.GetValueOrDefault(stage),
                    "Filtered applications currently in this stage."));
        }

        // CEO never receives individual application rows.
        if (context.Projection == AggregateProjection)
        {
            var aggregateRows = metrics
                .Select(metric =>
                    (IReadOnlyDictionary<string, object?>)
                    new Dictionary<string, object?>
                    {
                        ["metric"] = metric.Key,
                        ["label"] = metric.Label,
                        ["value"] = metric.Value,
                        ["definition"] = metric.Definition
                    })
                .ToList();

            return Ok(new ReportResponse
            {
                ReportType = context.ReportType,
                Projection = context.Projection,
                AsOfUtc = context.AsOfUtc,
                Filters = filters,
                Metrics = metrics,
                Columns =
                [
                    Column("metric", "Metric"),
                    Column("label", "Label"),
                    Column("value", "Value", "number"),
                    Column("definition", "Definition")
                ],
                Rows = export
                    ? aggregateRows
                    : aggregateRows
                        .Skip(context.Offset)
                        .Take(context.PageSize)
                        .ToList(),
                Page = export ? 1 : context.Page,
                PageSize = export
                    ? aggregateRows.Count
                    : context.PageSize,
                TotalCount = aggregateRows.Count
            });
        }

        if (export && applicationCount > MaximumExportRows)
        {
            return Fail<ReportResponse>(
                "ValidationError",
                "Export exceeds the maximum row limit. Narrow the filters.");
        }

        var detailed =
            from application in applications
            join candidate in _db.Users.AsNoTracking()
                on application.CandidateUserId equals candidate.Id
            select new
            {
                application.ApplicationId,
                application.VacancyId,
                application.VacancyRevisionId,
                application.VacancyTitle,
                application.DepartmentId,
                application.DepartmentName,
                CandidateName = candidate.FullName,
                application.Stage,
                application.AppliedAtUtc,
                application.UpdatedAtUtc,
                ScheduledRounds = _db.InterviewRounds.Count(
                    round =>
                        round.ApplicationId ==
                            application.ApplicationId
                        && round.Status ==
                            InterviewStatuses.Scheduled)
            };

        var ordered = detailed
            .OrderByDescending(x => x.AppliedAtUtc)
            .ThenBy(x => x.ApplicationId);

        var records = export
            ? await ordered
                .Take(MaximumExportRows + 1)
                .ToListAsync(cancellationToken)
            : await ordered
                .Skip(context.Offset)
                .Take(context.PageSize)
                .ToListAsync(cancellationToken);

        if (export && records.Count > MaximumExportRows)
        {
            return Fail<ReportResponse>(
                "ValidationError",
                "Export exceeds the maximum row limit. Narrow the filters.");
        }

        var rows = records
            .Select(x =>
                (IReadOnlyDictionary<string, object?>)
                new Dictionary<string, object?>
                {
                    ["applicationId"] = x.ApplicationId,
                    ["vacancyId"] = x.VacancyId,
                    ["vacancyRevisionId"] = x.VacancyRevisionId,
                    ["vacancyTitle"] = x.VacancyTitle,
                    ["departmentId"] = x.DepartmentId,
                    ["departmentName"] = x.DepartmentName,
                    ["candidateName"] = x.CandidateName,
                    ["stage"] = x.Stage,
                    ["appliedAtUtc"] = DateTime.SpecifyKind(
                        x.AppliedAtUtc,
                        DateTimeKind.Utc),
                    ["updatedAtUtc"] = x.UpdatedAtUtc is DateTime updated
                        ? DateTime.SpecifyKind(
                            updated,
                            DateTimeKind.Utc)
                        : null,
                    ["scheduledInterviewRounds"] = x.ScheduledRounds
                })
            .ToList();

        return Ok(new ReportResponse
        {
            ReportType = context.ReportType,
            Projection = context.Projection,
            AsOfUtc = context.AsOfUtc,
            Filters = filters,
            Metrics = metrics,
            Columns =
            [
                Column("applicationId", "Application ID", "guid"),
                Column("vacancyId", "Vacancy ID", "guid"),
                Column("vacancyRevisionId", "Vacancy revision ID", "guid"),
                Column("vacancyTitle", "Vacancy title"),
                Column("departmentId", "Department ID", "guid"),
                Column("departmentName", "Department"),
                Column("candidateName", "Candidate"),
                Column("stage", "Current stage"),
                Column("appliedAtUtc", "Applied at UTC", "datetime"),
                Column("updatedAtUtc", "Updated at UTC", "datetime"),
                Column("scheduledInterviewRounds", "Scheduled rounds", "number")
            ],
            Rows = rows,
            Page = export ? 1 : context.Page,
            PageSize = export
                ? rows.Count
                : context.PageSize,
            TotalCount = applicationCount
        });
    }
}
