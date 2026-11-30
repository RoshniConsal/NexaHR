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
        CreateCancellationAsync(
            Guid actorUserId,
            Guid requestId,
            CreateLeaveCancellationRequest request,
            CancellationToken cancellationToken = default)
    {
        return _transactions.ExecuteAsync<
            LeaveCancellationDetailResponse>(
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
                    LeaveCancellationDetailResponse>(
                        authorization);
            }

            var owner = authorization.Data!;

            if (requestId == Guid.Empty ||
                request is null)
            {
                return CancellationFailure(
                    LeaveResultStatus.ValidationError,
                    "LEAVE_INVALID_CANCELLATION_REQUEST",
                    "A valid cancellation request is required.");
            }

            if (!LeaveManagementValidation
                .TryNormalizeReason(
                    request.Reason,
                    true,
                    out var reason))
            {
                return CancellationFailure(
                    LeaveResultStatus.ValidationError,
                    "LEAVE_CANCELLATION_REASON_REQUIRED",
                    "A valid cancellation reason is required.");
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
                return CancellationFailure(
                    LeaveResultStatus.ValidationError,
                    "LEAVE_INVALID_ROW_VERSION",
                    "A valid row version is required.");
            }

            if (expectedVersion.Length != 8 ||
                Convert.ToBase64String(expectedVersion) !=
                    request.RowVersion)
            {
                return CancellationFailure(
                    LeaveResultStatus.ValidationError,
                    "LEAVE_INVALID_ROW_VERSION",
                    "A valid row version is required.");
            }

            var entity = await _db.LeaveRequests
                .SingleOrDefaultAsync(
                    x => x.Id == requestId &&
                         x.EmployeeId == owner.Employee.Id &&
                         x.CreatedByUserId == actorUserId,
                    ct);

            if (entity is null)
            {
                return CancellationFailure(
                    LeaveResultStatus.NotFound,
                    "LEAVE_REQUEST_NOT_FOUND",
                    "The requested leave record was not found.");
            }

            var requiredApproverRole =
                LeaveManagementAccess.GetRequiredApproverRole(
                    owner.Role);

            if (requiredApproverRole is null ||
                entity.RequesterRole != owner.Role ||
                entity.RequiredApproverRole !=
                    requiredApproverRole)
            {
                return CancellationFailure(
                    LeaveResultStatus.Conflict,
                    "LEAVE_REQUESTER_ROLE_CHANGED",
                    "The original approval routing no longer matches.");
            }

            if (entity.Status != LeaveStatuses.Approved)
            {
                return CancellationFailure(
                    LeaveResultStatus.Conflict,
                    "LEAVE_NOT_APPROVED",
                    "Only approved leave can be cancelled.");
            }

            if (!LeaveManagementValidation
                .MatchesRowVersion(
                    entity.RowVersion,
                    expectedVersion))
            {
                return CancellationFailure(
                    LeaveResultStatus.Conflict,
                    "LEAVE_REQUEST_CHANGED",
                    "The leave request changed. Reload and retry.");
            }

            var today = CalendarBusinessClock.Today;

            if (entity.StartDate <= today)
            {
                return CancellationFailure(
                    LeaveResultStatus.Conflict,
                    "LEAVE_CANCELLATION_TOO_LATE",
                    "Cancellation must be requested before leave starts.");
            }

            var existing = await _db
                .LeaveCancellationRequests
                .AsNoTracking()
                .AnyAsync(
                    x => x.LeaveRequestId == requestId &&
                         (x.Status ==
                            LeaveCancellationStatuses.Pending ||
                          x.Status ==
                            LeaveCancellationStatuses.Approved),
                    ct);

            if (existing)
            {
                return CancellationFailure(
                    LeaveResultStatus.Conflict,
                    "LEAVE_CANCELLATION_ALREADY_EXISTS",
                    "An active cancellation request already exists.");
            }

            var restoration =
                await CalculateRestorationAsync(
                    entity,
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

            var employeeUser = await _users.FindByIdAsync(
                owner.Employee.UserId.ToString());

            if (employeeUser is null)
            {
                return CancellationFailure(
                    LeaveResultStatus.Conflict,
                    "LEAVE_EMPLOYEE_NOT_FOUND",
                    "The employee account is unavailable.");
            }

            var now = DateTime.UtcNow;

            var cancellation = new LeaveCancellationRequest
            {
                LeaveRequestId = entity.Id,
                Reason = reason!,
                Status = LeaveCancellationStatuses.Pending,
                RequesterRole = owner.Role,
                RequiredApproverRole = requiredApproverRole,
                LeaveRequestRowVersionSnapshot =
                    entity.RowVersion.ToArray(),
                CreatedAtUtc = now,
                CreatedByUserId = actorUserId
            };

            if (CalendarBusinessClock.Today != today)
            {
                return CancellationFailure(
                    LeaveResultStatus.Conflict,
                    "LEAVE_BUSINESS_DATE_CHANGED",
                    "The business date changed. Reload and retry.");
            }

            _db.LeaveCancellationRequests.Add(cancellation);

            StageCancellationAudit(
                actorUserId,
                owner.Role,
                cancellation.Id,
                "LeaveCancellationSubmitted");

            await StageCancellationSubmissionNotificationsAsync(
                cancellation,
                now,
                ct);

            await _db.SaveChangesAsync(ct);

            var cancellationSummary =
                LeaveManagementResponseMapper.MapCancellation(
                    cancellation);

            var leaveSummary =
                LeaveManagementResponseMapper.MapRequest(
                    entity,
                    owner.Employee.EmployeeNumber,
                    employeeUser.FullName,
                    cancellationSummary);

            var response =
                new LeaveCancellationDetailResponse(
                    cancellationSummary,
                    leaveSummary,
                    cancellation.Reason,
                    null,
                    impact);

            return LeaveServiceResult<
                LeaveCancellationDetailResponse>.Ok(response);

        }, cancellationToken);
    }

    private static LeaveServiceResult<
        LeaveCancellationDetailResponse>
        CancellationFailure(
            LeaveResultStatus status,
            string errorCode,
            string message)
    {
        return LeaveServiceResult<
            LeaveCancellationDetailResponse>.Fail(
                status,
                errorCode,
                message);
    }
}
