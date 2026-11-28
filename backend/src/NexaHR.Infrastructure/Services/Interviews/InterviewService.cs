using NexaHR.Application.Interfaces.Audit;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Interviews;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Interviews;

public sealed partial class InterviewService
    : NexaHR.Application.Interfaces.Interviews.IInterviewService
{
    private readonly NexaHRDbContext _db;

    private readonly UserManager<ApplicationUser> _users;

    private readonly IAuditWriter _audit;

    public InterviewService(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users,
        IAuditWriter audit)
    {
        _db = db;
        _users = users;
        _audit = audit;
    }

    private async Task<string?> GetActorRoleAsync(
        Guid actorUserId)
    {
        if (actorUserId == Guid.Empty)
            return null;

        var user = await _users.FindByIdAsync(
            actorUserId.ToString());

        if (user is null ||
            !user.IsActive ||
            !user.EmailConfirmed ||
            await _users.IsLockedOutAsync(user))
        {
            return null;
        }

        var roles = await _users.GetRolesAsync(user);

        return roles.Count == 1 &&
               AppRoles.All.Contains(roles[0])
            ? roles[0]
            : null;
    }

    private static bool CanManage(string? role) =>
        role == AppRoles.HRManager;

    private static bool CanRead(string? role) =>
        role is AppRoles.HRManager
            or AppRoles.Candidate
            or AppRoles.Employee;

    private IQueryable<CandidateApplication>
        VisibleApplications(
            Guid actorUserId,
            string? role)
    {
        var query = _db.CandidateApplications
            .AsNoTracking();

        if (role == AppRoles.HRManager)
            return query;

        if (role is AppRoles.Candidate
            or AppRoles.Employee)
        {
            return query.Where(x =>
                x.CandidateUserId == actorUserId);
        }

        return query.Where(x => false);
    }

    private IQueryable<InterviewRound>
        VisibleInterviews(
            Guid actorUserId,
            string? role)
    {
        var applicationIds =
            VisibleApplications(actorUserId, role)
                .Select(x => x.Id);

        return _db.InterviewRounds
            .AsNoTracking()
            .Where(x =>
                applicationIds.Contains(x.ApplicationId));
    }

    private static bool ValidPage(
        int page,
        int pageSize)
    {
        return page >= 1 &&
               pageSize is >= 1 and <= 100 &&
               ((long)page - 1) * pageSize
                   <= int.MaxValue;
    }

    private static bool TryParseRowVersion(
        string? value,
        out byte[] rowVersion)
    {
        rowVersion = [];

        if (string.IsNullOrWhiteSpace(value))
            return false;

        try
        {
            rowVersion = Convert.FromBase64String(value);

            return rowVersion.Length == 8;
        }
        catch (FormatException)
        {
            return false;
        }
    }

    private static DateTime AsUtc(DateTime value) =>
        DateTime.SpecifyKind(value, DateTimeKind.Utc);

    private static DateTime? AsNullableUtc(
        DateTime? value) =>
        value.HasValue
            ? AsUtc(value.Value)
            : null;

    private static bool IsValidStatus(string? status) =>
        status is InterviewStatuses.Scheduled
            or InterviewStatuses.Completed
            or InterviewStatuses.Cancelled;

    private static bool CanScheduleForStage(
        string stage) =>
        stage is ApplicationStatuses.Shortlisted
            or ApplicationStatuses.Interview;

    private static string? ValidateSchedule(
        InterviewScheduleRequest request,
        DateTime nowUtc)
    {
        var label = request.Label?.Trim() ?? "";

        var location = request.Location?.Trim() ?? "";

        if (label.Length is < 1 or > 200)
            return "Interview label is required.";

        if (!request.StartsAtUtc.HasValue ||
            !request.EndsAtUtc.HasValue)
        {
            return "Start and end times are required.";
        }

        var start = request.StartsAtUtc.Value.UtcDateTime;
        var end = request.EndsAtUtc.Value.UtcDateTime;

        if (start <= nowUtc)
            return "Interview must start in the future.";

        if (end <= start)
            return "End time must be after start time.";

        if (!InterviewModes.IsValid(request.Mode))
            return "Invalid interview mode.";

        if (location.Length is < 1 or > 2000)
            return "Interview location is required.";

        if (request.Mode == InterviewModes.Online)
        {
            if (!Uri.TryCreate(
                    location,
                    UriKind.Absolute,
                    out var meetingUri) ||
                meetingUri.Scheme != Uri.UriSchemeHttps ||
                string.IsNullOrWhiteSpace(meetingUri.Host) ||
                !string.IsNullOrEmpty(meetingUri.UserInfo))
            {
                return "A valid HTTPS meeting URL is required.";
            }
        }

        if ((request.Interviewers?.Trim().Length ?? 0)
            > 1000)
        {
            return "Interviewers value is too long.";
        }

        return null;
    }

    private Task<bool> HasOverlapAsync(
        Guid applicationId,
        DateTime startsAtUtc,
        DateTime endsAtUtc,
        Guid? excludedInterviewId,
        CancellationToken cancellationToken)
    {
        return _db.InterviewRounds.AnyAsync(
            x => x.ApplicationId == applicationId &&
                 x.Status == InterviewStatuses.Scheduled &&
                 (!excludedInterviewId.HasValue ||
                  x.Id != excludedInterviewId.Value) &&
                 x.StartsAtUtc < endsAtUtc &&
                 x.EndsAtUtc > startsAtUtc,
            cancellationToken);
    }

    private static InterviewOperationResult<T> Ok<T>(
        T data,
        string message = "Success") =>
        new(true, "Success", message, data);

    private static InterviewOperationResult<T> Fail<T>(
        string code,
        string message) =>
        new(false, code, message);
}
