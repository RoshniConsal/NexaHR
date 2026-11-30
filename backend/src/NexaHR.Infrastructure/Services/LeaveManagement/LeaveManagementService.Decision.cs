using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.LeaveManagement;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Services.Calendar;

namespace NexaHR.Infrastructure.Services.LeaveManagement;

public sealed partial class LeaveManagementService
{
    public Task<
        LeaveServiceResult<LeaveRequestDetailResponse>>
        DecideRequestAsync(
            Guid actorUserId,
            Guid requestId,
            LeaveRequestDecisionRequest request,
            CancellationToken cancellationToken = default)
    {
        return _transactions.ExecuteAsync<
            LeaveRequestDetailResponse>(
                async ct =>
        {
            var authorization =
                await _access.AuthorizeReadAsync(
                    actorUserId,
                    ct);

            if (!authorization.IsSuccess)
            {
                return ForwardFailure<
                    string,
                    LeaveRequestDetailResponse>(
                        authorization);
            }

            var role = authorization.Data!;

            if (role != AppRoles.HRManager &&
                role != AppRoles.CEO)
            {
                return LeaveServiceResult<
                    LeaveRequestDetailResponse>.Fail(
                        LeaveResultStatus.Forbidden,
                        "LEAVE_APPROVAL_FORBIDDEN",
                        "Independent approver access is required.");
            }

            if (requestId == Guid.Empty ||
                request is null)
            {
                return LeaveServiceResult<
                    LeaveRequestDetailResponse>.Fail(
                        LeaveResultStatus.ValidationError,
                        "LEAVE_INVALID_DECISION_REQUEST",
                        "A valid leave decision request is required.");
            }

            if (!LeaveManagementValidation
                .TryValidateDecision(
                    request.Decision,
                    request.Comment,
                    request.RowVersion,
                    request.IdempotencyKey,
                    out var validated,
                    out var errorCode,
                    out var message))
            {
                return LeaveServiceResult<
                    LeaveRequestDetailResponse>.Fail(
                        LeaveResultStatus.ValidationError,
                        errorCode,
                        message);
            }

            var input = validated!;

            var entity = await _db.LeaveRequests
                .SingleOrDefaultAsync(
                    x => x.Id == requestId,
                    ct);

            if (entity is null)
            {
                return LeaveServiceResult<
                    LeaveRequestDetailResponse>.Fail(
                        LeaveResultStatus.NotFound,
                        "LEAVE_REQUEST_NOT_FOUND",
                        "The requested leave record was not found.");
            }

            var employee = await _db.Employees
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    x => x.Id == entity.EmployeeId,
                    ct);

            if (employee is null)
            {
                return LeaveDecisionConflict(
                    "LEAVE_EMPLOYEE_NOT_FOUND",
                    "The associated employee profile is unavailable.");
            }

            var decisionAccess =
                await _access.AuthorizeRequestDecisionAsync(
                    actorUserId,
                    entity,
                    employee.UserId,
                    ct);

            if (!decisionAccess.IsSuccess)
            {
                return ForwardFailure<
                    string,
                    LeaveRequestDetailResponse>(
                        decisionAccess);
            }

            var existing = await _db.LeaveDecisions
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    x => x.LeaveRequestId == requestId,
                    ct);

            if (existing is not null)
            {
                var exactReplay =
                    input.IdempotencyKey is not null &&
                    string.Equals(
                        existing.IdempotencyKey,
                        input.IdempotencyKey,
                        StringComparison.Ordinal) &&
                    existing.DecidedByUserId == actorUserId &&
                    existing.DecidedByRole == role &&
                    existing.Decision == input.Decision &&
                    string.Equals(
                        existing.Comment,
                        input.Comment,
                        StringComparison.Ordinal) &&
                    LeaveManagementValidation.MatchesRowVersion(
                        existing.RequestRowVersionSnapshot,
                        input.RowVersion);

                if (exactReplay)
                {
                    return await GetRequestByIdAsync(
                        actorUserId,
                        requestId,
                        ct);
                }

                return LeaveDecisionConflict(
                    "LEAVE_ALREADY_DECIDED",
                    "This leave request already has a decision.");
            }

            if (entity.Status != LeaveStatuses.Pending)
            {
                return LeaveDecisionConflict(
                    "LEAVE_REQUEST_NOT_PENDING",
                    "Only pending leave requests can be decided.");
            }

            if (!LeaveManagementValidation
                .MatchesRowVersion(
                    entity.RowVersion,
                    input.RowVersion))
            {
                return LeaveDecisionConflict(
                    "LEAVE_REQUEST_CHANGED",
                    "The leave request changed. Reload and retry.");
            }

            var snapshots = await _db
                .LeaveCalculationSnapshots
                .AsNoTracking()
                .Where(x => x.LeaveRequestId == requestId)
                .OrderBy(x => x.RevisionNumber)
                .ToListAsync(ct);

            if (snapshots.Count == 0 ||
                snapshots.Where(
                    (x, index) =>
                        x.RevisionNumber != index + 1)
                    .Any() ||
                snapshots.Any(x =>
                    x.StartDate != entity.StartDate ||
                    x.EndDate != entity.EndDate) ||
                snapshots[0].CalculatedDays !=
                    entity.RequestedDays)
            {
                return LeaveDecisionConflict(
                    "LEAVE_HISTORY_INVALID",
                    "The leave calculation history is inconsistent.");
            }

            try
            {
                foreach (var snapshot in snapshots)
                {
                    LeaveManagementSnapshotBuilder.Read(
                        snapshot);
                }
            }
            catch (Exception exception)
                when (exception is InvalidOperationException ||
                      exception is ArgumentException ||
                      exception is System.Text.Json.JsonException)
            {
                return LeaveDecisionConflict(
                    "LEAVE_HISTORY_INVALID",
                    "The leave calculation history is invalid.");
            }

            var today = CalendarBusinessClock.Today;
            var now = DateTime.UtcNow;

            var decision = new LeaveDecision
            {
                LeaveRequestId = entity.Id,
                LeaveCalculationSnapshotId = snapshots[0].Id,
                Decision = input.Decision,
                Comment = input.Comment,
                DecidedByUserId = actorUserId,
                DecidedByRole = role,
                DecidedAtUtc = now,
                RequestRowVersionSnapshot =
                    input.RowVersion.ToArray(),
                IdempotencyKey = input.IdempotencyKey
            };

            if (input.Decision == LeaveStatuses.Approved)
            {
                var impact =
                    await CalculateApprovalImpactAsync(
                        entity,
                        employee,
                        ct);

                if (!impact.IsSuccess)
                {
                    return ForwardFailure<
                        LeaveApprovalCalculationContext,
                        LeaveRequestDetailResponse>(
                            impact);
                }

                var context = impact.Data!;
                var calculation = context.Calculation;
                var preview = calculation.Preview;

                if (!preview.IsEligible)
                {
                    var issue = preview.Issues.First();

                    return LeaveDecisionConflict(
                        issue.Code,
                        issue.Message);
                }

                if (preview.WorkingDays <= 0)
                {
                    return LeaveDecisionConflict(
                        "LEAVE_INVALID_WORKING_DAYS",
                        "Approved leave must contain working days.");
                }

                var approvalSnapshot =
                    LeaveManagementSnapshotBuilder.Create(
                        entity.Id,
                        checked(snapshots.Count + 1),
                        calculation,
                        actorUserId,
                        now);

                _db.LeaveCalculationSnapshots.Add(
                    approvalSnapshot);

                decision.LeaveCalculationSnapshotId =
                    approvalSnapshot.Id;

                if (entity.IsPaidSnapshot)
                {
                    if (!entity.LeaveEntitlementId.HasValue)
                    {
                        return LeaveDecisionConflict(
                            "LEAVE_ENTITLEMENT_REQUIRED",
                            "A paid leave entitlement is required.");
                    }

                    var entitlementId =
                        entity.LeaveEntitlementId.Value;

                    var entitlement = await _db
                        .LeaveEntitlements
                        .SingleOrDefaultAsync(
                            x => x.Id == entitlementId,
                            ct);

                    if (entitlement is null ||
                        entitlement.EmployeeId !=
                            entity.EmployeeId ||
                        entitlement.LeaveTypeId !=
                            entity.LeaveTypeId ||
                        entitlement.LeaveYear !=
                            entity.LeaveYear)
                    {
                        return LeaveDecisionConflict(
                            "LEAVE_ENTITLEMENT_INVALID",
                            "The leave entitlement is inconsistent.");
                    }

                    if (entitlement.RemainingDays <
                        preview.WorkingDays)
                    {
                        return LeaveDecisionConflict(
                            "LEAVE_INSUFFICIENT_BALANCE",
                            "The available leave balance is insufficient.");
                    }

                    if (input.IdempotencyKey is not null)
                    {
                        var keyUsed = await _db
                            .LeaveBalanceLedger
                            .AsNoTracking()
                            .AnyAsync(
                                x => x.LeaveEntitlementId ==
                                         entitlementId &&
                                     x.IdempotencyKey ==
                                         input.IdempotencyKey,
                                ct);

                        if (keyUsed)
                        {
                            return LeaveDecisionConflict(
                                "LEAVE_IDEMPOTENCY_KEY_USED",
                                "The idempotency key is already in use.");
                        }
                    }

                    var before = entitlement.RemainingDays;
                    var after = before - preview.WorkingDays;

                    entitlement.RemainingDays = after;
                    entitlement.UpdatedAtUtc = now;
                    entitlement.UpdatedByUserId =
                        actorUserId;

                    decision.PreviousBalanceDays = before;
                    decision.ResultingBalanceDays = after;

                    _db.LeaveBalanceLedger.Add(
                        new LeaveBalanceLedger
                        {
                            LeaveEntitlementId =
                                entitlement.Id,
                            LeaveRequestId = entity.Id,
                            LeaveDecisionId = decision.Id,
                            EntryType =
                                LeaveLedgerEntryTypes.ApprovalDebit,
                            DaysDelta = -preview.WorkingDays,
                            BalanceBeforeDays = before,
                            BalanceAfterDays = after,
                            Reason = "Approved paid leave request.",
                            CreatedByUserId = actorUserId,
                            CreatedAtUtc = now,
                            IdempotencyKey =
                                input.IdempotencyKey
                        });
                }
                else if (entity.LeaveEntitlementId.HasValue)
                {
                    return LeaveDecisionConflict(
                        "LEAVE_ENTITLEMENT_INVALID",
                        "Unpaid leave cannot deduct a paid balance.");
                }

                entity.RequestedDays = preview.WorkingDays;
            }

            if (CalendarBusinessClock.Today != today)
            {
                return LeaveDecisionConflict(
                    "LEAVE_BUSINESS_DATE_CHANGED",
                    "The business date changed. Reload and retry.");
            }

            entity.Status = input.Decision;
            entity.RequiresRevalidation = false;
            entity.UpdatedAtUtc = now;
            entity.UpdatedByUserId = actorUserId;

            _db.LeaveDecisions.Add(decision);

            var approved =
                input.Decision == LeaveStatuses.Approved;

            var eventType = approved
                ? "LeaveRequestApproved"
                : "LeaveRequestRejected";

            StageLeaveAudit(
                actorUserId,
                role,
                entity.Id,
                eventType);

            StageLeaveNotification(
                entity.CreatedByUserId,
                eventType,
                approved
                    ? "Leave request approved"
                    : "Leave request rejected",
                approved
                    ? "Your leave request has been approved."
                    : "Your leave request has been rejected.",
                now);

            await _db.SaveChangesAsync(ct);

            // A failed detail mapping also rolls back
            // the complete decision transaction.
            return await GetRequestByIdAsync(
                actorUserId,
                requestId,
                ct);

        }, cancellationToken);
    }

    private static LeaveServiceResult<
        LeaveRequestDetailResponse>
        LeaveDecisionConflict(
            string errorCode,
            string message)
    {
        return LeaveServiceResult<
            LeaveRequestDetailResponse>.Fail(
                LeaveResultStatus.Conflict,
                errorCode,
                message);
    }
}
