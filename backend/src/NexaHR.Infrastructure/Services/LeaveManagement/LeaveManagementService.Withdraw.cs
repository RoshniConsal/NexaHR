using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.LeaveManagement;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.LeaveManagement;

public sealed partial class LeaveManagementService
{
    public Task<
        LeaveServiceResult<LeaveRequestDetailResponse>>
        CancelPendingRequestAsync(
            Guid actorUserId,
            Guid requestId,
            PendingLeaveCancellationRequest request,
            CancellationToken cancellationToken = default)
    {
        return _transactions.ExecuteAsync<
            LeaveRequestDetailResponse>(
                async ct =>
        {
            var authorization =
                await _access.ResolveOwnEmployeeAsync(
                    actorUserId,
                    ct);

            if (!authorization.IsSuccess)
            {
                return ForwardFailure<
                    LeaveOwnEmployeeContext,
                    LeaveRequestDetailResponse>(
                        authorization);
            }

            var owner = authorization.Data!;

            if (requestId == Guid.Empty ||
                request is null)
            {
                return LeaveServiceResult<
                    LeaveRequestDetailResponse>.Fail(
                        LeaveResultStatus.ValidationError,
                        "LEAVE_INVALID_WITHDRAWAL_REQUEST",
                        "A valid withdrawal request is required.");
            }

            byte[] expectedVersion;

            try
            {
                expectedVersion =
                    Convert.FromBase64String(
                        request.RowVersion ?? string.Empty);
            }
            catch (FormatException)
            {
                return InvalidWithdrawalVersion();
            }

            if (expectedVersion.Length != 8 ||
                Convert.ToBase64String(expectedVersion) !=
                    request.RowVersion)
            {
                return InvalidWithdrawalVersion();
            }

            var entity = await _db.LeaveRequests
                .SingleOrDefaultAsync(
                    x => x.Id == requestId &&
                         x.EmployeeId == owner.Employee.Id &&
                         x.CreatedByUserId == actorUserId,
                    ct);

            if (entity is null)
            {
                return LeaveServiceResult<
                    LeaveRequestDetailResponse>.Fail(
                        LeaveResultStatus.NotFound,
                        "LEAVE_REQUEST_NOT_FOUND",
                        "The requested leave record was not found.");
            }

            if (entity.RequesterRole != owner.Role)
            {
                return LeaveDecisionConflict(
                    "LEAVE_REQUESTER_ROLE_CHANGED",
                    "The requester role no longer matches.");
            }

            if (entity.Status != LeaveStatuses.Pending)
            {
                return LeaveDecisionConflict(
                    "LEAVE_REQUEST_NOT_PENDING",
                    "Only pending leave requests can be withdrawn.");
            }

            if (!LeaveManagementValidation
                .MatchesRowVersion(
                    entity.RowVersion,
                    expectedVersion))
            {
                return LeaveDecisionConflict(
                    "LEAVE_REQUEST_CHANGED",
                    "The leave request changed. Reload and retry.");
            }

            var hasDecision = await _db.LeaveDecisions
                .AsNoTracking()
                .AnyAsync(
                    x => x.LeaveRequestId == requestId,
                    ct);

            var hasLedger = await _db.LeaveBalanceLedger
                .AsNoTracking()
                .AnyAsync(
                    x => x.LeaveRequestId == requestId,
                    ct);

            var hasCancellation = await _db
                .LeaveCancellationRequests
                .AsNoTracking()
                .AnyAsync(
                    x => x.LeaveRequestId == requestId,
                    ct);

            if (hasDecision ||
                hasLedger ||
                hasCancellation)
            {
                return LeaveDecisionConflict(
                    "LEAVE_HISTORY_INVALID",
                    "The pending leave history is inconsistent.");
            }

            var now = DateTime.UtcNow;

            entity.Status = LeaveStatuses.Cancelled;
            entity.RequiresRevalidation = false;
            entity.CancelledAtUtc = now;
            entity.CancelledByUserId = actorUserId;
            entity.UpdatedAtUtc = now;
            entity.UpdatedByUserId = actorUserId;

            StageLeaveAudit(
                actorUserId,
                owner.Role,
                entity.Id,
                "LeaveRequestWithdrawn");

            StageLeaveNotification(
                actorUserId,
                "LeaveRequestWithdrawn",
                "Leave request withdrawn",
                "Your pending leave request was withdrawn.",
                now);

            var approvers =
                await _users.GetUsersInRoleAsync(
                    entity.RequiredApproverRole);

            foreach (var approver in approvers)
            {
                ct.ThrowIfCancellationRequested();

                if (approver.Id == actorUserId ||
                    !approver.IsActive ||
                    !approver.EmailConfirmed ||
                    await _users.IsLockedOutAsync(approver))
                {
                    continue;
                }

                var roles =
                    await _users.GetRolesAsync(approver);

                if (roles.Count != 1 ||
                    roles[0] != entity.RequiredApproverRole)
                {
                    continue;
                }

                StageLeaveNotification(
                    approver.Id,
                    "LeaveRequestWithdrawn",
                    "Pending leave withdrawn",
                    "A pending leave request has been withdrawn.",
                    now);
            }

            await _db.SaveChangesAsync(ct);

            return await GetRequestByIdAsync(
                actorUserId,
                requestId,
                ct);

        }, cancellationToken);
    }

    private static LeaveServiceResult<
        LeaveRequestDetailResponse>
        InvalidWithdrawalVersion()
    {
        return LeaveServiceResult<
            LeaveRequestDetailResponse>.Fail(
                LeaveResultStatus.ValidationError,
                "LEAVE_INVALID_ROW_VERSION",
                "A valid row version is required.");
    }
}
