using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.AttendanceCorrections;
using NexaHR.Application.Interfaces.Attendance;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Services.Attendance;

namespace NexaHR.Infrastructure.Services.AttendanceCorrections;

public sealed partial class AttendanceCorrectionService
{
    public Task<
        AttendanceServiceResult<AttendanceCorrectionDetailResponse>>
        CreateCorrectionAsync(
            Guid actorUserId,
            CreateAttendanceCorrectionRequest request,
            CancellationToken cancellationToken = default)
    {
        return _transactions.ExecuteAsync<
            AttendanceCorrectionDetailResponse>(
                async ct =>
                {
                    var authorization =
                        await _access.AuthorizeSubmissionAsync(
                            actorUserId,
                            ct);

                    if (!authorization.IsSuccess)
                    {
                        return ForwardFailure<
                            string,
                            AttendanceCorrectionDetailResponse>(
                                authorization);
                    }

                    var employeeResult =
                        await _access.ResolveOwnEmployeeAsync(
                            actorUserId,
                            ct);

                    if (!employeeResult.IsSuccess)
                    {
                        return ForwardFailure<
                            Employee,
                            AttendanceCorrectionDetailResponse>(
                                employeeResult);
                    }

                    var employee = employeeResult.Data!;
                    var requesterRole = authorization.Data!;
                    var now = DateTimeOffset.UtcNow;

                    if (!AttendanceCorrectionValidation
                        .TryValidateProposal(
                            request,
                            employee.JoiningDate,
                            now,
                            out var validated,
                            out var errorCode,
                            out var message))
                    {
                        return AttendanceServiceResult<
                            AttendanceCorrectionDetailResponse>.Fail(
                                AttendanceResultStatus.ValidationError,
                                errorCode,
                                message);
                    }

                    var proposal = validated!;

                    var session = await _db.AttendanceSessions
                        .AsNoTracking()
                        .SingleOrDefaultAsync(
                            x => x.EmployeeId == employee.Id &&
                                 x.BusinessDate ==
                                     proposal.BusinessDate,
                            ct);

                    if (proposal.AttendanceId.HasValue)
                    {
                        if (session is null ||
                            session.Id !=
                                proposal.AttendanceId.Value)
                        {
                            return AttendanceServiceResult<
                                AttendanceCorrectionDetailResponse>.Fail(
                                    AttendanceResultStatus.Conflict,
                                    "CORRECTION_ORIGINAL_RECORD_CHANGED",
                                    "The original attendance record " +
                                    "does not match. Refresh and retry.");
                        }

                        if (!AttendanceValidation.MatchesRowVersion(
                                session.RowVersion,
                                proposal.OriginalAttendanceRowVersion))
                        {
                            return AttendanceServiceResult<
                                AttendanceCorrectionDetailResponse>.Fail(
                                    AttendanceResultStatus.Conflict,
                                    "CORRECTION_ORIGINAL_VERSION_CHANGED",
                                    "Attendance changed. Refresh the " +
                                    "record before submitting a correction.");
                        }
                    }
                    else if (session is not null)
                    {
                        return AttendanceServiceResult<
                            AttendanceCorrectionDetailResponse>.Fail(
                                AttendanceResultStatus.Conflict,
                                "CORRECTION_ATTENDANCE_ALREADY_EXISTS",
                                "Attendance already exists for this date. " +
                                "Submit its ID and current version.");
                    }

                    var pendingExists =
                        await _db.AttendanceCorrectionRequests
                            .AsNoTracking()
                            .AnyAsync(
                                x => x.EmployeeId == employee.Id &&
                                     x.BusinessDate ==
                                         proposal.BusinessDate &&
                                     x.Status ==
                                         AttendanceCorrectionStatuses.Pending,
                                ct);

                    if (pendingExists)
                    {
                        return AttendanceServiceResult<
                            AttendanceCorrectionDetailResponse>.Fail(
                                AttendanceResultStatus.Conflict,
                                "CORRECTION_PENDING_ALREADY_EXISTS",
                                "A pending correction already exists " +
                                "for this business date.");
                    }

                    var user =
                        await _users.FindByIdAsync(
                            actorUserId.ToString());

                    if (user is null)
                    {
                        return AttendanceServiceResult<
                            AttendanceCorrectionDetailResponse>.Fail(
                                AttendanceResultStatus.Unauthorized,
                                "CORRECTION_USER_NOT_FOUND",
                                "Authenticated user was not found.");
                    }

                    var correction =
                        new AttendanceCorrectionRequest
                        {
                            Id = Guid.NewGuid(),

                            EmployeeId = employee.Id,

                            AttendanceSessionId = session?.Id,

                            BusinessDate = proposal.BusinessDate,

                            Reason = proposal.Reason,

                            Status =
                                AttendanceCorrectionStatuses.Pending,

                            RequesterRole = requesterRole,

                            RequiredApproverRole =
                                AttendanceCorrectionAccess
                                    .GetRequiredApproverRole(
                                        requesterRole),

                            OriginalRecordExists =
                                session is not null,

                            OriginalAttendanceRowVersion =
                                session?.RowVersion.ToArray(),

                            RequiresRevalidation = false,

                            CreatedAtUtc = now.UtcDateTime,

                            CreatedByUserId = actorUserId
                        };

                    var original =
                        AttendanceCorrectionSnapshotBuilder
                            .CreateOriginal(
                                correction.Id,
                                employee.Id,
                                proposal.BusinessDate,
                                session,
                                actorUserId,
                                now.UtcDateTime);

                    var snapshotBuilder =
                        new AttendanceCorrectionSnapshotBuilder(
                            _calendar);

                    var proposedResult =
                        await snapshotBuilder.CreateProposedAsync(
                            correction.Id,
                            employee.Id,
                            proposal,
                            actorUserId,
                            now.UtcDateTime,
                            ct);

                    if (!proposedResult.IsSuccess)
                    {
                        return ForwardFailure<
                            AttendanceCorrectionSnapshot,
                            AttendanceCorrectionDetailResponse>(
                                proposedResult);
                    }

                    var proposed = proposedResult.Data!;

                    correction.Snapshots.Add(original);
                    correction.Snapshots.Add(proposed);

                    _db.AttendanceCorrectionRequests.Add(
                        correction);

                    // Audit staging will be connected before
                    // controller registration and runtime testing.

                    _audit.StageSubmission(correction);

                    await _db.SaveChangesAsync(ct);

                    var summary =
                        new AttendanceCorrectionSummaryResponse(
                            correction.Id,
                            employee.Id,
                            employee.EmployeeNumber,
                            user.FullName,
                            correction.AttendanceSessionId,
                            correction.BusinessDate,
                            correction.Status,
                            correction.RequesterRole,
                            correction.RequiredApproverRole,
                            correction.OriginalRecordExists,
                            correction.RequiresRevalidation,
                            correction.CreatedAtUtc,
                            correction.UpdatedAtUtc,
                            Convert.ToBase64String(
                                correction.RowVersion));

                    var response =
                        new AttendanceCorrectionDetailResponse(
                            summary,
                            correction.Reason,
                            MapCorrectionSnapshot(original),
                            MapCorrectionSnapshot(proposed),
                            null,
                            null);

                    return AttendanceServiceResult<
                        AttendanceCorrectionDetailResponse>.Ok(
                            response);
                },
                cancellationToken);
    }

    private static AttendanceCorrectionSnapshotResponse
        MapCorrectionSnapshot(
            AttendanceCorrectionSnapshot snapshot)
    {
        return new AttendanceCorrectionSnapshotResponse(
            snapshot.Id,
            snapshot.SnapshotKind,
            snapshot.RecordExists,
            snapshot.BusinessDate,
            AsCorrectionUtc(snapshot.ClockInAtUtc),
            AsCorrectionUtc(snapshot.ClockOutAtUtc),
            snapshot.Location,
            snapshot.CalendarPolicyVersionId,
            snapshot.IsWorkingDay,
            snapshot.IsLate,
            snapshot.IsAttendanceOnApprovedLeave,
            snapshot.AttendanceRowVersionSnapshot is null
                ? null
                : Convert.ToBase64String(
                    snapshot.AttendanceRowVersionSnapshot),
            DateTime.SpecifyKind(
                snapshot.CreatedAtUtc,
                DateTimeKind.Utc));
    }

    private static DateTime? AsCorrectionUtc(DateTime? value)
    {
        return value.HasValue
            ? DateTime.SpecifyKind(
                value.Value,
                DateTimeKind.Utc)
            : null;
    }
}
