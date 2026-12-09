using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using NexaHR.Api.Extensions;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;

internal static class InitialAccountSetupRegressionChecks
{
    internal static (string Name, Action Run)[] Tests =>
    [
        ("Initial accounts use secure Identity defaults",
            SecureDefaults),

        ("Initial account authentication enforces password policy",
            PasswordPolicy),

        ("Initial account authentication enforces lockout policy",
            LockoutPolicy),

        ("Initial account email confirmation tokens expire after one hour",
            TokenLifetime),

        ("Initial account email tokens reject incorrect identity and purpose",
            TokenSecurity),

        ("Initial account passwords are hashed and verified",
            PasswordHashing),

        ("Initial account setup rejects invalid names before database access",
            InvalidNames),

        ("Initial account setup rejects invalid emails before database access",
            InvalidEmails),

        ("Initial account setup rejects duplicate normalized emails",
            DuplicateEmails),

        ("Initial account setup rejects identical passwords",
            DuplicatePasswords),

        ("Initial account setup rejects invalid password input",
            InvalidPasswords)
    ];

    private static void Require(
        bool condition,
        string message)
    {
        if (!condition)
            throw new InvalidOperationException(message);
    }

    private static void WithAuthentication(
        Func<IServiceProvider, Task> action)
    {
        RunAsync(action).GetAwaiter().GetResult();
    }

    private static async Task RunAsync(
        Func<IServiceProvider, Task> action)
    {
        var root = Path.Combine(
            Path.GetTempPath(),
            "NexaHR-AccountRegression-" +
            Guid.NewGuid().ToString("N"));

        Directory.CreateDirectory(root);

        try
        {
            var builder = WebApplication.CreateBuilder(
                new WebApplicationOptions
                {
                    Args = Array.Empty<string>(),
                    EnvironmentName = "Production",
                    ContentRootPath = root
                });

            builder.Configuration.Sources.Clear();

            builder.Configuration.AddInMemoryCollection(
                new Dictionary<string, string?>
                {
                    ["Jwt:Key"] =
                        Convert.ToBase64String(
                            System.Security.Cryptography
                                .RandomNumberGenerator.GetBytes(48)),

                    ["Jwt:Issuer"] = "AccountRegression",

                    ["Jwt:Audience"] = "AccountRegression"
                });

            builder.Logging.ClearProviders();

            builder.Services.AddControllers();

            builder.Services.AddHttpContextAccessor();

            // No application database credentials are used.
            builder.Services.AddDbContext<NexaHRDbContext>(
                options => options.UseSqlServer(
                    "Server=127.0.0.1,1;" +
                    "Database=UnreachableRegression;" +
                    "User ID=unused;" +
                    "Password=unused;" +
                    "Connect Timeout=1;" +
                    "Encrypt=True;" +
                    "TrustServerCertificate=False;"));

            builder.Services.AddNexaHRAuthentication(
                builder.Configuration);

            builder.Services.AddDataProtection()
                .UseEphemeralDataProtectionProvider();

            await using var app = builder.Build();

            await using var scope =
                app.Services.CreateAsyncScope();

            await action(scope.ServiceProvider);
        }
        finally
        {
            Directory.Delete(root, recursive: true);
        }
    }

    private static ApplicationUser NewUser() => new()
    {
        Id = Guid.NewGuid(),
        UserName = "account-regression@example.test",
        Email = "account-regression@example.test",
        SecurityStamp = Guid.NewGuid().ToString("N")
    };

    private static void SecureDefaults()
    {
        var user = NewUser();

        Require(user.IsActive,
            "New user should be active.");

        Require(!user.EmailConfirmed,
            "Email must not be confirmed automatically.");

        Require(!user.HasPrivilegedAccess,
            "Privileged access must default to false.");

        Require(!user.HasPrivacyGovernanceAccess,
            "Privacy governance must default to false.");

        Require(
            new HashSet<string>(AppRoles.All)
                .SetEquals(
                    new[]
                    {
                        "CEO",
                        "HRManager",
                        "Employee",
                        "Candidate"
                    }),
            "Unexpected application role set.");
    }

    private static void PasswordPolicy()
    {
        WithAuthentication(async services =>
        {
            var manager = services
                .GetRequiredService<UserManager<ApplicationUser>>();

            var options = manager.Options;

            Require(options.User.RequireUniqueEmail,
                "Unique email enforcement is required.");

            Require(
                options.Password.RequiredLength >= 8 &&
                options.Password.RequireDigit &&
                options.Password.RequireLowercase &&
                options.Password.RequireUppercase &&
                options.Password.RequireNonAlphanumeric,
                "Password policy was weakened.");

            var user = NewUser();

            foreach (var password in new[]
            {
                "Ab1!",
                "abcdefgh",
                "ABCDEFGH",
                "Abcdefgh!",
                "Abcdefg1"
            })
            {
                var results = await Task.WhenAll(
                    manager.PasswordValidators.Select(
                        validator => validator.ValidateAsync(
                            manager, user, password)));

                Require(results.Any(result => !result.Succeeded),
                    "Weak password was accepted.");
            }

            foreach (var validator in manager.PasswordValidators)
            {
                var result = await validator.ValidateAsync(
                    manager,
                    user,
                    "Regression-Valid-Password9!");

                Require(result.Succeeded,
                    "Valid regression password was rejected.");
            }
        });
    }

    private static void LockoutPolicy()
    {
        WithAuthentication(services =>
        {
            var options = services
                .GetRequiredService<IOptions<IdentityOptions>>()
                .Value.Lockout;

            Require(options.AllowedForNewUsers,
                "New accounts must support lockout.");

            Require(options.MaxFailedAccessAttempts == 5,
                "Unexpected failed-attempt limit.");

            Require(
                options.DefaultLockoutTimeSpan ==
                TimeSpan.FromMinutes(15),
                "Unexpected lockout duration.");

            return Task.CompletedTask;
        });
    }

    private static void TokenLifetime()
    {
        WithAuthentication(services =>
        {
            var options = services
                .GetRequiredService<
                    IOptions<DataProtectionTokenProviderOptions>>()
                .Value;

            Require(
                options.TokenLifespan == TimeSpan.FromHours(1),
                "Unexpected email token lifespan.");

            return Task.CompletedTask;
        });
    }

    private static void TokenSecurity()
    {
        WithAuthentication(async services =>
        {
            var manager = services
                .GetRequiredService<UserManager<ApplicationUser>>();

            var protector = services
                .GetRequiredService<IDataProtectionProvider>()
                .CreateProtector("NexaHR.AuthEmailOutbox.v1");

            var user = NewUser();

            var token = await manager
                .GenerateEmailConfirmationTokenAsync(user);

            var recovered = protector.Unprotect(
                protector.Protect(token));

            var provider =
                manager.Options.Tokens
                    .EmailConfirmationTokenProvider;

            const string purpose =
                UserManager<ApplicationUser>
                    .ConfirmEmailTokenPurpose;

            Require(
                await manager.VerifyUserTokenAsync(
                    user, provider, purpose, recovered),
                "Valid email confirmation token was rejected.");

            Require(
                !await manager.VerifyUserTokenAsync(
                    user, provider, "ResetPassword", recovered),
                "Incorrect token purpose was accepted.");

            var originalId = user.Id;

            user.Id = Guid.NewGuid();

            Require(
                !await manager.VerifyUserTokenAsync(
                    user, provider, purpose, recovered),
                "Token was accepted for another user.");

            user.Id = originalId;

            user.SecurityStamp = Guid.NewGuid().ToString("N");

            Require(
                !await manager.VerifyUserTokenAsync(
                    user, provider, purpose, recovered),
                "Token survived a changed security stamp.");
        });
    }

    private static void PasswordHashing()
    {
        WithAuthentication(services =>
        {
            var hasher = services
                .GetRequiredService<
                    IPasswordHasher<ApplicationUser>>();

            var user = NewUser();

            var password = Convert.ToBase64String(
                System.Security.Cryptography
                    .RandomNumberGenerator.GetBytes(32));

            var first = hasher.HashPassword(user, password);

            var second = hasher.HashPassword(user, password);

            Require(first != password && second != password,
                "Plaintext password was returned.");

            Require(first != second,
                "Password hashes must use independent salts.");

            Require(
                hasher.VerifyHashedPassword(
                    user, first, password) !=
                PasswordVerificationResult.Failed,
                "Correct password was rejected.");

            Require(
                hasher.VerifyHashedPassword(
                    user, first, password + "wrong") ==
                PasswordVerificationResult.Failed,
                "Incorrect password was accepted.");

            return Task.CompletedTask;
        });
    }

    private static void RejectInput(
        string expectedMessage,
        string ceoName = "Regression CEO",
        string ceoEmail = "ceo@example.test",
        string ceoPassword = "Regression-CEO9!",
        string hrName = "Regression HR",
        string hrEmail = "hr@example.test",
        string hrPassword = "Regression-HR8!")
    {
        WithAuthentication(async services =>
        {
            var manager = services
                .GetRequiredService<UserManager<ApplicationUser>>();

            // These cases must fail before accessing the
            // database, role manager, email or audit services.
            var service = new InitialAccountSetupService(
                null!,
                manager,
                null!,
                null!,
                null!);

            try
            {
                await service.InitializeAsync(
                    ceoName,
                    ceoEmail,
                    ceoPassword,
                    hrName,
                    hrEmail,
                    hrPassword,
                    false,
                    "UnreachableRegression");
            }
            catch (InvalidOperationException error)
                when (error.Message == expectedMessage)
            {
                return;
            }

            throw new InvalidOperationException(
                "Invalid setup input was not rejected correctly.");
        });
    }

    private static void InvalidNames()
    {
        const string message =
            "Full name must contain 2 to 200 valid characters.";

        RejectInput(message, ceoName: "");
        RejectInput(message, hrName: "A");
        RejectInput(message, ceoName: new string('a', 201));
        RejectInput(message, hrName: "HR\nManager");
    }

    private static void InvalidEmails()
    {
        const string message =
            "A valid email address is required.";

        RejectInput(message, ceoEmail: "");
        RejectInput(message, hrEmail: "invalid-email");
        RejectInput(message, ceoEmail: "a b@example.test");
        RejectInput(message, hrEmail: "a\nb@example.test");
    }

    private static void DuplicateEmails()
    {
        RejectInput(
            "CEO and HR Manager require distinct valid emails.",
            ceoEmail: "Same@example.test",
            hrEmail: "same@EXAMPLE.TEST");
    }

    private static void DuplicatePasswords()
    {
        RejectInput(
            "CEO and HR Manager require different passwords.",
            ceoPassword: "Same-Regression9!",
            hrPassword: "Same-Regression9!");
    }

    private static void InvalidPasswords()
    {
        const string message =
            "A valid private password is required.";

        RejectInput(message, ceoPassword: "");
        RejectInput(message, hrPassword: "   ");
        RejectInput(message, ceoPassword: new string('a', 257));
    }
}
