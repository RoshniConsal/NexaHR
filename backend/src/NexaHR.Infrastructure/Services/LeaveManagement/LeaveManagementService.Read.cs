using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.LeaveManagement;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.LeaveManagement;

public sealed partial class LeaveManagementService
{
    public async Task<
        LeaveServiceResult<LeaveRequestPageResponse>>
        GetRequestsAsync(
            Guid actorUserId,
            LeaveRequestQuery query,
            CancellationToken cancellationToken = default)
    {
        if (query is null)
        {
            return LeaveServiceResult<
                LeaveRequestPageResponse>.Fail(
                    LeaveResultStatus.ValidationError,
                    "LEAVE_QUERY_REQUIRED",
                    "A leave query is required.");
        }

        var authorization =
            await _access.ResolveReadScopeAsync(
                actorUserId,
                query.Scope,
                query.EmployeeId,
                cancellationToken);

        if (!authorization.IsSuccess)
        {
            return ForwardFailure<
                LeaveManagementReadScope,
                LeaveRequestPageResponse>(
                    authorization);
        }

        var scope = authorization.Data!;

        if (!LeaveManagementValidation
            .TryNormalizeStatus(
                query.Status,
                out var status))
        {
            return LeaveServiceResult<
                LeaveRequestPageResponse>.Fail(
                    LeaveResultStatus.ValidationError,
                    "LEAVE_INVALID_STATUS",
                    "The requested leave status is invalid.");
        }

        if (!LeaveManagementValidation
            .IsValidQueryDateRange(
                query.FromDate,
                query.ToDate))
        {
            return LeaveServiceResult<
                LeaveRequestPageResponse>.Fail(
                    LeaveResultStatus.ValidationError,
                    "LEAVE_INVALID_DATE_RANGE",
                    "The requested date range is invalid.");
        }

        if (query.LeaveTypeId == Guid.Empty ||
            query.Year is < 1 or > 9999)
        {
            return LeaveServiceResult<
                LeaveRequestPageResponse>.Fail(
                    LeaveResultStatus.ValidationError,
                    "LEAVE_INVALID_FILTER",
                    "The leave type or year filter is invalid.");
        }

        if (!LeaveManagementValidation
            .TryGetPaginationOffset(
                query.Page,
                query.PageSize,
                out var offset))
        {
            return LeaveServiceResult<
                LeaveRequestPageResponse>.Fail(
                    LeaveResultStatus.ValidationError,
                    "LEAVE_INVALID_PAGINATION",
                    "The pagination values are invalid.");
        }

        var records =
            from request in _db.LeaveRequests.AsNoTracking()
            join employee in _db.Employees.AsNoTracking()
                on request.EmployeeId equals employee.Id
            join user in _db.Users.AsNoTracking()
                on employee.UserId equals user.Id
            select new
            {
                Request = request,
                EmployeeNumber = employee.EmployeeNumber,
                EmployeeName = user.FullName,
                EmployeeUserId = employee.UserId
            };

        if (scope.EmployeeId.HasValue)
        {
            var employeeId = scope.EmployeeId.Value;

            records = records.Where(
                x => x.Request.EmployeeId == employeeId);
        }

        if (scope.Scope ==
            LeaveManagementValidation.InboxScope)
        {
            records = records.Where(
                x => x.Request.RequesterRole ==
                         scope.RequesterRole &&
                     x.Request.RequiredApproverRole ==
                         scope.RequiredApproverRole &&
                     x.EmployeeUserId != actorUserId &&
                     x.Request.CreatedByUserId != actorUserId);

            if (status is null)
            {
                records = records.Where(
                    x => x.Request.Status ==
                             LeaveStatuses.Pending ||
                         _db.LeaveCancellationRequests.Any(
                             c => c.LeaveRequestId ==
                                      x.Request.Id &&
                                  c.Status ==
                                      LeaveCancellationStatuses.Pending &&
                                  c.RequesterRole ==
                                      scope.RequesterRole &&
                                  c.RequiredApproverRole ==
                                      scope.RequiredApproverRole &&
                                  c.CreatedByUserId != actorUserId));
            }
        }

        if (status is not null)
        {
            records = records.Where(
                x => x.Request.Status == status);
        }

        if (query.LeaveTypeId.HasValue)
        {
            var leaveTypeId = query.LeaveTypeId.Value;

            records = records.Where(
                x => x.Request.LeaveTypeId == leaveTypeId);
        }

        if (query.Year.HasValue)
        {
            var year = query.Year.Value;

            records = records.Where(
                x => x.Request.LeaveYear == year);
        }

        if (query.FromDate.HasValue)
        {
            var fromDate = query.FromDate.Value;

            records = records.Where(
                x => x.Request.EndDate >= fromDate);
        }

        if (query.ToDate.HasValue)
        {
            var toDate = query.ToDate.Value;

            records = records.Where(
                x => x.Request.StartDate <= toDate);
        }

        if (query.RequiresRevalidation.HasValue)
        {
            var requiresRevalidation =
                query.RequiresRevalidation.Value;

            records = records.Where(
                x => x.Request.RequiresRevalidation ==
                     requiresRevalidation);
        }

        var totalCount =
            await records.CountAsync(cancellationToken);

        var page = await records
            .OrderByDescending(x => x.Request.CreatedAtUtc)
            .ThenByDescending(x => x.Request.Id)
            .Skip(offset)
            .Take(query.PageSize)
            .ToListAsync(cancellationToken);

        var requestIds = page
            .Select(x => x.Request.Id)
            .ToArray();

        var cancellations = await _db
            .LeaveCancellationRequests
            .AsNoTracking()
            .Where(x => requestIds.Contains(x.LeaveRequestId))
            .OrderByDescending(x => x.CreatedAtUtc)
            .ThenByDescending(x => x.Id)
            .ToListAsync(cancellationToken);

        if (scope.Scope ==
            LeaveManagementValidation.InboxScope)
        {
            cancellations = cancellations
                .Where(x =>
                    x.RequesterRole == scope.RequesterRole &&
                    x.RequiredApproverRole ==
                        scope.RequiredApproverRole &&
                    x.CreatedByUserId != actorUserId)
                .ToList();
        }

        var latestCancellations = cancellations
            .GroupBy(x => x.LeaveRequestId)
            .ToDictionary(
                x => x.Key,
                x => x.First());

        var items = page.Select(x =>
        {
            latestCancellations.TryGetValue(
                x.Request.Id,
                out var cancellation);

            return LeaveManagementResponseMapper.MapRequest(
                x.Request,
                x.EmployeeNumber,
                x.EmployeeName,
                cancellation is null
                    ? null
                    : LeaveManagementResponseMapper
                        .MapCancellation(cancellation));
        }).ToArray();

        return LeaveServiceResult<
            LeaveRequestPageResponse>.Ok(
                new LeaveRequestPageResponse(
                    query.Page,
                    query.PageSize,
                    totalCount,
                    items));
    }

    public async Task<
        LeaveServiceResult<LeaveRequestDetailResponse>>
        GetRequestByIdAsync(
            Guid actorUserId,
            Guid requestId,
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
                LeaveRequestDetailResponse>(
                    authorization);
        }

        if (requestId == Guid.Empty)
        {
            return LeaveServiceResult<
                LeaveRequestDetailResponse>.Fail(
                    LeaveResultStatus.ValidationError,
                    "LEAVE_INVALID_REQUEST_ID",
                    "A valid leave request ID is required.");
        }

        var record = await (
            from request in _db.LeaveRequests.AsNoTracking()
            join employee in _db.Employees.AsNoTracking()
                on request.EmployeeId equals employee.Id
            join user in _db.Users.AsNoTracking()
                on employee.UserId equals user.Id
            where request.Id == requestId
            select new
            {
                Request = request,
                EmployeeNumber = employee.EmployeeNumber,
                EmployeeName = user.FullName,
                EmployeeUserId = employee.UserId
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (record is null)
        {
            return LeaveServiceResult<
                LeaveRequestDetailResponse>.Fail(
                    LeaveResultStatus.NotFound,
                    "LEAVE_REQUEST_NOT_FOUND",
                    "The requested leave record was not found.");
        }

        var detailAuthorization =
            await _access.AuthorizeRequestDetailAsync(
                actorUserId,
                record.Request,
                record.EmployeeUserId,
                cancellationToken);

        if (!detailAuthorization.IsSuccess)
        {
            return ForwardFailure<
                string,
                LeaveRequestDetailResponse>(
                    detailAuthorization);
        }

        var snapshots = await _db
            .LeaveCalculationSnapshots
            .AsNoTracking()
            .Where(x => x.LeaveRequestId == requestId)
            .OrderBy(x => x.RevisionNumber)
            .ToListAsync(cancellationToken);

        var decision = await _db.LeaveDecisions
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.LeaveRequestId == requestId,
                cancellationToken);

        var cancellations = await _db
            .LeaveCancellationRequests
            .AsNoTracking()
            .Where(x => x.LeaveRequestId == requestId)
            .OrderByDescending(x => x.CreatedAtUtc)
            .ThenByDescending(x => x.Id)
            .ToListAsync(cancellationToken);

        var cancellationHistory =
            new List<LeaveCancellationSummaryResponse>();

        foreach (var cancellation in cancellations)
        {
            var access =
                await _access.AuthorizeCancellationDetailAsync(
                    actorUserId,
                    record.Request,
                    cancellation,
                    record.EmployeeUserId,
                    cancellationToken);

            if (access.IsSuccess)
            {
                cancellationHistory.Add(
                    LeaveManagementResponseMapper
                        .MapCancellation(cancellation));
            }
        }

        if (snapshots.Count == 0 ||
            snapshots.Where(
                (x, index) => x.RevisionNumber != index + 1)
                .Any() ||
            snapshots.Any(x =>
                x.StartDate != record.Request.StartDate ||
                x.EndDate != record.Request.EndDate))
        {
            return InvalidLeaveHistory();
        }

        if (decision is not null &&
            !snapshots.Any(
                x => x.Id ==
                     decision.LeaveCalculationSnapshotId))
        {
            return InvalidLeaveHistory();
        }

        if (record.Request.Status == LeaveStatuses.Pending &&
            decision is not null)
        {
            return InvalidLeaveHistory();
        }

        if (record.Request.Status == LeaveStatuses.Approved &&
            decision?.Decision != LeaveStatuses.Approved)
        {
            return InvalidLeaveHistory();
        }

        if (record.Request.Status == LeaveStatuses.Rejected &&
            decision?.Decision != LeaveStatuses.Rejected)
        {
            return InvalidLeaveHistory();
        }

        LeaveCalculationSnapshotResponse[] snapshotResponses;

        try
        {
            snapshotResponses = snapshots
                .Select(
                    LeaveManagementResponseMapper.MapSnapshot)
                .ToArray();
        }
        catch (Exception exception)
            when (exception is InvalidOperationException ||
                  exception is ArgumentException ||
                  exception is System.Text.Json.JsonException)
        {
            return InvalidLeaveHistory();
        }

        var summary =
            LeaveManagementResponseMapper.MapRequest(
                record.Request,
                record.EmployeeNumber,
                record.EmployeeName,
                cancellationHistory.FirstOrDefault());

        var response = new LeaveRequestDetailResponse(
            summary,
            record.Request.Reason,
            snapshotResponses,
            decision is null
                ? null
                : LeaveManagementResponseMapper
                    .MapDecision(decision),
            cancellationHistory);

        return LeaveServiceResult<
            LeaveRequestDetailResponse>.Ok(response);
    }

    private static LeaveServiceResult<
        LeaveRequestDetailResponse> InvalidLeaveHistory()
    {
        return LeaveServiceResult<
            LeaveRequestDetailResponse>.Fail(
                LeaveResultStatus.Conflict,
                "LEAVE_HISTORY_INVALID",
                "The leave history is inconsistent. Contact HR.");
    }
}
