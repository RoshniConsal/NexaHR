using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Activation;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Activation;

public sealed partial class EmployeeActivationService
{
    private readonly NexaHRDbContext _db;

    private readonly UserManager<ApplicationUser> _users;

    private readonly IAuditWriter _audit;

    private readonly IDataProtector _emailProtector;

    public EmployeeActivationService(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users,
        IAuditWriter audit,
        IDataProtectionProvider dataProtectionProvider)
    {
        _db = db;
        _users = users;
        _audit = audit;

        _emailProtector = dataProtectionProvider
            .CreateProtector("NexaHR.AuthEmailOutbox.v1");
    }

    private async Task<bool> IsHrManagerAsync(
        Guid actorUserId)
    {
        if (actorUserId == Guid.Empty)
            return false;

        var user = await _users.FindByIdAsync(
            actorUserId.ToString());

        if (user is null
            || !user.IsActive
            || !user.EmailConfirmed
            || await _users.IsLockedOutAsync(user))
        {
            return false;
        }

        var roles = await _users.GetRolesAsync(user);

        return roles.Count == 1
            && roles[0] == AppRoles.HRManager;
    }

    private async Task<bool> IsCandidateAsync(
        ApplicationUser user)
    {
        if (!user.IsActive
            || !user.EmailConfirmed
            || await _users.IsLockedOutAsync(user))
        {
            return false;
        }

        var roles = await _users.GetRolesAsync(user);

        return roles.Count == 1
            && roles[0] == AppRoles.Candidate;
    }

    private static ActivationOperationResult<T> Ok<T>(
        T data)
    {
        return new ActivationOperationResult<T>
        {
            Status = ActivationOperationStatus.Success,
            Data = data
        };
    }

    private static ActivationOperationResult<T> Fail<T>(
        ActivationOperationStatus status,
        string errorCode,
        string message)
    {
        return new ActivationOperationResult<T>
        {
            Status = status,
            ErrorCode = errorCode,
            Message = message
        };
    }

    private static bool TryNormalizeEmail(
        string? input,
        out string email,
        out string normalized)
    {
        email = string.Empty;
        normalized = string.Empty;

        if (string.IsNullOrWhiteSpace(input))
            return false;

        var value = input.Trim();

        if (value.Length > 256
            || value.Any(char.IsControl))
        {
            return false;
        }

        if (!MailAddress.TryCreate(value, out var parsed)
            || !string.Equals(
                parsed.Address,
                value,
                StringComparison.Ordinal))
        {
            return false;
        }

        email = value;
        normalized = value.ToUpperInvariant();

        return normalized.Length <= 256;
    }

    private static bool TryParseRowVersion(
        string? input,
        out byte[] rowVersion)
    {
        rowVersion = [];

        if (string.IsNullOrWhiteSpace(input)
            || input.Length != 12)
        {
            return false;
        }

        try
        {
            var bytes = Convert.FromBase64String(input);

            if (bytes.Length != 8
                || Convert.ToBase64String(bytes) != input)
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

    private static string CreateVerificationToken()
    {
        return Convert.ToHexString(
            RandomNumberGenerator.GetBytes(32));
    }

    private static bool TryHashVerificationToken(
        string? token,
        out string hash)
    {
        hash = string.Empty;

        if (token is null || token.Length != 64)
            return false;

        try
        {
            var bytes = Convert.FromHexString(token);

            if (bytes.Length != 32)
                return false;

            hash = Convert.ToHexString(
                SHA256.HashData(bytes));

            return true;
        }
        catch (FormatException)
        {
            return false;
        }
    }

    private static string HashText(string value)
    {
        return Convert.ToHexString(
            SHA256.HashData(
                Encoding.UTF8.GetBytes(value)));
    }

    private static bool IsValidIdempotencyKey(
        string? value)
    {
        return value is not null
            && value.Length >= 16
            && value.Length <= 128
            && value.All(character =>
                char.IsAsciiLetterOrDigit(character)
                || character == '-'
                || character == '_'
                || character == '.');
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
        DateTime utc)
    {
        var zone = TimeZoneInfo.FindSystemTimeZoneById(
            "Asia/Colombo");

        return DateOnly.FromDateTime(
            TimeZoneInfo.ConvertTimeFromUtc(
                AsUtc(utc),
                zone));
    }

    private static bool IsSqlConflict(
        Exception exception)
    {
        for (Exception? current = exception;
             current is not null;
             current = current.InnerException)
        {
            if (current is DbUpdateConcurrencyException)
                return true;

            if (current is SqlException sql
                && sql.Errors.Cast<SqlError>().Any(error =>
                    error.Number is 1205 or 2601 or 2627))
            {
                return true;
            }
        }

        return false;
    }
}
