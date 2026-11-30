using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using NexaHR.Application.DTOs.Calendar;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Domain.Rules.Calendar;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Calendar;

internal sealed class CalendarPendingRequestImpact
{
    private readonly NexaHRDbContext _db;
    private readonly CalendarPolicyResolver _resolver;

    public CalendarPendingRequestImpact(
        NexaHRDbContext db)
    {
        _db = db;
        _resolver = new CalendarPolicyResolver(db);
    }

    public async Task<CalendarImpactPreviewResponse>
        EvaluateAsync(
            CalendarPolicyVersion proposed,
            Guid actorUserId,
            bool stageRevalidation,
            CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(proposed);

        cancellationToken.ThrowIfCancellationRequested();

        if (actorUserId == Guid.Empty)
        {
            throw new ArgumentException(
                "An actor is required.",
                nameof(actorUserId));
        }

        if (stageRevalidation)
        {
            var transaction =
                _db.Database.CurrentTransaction;

            if (transaction is null ||
                transaction.GetDbTransaction()
                    .IsolationLevel !=
                    IsolationLevel.Serializable)
            {
                throw new InvalidOperationException(
                    "Revalidation requires a serializable transaction.");
            }
        }

        var history = await _resolver.GetHistoryAsync(
            cancellationToken);

        if (history.Count == 0)
        {
            throw new InvalidOperationException(
                "Calendar policy history is missing.");
        }

        var latest = history
            .OrderByDescending(x => x.VersionNumber)
            .First();

        if (proposed.VersionNumber <= latest.VersionNumber ||
            proposed.EffectiveFrom < latest.EffectiveFrom)
        {
            throw new InvalidOperationException(
                "The proposed calendar revision is stale.");
        }

        var affected =
            new List<CalendarAffectedRequestResponse>();

        var warnings = new List<string>();

        var now = DateTime.UtcNow;

        var leaveQuery = _db.LeaveRequests
            .Where(x =>
                x.Status == LeaveStatuses.Pending &&
                x.EndDate >= proposed.EffectiveFrom);

        if (!stageRevalidation)
        {
            leaveQuery = leaveQuery.AsNoTracking();
        }

        var pendingLeave = await leaveQuery
            .OrderBy(x => x.StartDate)
            .ThenBy(x => x.Id)
            .ToListAsync(cancellationToken);

        foreach (var request in pendingLeave)
        {
            cancellationToken.ThrowIfCancellationRequested();

            var comparison =
                CalendarImpactComparison.Compare(
                    history,
                    proposed,
                    request.StartDate,
                    request.EndDate);

            if (!comparison.RequiresLeaveRevalidation)
            {
                continue;
            }

            affected.Add(
                new CalendarAffectedRequestResponse
                {
                    RequestId = request.Id,
                    EmployeeId = request.EmployeeId,
                    RequestType = "Leave",
                    StartDate = request.StartDate,
                    EndDate = request.EndDate,

                    PreviousCalculatedDays =
                        comparison.PreviousWorkingDays,

                    ProposedCalculatedDays =
                        comparison.ProposedWorkingDays,

                    ImpactReason =
                        "Working-day calculation has changed.",

                    RequiresRevalidation = true
                });

            if (comparison.ProposedWorkingDays == 0)
            {
                warnings.Add(
                    $"Leave request {request.Id} has no " +
                    "working days under the proposed policy.");
            }

            if (stageRevalidation)
            {
                request.RequiresRevalidation = true;
                request.UpdatedAtUtc = now;
                request.UpdatedByUserId = actorUserId;
            }
        }

        var correctionQuery =
            _db.AttendanceCorrectionRequests
                .Where(x =>
                    x.Status ==
                        AttendanceCorrectionStatuses.Pending &&
                    x.BusinessDate >= proposed.EffectiveFrom);

        if (!stageRevalidation)
        {
            correctionQuery =
                correctionQuery.AsNoTracking();
        }

        var pendingCorrections = await correctionQuery
            .OrderBy(x => x.BusinessDate)
            .ThenBy(x => x.Id)
            .ToListAsync(cancellationToken);

        foreach (var request in pendingCorrections)
        {
            cancellationToken.ThrowIfCancellationRequested();

            var comparison =
                CalendarImpactComparison.Compare(
                    history,
                    proposed,
                    request.BusinessDate,
                    request.BusinessDate);

            var previousPolicy =
                CalendarCalculation.ResolvePolicy(
                    history,
                    request.BusinessDate);

            var attendancePolicyChanged =
                previousPolicy.StandardStartTime !=
                    proposed.StandardStartTime ||
                previousPolicy.GraceMinutes !=
                    proposed.GraceMinutes;

            if (!comparison.HasWorkingDayChanges &&
                !comparison.HasAttendanceChanges &&
                !attendancePolicyChanged)
            {
                continue;
            }

            affected.Add(
                new CalendarAffectedRequestResponse
                {
                    RequestId = request.Id,
                    EmployeeId = request.EmployeeId,
                    RequestType = "AttendanceCorrection",
                    StartDate = request.BusinessDate,
                    EndDate = request.BusinessDate,

                    PreviousCalculatedDays = null,
                    ProposedCalculatedDays = null,

                    ImpactReason =
                        "Applicable attendance rules have changed.",

                    RequiresRevalidation = true
                });

            if (stageRevalidation)
            {
                request.RequiresRevalidation = true;
                request.UpdatedAtUtc = now;
                request.UpdatedByUserId = actorUserId;
            }
        }

        return new CalendarImpactPreviewResponse
        {
            EffectiveFrom = proposed.EffectiveFrom,

            AffectedPendingRequestCount =
                affected.Count,

            AffectedPendingRequests =
                affected.AsReadOnly(),

            Warnings = warnings.AsReadOnly()
        };
    }
}
