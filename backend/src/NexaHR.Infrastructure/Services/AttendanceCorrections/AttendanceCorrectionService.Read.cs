using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.AttendanceCorrections;
using NexaHR.Application.Interfaces.Attendance;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Services.Attendance;
using NexaHR.Infrastructure.Services.Leave;

namespace NexaHR.Infrastructure.Services.AttendanceCorrections;

public sealed partial class AttendanceCorrectionService
{
    public async Task<
        AttendanceServiceResult<AttendanceCorrectionPageResponse>>
        GetCorrectionsAsync(
            Guid actorUserId,
            AttendanceCorrectionQuery query,
            CancellationToken cancellationToken = default)
    {
        query ??= new AttendanceCorrectionQuery();

        var scopeResult =
            await _access.ResolveReadScopeAsync(
                actorUserId,
                query.Scope,
                query.EmployeeId,
                cancellationToken);

        if (!scopeResult.IsSuccess)
        {
            return ForwardFailure<
                AttendanceCorrectionReadScope,
                AttendanceCorrectionPageResponse>(
                    scopeResult);
        }

        var scope = scopeResult.Data!;

        if (!AttendanceCorrectionValidation.TryNormalizeStatus(
                query.Status,
                out var status))
        {
            return AttendanceServiceResult<
                AttendanceCorrectionPageResponse>.Fail(
                    AttendanceResultStatus.ValidationError,
                    "CORRECTION_INVALID_STATUS",
                    "Status must be Pending, Approved or Rejected.");
        }

        var today =
            AttendanceCalendarContext.GetBusinessDate(
                DateTimeOffset.UtcNow);

        if (!AttendanceCorrectionValidation.IsValidDateRange(
                query.FromDate,
                query.ToDate,
                today))
        {
            return AttendanceServiceResult<
                AttendanceCorrectionPageResponse>.Fail(
                    AttendanceResultStatus.ValidationError,
                    "CORRECTION_INVALID_DATE_RANGE",
                    "The correction date range is invalid.");
        }

        if (!AttendanceCorrectionValidation.TryGetPaginationOffset(
                query.Page,
                query.PageSize,
                out var offset))
        {
            return AttendanceServiceResult<
                AttendanceCorrectionPageResponse>.Fail(
                    AttendanceResultStatus.ValidationError,
                    "CORRECTION_INVALID_PAGINATION",
                    "Pagination values are invalid.");
        }

        var records = _db.AttendanceCorrectionRequests
            .AsNoTracking()
            .AsQueryable();

        if (scope.EmployeeId.HasValue)
        {
            var employeeId = scope.EmployeeId.Value;

            records = records.Where(
                x => x.EmployeeId == employeeId);
        }

        if (scope.Scope ==
            AttendanceCorrectionValidation.InboxScope)
        {
            records = records.Where(
                x => x.RequesterRole == scope.RequesterRole &&
                     x.RequiredApproverRole ==
                         scope.RequiredApproverRole &&
                     x.CreatedByUserId != actorUserId);

            status ??= AttendanceCorrectionStatuses.Pending;
        }

        if (status is not null)
        {
            records = records.Where(
                x => x.Status == status);
        }

        if (query.FromDate.HasValue)
        {
            var fromDate = query.FromDate.Value;

            records = records.Where(
                x => x.BusinessDate >= fromDate);
        }

        if (query.ToDate.HasValue)
        {
            var toDate = query.ToDate.Value;

            records = records.Where(
                x => x.BusinessDate <= toDate);
        }

        var scopedRecords =
            from correction in records
            join employee in _db.Employees.AsNoTracking()
                on correction.EmployeeId equals employee.Id
            join user in _db.Users.AsNoTracking()
                on employee.UserId equals user.Id
            where scope.Scope !=
                      AttendanceCorrectionValidation.InboxScope
                  || employee.UserId != actorUserId
            select new
            {
                Correction = correction,
                employee.EmployeeNumber,
                user.FullName
            };

        var totalCount =
            await scopedRecords.CountAsync(
                cancellationToken);

        var rows = await scopedRecords
            .OrderByDescending(
                x => x.Correction.CreatedAtUtc)
            .ThenByDescending(
                x => x.Correction.BusinessDate)
            .ThenBy(x => x.Correction.Id)
            .Skip(offset)
            .Take(query.PageSize)
            .ToListAsync(cancellationToken);

        var items = rows.Select(
            x => MapCorrectionSummary(
                x.Correction,
                x.EmployeeNumber,
                x.FullName))
            .ToArray();

        return AttendanceServiceResult<
            AttendanceCorrectionPageResponse>.Ok(
                new AttendanceCorrectionPageResponse(
                    query.Page,
                    query.PageSize,
                    totalCount,
                    items));
    }

    public async Task<
        AttendanceServiceResult<AttendanceCorrectionDetailResponse>>
        GetCorrectionByIdAsync(
            Guid actorUserId,
            Guid correctionId,
            CancellationToken cancellationToken = default)
    {
        // Validate the account and role before looking up a
        // correction. Approvers do not require an employee profile.
        // Record-level ownership and approval scope are checked
        // by AuthorizeDetailAsync after the lookup.
        var actor = await new LeaveAuthorization(_users)
            .AuthorizeAsync(
                actorUserId,
                new[]
                {
                    AppRoles.Employee,
                    AppRoles.HRManager,
                    AppRoles.CEO
                },
                cancellationToken);

        if (!actor.IsSuccess)
        {
            var status = actor.Status switch
            {
                LeaveResultStatus.Unauthorized =>
                    AttendanceResultStatus.Unauthorized,

                LeaveResultStatus.ValidationError =>
                    AttendanceResultStatus.ValidationError,

                _ => AttendanceResultStatus.Forbidden
            };

            return AttendanceServiceResult<
                AttendanceCorrectionDetailResponse>.Fail(
                    status,
                    actor.ErrorCode ?? "CORRECTION_ACCESS_DENIED",
                    actor.Message ?? "Correction access is forbidden.");
        }

        if (correctionId == Guid.Empty)
        {
            return AttendanceServiceResult<
                AttendanceCorrectionDetailResponse>.Fail(
                    AttendanceResultStatus.ValidationError,
                    "CORRECTION_INVALID_ID",
                    "Correction ID is invalid.");
        }

        var row = await (
            from correction in
                _db.AttendanceCorrectionRequests.AsNoTracking()
            join employee in _db.Employees.AsNoTracking()
                on correction.EmployeeId equals employee.Id
            join user in _db.Users.AsNoTracking()
                on employee.UserId equals user.Id
            where correction.Id == correctionId
            select new
            {
                Correction = correction,
                employee.UserId,
                employee.EmployeeNumber,
                user.FullName
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (row is null)
        {
            return AttendanceServiceResult<
                AttendanceCorrectionDetailResponse>.Fail(
                    AttendanceResultStatus.NotFound,
                    "CORRECTION_NOT_FOUND",
                    "Attendance correction was not found.");
        }

        var authorization =
            await _access.AuthorizeDetailAsync(
                actorUserId,
                row.Correction,
                row.UserId,
                cancellationToken);

        if (!authorization.IsSuccess)
        {
            return ForwardFailure<
                string,
                AttendanceCorrectionDetailResponse>(
                    authorization);
        }

        var snapshots =
            await _db.AttendanceCorrectionSnapshots
                .AsNoTracking()
                .Where(x =>
                    x.AttendanceCorrectionRequestId ==
                        correctionId)
                .ToListAsync(cancellationToken);

        var decision =
            await _db.AttendanceCorrectionDecisions
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    x => x.AttendanceCorrectionRequestId ==
                        correctionId,
                    cancellationToken);

        var original = snapshots.SingleOrDefault(
            x => x.SnapshotKind ==
                AttendanceCorrectionSnapshotKinds.Original);

        var proposed = snapshots.SingleOrDefault(
            x => x.SnapshotKind ==
                AttendanceCorrectionSnapshotKinds.Proposed);

        var applied = snapshots.SingleOrDefault(
            x => x.SnapshotKind ==
                AttendanceCorrectionSnapshotKinds.Applied);

        if (original is null ||
            proposed is null ||
            !HasConsistentCorrectionHistory(
                row.Correction,
                original,
                proposed,
                applied,
                decision))
        {
            return AttendanceServiceResult<
                AttendanceCorrectionDetailResponse>.Fail(
                    AttendanceResultStatus.Conflict,
                    "CORRECTION_HISTORY_INCONSISTENT",
                    "Correction history is inconsistent or changed. " +
                    "Refresh and retry. Contact HR if the issue persists.");
        }

        var response =
            new AttendanceCorrectionDetailResponse(
                MapCorrectionSummary(
                    row.Correction,
                    row.EmployeeNumber,
                    row.FullName),
                row.Correction.Reason,
                MapCorrectionSnapshot(original),
                MapCorrectionSnapshot(proposed),
                applied is null
                    ? null
                    : MapCorrectionSnapshot(applied),
                decision is null
                    ? null
                    : MapCorrectionDecision(decision));

        return AttendanceServiceResult<
            AttendanceCorrectionDetailResponse>.Ok(
                response);
    }

    private static AttendanceCorrectionSummaryResponse
        MapCorrectionSummary(
            AttendanceCorrectionRequest correction,
            string employeeNumber,
            string employeeName)
    {
        return new AttendanceCorrectionSummaryResponse(
            correction.Id,
            correction.EmployeeId,
            employeeNumber,
            employeeName,
            correction.AttendanceSessionId,
            correction.BusinessDate,
            correction.Status,
            correction.RequesterRole,
            correction.RequiredApproverRole,
            correction.OriginalRecordExists,
            correction.RequiresRevalidation,
            DateTime.SpecifyKind(
                correction.CreatedAtUtc,
                DateTimeKind.Utc),
            AsCorrectionUtc(correction.UpdatedAtUtc),
            Convert.ToBase64String(
                correction.RowVersion));
    }

    private static AttendanceCorrectionDecisionResponse
        MapCorrectionDecision(
            AttendanceCorrectionDecision decision)
    {
        return new AttendanceCorrectionDecisionResponse(
            decision.Id,
            decision.Decision,
            decision.Comment,
            decision.DecidedByRole,
            DateTime.SpecifyKind(
                decision.DecidedAtUtc,
                DateTimeKind.Utc),
            decision.OriginalSnapshotId,
            decision.ProposedSnapshotId,
            decision.AppliedSnapshotId,
            decision.AppliedAttendanceSessionId);
    }

    private static bool HasConsistentCorrectionHistory(
        AttendanceCorrectionRequest correction,
        AttendanceCorrectionSnapshot original,
        AttendanceCorrectionSnapshot proposed,
        AttendanceCorrectionSnapshot? applied,
        AttendanceCorrectionDecision? decision)
    {
        if (original.BusinessDate != correction.BusinessDate ||
            proposed.BusinessDate != correction.BusinessDate ||
            original.RecordExists !=
                correction.OriginalRecordExists ||
            !proposed.RecordExists)
        {
            return false;
        }

        if (correction.OriginalRecordExists)
        {
            if (!AttendanceValidation.MatchesRowVersion(
                    original.AttendanceRowVersionSnapshot,
                    correction.OriginalAttendanceRowVersion))
            {
                return false;
            }
        }
        else if (original.AttendanceRowVersionSnapshot is not null ||
                 correction.OriginalAttendanceRowVersion is not null)
        {
            return false;
        }

        if (correction.Status ==
            AttendanceCorrectionStatuses.Pending)
        {
            return decision is null && applied is null;
        }

        if (decision is null ||
            decision.Decision != correction.Status ||
            decision.OriginalSnapshotId != original.Id ||
            decision.ProposedSnapshotId != proposed.Id ||
            decision.DecidedByRole !=
                correction.RequiredApproverRole)
        {
            return false;
        }

        if (correction.Status ==
            AttendanceCorrectionStatuses.Rejected)
        {
            return applied is null &&
                   decision.AppliedSnapshotId is null &&
                   decision.AppliedAttendanceSessionId is null;
        }

        if (correction.Status ==
            AttendanceCorrectionStatuses.Approved)
        {
            return applied is not null &&
                   applied.RecordExists &&
                   applied.BusinessDate ==
                       correction.BusinessDate &&
                   applied.AttendanceRowVersionSnapshot
                       is { Length: 8 } &&
                   decision.AppliedSnapshotId == applied.Id &&
                   decision.AppliedAttendanceSessionId.HasValue &&
                   decision.AppliedAttendanceSessionId.Value
                       != Guid.Empty;
        }

        return false;
    }
}
