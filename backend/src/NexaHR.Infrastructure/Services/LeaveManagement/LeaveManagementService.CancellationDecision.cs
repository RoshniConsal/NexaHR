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
        LeaveServiceResult<LeaveCancellationDetailResponse>>
        DecideCancellationAsync(
            Guid actorUserId,
            Guid cancellationId,
            LeaveCancellationDecisionRequest request,
            CancellationToken cancellationToken = default)
    {
        return _transactions.ExecuteAsync<
            LeaveCancellationDetailResponse>(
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
                    LeaveCancellationDetailResponse>(
                        authorization);
            }

            var role = authorization.Data!;

            if (role != AppRoles.HRManager &&
                role != AppRoles.CEO)
            {
                return CancellationFailure(
                    LeaveResultStatus.Forbidden,
                    "LEAVE_CANCELLATION_DECISION_FORBIDDEN",
                    "Independent approver access is required.");
            }

            if (cancellationId == Guid.Empty ||
                request is null)
            {
                return CancellationFailure(
                    LeaveResultStatus.ValidationError,
                    "LEAVE_INVALID_CANCELLATION_DECISION",
                    "A valid cancellation decision is required.");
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
                return CancellationFailure(
                    LeaveResultStatus.ValidationError,
                    errorCode,
                    message);
            }

            var input = validated!;

            var cancellation = await _db
                .LeaveCancellationRequests
                .SingleOrDefaultAsync(
                    x => x.Id == cancellationId,
                    ct);

            if (cancellation is null)
            {
                return CancellationFailure(
                    LeaveResultStatus.NotFound,
                    "LEAVE_CANCELLATION_NOT_FOUND",
                    "The cancellation request was not found.");
            }

            var leave = await _db.LeaveRequests
                .SingleOrDefaultAsync(
                    x => x.Id ==
                        cancellation.LeaveRequestId,
                    ct);

            if (leave is null)
            {
                return InvalidCancellationHistory();
            }

            var employee = await _db.Employees
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    x => x.Id == leave.EmployeeId,
                    ct);

            if (employee is null)
            {
                return InvalidCancellationHistory();
            }

            var access = await _access
                .AuthorizeCancellationDecisionAsync(
                    actorUserId,
                    leave,
                    cancellation,
                    employee.UserId,
                    ct);

            if (!access.IsSuccess)
            {
                return ForwardFailure<
                    string,
                    LeaveCancellationDetailResponse>(
                        access);
            }

            if (cancellation.CreatedByUserId !=
                    leave.CreatedByUserId ||
                cancellation.RequesterRole !=
                    leave.RequesterRole ||
                cancellation.RequiredApproverRole !=
                    leave.RequiredApproverRole ||
                cancellation.CreatedByUserId !=
                    employee.UserId ||
                cancellation.LeaveRequestRowVersionSnapshot
                    .Length != 8)
            {
                return InvalidCancellationHistory();
            }

            var existing = await _db
                .LeaveCancellationDecisions
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    x => x.LeaveCancellationRequestId ==
                        cancellationId,
                    ct);

            if (existing is not null)
            {
                var exactReplay =
                    input.IdempotencyKey is not null &&
                    string.Equals(
                        existing.IdempotencyKey,
                        input.IdempotencyKey,
                        StringComparison.Ordinal) &&
                    existing.DecidedByUserId ==
                        actorUserId &&
                    existing.DecidedByRole == role &&
                    existing.Decision == input.Decision &&
                    string.Equals(
                        existing.Comment,
                        input.Comment,
                        StringComparison.Ordinal) &&
                    LeaveManagementValidation
                        .MatchesRowVersion(
                            existing
                                .CancellationRowVersionSnapshot,
                            input.RowVersion);

                if (exactReplay)
                {
                    return await GetCancellationByIdAsync(
                        actorUserId,
                        cancellationId,
                        ct);
                }

                return CancellationFailure(
                    LeaveResultStatus.Conflict,
                    "LEAVE_CANCELLATION_ALREADY_DECIDED",
                    "This cancellation already has a decision.");
            }

            if (cancellation.Status !=
                LeaveCancellationStatuses.Pending)
            {
                return CancellationFailure(
                    LeaveResultStatus.Conflict,
                    "LEAVE_CANCELLATION_NOT_PENDING",
                    "Only pending cancellations can be decided.");
            }

            if (!LeaveManagementValidation
                .MatchesRowVersion(
                    cancellation.RowVersion,
                    input.RowVersion))
            {
                return CancellationFailure(
                    LeaveResultStatus.Conflict,
                    "LEAVE_CANCELLATION_CHANGED",
                    "The cancellation changed. Reload and retry.");
            }

            var today = CalendarBusinessClock.Today;
            var now = DateTime.UtcNow;

            var approved =
                input.Decision == LeaveStatuses.Approved;

            var decision = new LeaveCancellationDecision
            {
                LeaveCancellationRequestId =
                    cancellation.Id,

                Decision = input.Decision,
                Comment = input.Comment,

                DecidedByUserId = actorUserId,
                DecidedByRole = role,
                DecidedAtUtc = now,

                RestoredDays = 0,

                CancellationRowVersionSnapshot =
                    input.RowVersion.ToArray(),

                IdempotencyKey = input.IdempotencyKey
            };

            if (approved)
            {
                if (!LeaveManagementValidation
                    .MatchesRowVersion(
                        leave.RowVersion,
                        cancellation
                            .LeaveRequestRowVersionSnapshot))
                {
                    return CancellationFailure(
                        LeaveResultStatus.Conflict,
                        "LEAVE_REQUEST_CHANGED",
                        "The original leave request changed.");
                }

                if (!employee.IsActive)
                {
                    return CancellationFailure(
                        LeaveResultStatus.Conflict,
                        "LEAVE_EMPLOYEE_INACTIVE",
                        "The employee profile is inactive.");
                }

                var requesterAuthorization =
                    await _access.AuthorizeReadAsync(
                        cancellation.CreatedByUserId,
                        ct);

                if (!requesterAuthorization.IsSuccess ||
                    requesterAuthorization.Data !=
                        cancellation.RequesterRole)
                {
                    return CancellationFailure(
                        LeaveResultStatus.Conflict,
                        "LEAVE_REQUESTER_CHANGED",
                        "The requester is unavailable or the role changed.");
                }

                var restoration =
                    await CalculateRestorationAsync(
                        leave,
                        today,
                        ct);

                if (!restoration.IsSuccess)
                {
                    return ForwardFailure<
                        LeaveCancellationImpactResponse,
                        LeaveCancellationDetailResponse>(
                            restoration);
                }

                var impact = restoration.Data!;

                if (!impact.CanApprove)
                {
                    var issue = impact.Issues.First();

                    return CancellationFailure(
                        LeaveResultStatus.Conflict,
                        issue.Code,
                        issue.Message);
                }

                if (leave.IsPaidSnapshot)
                {
                    if (!leave.LeaveEntitlementId.HasValue ||
                        impact.RestorableDays <= 0 ||
                        impact.RestorableDays !=
                            leave.RequestedDays ||
                        !impact.CurrentBalanceDays.HasValue ||
                        !impact.ProjectedBalanceDays.HasValue)
                    {
                        return InvalidCancellationHistory();
                    }

                    var entitlementId =
                        leave.LeaveEntitlementId.Value;

                    var entitlement = await _db
                        .LeaveEntitlements
                        .SingleOrDefaultAsync(
                            x => x.Id == entitlementId,
                            ct);

                    if (entitlement is null ||
                        entitlement.EmployeeId !=
                            leave.EmployeeId ||
                        entitlement.LeaveTypeId !=
                            leave.LeaveTypeId ||
                        entitlement.LeaveYear !=
                            leave.LeaveYear ||
                        entitlement.RemainingDays !=
                            impact.CurrentBalanceDays.Value)
                    {
                        return InvalidCancellationHistory();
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
                            return CancellationFailure(
                                LeaveResultStatus.Conflict,
                                "LEAVE_IDEMPOTENCY_KEY_USED",
                                "The idempotency key is already in use.");
                        }
                    }

                    var before =
                        entitlement.RemainingDays;

                    var after =
                        impact.ProjectedBalanceDays.Value;

                    if ((long)before +
                        impact.RestorableDays != after)
                    {
                        return InvalidCancellationHistory();
                    }

                    entitlement.RemainingDays = after;
                    entitlement.UpdatedAtUtc = now;
                    entitlement.UpdatedByUserId =
                        actorUserId;

                    decision.PreviousBalanceDays = before;
                    decision.ResultingBalanceDays = after;
                    decision.RestoredDays =
                        impact.RestorableDays;

                    _db.LeaveBalanceLedger.Add(
                        new LeaveBalanceLedger
                        {
                            LeaveEntitlementId =
                                entitlement.Id,

                            LeaveRequestId = leave.Id,

                            LeaveDecisionId = null,

                            LeaveCancellationDecisionId =
                                decision.Id,

                            EntryType =
                                LeaveLedgerEntryTypes
                                    .CancellationCredit,

                            DaysDelta =
                                impact.RestorableDays,

                            BalanceBeforeDays = before,
                            BalanceAfterDays = after,

                            Reason =
                                "Approved paid leave cancellation.",

                            CreatedByUserId = actorUserId,
                            CreatedAtUtc = now,

                            IdempotencyKey =
                                input.IdempotencyKey
                        });
                }
                else if (
                    leave.LeaveEntitlementId.HasValue ||
                    impact.RestorableDays != 0 ||
                    impact.CurrentBalanceDays.HasValue ||
                    impact.ProjectedBalanceDays.HasValue)
                {
                    return InvalidCancellationHistory();
                }

                leave.Status = LeaveStatuses.Cancelled;
                leave.RequiresRevalidation = false;

                leave.CancelledAtUtc = now;
                leave.CancelledByUserId = actorUserId;

                leave.UpdatedAtUtc = now;
                leave.UpdatedByUserId = actorUserId;
            }

            if (approved &&
                CalendarBusinessClock.Today != today)
            {
                return CancellationFailure(
                    LeaveResultStatus.Conflict,
                    "LEAVE_BUSINESS_DATE_CHANGED",
                    "The business date changed. Reload and retry.");
            }

            cancellation.Status = approved
                ? LeaveCancellationStatuses.Approved
                : LeaveCancellationStatuses.Rejected;

            cancellation.UpdatedAtUtc = now;
            cancellation.UpdatedByUserId = actorUserId;

            _db.LeaveCancellationDecisions.Add(
                decision);

            var eventType = approved
                ? "LeaveCancellationApproved"
                : "LeaveCancellationRejected";

            StageCancellationAudit(
                actorUserId,
                role,
                cancellation.Id,
                eventType);

            StageLeaveNotification(
                cancellation.CreatedByUserId,
                eventType,
                approved
                    ? "Leave cancellation approved"
                    : "Leave cancellation rejected",
                approved
                    ? "Your leave cancellation has been approved."
                    : "Your leave cancellation has been rejected.",
                now);

            await _db.SaveChangesAsync(ct);

            return await GetCancellationByIdAsync(
                actorUserId,
                cancellationId,
                ct);

        }, cancellationToken);
    }
}
