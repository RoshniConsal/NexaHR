using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.AttendanceCorrections;
using NexaHR.Application.Interfaces.Attendance;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Services.Leave;

namespace NexaHR.Infrastructure.Services.AttendanceCorrections;

public sealed partial class AttendanceCorrectionService
{
    public Task<
        AttendanceServiceResult<AttendanceCorrectionDetailResponse>>
        DecideCorrectionAsync(
            Guid actorUserId,
            Guid correctionId,
            AttendanceCorrectionDecisionRequest request,
            CancellationToken cancellationToken = default)
    {
        return _transactions.ExecuteAsync<
            AttendanceCorrectionDetailResponse>(
                async ct =>
                {
                    var actorAuthorization =
                        await new LeaveAuthorization(_users)
                            .AuthorizeAsync(
                                actorUserId,
                                new[]
                                {
                                    AppRoles.HRManager,
                                    AppRoles.CEO
                                },
                                ct);

                    if (!actorAuthorization.IsSuccess)
                    {
                        return DecisionFailure(
                            actorAuthorization.Status.ToString()
                                == "Unauthorized"
                                ? AttendanceResultStatus.Unauthorized
                                : AttendanceResultStatus.Forbidden,
                            actorAuthorization.ErrorCode
                                ?? "CORRECTION_ACCESS_DENIED",
                            actorAuthorization.Message
                                ?? "Access denied.");
                    }

                    if (correctionId == Guid.Empty)
                    {
                        return DecisionFailure(
                            AttendanceResultStatus.ValidationError,
                            "CORRECTION_INVALID_ID",
                            "Correction ID is invalid.");
                    }

                    if (!AttendanceCorrectionValidation
                        .TryValidateDecision(
                            request,
                            out var validated,
                            out var errorCode,
                            out var message))
                    {
                        return DecisionFailure(
                            AttendanceResultStatus.ValidationError,
                            errorCode,
                            message);
                    }

                    var requested = validated!;

                    var correction =
                        await _db.AttendanceCorrectionRequests
                            .SingleOrDefaultAsync(
                                x => x.Id == correctionId,
                                ct);

                    if (correction is null)
                    {
                        return DecisionFailure(
                            AttendanceResultStatus.NotFound,
                            "CORRECTION_NOT_FOUND",
                            "Attendance correction was not found.");
                    }

                    var employee =
                        await _db.Employees
                            .AsNoTracking()
                            .SingleOrDefaultAsync(
                                x => x.Id == correction.EmployeeId,
                                ct);

                    if (employee is null ||
                        employee.UserId !=
                            correction.CreatedByUserId)
                    {
                        return DecisionConflict(
                            "CORRECTION_OWNER_INVALID",
                            "Correction ownership is inconsistent.");
                    }

                    var authorization =
                        await _access.AuthorizeDecisionAsync(
                            actorUserId,
                            correction,
                            employee.UserId,
                            ct);

                    if (!authorization.IsSuccess)
                    {
                        return ForwardFailure<
                            string,
                            AttendanceCorrectionDetailResponse>(
                                authorization);
                    }

                    var actorRole = authorization.Data!;

                    var owner =
                        await _users.FindByIdAsync(
                            employee.UserId.ToString());

                    if (owner is null)
                    {
                        return DecisionConflict(
                            "CORRECTION_OWNER_INVALID",
                            "Correction owner is unavailable.");
                    }

                    var snapshots =
                        await _db.AttendanceCorrectionSnapshots
                            .AsNoTracking()
                            .Where(x =>
                                x.AttendanceCorrectionRequestId ==
                                    correctionId)
                            .ToListAsync(ct);

                    var original = snapshots.SingleOrDefault(
                        x => x.SnapshotKind ==
                            AttendanceCorrectionSnapshotKinds.Original);

                    var proposed = snapshots.SingleOrDefault(
                        x => x.SnapshotKind ==
                            AttendanceCorrectionSnapshotKinds.Proposed);

                    var applied = snapshots.SingleOrDefault(
                        x => x.SnapshotKind ==
                            AttendanceCorrectionSnapshotKinds.Applied);

                    var existingDecision =
                        await _db.AttendanceCorrectionDecisions
                            .AsNoTracking()
                            .SingleOrDefaultAsync(
                                x => x.AttendanceCorrectionRequestId ==
                                    correctionId,
                                ct);

                    if (original is null ||
                        proposed is null ||
                        !HasConsistentCorrectionHistory(
                            correction,
                            original,
                            proposed,
                            applied,
                            existingDecision))
                    {
                        return DecisionConflict(
                            "CORRECTION_HISTORY_INCONSISTENT",
                            "Correction history is inconsistent.");
                    }

                    // An exact replay returns the existing decision.
                    // It never reapplies attendance changes.
                    if (existingDecision is not null)
                    {
                        if (AttendanceCorrectionConcurrency
                            .MatchesDecisionReplay(
                                existingDecision,
                                requested,
                                actorUserId,
                                actorRole))
                        {
                            return AttendanceServiceResult<
                                AttendanceCorrectionDetailResponse>.Ok(
                                    BuildDecisionResponse(
                                        correction,
                                        employee,
                                        owner.FullName,
                                        original,
                                        proposed,
                                        applied,
                                        existingDecision));
                        }

                        return DecisionConflict(
                            "CORRECTION_ALREADY_DECIDED",
                            "The correction already has a final decision.");
                    }

                    if (correction.Status !=
                        AttendanceCorrectionStatuses.Pending)
                    {
                        return DecisionConflict(
                            "CORRECTION_NOT_PENDING",
                            "Only pending corrections can be decided.");
                    }

                    if (!AttendanceCorrectionConcurrency
                        .MatchesRequestVersion(
                            correction,
                            requested.RowVersion))
                    {
                        return DecisionConflict(
                            "CORRECTION_VERSION_CHANGED",
                            "Correction changed. Refresh and retry.");
                    }

                    var now = DateTimeOffset.UtcNow;

                    AttendanceSession? appliedSession = null;

                    if (requested.Decision ==
                        AttendanceCorrectionStatuses.Approved)
                    {
                        // Approval requires the requester to remain
                        // eligible under the original role.
                        var ownerAuthorization =
                            await new LeaveAuthorization(_users)
                                .AuthorizeAsync(
                                    employee.UserId,
                                    new[]
                                    {
                                        correction.RequesterRole
                                    },
                                    ct);

                        if (!ownerAuthorization.IsSuccess)
                        {
                            return DecisionConflict(
                                "CORRECTION_REQUESTER_INELIGIBLE",
                                "Requester eligibility changed. " +
                                "Reject the request instead.");
                        }

                        var applier =
                            new AttendanceCorrectionApplier(
                                _db,
                                _calendar);

                        var applicationResult =
                            await applier.ApplyAsync(
                                correction,
                                original,
                                proposed,
                                employee,
                                actorUserId,
                                now,
                                ct);

                        if (!applicationResult.IsSuccess)
                        {
                            return ForwardFailure<
                                AttendanceSession,
                                AttendanceCorrectionDetailResponse>(
                                    applicationResult);
                        }

                        appliedSession = applicationResult.Data!;

                        // Obtain SQL Server-generated RowVersion.
                        // The outer transaction remains uncommitted.
                        await _db.SaveChangesAsync(ct);

                        if (appliedSession.RowVersion.Length != 8)
                        {
                            throw new InvalidOperationException(
                                "Applied attendance version is invalid.");
                        }

                        applied =
                            new AttendanceCorrectionSnapshot
                            {
                                Id = Guid.NewGuid(),

                                AttendanceCorrectionRequestId =
                                    correction.Id,

                                SnapshotKind =
                                    AttendanceCorrectionSnapshotKinds
                                        .Applied,

                                RecordExists = true,

                                BusinessDate =
                                    appliedSession.BusinessDate,

                                ClockInAtUtc =
                                    appliedSession.ClockInAtUtc,

                                ClockOutAtUtc =
                                    appliedSession.ClockOutAtUtc,

                                Location =
                                    appliedSession.Location,

                                CalendarPolicyVersionId =
                                    appliedSession.CalendarPolicyVersionId,

                                IsWorkingDay =
                                    appliedSession.IsWorkingDay,

                                IsLate =
                                    appliedSession.IsLate,

                                IsAttendanceOnApprovedLeave =
                                    appliedSession
                                        .IsAttendanceOnApprovedLeave,

                                AttendanceRowVersionSnapshot =
                                    appliedSession.RowVersion.ToArray(),

                                CreatedAtUtc = now.UtcDateTime,

                                CreatedByUserId = actorUserId
                            };

                        _db.AttendanceCorrectionSnapshots.Add(
                            applied);
                    }

                    // Rejection does not load, modify or create
                    // an attendance session.

                    _db.Entry(correction)
                        .Property(x => x.RowVersion)
                        .OriginalValue =
                            requested.RowVersion.ToArray();

                    correction.Status = requested.Decision;

                    correction.RequiresRevalidation = false;

                    correction.UpdatedAtUtc = now.UtcDateTime;

                    correction.UpdatedByUserId = actorUserId;

                    var decision =
                        new AttendanceCorrectionDecision
                        {
                            Id = Guid.NewGuid(),

                            AttendanceCorrectionRequestId =
                                correction.Id,

                            Decision = requested.Decision,

                            Comment = requested.Comment,

                            DecidedByUserId = actorUserId,

                            DecidedByRole = actorRole,

                            DecidedAtUtc = now.UtcDateTime,

                            OriginalSnapshotId = original.Id,

                            ProposedSnapshotId = proposed.Id,

                            AppliedSnapshotId = applied?.Id,

                            AppliedAttendanceSessionId =
                                appliedSession?.Id,

                            RequestRowVersionSnapshot =
                                requested.RowVersion.ToArray(),

                            IdempotencyKey =
                                requested.IdempotencyKey
                        };

                    _db.AttendanceCorrectionDecisions.Add(
                        decision);

                    _audit.StageDecision(
                        correction,
                        decision);

                    await _db.SaveChangesAsync(ct);

                    if (!HasConsistentCorrectionHistory(
                            correction,
                            original,
                            proposed,
                            applied,
                            decision))
                    {
                        throw new InvalidOperationException(
                            "Final correction history is inconsistent.");
                    }

                    return AttendanceServiceResult<
                        AttendanceCorrectionDetailResponse>.Ok(
                            BuildDecisionResponse(
                                correction,
                                employee,
                                owner.FullName,
                                original,
                                proposed,
                                applied,
                                decision));
                },
                cancellationToken);
    }

    private static AttendanceCorrectionDetailResponse
        BuildDecisionResponse(
            AttendanceCorrectionRequest correction,
            Employee employee,
            string employeeName,
            AttendanceCorrectionSnapshot original,
            AttendanceCorrectionSnapshot proposed,
            AttendanceCorrectionSnapshot? applied,
            AttendanceCorrectionDecision decision)
    {
        return new AttendanceCorrectionDetailResponse(
            MapCorrectionSummary(
                correction,
                employee.EmployeeNumber,
                employeeName),
            correction.Reason,
            MapCorrectionSnapshot(original),
            MapCorrectionSnapshot(proposed),
            applied is null
                ? null
                : MapCorrectionSnapshot(applied),
            MapCorrectionDecision(decision));
    }

    private static AttendanceServiceResult<
        AttendanceCorrectionDetailResponse>
        DecisionConflict(
            string code,
            string message)
    {
        return DecisionFailure(
            AttendanceResultStatus.Conflict,
            code,
            message);
    }

    private static AttendanceServiceResult<
        AttendanceCorrectionDetailResponse>
        DecisionFailure(
            AttendanceResultStatus status,
            string code,
            string message)
    {
        return AttendanceServiceResult<
            AttendanceCorrectionDetailResponse>.Fail(
                status,
                code,
                message);
    }
}
