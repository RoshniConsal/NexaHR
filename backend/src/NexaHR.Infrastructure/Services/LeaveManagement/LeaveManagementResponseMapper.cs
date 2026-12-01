using NexaHR.Application.DTOs.LeaveManagement;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.LeaveManagement;

internal static class LeaveManagementResponseMapper
{
    internal static DateTime AsUtc(DateTime value)
    {
        return DateTime.SpecifyKind(
            value,
            DateTimeKind.Utc);
    }

    internal static DateTime? AsNullableUtc(
        DateTime? value)
    {
        return value.HasValue
            ? AsUtc(value.Value)
            : null;
    }

    internal static LeaveRequestSummaryResponse
        MapRequest(
            LeaveRequest request,
            string employeeNumber,
            string employeeName,
            LeaveCancellationSummaryResponse?
                latestCancellation = null)
    {
        return new LeaveRequestSummaryResponse(
            request.Id,
            request.EmployeeId,
            employeeNumber,
            employeeName,
            request.LeaveTypeId,
            request.LeaveTypeNameSnapshot,
            request.IsPaidSnapshot,
            request.LeaveYear,
            request.StartDate,
            request.EndDate,
            request.RequestedDays,
            request.Status,
            request.RequesterRole,
            request.RequiredApproverRole,
            request.RequiresRevalidation,
            AsUtc(request.CreatedAtUtc),
            AsNullableUtc(request.UpdatedAtUtc),
            AsNullableUtc(request.CancelledAtUtc),
            Convert.ToBase64String(request.RowVersion),
            latestCancellation);
    }

    internal static LeaveCalculationSnapshotResponse
        MapSnapshot(
            LeaveCalculationSnapshot snapshot)
    {
        var details =
            LeaveManagementSnapshotBuilder.Read(snapshot);

        return new LeaveCalculationSnapshotResponse(
            snapshot.Id,
            snapshot.RevisionNumber,
            snapshot.StartDate,
            snapshot.EndDate,
            snapshot.CalculatedDays,
            snapshot.LeaveTypePolicyVersionId,
            snapshot.CalendarPolicyVersionId,
            details.Days.Select(x =>
                new LeaveCalculationDayResponse(
                    x.Date,
                    x.CalendarPolicyVersionId,
                    x.IsWorkingDay))
                .ToArray(),
            AsUtc(snapshot.CreatedAtUtc));
    }

    internal static LeaveDecisionResponse
        MapDecision(LeaveDecision decision)
    {
        return new LeaveDecisionResponse(
            decision.Id,
            decision.Decision,
            decision.Comment,
            decision.DecidedByRole,
            AsUtc(decision.DecidedAtUtc),
            decision.LeaveCalculationSnapshotId,
            decision.PreviousBalanceDays,
            decision.ResultingBalanceDays);
    }

    internal static LeaveCancellationSummaryResponse
        MapCancellation(
            LeaveCancellationRequest cancellation)
    {
        return new LeaveCancellationSummaryResponse(
            cancellation.Id,
            cancellation.LeaveRequestId,
            cancellation.Status,
            cancellation.RequesterRole,
            cancellation.RequiredApproverRole,
            AsUtc(cancellation.CreatedAtUtc),
            AsNullableUtc(cancellation.UpdatedAtUtc),
            Convert.ToBase64String(
                cancellation.RowVersion));
    }

    internal static LeaveCancellationDecisionResponse
        MapCancellationDecision(
            LeaveCancellationDecision decision)
    {
        return new LeaveCancellationDecisionResponse(
            decision.Id,
            decision.Decision,
            decision.Comment,
            decision.DecidedByRole,
            AsUtc(decision.DecidedAtUtc),
            decision.RestoredDays,
            decision.PreviousBalanceDays,
            decision.ResultingBalanceDays);
    }
}
