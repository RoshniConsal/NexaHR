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
        CreateRequestAsync(
            Guid actorUserId,
            CreateLeaveRequest request,
            CancellationToken cancellationToken = default)
    {
        return _transactions.ExecuteAsync<
            LeaveRequestDetailResponse>(
                async ct =>
                {
                    var own =
                        await _access.ResolveOwnEmployeeAsync(
                            actorUserId,
                            ct);

                    if (!own.IsSuccess)
                    {
                        return ForwardFailure<
                            LeaveOwnEmployeeContext,
                            LeaveRequestDetailResponse>(own);
                    }

                    if (request is null)
                    {
                        return LeaveServiceResult<
                            LeaveRequestDetailResponse>.Fail(
                                LeaveResultStatus.ValidationError,
                                "LEAVE_REQUEST_REQUIRED",
                                "A leave request is required.");
                    }

                    var employee = own.Data!.Employee;

                    var requesterRole = own.Data.Role;

                    var approverRole =
                        LeaveManagementAccess
                            .GetRequiredApproverRole(
                                requesterRole);

                    if (approverRole is null)
                    {
                        return LeaveServiceResult<
                            LeaveRequestDetailResponse>.Fail(
                                LeaveResultStatus.Forbidden,
                                "LEAVE_APPROVER_ROLE_INVALID",
                                "Independent approval routing is required.");
                    }

                    var today =
                        CalendarBusinessClock.Today;

                    if (!LeaveManagementValidation
                        .TryValidateDates(
                            request.LeaveTypeId,
                            request.StartDate,
                            request.EndDate,
                            employee.JoiningDate,
                            today,
                            out var dates,
                            out var errorCode,
                            out var message))
                    {
                        return LeaveServiceResult<
                            LeaveRequestDetailResponse>.Fail(
                                LeaveResultStatus.ValidationError,
                                errorCode,
                                message);
                    }

                    if (!LeaveManagementValidation
                        .TryNormalizeReason(
                            request.Reason,
                            false,
                            out var reason))
                    {
                        return LeaveServiceResult<
                            LeaveRequestDetailResponse>.Fail(
                                LeaveResultStatus.ValidationError,
                                "LEAVE_INVALID_REASON",
                                "Reason cannot exceed 1000 characters.");
                    }

                    var calculation =
                        await CalculateEligibilityAsync(
                            employee,
                            dates!,
                            null,
                            ct);

                    if (!calculation.IsSuccess)
                    {
                        return ForwardFailure<
                            LeaveCalculationContext,
                            LeaveRequestDetailResponse>(
                                calculation);
                    }

                    var context = calculation.Data!;

                    var preview = context.Preview;

                    if (!preview.IsEligible)
                    {
                        var issue = preview.Issues.First();

                        var status = issue.Code switch
                        {
                            "LEAVE_DATE_OVERLAP" =>
                                LeaveResultStatus.Conflict,

                            "LEAVE_INSUFFICIENT_BALANCE" =>
                                LeaveResultStatus.Conflict,

                            "LEAVE_ENTITLEMENT_REQUIRED" =>
                                LeaveResultStatus.Conflict,

                            "LEAVE_TYPE_INACTIVE" =>
                                LeaveResultStatus.Conflict,

                            _ =>
                                LeaveResultStatus.ValidationError
                        };

                        return LeaveServiceResult<
                            LeaveRequestDetailResponse>.Fail(
                                status,
                                issue.Code,
                                issue.Message);
                    }

                    var employeeName = await _db.Users
                        .AsNoTracking()
                        .Where(x => x.Id == actorUserId)
                        .Select(x => x.FullName)
                        .SingleAsync(ct);

                    var now = DateTime.UtcNow;

                    if (CalendarBusinessClock.Today != today)
                    {
                        return LeaveServiceResult<
                            LeaveRequestDetailResponse>.Fail(
                                LeaveResultStatus.Conflict,
                                "LEAVE_BUSINESS_DATE_CHANGED",
                                "The business date changed. Please retry.");
                    }

                    var entity = new LeaveRequest
                    {
                        Id = Guid.NewGuid(),

                        EmployeeId = employee.Id,

                        LeaveTypeId = preview.LeaveTypeId,

                        LeaveEntitlementId =
                            context.Entitlement?.Id,

                        LeaveYear = preview.LeaveYear,

                        StartDate = preview.StartDate,

                        EndDate = preview.EndDate,

                        RequestedDays = preview.WorkingDays,

                        IsPaidSnapshot = preview.IsPaid,

                        LeaveTypeNameSnapshot =
                            preview.LeaveTypeName,

                        Reason = reason,

                        Status = LeaveStatuses.Pending,

                        RequesterRole = requesterRole,

                        RequiredApproverRole = approverRole,

                        RequiresRevalidation = false,

                        CreatedAtUtc = now,

                        CreatedByUserId = actorUserId
                    };

                    var snapshot =
                        LeaveManagementSnapshotBuilder.Create(
                            entity.Id,
                            1,
                            context,
                            actorUserId,
                            now);

                    entity.CalculationSnapshots.Add(snapshot);

                    _db.LeaveRequests.Add(entity);

                    StageLeaveAudit(
                        actorUserId,
                        requesterRole,
                        entity.Id,
                        "LeaveRequestSubmitted");

                    await StageLeaveSubmissionNotificationsAsync(
                        entity,
                        now,
                        ct);

                    await _db.SaveChangesAsync(ct);

                    var summary =
                        LeaveManagementResponseMapper.MapRequest(
                            entity,
                            employee.EmployeeNumber,
                            employeeName);

                    var snapshotResponse =
                        LeaveManagementResponseMapper
                            .MapSnapshot(snapshot);

                    var response =
                        new LeaveRequestDetailResponse(
                            summary,
                            entity.Reason,
                            new[] { snapshotResponse },
                            null,
                            Array.Empty<
                                LeaveCancellationSummaryResponse>());

                    return LeaveServiceResult<
                        LeaveRequestDetailResponse>.Ok(
                            response);
                },
                cancellationToken);
    }
}
