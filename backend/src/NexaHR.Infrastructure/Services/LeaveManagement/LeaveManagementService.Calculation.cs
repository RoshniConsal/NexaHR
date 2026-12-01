using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.LeaveManagement;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Domain.Rules.Leave;
using NexaHR.Infrastructure.Services.Calendar;

namespace NexaHR.Infrastructure.Services.LeaveManagement;

internal sealed record LeaveCalculationContext(
    LeavePreviewResponse Preview,
    LeaveCalculationDetails Details,
    LeaveTypePolicyVersion TypePolicy,
    LeaveEntitlement? Entitlement);

public sealed partial class LeaveManagementService
{
    private async Task<
        LeaveServiceResult<LeaveCalculationContext>>
        CalculateEligibilityAsync(
            Employee employee,
            ValidatedLeaveDates dates,
            Guid? excludedRequestId,
            CancellationToken cancellationToken)
    {
        var leaveType = await _db.LeaveTypes
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.Id == dates.LeaveTypeId,
                cancellationToken);

        if (leaveType is null)
        {
            return LeaveServiceResult<
                LeaveCalculationContext>.Fail(
                    LeaveResultStatus.NotFound,
                    "LEAVE_TYPE_NOT_FOUND",
                    "The requested leave type was not found.");
        }

        var typePolicy = await _db.LeaveTypePolicyVersions
            .AsNoTracking()
            .Where(x => x.LeaveTypeId == leaveType.Id)
            .OrderByDescending(x => x.VersionNumber)
            .FirstOrDefaultAsync(cancellationToken);

        if (typePolicy is null ||
            typePolicy.Id == Guid.Empty ||
            typePolicy.IsPaid != leaveType.IsPaid ||
            typePolicy.IsActive != leaveType.IsActive ||
            typePolicy.Name != leaveType.Name)
        {
            return LeaveServiceResult<
                LeaveCalculationContext>.Fail(
                    LeaveResultStatus.Conflict,
                    "LEAVE_TYPE_POLICY_INVALID",
                    "Leave type policy data is inconsistent.");
        }

        var policies = await _calendar.GetHistoryAsync(
            cancellationToken);

        LeaveCalculationDetails details;

        try
        {
            var applicablePolicies = policies
                .Where(x =>
                    x.EffectiveFrom <= dates.EndDate)
                .ToArray();

            if (applicablePolicies.Length == 0 ||
                applicablePolicies.Any(x =>
                    x.Id == Guid.Empty ||
                    x.BusinessTimeZone !=
                        CalendarDefaults.BusinessTimeZone ||
                    !CalendarDefaults.IsValidWorkingDaysMask(
                        x.WorkingDaysMask)))
            {
                throw new InvalidOperationException(
                    "Invalid calendar policy.");
            }

            details = LeaveCalculationDetailsCodec.Create(
                applicablePolicies,
                dates.StartDate,
                dates.EndDate);
        }
        catch (Exception exception)
            when (exception is InvalidOperationException ||
                  exception is ArgumentException)
        {
            return LeaveServiceResult<
                LeaveCalculationContext>.Fail(
                    LeaveResultStatus.Conflict,
                    "LEAVE_CALENDAR_INVALID",
                    "The leave calendar is unavailable or invalid.");
        }

        var calendarDays = details.Days.Count;

        var workingDays = details.Days.Count(
            x => x.IsWorkingDay);

        var issues =
            new List<LeaveEligibilityIssueResponse>();

        if (!leaveType.IsActive)
        {
            issues.Add(
                new LeaveEligibilityIssueResponse(
                    "LEAVE_TYPE_INACTIVE",
                    "The selected leave type is inactive."));
        }

        if (workingDays == 0)
        {
            issues.Add(
                new LeaveEligibilityIssueResponse(
                    "LEAVE_NO_WORKING_DAYS",
                    "The selected dates contain no working days."));
        }

        var overlapQuery = _db.LeaveRequests
            .AsNoTracking()
            .Where(x =>
                x.EmployeeId == employee.Id &&
                (x.Status == LeaveStatuses.Pending ||
                 x.Status == LeaveStatuses.Approved) &&
                x.StartDate <= dates.EndDate &&
                x.EndDate >= dates.StartDate);

        if (excludedRequestId.HasValue)
        {
            var excludedId = excludedRequestId.Value;

            overlapQuery = overlapQuery.Where(
                x => x.Id != excludedId);
        }

        var hasOverlap = await overlapQuery.AnyAsync(
            cancellationToken);

        if (hasOverlap)
        {
            issues.Add(
                new LeaveEligibilityIssueResponse(
                    "LEAVE_DATE_OVERLAP",
                    "The dates overlap an existing pending or approved leave request."));
        }

        LeaveEntitlement? entitlement = null;

        int? availableBalance = null;

        int? projectedBalance = null;

        if (typePolicy.IsPaid)
        {
            entitlement = await _db.LeaveEntitlements
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    x => x.EmployeeId == employee.Id &&
                         x.LeaveTypeId == leaveType.Id &&
                         x.LeaveYear == dates.LeaveYear,
                    cancellationToken);

            if (entitlement is null)
            {
                issues.Add(
                    new LeaveEligibilityIssueResponse(
                        "LEAVE_ENTITLEMENT_REQUIRED",
                        "A paid leave entitlement is required for the selected year."));
            }
            else
            {
                if (entitlement.RemainingDays < 0)
                {
                    return LeaveServiceResult<
                        LeaveCalculationContext>.Fail(
                            LeaveResultStatus.Conflict,
                            "LEAVE_BALANCE_INVALID",
                            "The leave balance is inconsistent.");
                }

                availableBalance =
                    entitlement.RemainingDays;

                projectedBalance =
                    entitlement.RemainingDays - workingDays;

                if (projectedBalance.Value < 0)
                {
                    issues.Add(
                        new LeaveEligibilityIssueResponse(
                            "LEAVE_INSUFFICIENT_BALANCE",
                            "The available leave balance is insufficient."));
                }
            }
        }

        var responseDays = details.Days
            .Select(x =>
                new LeaveCalculationDayResponse(
                    x.Date,
                    x.CalendarPolicyVersionId,
                    x.IsWorkingDay))
            .ToArray();

        var preview = new LeavePreviewResponse(
            employee.Id,
            leaveType.Id,
            typePolicy.Name,
            typePolicy.Id,
            typePolicy.VersionNumber,
            typePolicy.IsPaid,
            dates.LeaveYear,
            dates.StartDate,
            dates.EndDate,
            calendarDays,
            workingDays,
            calendarDays - workingDays,
            entitlement?.Id,
            availableBalance,
            projectedBalance,
            issues.Count == 0,
            issues.AsReadOnly(),
            responseDays,
            DateTime.UtcNow);

        return LeaveServiceResult<
            LeaveCalculationContext>.Ok(
                new LeaveCalculationContext(
                    preview,
                    details,
                    typePolicy,
                    entitlement));
    }

    public async Task<
        LeaveServiceResult<LeavePreviewResponse>>
        PreviewAsync(
            Guid actorUserId,
            LeavePreviewRequest request,
            CancellationToken cancellationToken = default)
    {
        var own = await _access.ResolveOwnEmployeeAsync(
            actorUserId,
            cancellationToken);

        if (!own.IsSuccess)
        {
            return ForwardFailure<
                LeaveOwnEmployeeContext,
                LeavePreviewResponse>(own);
        }

        if (request is null)
        {
            return LeaveServiceResult<
                LeavePreviewResponse>.Fail(
                    LeaveResultStatus.ValidationError,
                    "LEAVE_REQUEST_REQUIRED",
                    "A leave preview request is required.");
        }

        var employee = own.Data!.Employee;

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
                LeavePreviewResponse>.Fail(
                    LeaveResultStatus.ValidationError,
                    errorCode,
                    message);
        }

        var calculation =
            await CalculateEligibilityAsync(
                employee,
                dates!,
                null,
                cancellationToken);

        if (!calculation.IsSuccess)
        {
            return ForwardFailure<
                LeaveCalculationContext,
                LeavePreviewResponse>(calculation);
        }

        return LeaveServiceResult<
            LeavePreviewResponse>.Ok(
                calculation.Data!.Preview);
    }
}
