using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Services.Attendance;

namespace NexaHR.Infrastructure.Services.AttendanceCorrections;

internal static class AttendanceCorrectionConcurrency
{
    internal static bool MatchesOriginalRecord(
        AttendanceCorrectionRequest correction,
        AttendanceCorrectionSnapshot original,
        AttendanceSession? current)
    {
        ArgumentNullException.ThrowIfNull(correction);
        ArgumentNullException.ThrowIfNull(original);

        if (original.AttendanceCorrectionRequestId !=
                correction.Id ||
            original.SnapshotKind !=
                AttendanceCorrectionSnapshotKinds.Original ||
            original.BusinessDate !=
                correction.BusinessDate ||
            original.RecordExists !=
                correction.OriginalRecordExists)
        {
            return false;
        }

        if (!correction.OriginalRecordExists)
        {
            return current is null &&
                   correction.AttendanceSessionId is null &&
                   correction.OriginalAttendanceRowVersion is null &&
                   original.AttendanceRowVersionSnapshot is null &&
                   original.ClockInAtUtc is null &&
                   original.ClockOutAtUtc is null &&
                   original.Location is null &&
                   original.CalendarPolicyVersionId is null &&
                   original.IsWorkingDay is null &&
                   original.IsLate is null &&
                   original.IsAttendanceOnApprovedLeave is null;
        }

        if (current is null ||
            current.Id == Guid.Empty ||
            current.Id != correction.AttendanceSessionId ||
            current.EmployeeId != correction.EmployeeId ||
            current.BusinessDate != correction.BusinessDate)
        {
            return false;
        }

        if (!AttendanceValidation.MatchesRowVersion(
                correction.OriginalAttendanceRowVersion,
                original.AttendanceRowVersionSnapshot))
        {
            return false;
        }

        if (!AttendanceValidation.MatchesRowVersion(
                current.RowVersion,
                correction.OriginalAttendanceRowVersion))
        {
            return false;
        }

        return
            original.ClockInAtUtc == current.ClockInAtUtc &&
            original.ClockOutAtUtc == current.ClockOutAtUtc &&
            string.Equals(
                original.Location,
                current.Location,
                StringComparison.Ordinal) &&
            original.CalendarPolicyVersionId ==
                current.CalendarPolicyVersionId &&
            original.IsWorkingDay ==
                current.IsWorkingDay &&
            original.IsLate ==
                current.IsLate &&
            original.IsAttendanceOnApprovedLeave ==
                current.IsAttendanceOnApprovedLeave;
    }

    internal static bool MatchesRequestVersion(
        AttendanceCorrectionRequest correction,
        byte[] expectedVersion)
    {
        ArgumentNullException.ThrowIfNull(correction);

        return AttendanceValidation.MatchesRowVersion(
            correction.RowVersion,
            expectedVersion);
    }

    internal static bool MatchesDecisionReplay(
        AttendanceCorrectionDecision existing,
        ValidatedCorrectionDecision requested,
        Guid actorUserId,
        string actorRole)
    {
        ArgumentNullException.ThrowIfNull(existing);
        ArgumentNullException.ThrowIfNull(requested);

        if (string.IsNullOrWhiteSpace(
                requested.IdempotencyKey))
        {
            return false;
        }

        return
            actorUserId != Guid.Empty &&
            existing.DecidedByUserId == actorUserId &&
            existing.DecidedByRole == actorRole &&
            string.Equals(
                existing.IdempotencyKey,
                requested.IdempotencyKey,
                StringComparison.Ordinal) &&
            string.Equals(
                existing.Decision,
                requested.Decision,
                StringComparison.Ordinal) &&
            string.Equals(
                existing.Comment,
                requested.Comment,
                StringComparison.Ordinal) &&
            AttendanceValidation.MatchesRowVersion(
                existing.RequestRowVersionSnapshot,
                requested.RowVersion);
    }
}
