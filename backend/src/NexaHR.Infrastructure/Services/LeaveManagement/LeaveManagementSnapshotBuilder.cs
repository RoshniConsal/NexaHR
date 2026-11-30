using NexaHR.Domain.Entities;
using NexaHR.Domain.Rules.Leave;

namespace NexaHR.Infrastructure.Services.LeaveManagement;

internal static class LeaveManagementSnapshotBuilder
{
    internal static LeaveCalculationSnapshot Create(
        Guid leaveRequestId,
        int revisionNumber,
        LeaveCalculationContext calculation,
        Guid actorUserId,
        DateTime createdAtUtc)
    {
        ArgumentNullException.ThrowIfNull(calculation);

        if (leaveRequestId == Guid.Empty)
        {
            throw new ArgumentException(
                "Leave request identity is required.",
                nameof(leaveRequestId));
        }

        if (actorUserId == Guid.Empty)
        {
            throw new ArgumentException(
                "Actor identity is required.",
                nameof(actorUserId));
        }

        if (revisionNumber < 1)
        {
            throw new ArgumentOutOfRangeException(
                nameof(revisionNumber));
        }

        if (createdAtUtc.Kind != DateTimeKind.Utc)
        {
            throw new ArgumentException(
                "A UTC timestamp is required.",
                nameof(createdAtUtc));
        }

        var details = calculation.Details;

        if (details.Days.Count == 0)
        {
            throw new InvalidOperationException(
                "Calculation details are required.");
        }

        var startDate = details.Days[0].Date;

        var endDate = details.Days[^1].Date;

        var calculatedDays = details.Days.Count(
            x => x.IsWorkingDay);

        if (calculatedDays <= 0)
        {
            throw new InvalidOperationException(
                "A leave snapshot requires at least one working day.");
        }

        if (calculation.TypePolicy.Id == Guid.Empty ||
            calculation.TypePolicy.LeaveTypeId == Guid.Empty ||
            calculation.TypePolicy.VersionNumber < 1)
        {
            throw new InvalidOperationException(
                "A valid leave type policy version is required.");
        }

        var calendarPolicyVersionId =
            details.Days[0].CalendarPolicyVersionId;

        if (calendarPolicyVersionId == Guid.Empty)
        {
            throw new InvalidOperationException(
                "A calendar policy version is required.");
        }

        var calculationJson =
            LeaveCalculationDetailsCodec.Serialize(
                details,
                startDate,
                endDate,
                calculatedDays);

        return new LeaveCalculationSnapshot
        {
            Id = Guid.NewGuid(),

            LeaveRequestId = leaveRequestId,

            RevisionNumber = revisionNumber,

            StartDate = startDate,

            EndDate = endDate,

            CalculatedDays = calculatedDays,

            CalendarPolicyVersionId =
                calendarPolicyVersionId,

            LeaveTypePolicyVersionId =
                calculation.TypePolicy.Id,

            CalculationDetailsJson =
                calculationJson,

            CreatedAtUtc = createdAtUtc,

            CreatedByUserId = actorUserId
        };
    }

    internal static LeaveCalculationDetails Read(
        LeaveCalculationSnapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);

        if (snapshot.Id == Guid.Empty ||
            snapshot.LeaveRequestId == Guid.Empty ||
            snapshot.RevisionNumber < 1 ||
            snapshot.CalculatedDays <= 0 ||
            snapshot.CalendarPolicyVersionId == Guid.Empty ||
            snapshot.LeaveTypePolicyVersionId == Guid.Empty)
        {
            throw new InvalidOperationException(
                "The leave calculation snapshot is invalid.");
        }

        var details =
            LeaveCalculationDetailsCodec.Deserialize(
                snapshot.CalculationDetailsJson,
                snapshot.StartDate,
                snapshot.EndDate,
                snapshot.CalculatedDays);

        if (details.Days.Count == 0 ||
            details.Days[0].CalendarPolicyVersionId !=
                snapshot.CalendarPolicyVersionId)
        {
            throw new InvalidOperationException(
                "The snapshot calendar reference is inconsistent.");
        }

        return details;
    }

    internal static bool MatchesCalculation(
        LeaveCalculationSnapshot snapshot,
        LeaveCalculationContext calculation)
    {
        ArgumentNullException.ThrowIfNull(calculation);

        var existing = Read(snapshot);

        var current = calculation.Details;

        return snapshot.LeaveTypePolicyVersionId ==
                   calculation.TypePolicy.Id &&
               existing.SchemaVersion ==
                   current.SchemaVersion &&
               existing.Days.SequenceEqual(current.Days);
    }
}
