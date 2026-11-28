using NexaHR.Application.Interfaces.Offers;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Offers;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Offers;

public sealed partial class OfferService : IOfferService
{
    private readonly NexaHRDbContext _db;
    private readonly UserManager<ApplicationUser> _users;
    private readonly IAuditWriter _audit;

    private static readonly TimeZoneInfo BusinessTimeZone =
        TimeZoneInfo.FindSystemTimeZoneById("Asia/Colombo");

    public OfferService(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users,
        IAuditWriter audit)
    {
        _db = db;
        _users = users;
        _audit = audit;
    }

    private async Task<string?> GetActorRoleAsync(
        Guid actorUserId,
        CancellationToken cancellationToken)
    {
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

        if (roles.Count != 1 ||
            !AppRoles.All.Contains(roles[0]))
        {
            return null;
        }

        return roles[0];
    }

    private static bool CanRead(string? role)
    {
        return role is
            AppRoles.HRManager or
            AppRoles.Candidate or
            AppRoles.Employee;
    }

    private static bool CanManage(string? role)
    {
        return role == AppRoles.HRManager;
    }

    private IQueryable<CandidateApplication>
        VisibleApplications(
            Guid actorUserId,
            string role)
    {
        var query = _db.CandidateApplications
            .AsNoTracking();

        if (role == AppRoles.HRManager)
        {
            return query;
        }

        if (role is AppRoles.Candidate or AppRoles.Employee)
        {
            return query.Where(
                x => x.CandidateUserId == actorUserId);
        }

        return query.Where(x => false);
    }

    private static OfferOperationResult<T> Ok<T>(
        T data,
        string message = "Success")
    {
        return new(
            true,
            "Success",
            message,
            data);
    }

    private static OfferOperationResult<T> Fail<T>(
        string code,
        string message)
    {
        return new(
            false,
            code,
            message);
    }

    private static bool ValidPage(
        int page,
        int pageSize)
    {
        return page >= 1 &&
            pageSize is >= 1 and <= 100 &&
            ((long)page - 1) * pageSize <= int.MaxValue;
    }

    private static bool TryParseRowVersion(
        string? value,
        out byte[] rowVersion)
    {
        rowVersion = [];

        if (string.IsNullOrWhiteSpace(value) ||
            value.Length != 12)
        {
            return false;
        }

        try
        {
            var bytes = Convert.FromBase64String(value);

            if (bytes.Length != 8 ||
                Convert.ToBase64String(bytes) != value)
            {
                return false;
            }

            rowVersion = bytes;

            return true;
        }
        catch (FormatException)
        {
            return false;
        }
    }

    private static DateTime AsUtc(DateTime value)
    {
        return DateTime.SpecifyKind(
            value,
            DateTimeKind.Utc);
    }

    private static DateTime? AsNullableUtc(
        DateTime? value)
    {
        return value.HasValue
            ? AsUtc(value.Value)
            : null;
    }

    private static DateOnly BusinessDate(
        DateTime utcNow)
    {
        var local = TimeZoneInfo.ConvertTimeFromUtc(
            AsUtc(utcNow),
            BusinessTimeZone);

        return DateOnly.FromDateTime(local);
    }

    private static bool TryResolveDeadline(
        IssueOfferRequest request,
        DateTime utcNow,
        out DateTime deadlineUtc)
    {
        deadlineUtc = default;

        if (request.ResponseDeadlineUtc.HasValue ==
            request.ResponseDeadlineDate.HasValue)
        {
            return false;
        }

        try
        {
            if (request.ResponseDeadlineUtc.HasValue)
            {
                deadlineUtc = request
                    .ResponseDeadlineUtc.Value.UtcDateTime;
            }
            else
            {
                var localDeadline = request
                    .ResponseDeadlineDate!.Value
                    .ToDateTime(
                        new TimeOnly(23, 59, 59),
                        DateTimeKind.Unspecified);

                deadlineUtc =
                    TimeZoneInfo.ConvertTimeToUtc(
                        localDeadline,
                        BusinessTimeZone);
            }

            return deadlineUtc > utcNow;
        }
        catch (ArgumentException)
        {
            return false;
        }
    }

    private static string EffectiveStatus(
        OfferVersion version,
        DateTime utcNow)
    {
        if (version.Status ==
                OfferStatuses.AwaitingResponse &&
            version.ResponseDeadlineUtc <= utcNow)
        {
            return OfferStatuses.Expired;
        }

        return version.Status;
    }

    private static bool IsResponseAllowed(
        string role,
        Offer offer,
        OfferVersion version,
        CandidateApplication application,
        DateTime utcNow)
    {
        return role == AppRoles.Candidate &&
            offer.ApplicationId == application.Id &&
            version.OfferId == offer.Id &&
            version.Version == offer.CurrentVersion &&
            application.Stage ==
                ApplicationStatuses.OfferSent &&
            EffectiveStatus(version, utcNow) ==
                OfferStatuses.AwaitingResponse;
    }
}
