using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.LeaveManagement;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.LeaveManagement;

public sealed partial class LeaveManagementService
{
    private async Task<
        LeaveServiceResult<LeaveCancellationImpactResponse>>
        CalculateRestorationAsync(
            LeaveRequest request,
            DateOnly today,
            CancellationToken cancellationToken)
    {
        var issues =
            new List<LeaveEligibilityIssueResponse>();

        if (request.Status != LeaveStatuses.Approved)
        {
            issues.Add(
                new LeaveEligibilityIssueResponse(
                    "LEAVE_NOT_APPROVED",
                    "Only approved leave can be cancelled."));
        }

        if (request.StartDate <= today)
        {
            issues.Add(
                new LeaveEligibilityIssueResponse(
                    "LEAVE_CANCELLATION_TOO_LATE",
                    "Cancellation must be completed before leave starts."));
        }

        if (request.RequestedDays <= 0 ||
            request.StartDate > request.EndDate ||
            request.StartDate.Year != request.LeaveYear ||
            request.EndDate.Year != request.LeaveYear)
        {
            return InvalidRestorationHistory();
        }

        var decision = await _db.LeaveDecisions
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.LeaveRequestId == request.Id,
                cancellationToken);

        if (decision is null ||
            decision.Decision != LeaveStatuses.Approved ||
            decision.DecidedByRole !=
                request.RequiredApproverRole ||
            decision.DecidedByUserId ==
                request.CreatedByUserId)
        {
            return InvalidRestorationHistory();
        }

        var snapshot = await _db
            .LeaveCalculationSnapshots
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.Id ==
                         decision.LeaveCalculationSnapshotId &&
                     x.LeaveRequestId == request.Id,
                cancellationToken);

        if (snapshot is null ||
            snapshot.StartDate != request.StartDate ||
            snapshot.EndDate != request.EndDate ||
            snapshot.CalculatedDays != request.RequestedDays)
        {
            return InvalidRestorationHistory();
        }

        try
        {
            LeaveManagementSnapshotBuilder.Read(snapshot);
        }
        catch (Exception exception)
            when (exception is InvalidOperationException ||
                  exception is ArgumentException ||
                  exception is System.Text.Json.JsonException)
        {
            return InvalidRestorationHistory();
        }

        var typePolicy = await _db
            .LeaveTypePolicyVersions
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.Id == snapshot.LeaveTypePolicyVersionId,
                cancellationToken);

        if (typePolicy is null ||
            typePolicy.LeaveTypeId != request.LeaveTypeId ||
            typePolicy.IsPaid != request.IsPaidSnapshot)
        {
            return InvalidRestorationHistory();
        }

        var ledger = await _db.LeaveBalanceLedger
            .AsNoTracking()
            .Where(x => x.LeaveRequestId == request.Id)
            .ToListAsync(cancellationToken);

        if (ledger.Any(x =>
                x.EntryType ==
                    LeaveLedgerEntryTypes.CancellationCredit))
        {
            return LeaveServiceResult<
                LeaveCancellationImpactResponse>.Fail(
                    LeaveResultStatus.Conflict,
                    "LEAVE_ALREADY_RESTORED",
                    "This leave balance has already been restored.");
        }

        int restorableDays = 0;
        int? currentBalance = null;
        int? projectedBalance = null;

        if (request.IsPaidSnapshot)
        {
            if (!request.LeaveEntitlementId.HasValue ||
                ledger.Count != 1)
            {
                return InvalidRestorationHistory();
            }

            var debit = ledger.Single();

            if (debit.EntryType !=
                    LeaveLedgerEntryTypes.ApprovalDebit ||
                debit.LeaveDecisionId != decision.Id ||
                debit.LeaveCancellationDecisionId.HasValue ||
                debit.LeaveEntitlementId !=
                    request.LeaveEntitlementId.Value ||
                debit.DaysDelta != -snapshot.CalculatedDays ||
                debit.BalanceBeforeDays < 0 ||
                debit.BalanceAfterDays < 0 ||
                (long)debit.BalanceBeforeDays +
                    debit.DaysDelta != debit.BalanceAfterDays ||
                decision.PreviousBalanceDays !=
                    debit.BalanceBeforeDays ||
                decision.ResultingBalanceDays !=
                    debit.BalanceAfterDays)
            {
                return InvalidRestorationHistory();
            }

            var entitlement = await _db.LeaveEntitlements
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    x => x.Id ==
                        request.LeaveEntitlementId.Value,
                    cancellationToken);

            if (entitlement is null ||
                entitlement.EmployeeId != request.EmployeeId ||
                entitlement.LeaveTypeId != request.LeaveTypeId ||
                entitlement.LeaveYear != request.LeaveYear ||
                entitlement.RemainingDays < 0)
            {
                return InvalidRestorationHistory();
            }

            restorableDays = -debit.DaysDelta;

            currentBalance = entitlement.RemainingDays;

            var projected =
                (long)entitlement.RemainingDays +
                restorableDays;

            if (projected > int.MaxValue)
            {
                issues.Add(
                    new LeaveEligibilityIssueResponse(
                        "LEAVE_BALANCE_OVERFLOW",
                        "The restored balance exceeds the supported limit."));
            }
            else
            {
                projectedBalance = (int)projected;
            }
        }
        else
        {
            if (request.LeaveEntitlementId.HasValue ||
                ledger.Count != 0 ||
                decision.PreviousBalanceDays.HasValue ||
                decision.ResultingBalanceDays.HasValue)
            {
                return InvalidRestorationHistory();
            }
        }

        var response =
            new LeaveCancellationImpactResponse(
                request.LeaveYear,
                snapshot.CalculatedDays,
                restorableDays,
                currentBalance,
                projectedBalance,
                issues.Count == 0,
                issues.AsReadOnly(),
                DateTime.UtcNow);

        return LeaveServiceResult<
            LeaveCancellationImpactResponse>.Ok(response);
    }

    private static LeaveServiceResult<
        LeaveCancellationImpactResponse>
        InvalidRestorationHistory()
    {
        return LeaveServiceResult<
            LeaveCancellationImpactResponse>.Fail(
                LeaveResultStatus.Conflict,
                "LEAVE_RESTORATION_HISTORY_INVALID",
                "The original approval or balance history is inconsistent.");
    }
}
