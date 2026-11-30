using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.LeaveManagement;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Services.Calendar;

namespace NexaHR.Infrastructure.Services.LeaveManagement;

public sealed partial class LeaveManagementService
{
    public async Task<
        LeaveServiceResult<LeaveCancellationDetailResponse>>
        GetCancellationByIdAsync(
            Guid actorUserId,
            Guid cancellationId,
            CancellationToken cancellationToken = default)
    {
        var authorization =
            await _access.AuthorizeReadAsync(
                actorUserId,
                cancellationToken);

        if (!authorization.IsSuccess)
        {
            return ForwardFailure<
                string,
                LeaveCancellationDetailResponse>(
                    authorization);
        }

        if (cancellationId == Guid.Empty)
        {
            return CancellationFailure(
                LeaveResultStatus.ValidationError,
                "LEAVE_INVALID_CANCELLATION_ID",
                "A valid cancellation identifier is required.");
        }

        var record = await (
            from cancellationRow in _db
                .LeaveCancellationRequests.AsNoTracking()

            join leaveRow in _db.LeaveRequests.AsNoTracking()
                on cancellationRow.LeaveRequestId equals leaveRow.Id

            join employee in _db.Employees.AsNoTracking()
                on leaveRow.EmployeeId equals employee.Id

            join user in _db.Users.AsNoTracking()
                on employee.UserId equals user.Id

            where cancellationRow.Id == cancellationId

            select new
            {
                Cancellation = cancellationRow,
                Request = leaveRow,
                Employee = employee,
                EmployeeName = user.FullName
            }
        ).SingleOrDefaultAsync(cancellationToken);

        if (record is null)
        {
            return CancellationFailure(
                LeaveResultStatus.NotFound,
                "LEAVE_CANCELLATION_NOT_FOUND",
                "The cancellation request was not found.");
        }

        var access =
            await _access.AuthorizeCancellationDetailAsync(
                actorUserId,
                record.Request,
                record.Cancellation,
                record.Employee.UserId,
                cancellationToken);

        if (!access.IsSuccess)
        {
            return ForwardFailure<
                string,
                LeaveCancellationDetailResponse>(access);
        }

        var cancellation = record.Cancellation;
        var request = record.Request;

        if (!LeaveCancellationStatuses.IsValid(
                cancellation.Status) ||
            cancellation.CreatedByUserId !=
                request.CreatedByUserId ||
            cancellation.RequesterRole !=
                request.RequesterRole ||
            cancellation.RequiredApproverRole !=
                request.RequiredApproverRole ||
            cancellation.LeaveRequestRowVersionSnapshot
                .Length != 8)
        {
            return InvalidCancellationHistory();
        }

        var decision = await _db
            .LeaveCancellationDecisions
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.LeaveCancellationRequestId ==
                    cancellation.Id,
                cancellationToken);

        LeaveCancellationImpactResponse? impact = null;

        if (cancellation.Status ==
            LeaveCancellationStatuses.Pending)
        {
            if (decision is not null)
            {
                return InvalidCancellationHistory();
            }

            var today = CalendarBusinessClock.Today;

            var restoration =
                await CalculateRestorationAsync(
                    request,
                    today,
                    cancellationToken);

            if (!restoration.IsSuccess)
            {
                return ForwardFailure<
                    LeaveCancellationImpactResponse,
                    LeaveCancellationDetailResponse>(
                        restoration);
            }

            impact = restoration.Data!;

            if (!LeaveManagementValidation.MatchesRowVersion(
                    request.RowVersion,
                    cancellation.LeaveRequestRowVersionSnapshot))
            {
                var issues = impact.Issues
                    .Append(
                        new LeaveEligibilityIssueResponse(
                            "LEAVE_REQUEST_CHANGED",
                            "The original leave request changed."))
                    .ToArray();

                impact = impact with
                {
                    CanApprove = false,
                    Issues = issues
                };
            }

            if (CalendarBusinessClock.Today != today)
            {
                return CancellationFailure(
                    LeaveResultStatus.Conflict,
                    "LEAVE_BUSINESS_DATE_CHANGED",
                    "The business date changed. Reload and retry.");
            }
        }
        else
        {
            if (decision is null ||
                decision.Decision != cancellation.Status ||
                decision.DecidedByRole !=
                    cancellation.RequiredApproverRole ||
                decision.DecidedByUserId ==
                    cancellation.CreatedByUserId ||
                decision.RestoredDays < 0)
            {
                return InvalidCancellationHistory();
            }

            if (cancellation.Status ==
                LeaveCancellationStatuses.Approved)
            {
                if (request.Status != LeaveStatuses.Cancelled ||
                    decision.RestoredDays !=
                        (request.IsPaidSnapshot
                            ? request.RequestedDays
                            : 0))
                {
                    return InvalidCancellationHistory();
                }
            }
            else if (decision.RestoredDays != 0)
            {
                return InvalidCancellationHistory();
            }
        }

        var latestCancellation = await _db
            .LeaveCancellationRequests
            .AsNoTracking()
            .Where(x => x.LeaveRequestId == request.Id)
            .OrderByDescending(x => x.CreatedAtUtc)
            .ThenByDescending(x => x.Id)
            .FirstOrDefaultAsync(cancellationToken);

        var currentCancellation = await _db
            .LeaveCancellationRequests
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.Id == cancellation.Id,
                cancellationToken);

        var currentRequest = await _db.LeaveRequests
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.Id == request.Id,
                cancellationToken);

        if (currentCancellation is null ||
            currentRequest is null ||
            !LeaveManagementValidation.MatchesRowVersion(
                currentCancellation.RowVersion,
                cancellation.RowVersion) ||
            !LeaveManagementValidation.MatchesRowVersion(
                currentRequest.RowVersion,
                request.RowVersion))
        {
            return CancellationFailure(
                LeaveResultStatus.Conflict,
                "LEAVE_CANCELLATION_CHANGED",
                "The cancellation or leave request changed. Reload and retry.");
        }

        var response =
            new LeaveCancellationDetailResponse(
                LeaveManagementResponseMapper
                    .MapCancellation(cancellation),

                LeaveManagementResponseMapper.MapRequest(
                    request,
                    record.Employee.EmployeeNumber,
                    record.EmployeeName,
                    latestCancellation is null
                        ? null
                        : LeaveManagementResponseMapper
                            .MapCancellation(latestCancellation)),

                cancellation.Reason,

                decision is null
                    ? null
                    : LeaveManagementResponseMapper
                        .MapCancellationDecision(decision),

                impact);

        return LeaveServiceResult<
            LeaveCancellationDetailResponse>.Ok(response);
    }

    private static LeaveServiceResult<
        LeaveCancellationDetailResponse>
        InvalidCancellationHistory()
    {
        return CancellationFailure(
            LeaveResultStatus.Conflict,
            "LEAVE_CANCELLATION_HISTORY_INVALID",
            "The cancellation history is inconsistent. Contact HR.");
    }
}
