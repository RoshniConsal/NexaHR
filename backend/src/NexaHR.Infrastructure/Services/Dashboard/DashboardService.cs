using System.Data;
using System.Data.Common;
using Microsoft.Extensions.Configuration;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Dashboard;
using NexaHR.Application.Interfaces.Dashboard;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;
using NexaHR.Infrastructure.Services.Jira;

namespace NexaHR.Infrastructure.Services.Dashboard;

public sealed class DashboardService : IDashboardService
{
    private readonly NexaHRDbContext _db;
    private readonly UserManager<ApplicationUser> _users;

    private readonly JiraClientConfigurationProvider?
        _jiraConfiguration;

    public DashboardService(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users,
        IConfiguration? configuration = null)
    {
        _db = db;
        _users = users;

        _jiraConfiguration = configuration is null
            ? null
            : new JiraClientConfigurationProvider(
                configuration);
    }

    private async Task<string?> GetAuthorizedRoleAsync(
        Guid actorId)
    {
        var user = await _users.FindByIdAsync(actorId.ToString());

        if (user is null ||
            !user.IsActive ||
            !user.EmailConfirmed ||
            await _users.IsLockedOutAsync(user))
            return null;

        var roles = await _users.GetRolesAsync(user);

        if (roles.Count != 1)
            return null;

        var role = roles[0];

        return role is AppRoles.CEO
            or AppRoles.HRManager
            or AppRoles.Candidate
            or AppRoles.Employee
            ? role
            : null;
    }

    private static DashboardMetric AvailableMetric(
        string key,
        string label,
        int value)
    {
        return new DashboardMetric
        {
            Key = key,
            Label = label,
            Value = value,
            Status = "available"
        };
    }

    private static PendingActionItem AvailableAction(
        string key,
        string label,
        int count)
    {
        return new PendingActionItem
        {
            Key = key,
            Label = label,
            Count = count,
            DeepLink = null,
            Status = "available"
        };
    }

    private async Task<int> CountActiveEmployeesAsync()
    {
        return await (
            from employee in _db.Employees.AsNoTracking()
            join user in _db.Users.AsNoTracking()
                on employee.UserId equals user.Id
            where employee.IsActive &&
                  user.IsActive &&
                  _db.UserRoles.Count(
                      ur => ur.UserId == user.Id) == 1 &&
                  (
                      from userRole in _db.UserRoles
                      join role in _db.Roles
                          on userRole.RoleId equals role.Id
                      where userRole.UserId == user.Id &&
                            role.Name == AppRoles.Employee
                      select userRole
                  ).Any()
            select employee.Id
        ).CountAsync();
    }

    private Task<int> CountPendingVacancyApprovalsAsync()
    {
        return (
            from vacancy in _db.Vacancies.AsNoTracking()
            join revision in _db.VacancyRevisions.AsNoTracking()
                on vacancy.Id equals revision.VacancyId
            where vacancy.Status == VacancyStatuses.PendingApproval
                && revision.SubmittedAtUtc.HasValue
                && revision.SubmittedByUserId.HasValue
                && revision.SubmittedByUserId != Guid.Empty
                && !_db.VacancyRevisions.Any(other =>
                    other.VacancyId == vacancy.Id &&
                    other.Revision > revision.Revision)
            select vacancy.Id
        ).Distinct().CountAsync();
    }

    private Task<int> CountOpenVacanciesAsync()
    {
        var zone = TimeZoneInfo.FindSystemTimeZoneById(
            "Asia/Colombo");

        var today = DateOnly.FromDateTime(
            TimeZoneInfo.ConvertTimeFromUtc(
                DateTime.UtcNow, zone));

        return (
            from vacancy in _db.Vacancies.AsNoTracking()
            join revision in _db.VacancyRevisions.AsNoTracking()
                on vacancy.PublishedRevisionId equals
                    (Guid?)revision.Id
            where vacancy.Status == VacancyStatuses.Published
                && revision.VacancyId == vacancy.Id
                && revision.ClosingDate >= today
                && _db.VacancyDecisions.Any(decision =>
                    decision.VacancyRevisionId == revision.Id
                    && decision.ApproverRole == AppRoles.CEO
                    && decision.Decision ==
                        VacancyDecisionTypes.Approved)
                && revision.Openings >
                    _db.EmployeeActivations.Count(activation =>
                        activation.VacancyId == vacancy.Id)
            select vacancy.Id
        ).CountAsync();
    }

    private Task<int> CountPendingApplicationReviewsAsync()
    {
        var now = DateTime.UtcNow;

        return (
            from application in _db.CandidateApplications.AsNoTracking()
            join revision in _db.VacancyRevisions.AsNoTracking()
                on application.VacancyRevisionId equals revision.Id
            where application.VacancyId == revision.VacancyId
                && application.AppliedAtUtc <= now
                && (application.Stage == ApplicationStatuses.Applied
                    || application.Stage == ApplicationStatuses.UnderReview)
            select application.Id
        ).CountAsync();
    }

    private Task<int> CountPendingLeaveApprovalsAsync(
        Guid actorUserId,
        string approverRole)
    {
        var requesterRole = approverRole switch
        {
            AppRoles.HRManager => AppRoles.Employee,
            AppRoles.CEO => AppRoles.HRManager,
            _ => throw new InvalidOperationException(
                "Invalid leave approver role.")
        };

        return (
            from request in _db.LeaveRequests.AsNoTracking()
            join employee in _db.Employees.AsNoTracking()
                on request.EmployeeId equals employee.Id
            where request.RequesterRole == requesterRole
                && request.RequiredApproverRole == approverRole
                && employee.UserId != actorUserId
                && request.CreatedByUserId != actorUserId
                && (
                    request.Status == LeaveStatuses.Pending
                    || _db.LeaveCancellationRequests.Any(c =>
                        c.LeaveRequestId == request.Id
                        && c.Status == LeaveCancellationStatuses.Pending
                        && c.RequesterRole == requesterRole
                        && c.RequiredApproverRole == approverRole
                        && c.CreatedByUserId != actorUserId)
                )
            select request.Id
        ).CountAsync();
    }

    private Task<int> CountPendingAttendanceCorrectionsAsync(
        Guid actorUserId,
        string approverRole)
    {
        var requesterRole = approverRole switch
        {
            AppRoles.HRManager => AppRoles.Employee,
            AppRoles.CEO => AppRoles.HRManager,
            _ => throw new InvalidOperationException(
                "Invalid attendance approver role.")
        };

        return (
            from correction in
                _db.AttendanceCorrectionRequests.AsNoTracking()
            join employee in _db.Employees.AsNoTracking()
                on correction.EmployeeId equals employee.Id
            where correction.Status ==
                    AttendanceCorrectionStatuses.Pending
                && correction.RequesterRole == requesterRole
                && correction.RequiredApproverRole == approverRole
                && correction.CreatedByUserId != actorUserId
                && employee.UserId != actorUserId
            select correction.Id
        ).CountAsync();
    }

    private Task<int> CountMyApplicationsAsync(
        Guid actorId)
    {
        return _db.CandidateApplications
            .AsNoTracking()
            .CountAsync(a =>
                a.CandidateUserId == actorId);
    }

    private Task<int> CountUpcomingInterviewsAsync(
        Guid actorId)
    {
        var now = DateTime.UtcNow;

        return (
            from interview in _db.InterviewRounds.AsNoTracking()
            join application in _db.CandidateApplications.AsNoTracking()
                on interview.ApplicationId equals application.Id
            where application.CandidateUserId == actorId
                && application.Stage == ApplicationStatuses.Interview
                && interview.Status == InterviewStatuses.Scheduled
                && interview.CreatedAtUtc <= now
                && interview.StartsAtUtc >= now
                && interview.EndsAtUtc > interview.StartsAtUtc
                && interview.CompletedAtUtc == null
                && interview.CompletedByUserId == null
                && interview.CancelledAtUtc == null
                && interview.CancelledByUserId == null
            select interview.Id
        ).CountAsync();
    }

    private Task<int> CountPendingOffersAsync(
        Guid actorId)
    {
        var now = DateTime.UtcNow;

        return (
            from offer in _db.Offers.AsNoTracking()
            join application in _db.CandidateApplications.AsNoTracking()
                on offer.ApplicationId equals application.Id
            join version in _db.OfferVersions.AsNoTracking()
                on offer.Id equals version.OfferId
            where application.CandidateUserId == actorId
                && application.Stage == ApplicationStatuses.OfferSent
                && version.Version == offer.CurrentVersion
                && version.Status == OfferStatuses.AwaitingResponse
                && version.IssuedAtUtc <= now
                && version.ResponseDeadlineUtc > now
                && !_db.OfferResponses.Any(response =>
                    response.OfferVersionId == version.Id)
                && _db.OfferLifecycleEvents.Count(history =>
                    history.OfferVersionId == version.Id) == 1
                && _db.OfferLifecycleEvents.Any(history =>
                    history.OfferVersionId == version.Id
                    && history.Sequence == 1
                    && history.Action == OfferLifecycleActions.Issued
                    && history.NewStatus == OfferStatuses.AwaitingResponse
                    && history.CreatedAtUtc <= now)
            select offer.Id
        ).Distinct().CountAsync();
    }

    private Task<int> CountMyAttendanceAsync(
        Guid actorId)
    {
        var zone = TimeZoneInfo.FindSystemTimeZoneById(
            "Asia/Colombo");

        var today = DateOnly.FromDateTime(
            TimeZoneInfo.ConvertTimeFromUtc(
                DateTime.UtcNow, zone));

        var monthStart = new DateOnly(
            today.Year, today.Month, 1);

        return (
            from session in _db.AttendanceSessions.AsNoTracking()
            join employee in _db.Employees.AsNoTracking()
                on session.EmployeeId equals employee.Id
            where employee.UserId == actorId
                && employee.IsActive
                && session.BusinessDate >= monthStart
                && session.BusinessDate <= today
            select session.Id
        ).CountAsync();
    }

    private Task<int> CountMyPendingLeaveRequestsAsync(
        Guid actorId)
    {
        return (
            from request in _db.LeaveRequests.AsNoTracking()
            join employee in _db.Employees.AsNoTracking()
                on request.EmployeeId equals employee.Id
            where employee.UserId == actorId
                && employee.IsActive
                && request.Status == LeaveStatuses.Pending
            select request.Id
        ).CountAsync();
    }

    private Task<int> CountMyOnboardingTasksAsync(
        Guid actorId)
    {
        return (
            from task in _db.OnboardingTasks.AsNoTracking()
            join employee in _db.Employees.AsNoTracking()
                on task.EmployeeId equals employee.Id
            where employee.UserId == actorId
                && employee.IsActive
                && task.OwnerRole == AppRoles.Employee
                && task.Status == OnboardingTaskStatuses.Pending
                && task.AssignedUserId == actorId
                && task.CompletedAtUtc == null
                && task.CompletedByUserId == null
                && task.CompletionNote == null
                && task.PolicyAcknowledgementId == null
            select task.Id
        ).CountAsync();
    }

    // API-148: Role-specific dashboard
    public async Task<DashboardResponse?> GetDashboardAsync(
        Guid actorId)
    {
        var role = await GetAuthorizedRoleAsync(actorId);

        if (role is null)
            return null;

        var metrics = new List<DashboardMetric>();
        var integrations = new List<string>();

        switch (role)
        {
            case AppRoles.CEO:
            {
                var departmentCount = await _db.Departments
                    .AsNoTracking()
                    .CountAsync(d => !d.IsArchived);

                metrics.Add(AvailableMetric(
                    "active_departments",
                    "Active Departments",
                    departmentCount));

                metrics.Add(AvailableMetric(
                    "active_employees",
                    "Active Employees",
                    await CountActiveEmployeesAsync()));

                metrics.Add(AvailableMetric(
                    "open_vacancies",
                    "Open Vacancies",
                    await CountOpenVacanciesAsync()));

                metrics.Add(AvailableMetric(
                    "pending_vacancy_approvals",
                    "Pending Vacancy Approvals",
                    await CountPendingVacancyApprovalsAsync()));

                var jiraMetric =
                    await GetJiraAggregateAsync();

                metrics.Add(jiraMetric);

                if (jiraMetric.Status != "available")
                    integrations.Add("Jira");

                break;
            }

            case AppRoles.HRManager:
            {
                var departmentCount = await _db.Departments
                    .AsNoTracking()
                    .CountAsync(d => !d.IsArchived);

                metrics.Add(AvailableMetric(
                    "active_departments",
                    "Active Departments",
                    departmentCount));

                metrics.Add(AvailableMetric(
                    "active_employees",
                    "Active Employees",
                    await CountActiveEmployeesAsync()));

                metrics.Add(AvailableMetric(
                    "open_vacancies",
                    "Open Vacancies",
                    await CountOpenVacanciesAsync()));

                metrics.Add(AvailableMetric(
                    "pending_application_reviews",
                    "Pending Application Reviews",
                    await CountPendingApplicationReviewsAsync()));

                metrics.Add(AvailableMetric(
                    "pending_leave_requests",
                    "Pending Leave Requests",
                    await CountPendingLeaveApprovalsAsync(
                        actorId,
                        AppRoles.HRManager)));

                metrics.Add(AvailableMetric(
                    "pending_attendance_corrections",
                    "Pending Attendance Corrections",
                    await CountPendingAttendanceCorrectionsAsync(
                        actorId,
                        AppRoles.HRManager)));

                break;
            }

            case AppRoles.Candidate:
            {
                metrics.Add(AvailableMetric(
                    "my_applications",
                    "My Applications",
                    await CountMyApplicationsAsync(actorId)));

                metrics.Add(AvailableMetric(
                    "upcoming_interviews",
                    "Upcoming Interviews",
                    await CountUpcomingInterviewsAsync(actorId)));

                metrics.Add(AvailableMetric(
                    "pending_offers",
                    "Pending Offers",
                    await CountPendingOffersAsync(actorId)));

                break;
            }

            case AppRoles.Employee:
            {
                metrics.Add(AvailableMetric(
                    "my_attendance",
                    "My Attendance",
                    await CountMyAttendanceAsync(actorId)));

                metrics.Add(AvailableMetric(
                    "my_pending_leave_requests",
                    "My Pending Leave Requests",
                    await CountMyPendingLeaveRequestsAsync(actorId)));

                metrics.Add(AvailableMetric(
                    "my_onboarding_tasks",
                    "My Onboarding Tasks",
                    await CountMyOnboardingTasksAsync(actorId)));

                break;
            }
        }

        return new DashboardResponse
        {
            Role = role,
            GeneratedAtUtc = DateTime.UtcNow,
            IsPartial = integrations.Count > 0,
            Metrics = metrics,
            PendingIntegrations = integrations
        };
    }

    private async Task<DashboardMetric>
        GetJiraAggregateAsync()
    {
        const string key = "jira_project_tasks";
        const string label = "Jira Project Tasks";

        static DashboardMetric Unavailable(
            string status)
        {
            return new DashboardMetric
            {
                Key = "jira_project_tasks",
                Label = "Jira Project Tasks",
                Value = null,
                Status = status
            };
        }

        try
        {
            if (_jiraConfiguration is null ||
                !_jiraConfiguration.TryGetConfiguration(
                    out var settings) ||
                settings is null)
            {
                return Unavailable("unavailable");
            }

            await using var transaction =
                await _db.Database.BeginTransactionAsync(
                    IsolationLevel.Serializable);

            var connection = await _db.JiraConnections
                .AsNoTracking()
                .SingleOrDefaultAsync(x => x.IsActive);

            if (connection is null ||
                !Guid.TryParse(
                    connection.CloudId,
                    out var cloudId) ||
                cloudId != settings.CloudId ||
                !string.Equals(
                    connection.SiteUrl.TrimEnd('/'),
                    settings.SiteUri.AbsoluteUri.TrimEnd('/'),
                    StringComparison.OrdinalIgnoreCase) ||
                !settings.IsProjectAuthorized(
                    connection.ProjectKey))
            {
                return Unavailable("unavailable");
            }

            var runs = _db.JiraSyncRuns
                .AsNoTracking()
                .Where(x =>
                    x.JiraConnectionId == connection.Id &&
                    x.ConfigurationVersion ==
                        connection.ConfigurationVersion &&
                    x.Scope == JiraSyncScopes.Project);

            var latest = await runs
                .OrderByDescending(x => x.RequestedAtUtc)
                .ThenByDescending(x => x.Id)
                .FirstOrDefaultAsync();

            var successful = await runs
                .Where(x =>
                    x.Status == JiraSyncStatuses.Succeeded &&
                    x.CompletedAtUtc.HasValue)
                .OrderByDescending(x => x.CompletedAtUtc)
                .ThenByDescending(x => x.Id)
                .FirstOrDefaultAsync();

            if (successful is null)
                return Unavailable("unavailable");

            var count = await _db.JiraCachedIssues
                .AsNoTracking()
                .CountAsync(x =>
                    x.JiraConnectionId == connection.Id &&
                    x.ConfigurationVersion ==
                        connection.ConfigurationVersion &&
                    x.JiraSyncRunId == successful.Id &&
                    x.ProjectId == connection.ProjectId &&
                    x.ProjectKey == connection.ProjectKey);

            var stale =
                successful.CompletedAtUtc!.Value <
                    DateTime.UtcNow.AddMinutes(
                        -JiraIntegrationLimits.StaleAfterMinutes) ||
                latest?.Status != JiraSyncStatuses.Succeeded;

            await transaction.CommitAsync();

            return new DashboardMetric
            {
                Key = key,
                Label = label,
                Value = count,
                Status = stale ? "stale" : "available"
            };
        }
        catch (DbException)
        {
            return Unavailable("unavailable");
        }
        catch (InvalidOperationException)
        {
            return Unavailable("unavailable");
        }
    }

    private Task<int> CountPendingInterviewActionsAsync()
    {
        var now = DateTime.UtcNow;

        return (
            from round in _db.InterviewRounds.AsNoTracking()
            join application in _db.CandidateApplications.AsNoTracking()
                on round.ApplicationId equals application.Id
            where application.Stage == ApplicationStatuses.Interview
                && round.Status == InterviewStatuses.Scheduled
                && round.CreatedAtUtc <= now
                && round.EndsAtUtc > round.StartsAtUtc
                && round.CompletedAtUtc == null
                && round.CompletedByUserId == null
                && round.CancelledAtUtc == null
                && round.CancelledByUserId == null
            select round.Id
        ).CountAsync();
    }

    private Task<int> CountMyMissingClockOutsAsync(Guid actorId)
    {
        var zone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Colombo");
        var today = DateOnly.FromDateTime(
            TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, zone));

        return (
            from session in _db.AttendanceSessions.AsNoTracking()
            join employee in _db.Employees.AsNoTracking()
                on session.EmployeeId equals employee.Id
            where employee.UserId == actorId
                && employee.IsActive
                && session.BusinessDate < today
                && session.ClockOutAtUtc == null
            select session.Id
        ).CountAsync();
    }

    private Task<int> CountPendingActivationsAsync()
    {
        return (
            from application in _db.CandidateApplications.AsNoTracking()
            join offer in _db.Offers.AsNoTracking()
                on application.Id equals offer.ApplicationId
            join version in _db.OfferVersions.AsNoTracking()
                on offer.Id equals version.OfferId
            where application.Stage == ApplicationStatuses.OfferAccepted
                && version.Version == offer.CurrentVersion
                && version.Status == OfferStatuses.Accepted
                && version.VacancyRevisionId == application.VacancyRevisionId
                && _db.OfferResponses.Any(response =>
                    response.OfferVersionId == version.Id
                    && response.CandidateUserId == application.CandidateUserId
                    && response.Decision == OfferResponseDecisions.Accept
                    && response.AcknowledgedTerms)
                && !_db.EmployeeActivations.Any(activation =>
                    activation.ApplicationId == application.Id
                    || activation.CandidateUserId == application.CandidateUserId)
            select application.Id
        ).Distinct().CountAsync();
    }

    private Task<int> CountHrOnboardingTasksAsync(Guid actorId)
    {
        return (
            from task in _db.OnboardingTasks.AsNoTracking()
            join employee in _db.Employees.AsNoTracking()
                on task.EmployeeId equals employee.Id
            where employee.IsActive
                && task.OwnerRole == AppRoles.HRManager
                && task.Status == OnboardingTaskStatuses.Pending
                && (task.AssignedUserId == null
                    || task.AssignedUserId == actorId)
                && task.CompletedAtUtc == null
                && task.CompletedByUserId == null
                && task.CompletionNote == null
                && task.PolicyAcknowledgementId == null
                && task.PolicyVersionId == null
                && task.TaskType != OnboardingTaskTypes.PolicyAcknowledgement
            select task.Id
        ).CountAsync();
    }

    // API-149: Authorized pending actions
    public async Task<PendingActionsResponse?> GetPendingActionsAsync(
        Guid actorId)
    {
        var role = await GetAuthorizedRoleAsync(actorId);

        if (role is null)
            return null;

        var actions = new List<PendingActionItem>();
        var integrations = new List<string>();

        switch (role)
        {
            case AppRoles.CEO:

                actions.Add(AvailableAction(
                    "vacancy_approvals",
                    "Vacancies Awaiting Approval",
                    await CountPendingVacancyApprovalsAsync()));

                actions.Add(AvailableAction(
                    "leave_approvals",
                    "Pending HR Leave and Cancellation Approvals",
                    await CountPendingLeaveApprovalsAsync(
                        actorId, AppRoles.CEO)));

                actions.Add(AvailableAction(
                    "attendance_corrections",
                    "Pending HR Attendance Corrections",
                    await CountPendingAttendanceCorrectionsAsync(
                        actorId, AppRoles.CEO)));

                break;

            case AppRoles.HRManager:

                actions.Add(AvailableAction(
                    "application_reviews",
                    "Applications Awaiting Review",
                    await CountPendingApplicationReviewsAsync()));

                actions.Add(AvailableAction(
                    "employee_activations",
                    "Accepted Offers Awaiting Activation",
                    await CountPendingActivationsAsync()));

                actions.Add(AvailableAction(
                    "onboarding_tasks",
                    "Pending HR Onboarding Tasks",
                    await CountHrOnboardingTasksAsync(actorId)));

                actions.Add(AvailableAction(
                    "missing_clock_outs",
                    "My Missing Clock-outs",
                    await CountMyMissingClockOutsAsync(actorId)));

                actions.Add(AvailableAction(
                    "interview_actions",
                    "Pending Interview Actions",
                    await CountPendingInterviewActionsAsync()));

                actions.Add(AvailableAction(
                    "leave_approvals",
                    "Pending Leave and Cancellation Approvals",
                    await CountPendingLeaveApprovalsAsync(actorId, AppRoles.HRManager)));

                actions.Add(AvailableAction(
                    "attendance_corrections",
                    "Pending Attendance Corrections",
                    await CountPendingAttendanceCorrectionsAsync(actorId, AppRoles.HRManager)));

                break;

            case AppRoles.Candidate:

                actions.Add(AvailableAction(
                    "offer_responses",
                    "Offers Awaiting My Response",
                    await CountPendingOffersAsync(actorId)));

                break;

            case AppRoles.Employee:

                actions.Add(AvailableAction(
                    "onboarding_tasks",
                    "My Pending Onboarding Tasks",
                    await CountMyOnboardingTasksAsync(actorId)));

                actions.Add(AvailableAction(
                    "missing_clock_outs",
                    "My Missing Clock-outs",
                    await CountMyMissingClockOutsAsync(actorId)));

                break;
        }

        return new PendingActionsResponse
        {
            Role = role,
            GeneratedAtUtc = DateTime.UtcNow,
            IsPartial = integrations.Count > 0,
            TotalPendingActions = actions.Sum(a => a.Count ?? 0),
            Actions = actions,
            PendingIntegrations = integrations
        };
    }
}
