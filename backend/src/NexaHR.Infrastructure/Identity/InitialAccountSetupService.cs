using System.ComponentModel.DataAnnotations;
using System.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using NexaHR.Application.DTOs.Audit;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Application.Interfaces.Auth;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Identity;

public sealed class InitialAccountSetupService
{
    private readonly NexaHRDbContext _db;
    private readonly UserManager<ApplicationUser> _users;
    private readonly RoleManager<IdentityRole<Guid>> _roles;
    private readonly IAuthEmailService _email;
    private readonly IAuditWriter _audit;

    public InitialAccountSetupService(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users,
        RoleManager<IdentityRole<Guid>> roles,
        IAuthEmailService email,
        IAuditWriter audit)
    {
        _db = db;
        _users = users;
        _roles = roles;
        _email = email;
        _audit = audit;
    }

    public async Task InitializeAsync(
        string ceoFullName,
        string ceoEmail,
        string ceoPassword,
        string hrFullName,
        string hrEmail,
        string hrPassword,
        bool grantPrivacyGovernanceAccess,
        string expectedDatabase,
        CancellationToken cancellationToken = default)
    {
        ceoFullName = ValidateName(ceoFullName);
        hrFullName = ValidateName(hrFullName);

        ceoEmail = ValidateEmail(ceoEmail);
        hrEmail = ValidateEmail(hrEmail);

        ValidatePassword(ceoPassword);
        ValidatePassword(hrPassword);

        var normalizedCeoEmail =
            _users.NormalizeEmail(ceoEmail);

        var normalizedHrEmail =
            _users.NormalizeEmail(hrEmail);

        if (string.IsNullOrWhiteSpace(normalizedCeoEmail) ||
            string.IsNullOrWhiteSpace(normalizedHrEmail) ||
            string.Equals(
                normalizedCeoEmail,
                normalizedHrEmail,
                StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException(
                "CEO and HR Manager require distinct valid emails.");
        }

        if (string.Equals(
            ceoPassword,
            hrPassword,
            StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                "CEO and HR Manager require different passwords.");
        }

        await using var transaction =
            await _db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable,
                cancellationToken);

        // Verify the database identity again inside the
        // transaction before any account or role writes.
        if (string.IsNullOrWhiteSpace(expectedDatabase) ||
            expectedDatabase.Any(char.IsControl) ||
            new[] { "master", "model", "msdb", "tempdb" }
                .Contains(
                    expectedDatabase,
                    StringComparer.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException(
                "A confirmed application database is required.");
        }

        await using (var identityCommand =
            _db.Database.GetDbConnection().CreateCommand())
        {
            identityCommand.Transaction =
                transaction.GetDbTransaction();

            identityCommand.CommandText = "SELECT DB_NAME()";
            identityCommand.CommandTimeout = 10;

            var actualDatabase =
                await identityCommand.ExecuteScalarAsync(
                    cancellationToken) as string;

            if (!string.Equals(
                    actualDatabase,
                    expectedDatabase,
                    StringComparison.Ordinal))
            {
                throw new InvalidOperationException(
                    "Transaction database identity does not match the confirmed target.");
            }
        }

        // Initial setup is permitted only before any users exist.
        // Never modify or promote an existing identity.
        if (await _db.Users.AnyAsync(cancellationToken))
        {
            throw new InvalidOperationException(
                "Initial setup requires a database without user accounts.");
        }

        // Refuse databases containing existing recruitment-related
        // email reservations or invitation records.
        if (await _db.Employees.AnyAsync(cancellationToken) ||
            await _db.WorkEmailVerifications.AnyAsync(
                cancellationToken) ||
            await _db.ApplicationWorkEmailVerifications.AnyAsync(
                cancellationToken) ||
            await _db.AccountInvitations.AnyAsync(
                cancellationToken))
        {
            throw new InvalidOperationException(
                "Initial setup requires an unused account database.");
        }

        foreach (var role in AppRoles.All)
        {
            cancellationToken.ThrowIfCancellationRequested();

            if (!await _roles.RoleExistsAsync(role))
            {
                var result = await _roles.CreateAsync(
                    new IdentityRole<Guid>(role) { Id = Guid.NewGuid() });

                EnsureSucceeded(result, "Role initialization");
            }
        }

        var ceo = await CreateAccountAsync(
            ceoFullName,
            ceoEmail,
            ceoPassword,
            AppRoles.CEO,
            privilegedAccess: false,
            privacyGovernanceAccess: false,
            cancellationToken);

        var hr = await CreateAccountAsync(
            hrFullName,
            hrEmail,
            hrPassword,
            AppRoles.HRManager,
            privilegedAccess: true,
            privacyGovernanceAccess:
                grantPrivacyGovernanceAccess,
            cancellationToken);

        foreach (var user in new[] { ceo, hr })
        {
            cancellationToken.ThrowIfCancellationRequested();

            var token = await _users
                .GenerateEmailConfirmationTokenAsync(user);

            await _email.QueueVerificationEmailAsync(
                user.Email!,
                token);
        }

        // Both account audit events belong to the same
        // initialization operation and database transaction.
        var correlationId = Guid.NewGuid();

        foreach (var user in new[] { ceo, hr })
        {
            cancellationToken.ThrowIfCancellationRequested();

            _audit.StageEvent(new AuditWriteRequest
            {
                ActorUserId = null,
                ActorRole = "System",
                Module = "Accounts",
                Action = "InitialAccountCreated",
                EntityType = "Account",
                EntityId = user.Id,
                Outcome = "success",
                CorrelationId = correlationId
            });
        }

        await _db.SaveChangesAsync(cancellationToken);

        cancellationToken.ThrowIfCancellationRequested();

        await transaction.CommitAsync(cancellationToken);
    }

    private async Task<ApplicationUser> CreateAccountAsync(
        string fullName,
        string email,
        string password,
        string role,
        bool privilegedAccess,
        bool privacyGovernanceAccess,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();

        var user = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            FullName = fullName,
            Email = email,
            UserName = email,
            IsActive = true,
            EmailConfirmed = false,
            HasPrivilegedAccess = privilegedAccess,
            HasPrivacyGovernanceAccess =
                privacyGovernanceAccess,
            LockoutEnabled = true,
            CreatedAtUtc = DateTime.UtcNow
        };

        var creation = await _users.CreateAsync(
            user, password);

        EnsureSucceeded(creation, "Account creation");

        cancellationToken.ThrowIfCancellationRequested();

        var assignment = await _users.AddToRoleAsync(
            user, role);

        EnsureSucceeded(assignment, "Role assignment");

        var assignedRoles = await _users.GetRolesAsync(user);

        if (assignedRoles.Count != 1 ||
            assignedRoles[0] != role)
        {
            throw new InvalidOperationException(
                "Initial account role verification failed.");
        }

        return user;
    }

    private static string ValidateName(string value)
    {
        var name = value?.Trim();

        if (string.IsNullOrWhiteSpace(name) ||
            name.Length < 2 ||
            name.Length > 200 ||
            name.Any(char.IsControl))
        {
            throw new InvalidOperationException(
                "Full name must contain 2 to 200 valid characters.");
        }

        return name;
    }

    private static string ValidateEmail(string value)
    {
        var email = value?.Trim();

        if (string.IsNullOrWhiteSpace(email) ||
            email.Length > 256 ||
            email.Any(char.IsWhiteSpace) ||
            email.Any(char.IsControl) ||
            !new EmailAddressAttribute().IsValid(email))
        {
            throw new InvalidOperationException(
                "A valid email address is required.");
        }

        return email;
    }

    private static void ValidatePassword(string value)
    {
        if (string.IsNullOrWhiteSpace(value) ||
            value.Length > 256)
        {
            throw new InvalidOperationException(
                "A valid private password is required.");
        }
    }

    private static void EnsureSucceeded(
        IdentityResult result,
        string operation)
    {
        if (result.Succeeded)
            return;

        // Do not expose account details or password values.
        throw new InvalidOperationException(
            $"{operation} failed Identity validation.");
    }
}
