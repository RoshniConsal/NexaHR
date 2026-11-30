using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Reports;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Reports;

public sealed partial class ReportService
{
    private readonly NexaHRDbContext _db;

    private readonly UserManager<ApplicationUser> _users;

    private const string BusinessTimeZone =
        "Asia/Colombo";

    private const string HiringReport = "hiring";

    private const string WorkforceReport = "workforce";

    private const string AttendanceReport = "attendance";

    private const string LeaveReport = "leave";

    private const string DetailedProjection = "detailed";

    private const string AggregateProjection = "aggregate";

    private const int MaximumExportRows = 10000;

    public ReportService(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users)
    {
        _db = db;
        _users = users;
    }

    private async Task<string?> GetActorRoleAsync(
        Guid actorUserId,
        CancellationToken cancellationToken)
    {
        if (actorUserId == Guid.Empty)
        {
            return null;
        }

        var user = await _db.Users
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.Id == actorUserId,
                cancellationToken);

        if (user is null ||
            !user.IsActive ||
            !user.EmailConfirmed ||
            await _users.IsLockedOutAsync(user))
        {
            return null;
        }

        var roles = await _users.GetRolesAsync(user);

        if (roles.Count != 1)
        {
            return null;
        }

        var role = roles[0];

        return role is AppRoles.HRManager or AppRoles.CEO
            ? role
            : null;
    }

    private static string GetProjection(string role)
    {
        return role switch
        {
            AppRoles.HRManager => DetailedProjection,
            AppRoles.CEO => AggregateProjection,
            _ => throw new InvalidOperationException(
                "Unauthorized report projection.")
        };
    }

    private static ReportOperationResult<T> Ok<T>(
        T data)
    {
        return new(
            true,
            "Success",
            "Report operation successful.",
            data);
    }

    private static ReportOperationResult<T> Fail<T>(
        string code,
        string message)
    {
        return new(false, code, message);
    }

    private static ReportMetricResponse Metric(
        string key,
        string label,
        decimal value,
        string definition)
    {
        return new ReportMetricResponse
        {
            Key = key,
            Label = label,
            Value = value,
            Status = "available",
            Definition = definition
        };
    }

    private static ReportColumnResponse Column(
        string key,
        string label,
        string dataType = "string")
    {
        return new ReportColumnResponse
        {
            Key = key,
            Label = label,
            DataType = dataType
        };
    }

    private sealed record ReportContext(
        Guid ActorUserId,
        string Role,
        string ReportType,
        string Projection,
        DateTime AsOfUtc,
        DateOnly Today,
        DateTime? FromUtc,
        DateTime? ToUtcExclusive,
        ReportFilterResponse Filters,
        int Page,
        int PageSize,
        int Offset);
}
