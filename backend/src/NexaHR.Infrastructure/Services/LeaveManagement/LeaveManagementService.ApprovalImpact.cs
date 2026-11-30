using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.LeaveManagement;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Services.Calendar;

namespace NexaHR.Infrastructure.Services.LeaveManagement;

internal sealed record LeaveApprovalCalculationContext(
    LeaveCalculationSnapshot SubmittedSnapshot,
    LeaveCalculationContext Calculation,
    bool CalculationChanged);

public sealed partial class LeaveManagementService
{
    private async Task<
        LeaveServiceResult<LeaveApprovalCalculationContext>>
        CalculateApprovalImpactAsync(
            LeaveRequest request,
            Employee employee,
            CancellationToken cancellationToken)
    {
        if (request.Status != LeaveStatuses.Pending)
        {
            return LeaveServiceResult<
                LeaveApprovalCalculationContext>.Fail(
                    LeaveResultStatus.Conflict,
                    "LEAVE_REQUEST_NOT_PENDING",
                    "Only pending leave requests can be reviewed for approval.");
        }

        var snapshots = await _db
            .LeaveCalculationSnapshots
            .AsNoTracking()
            .Where(x => x.LeaveRequestId == request.Id)
            .OrderBy(x => x.RevisionNumber)
            .ToListAsync(cancellationToken);

        if (snapshots.Count == 0 ||
            snapshots.Where(
                (x, index) =>
                    x.RevisionNumber != index + 1)
                .Any() ||
            snapshots.Any(x =>
                x.StartDate != request.StartDate ||
                x.EndDate != request.EndDate))
        {
            return LeaveServiceResult<
                LeaveApprovalCalculationContext>.Fail(
                    LeaveResultStatus.Conflict,
                    "LEAVE_HISTORY_INVALID",
                    "The leave calculation history is inconsistent.");
        }

        var submitted = snapshots[0];

        if (submitted.CalculatedDays != request.RequestedDays)
        {
            return LeaveServiceResult<
                LeaveApprovalCalculationContext>.Fail(
                    LeaveResultStatus.Conflict,
                    "LEAVE_HISTORY_INVALID",
                    "The submitted leave duration is inconsistent.");
        }

        try
        {
            foreach (var snapshot in snapshots)
            {
                LeaveManagementSnapshotBuilder.Read(snapshot);
            }
        }
        catch (Exception exception)
            when (exception is InvalidOperationException ||
                  exception is ArgumentException ||
                  exception is System.Text.Json.JsonException)
        {
            return LeaveServiceResult<
                LeaveApprovalCalculationContext>.Fail(
                    LeaveResultStatus.Conflict,
                    "LEAVE_HISTORY_INVALID",
                    "The leave calculation snapshot is invalid.");
        }

        var hasDecision = await _db.LeaveDecisions
            .AsNoTracking()
            .AnyAsync(
                x => x.LeaveRequestId == request.Id,
                cancellationToken);

        if (hasDecision)
        {
            return LeaveServiceResult<
                LeaveApprovalCalculationContext>.Fail(
                    LeaveResultStatus.Conflict,
                    "LEAVE_HISTORY_INVALID",
                    "A pending leave request already has a decision.");
        }

        var today = CalendarBusinessClock.Today;

        if (!LeaveManagementValidation.TryValidateDates(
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
                LeaveApprovalCalculationContext>.Fail(
                    LeaveResultStatus.Conflict,
                    errorCode,
                    message);
        }

        if (dates!.LeaveYear != request.LeaveYear)
        {
            return LeaveServiceResult<
                LeaveApprovalCalculationContext>.Fail(
                    LeaveResultStatus.Conflict,
                    "LEAVE_HISTORY_INVALID",
                    "The stored leave year is inconsistent.");
        }

        var result = await CalculateEligibilityAsync(
            employee,
            dates,
            request.Id,
            cancellationToken);

        if (!result.IsSuccess)
        {
            return ForwardFailure<
                LeaveCalculationContext,
                LeaveApprovalCalculationContext>(result);
        }

        var calculation = result.Data!;

        var issues = calculation.Preview.Issues.ToList();

        if (!employee.IsActive)
        {
            issues.Add(
                new LeaveEligibilityIssueResponse(
                    "LEAVE_EMPLOYEE_INACTIVE",
                    "The employee profile is inactive."));
        }

        var requester = await _users.FindByIdAsync(
            employee.UserId.ToString());

        if (requester is null ||
            !requester.IsActive ||
            !requester.EmailConfirmed ||
            await _users.IsLockedOutAsync(requester))
        {
            issues.Add(
                new LeaveEligibilityIssueResponse(
                    "LEAVE_REQUESTER_INACTIVE",
                    "The requester account is unavailable."));
        }
        else
        {
            var roles = await _users.GetRolesAsync(
                requester);

            if (roles.Count != 1 ||
                roles[0] != request.RequesterRole ||
                LeaveManagementAccess.GetRequiredApproverRole(
                    roles[0]) != request.RequiredApproverRole ||
                request.CreatedByUserId != employee.UserId)
            {
                issues.Add(
                    new LeaveEligibilityIssueResponse(
                        "LEAVE_REQUESTER_ROLE_CHANGED",
                        "The requester approval routing is no longer valid."));
            }
        }

        if (calculation.Preview.IsPaid !=
            request.IsPaidSnapshot)
        {
            issues.Add(
                new LeaveEligibilityIssueResponse(
                    "LEAVE_PAID_CLASSIFICATION_CHANGED",
                    "The paid or unpaid leave classification changed."));
        }

        if (calculation.Preview.IsPaid &&
            request.LeaveEntitlementId !=
                calculation.Entitlement?.Id)
        {
            issues.Add(
                new LeaveEligibilityIssueResponse(
                    "LEAVE_ENTITLEMENT_CHANGED",
                    "The original leave entitlement no longer matches."));
        }

        if (!calculation.Preview.IsPaid &&
            request.LeaveEntitlementId.HasValue)
        {
            issues.Add(
                new LeaveEligibilityIssueResponse(
                    "LEAVE_ENTITLEMENT_INVALID",
                    "An unpaid leave request contains an entitlement reference."));
        }

        var calculationChanged =
            !LeaveManagementSnapshotBuilder
                .MatchesCalculation(
                    submitted,
                    calculation);

        var updatedPreview = calculation.Preview with
        {
            IsEligible = issues.Count == 0,
            Issues = issues.AsReadOnly()
        };

        calculation = calculation with
        {
            Preview = updatedPreview
        };

        if (CalendarBusinessClock.Today != today)
        {
            return LeaveServiceResult<
                LeaveApprovalCalculationContext>.Fail(
                    LeaveResultStatus.Conflict,
                    "LEAVE_BUSINESS_DATE_CHANGED",
                    "The business date changed. Please retry.");
        }

        return LeaveServiceResult<
            LeaveApprovalCalculationContext>.Ok(
                new LeaveApprovalCalculationContext(
                    submitted,
                    calculation,
                    calculationChanged));
    }

    public async Task<
        LeaveServiceResult<LeaveApprovalImpactResponse>>
        GetApprovalImpactAsync(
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
                LeaveApprovalImpactResponse>(
                    authorization);
        }

        if (authorization.Data != AppRoles.HRManager &&
            authorization.Data != AppRoles.CEO)
        {
            return LeaveServiceResult<
                LeaveApprovalImpactResponse>.Fail(
                    LeaveResultStatus.Forbidden,
                    "LEAVE_APPROVAL_FORBIDDEN",
                    "Independent approver access is required.");
        }

        if (requestId == Guid.Empty)
        {
            return LeaveServiceResult<
                LeaveApprovalImpactResponse>.Fail(
                    LeaveResultStatus.ValidationError,
                    "LEAVE_INVALID_REQUEST_ID",
                    "A valid leave request ID is required.");
        }

        var record = await (
            from request in _db.LeaveRequests.AsNoTracking()
            join employee in _db.Employees.AsNoTracking()
                on request.EmployeeId equals employee.Id
            where request.Id == requestId
            select new
            {
                Request = request,
                Employee = employee
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (record is null)
        {
            return LeaveServiceResult<
                LeaveApprovalImpactResponse>.Fail(
                    LeaveResultStatus.NotFound,
                    "LEAVE_REQUEST_NOT_FOUND",
                    "The requested leave record was not found.");
        }

        var decisionAccess =
            await _access.AuthorizeRequestDecisionAsync(
                actorUserId,
                record.Request,
                record.Employee.UserId,
                cancellationToken);

        if (!decisionAccess.IsSuccess)
        {
            return ForwardFailure<
                string,
                LeaveApprovalImpactResponse>(
                    decisionAccess);
        }

        var result = await CalculateApprovalImpactAsync(
            record.Request,
            record.Employee,
            cancellationToken);

        if (!result.IsSuccess)
        {
            return ForwardFailure<
                LeaveApprovalCalculationContext,
                LeaveApprovalImpactResponse>(result);
        }

        var context = result.Data!;

        var preview = context.Calculation.Preview;

        var currentVersion = await _db.LeaveRequests
            .AsNoTracking()
            .Where(x => x.Id == requestId)
            .Select(x => x.RowVersion)
            .SingleOrDefaultAsync(cancellationToken);

        if (currentVersion is null ||
            !currentVersion.SequenceEqual(
                record.Request.RowVersion))
        {
            return LeaveServiceResult<
                LeaveApprovalImpactResponse>.Fail(
                    LeaveResultStatus.Conflict,
                    "LEAVE_REQUEST_CHANGED",
                    "The leave request changed. Refresh the approval preview.");
        }

        var response = new LeaveApprovalImpactResponse(
            record.Request.Id,
            Convert.ToBase64String(
                record.Request.RowVersion),
            context.SubmittedSnapshot.CalculatedDays,
            preview.WorkingDays,
            record.Request.RequiresRevalidation,
            context.CalculationChanged,
            preview.IsEligible,
            preview);

        return LeaveServiceResult<
            LeaveApprovalImpactResponse>.Ok(response);
    }
}
