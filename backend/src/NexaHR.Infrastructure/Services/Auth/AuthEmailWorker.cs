using NexaHR.Infrastructure.Services.Employees;
using NexaHR.Infrastructure.Services.Invitations;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using NexaHR.Infrastructure.Persistence;
using System.Net;
using System.Net.Mail;

namespace NexaHR.Infrastructure.Services.Auth;

public sealed class AuthEmailWorker : BackgroundService
{
    private const int MaximumDeliveryAttempts = 5;

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly IConfiguration _configuration;
    private readonly IDataProtector _protector;
    private readonly ILogger<AuthEmailWorker> _logger;

    public AuthEmailWorker(
        IServiceScopeFactory scopeFactory,
        IConfiguration configuration,
        IDataProtectionProvider provider,
        ILogger<AuthEmailWorker> logger)
    {
        _scopeFactory = scopeFactory;
        _configuration = configuration;
        _logger = logger;

        _protector = provider.CreateProtector(
            "NexaHR.AuthEmailOutbox.v1");
    }

    protected override async Task ExecuteAsync(
        CancellationToken stoppingToken)
    {
        if (string.Equals(
                _configuration["Email:Enabled"],
                "false",
                StringComparison.OrdinalIgnoreCase)
            || string.IsNullOrWhiteSpace(
                _configuration["Email:Enabled"]))
        {
            _logger.LogInformation(
                "Authentication email worker disabled.");

            return;
        }

        if (!SmtpEmailSettings.TryCreate(
                _configuration, out var settings, out var error)
            || settings is null)
        {
            _logger.LogWarning(
                "Authentication email worker not started. {Reason}",
                error);

            return;
        }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await ProcessEmailsAsync(settings, stoppingToken);
            }
            catch (OperationCanceledException)
                when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception)
            {
                _logger.LogWarning(
                    "Email outbox processing failed.");
            }

            await Task.Delay(
                TimeSpan.FromSeconds(15),
                stoppingToken);
        }
    }

    private async Task ProcessEmailsAsync(
        SmtpEmailSettings settings,
        CancellationToken cancellationToken)
    {
        using var scope = _scopeFactory.CreateScope();

        var db = scope.ServiceProvider
            .GetRequiredService<NexaHRDbContext>();

        var now = DateTime.UtcNow;

        await db.AuthEmailOutbox
            .Where(e =>
                e.SentAtUtc == null &&
                e.ProtectedToken != string.Empty &&
                (e.ExpiresAtUtc <= now ||
                 e.AttemptCount >= MaximumDeliveryAttempts))
            .ExecuteUpdateAsync(
                setters => setters
                    .SetProperty(
                        e => e.ProtectedToken,
                        string.Empty)
                    .SetProperty(
                        e => e.NextAttemptAtUtc,
                        (DateTime?)null),
                cancellationToken);

        var messages = await db.AuthEmailOutbox
            .Where(e =>
                e.SentAtUtc == null &&
                e.ProtectedToken != string.Empty &&
                e.ExpiresAtUtc > now &&
                e.AttemptCount < MaximumDeliveryAttempts &&
                (e.NextAttemptAtUtc == null ||
                 e.NextAttemptAtUtc <= now))
            .OrderBy(e => e.CreatedAtUtc)
            .Take(10)
            .ToListAsync(cancellationToken);

        foreach (var entry in messages)
        {
            cancellationToken.ThrowIfCancellationRequested();

            if (entry.ExpiresAtUtc <= DateTime.UtcNow)
            {
                entry.ProtectedToken = string.Empty;
                entry.NextAttemptAtUtc = null;

                await db.SaveChangesAsync(cancellationToken);

                continue;
            }

            try
            {
                var token = _protector.Unprotect(
                    entry.ProtectedToken);

                if (entry.EmailType == "Invitation")
                {
                    var tokenHash =
                        InvitationTokenService.HashToken(token);

                    var checkTime = DateTime.UtcNow;

                    var valid = await db.AccountInvitations
                        .AsNoTracking()
                        .AnyAsync(i =>
                            i.TokenHash == tokenHash &&
                            i.Email == entry.RecipientEmail &&
                            i.AcceptedAtUtc == null &&
                            i.RevokedAtUtc == null &&
                            i.ExpiresAtUtc > checkTime,
                            cancellationToken);

                    if (!valid)
                    {
                        entry.ProtectedToken = string.Empty;
                        entry.ExpiresAtUtc = checkTime;
                        entry.NextAttemptAtUtc = null;

                        await db.SaveChangesAsync(
                            cancellationToken);

                        continue;
                    }
                }

                if (entry.EmailType == "WorkEmailVerification")
                {
                    var checkTime = DateTime.UtcNow;

                    var valid = WorkEmailToken.TryHash(
                        token, out var tokenHash)
                        && await db.WorkEmailVerifications
                            .AsNoTracking()
                            .AnyAsync(v =>
                                v.TokenHash == tokenHash &&
                                v.ProposedEmail == entry.RecipientEmail &&
                                v.ConfirmedAtUtc == null &&
                                v.RevokedAtUtc == null &&
                                v.ExpiresAtUtc > checkTime,
                                cancellationToken);

                    if (!valid)
                    {
                        entry.ProtectedToken = string.Empty;
                        entry.ExpiresAtUtc = checkTime;
                        entry.NextAttemptAtUtc = null;

                        await db.SaveChangesAsync(
                            cancellationToken);

                        continue;
                    }
                }


                if (entry.EmailType ==
                    "ApplicationWorkEmailVerification")
                {
                    var checkTime = DateTime.UtcNow;

                    var parts = token.Split(':');

                    var valid = parts.Length == 2
                        && Guid.TryParseExact(
                            parts[0], "D",
                            out var applicationId)
                        && WorkEmailToken.TryHash(
                            parts[1], out var tokenHash)
                        && await (
                            from verification in
                                db.ApplicationWorkEmailVerifications
                                    .AsNoTracking()
                            join application in
                                db.CandidateApplications
                                    .AsNoTracking()
                                on verification.ApplicationId
                                equals application.Id
                            join version in
                                db.OfferVersions.AsNoTracking()
                                on verification.OfferVersionId
                                equals version.Id
                            join offer in
                                db.Offers.AsNoTracking()
                                on version.OfferId
                                equals offer.Id
                            where
                                verification.ApplicationId ==
                                    applicationId
                                && verification.TokenHash ==
                                    tokenHash
                                && verification.ProposedEmail ==
                                    entry.RecipientEmail
                                && verification.ConfirmedAtUtc == null
                                && verification.RevokedAtUtc == null
                                && verification.ConsumedAtUtc == null
                                && verification.ExpiresAtUtc > checkTime
                                && application.Stage == "OfferAccepted"
                                && offer.ApplicationId == application.Id
                                && offer.CurrentVersion == version.Version
                                && version.Status == "Accepted"
                                && version.VacancyRevisionId ==
                                    application.VacancyRevisionId
                            select verification.Id
                        ).AnyAsync(cancellationToken);

                    if (!valid)
                    {
                        entry.ProtectedToken = string.Empty;
                        entry.ExpiresAtUtc = checkTime;
                        entry.NextAttemptAtUtc = null;

                        await db.SaveChangesAsync(
                            cancellationToken);

                        continue;
                    }
                }

                cancellationToken.ThrowIfCancellationRequested();

                if (entry.ExpiresAtUtc <= DateTime.UtcNow)
                {
                    entry.ProtectedToken = string.Empty;
                    entry.NextAttemptAtUtc = null;

                    await db.SaveChangesAsync(cancellationToken);

                    continue;
                }

                await SendEmailAsync(
                    settings,
                    entry.RecipientEmail,
                    entry.EmailType,
                    token,
                    cancellationToken);

                entry.SentAtUtc = DateTime.UtcNow;
                entry.ProtectedToken = string.Empty;
                entry.NextAttemptAtUtc = null;
            }
            catch (OperationCanceledException)
                when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception exception)
            {
                cancellationToken.ThrowIfCancellationRequested();

                entry.AttemptCount++;

                var retryAt = DateTime.UtcNow.AddMinutes(
                    Math.Pow(2, entry.AttemptCount));

                if (entry.AttemptCount >= MaximumDeliveryAttempts
                    || retryAt >= entry.ExpiresAtUtc)
                {
                    entry.ProtectedToken = string.Empty;
                    entry.NextAttemptAtUtc = null;
                }
                else
                {
                    entry.NextAttemptAtUtc = retryAt;
                }

                var category = exception switch
                {
                    TimeoutException => "DeliveryTimeout",
                    SmtpException => "SmtpFailure",
                    System.Security.Cryptography.CryptographicException
                        => "TokenProtectionFailure",
                    FormatException => "InvalidMessageFormat",
                    _ => "ProcessingFailure"
                };

                _logger.LogWarning(
                    "Authentication email delivery failed. " +
                    "Category {Category}. Attempt {Attempt}.",
                    category,
                    entry.AttemptCount);
            }

            await db.SaveChangesAsync(cancellationToken);
        }
    }

    private async Task SendEmailAsync(
        SmtpEmailSettings settings,
        string email,
        string emailType,
        string token,
        CancellationToken cancellationToken)
    {
        var (route, subject) = emailType switch
        {
            "VerifyEmail" => (
                "verify-email",
                "NexaHR - Verify your email"),

            "ResetPassword" => (
                "reset-password",
                "NexaHR - Reset your password"),

            "WorkEmailVerification" => (
                "verify-work-email",
                "NexaHR - Verify your work email"),

            "ApplicationWorkEmailVerification" => (
                "verify-application-work-email",
                "NexaHR - Verify your intended work email"),

            "Invitation" => (
                "accept-invitation",
                "NexaHR - Account invitation"),

            _ => throw new InvalidOperationException(
                "Unsupported email type.")
        };

        string? activationApplicationId = null;

        if (emailType == "ApplicationWorkEmailVerification")
        {
            var parts = token.Split(':');

            if (parts.Length != 2
                || !Guid.TryParseExact(
                    parts[0], "D", out var applicationId)
                || !WorkEmailToken.TryHash(parts[1], out _))
            {
                throw new InvalidOperationException(
                    "Invalid activation verification payload.");
            }

            activationApplicationId =
                applicationId.ToString("D");

            token = parts[1];
        }

        var link = $"{settings.FrontendBaseUrl}/{route}" +
            $"?email={Uri.EscapeDataString(email)}" +
            $"&token={Uri.EscapeDataString(token)}";

        if (activationApplicationId is not null)
        {
            link += "&applicationId=" +
                Uri.EscapeDataString(activationApplicationId);
        }

        using var message = new MailMessage(settings.SenderEmail, email);

        message.Subject = subject;

        message.Body =
            "Hello,\n\n" +
            "Please use the following link:\n\n" +
            link +
            "\n\nIf you did not request this, ignore this email." +
            "\n\nNexaHR Team";

        using var client = new SmtpClient(
            settings.Host,
            settings.Port)
        {
            EnableSsl = true,
            UseDefaultCredentials = false,
            Credentials = new NetworkCredential(
                settings.Username, settings.Password)
        };

        using var deliveryCancellation =
            CancellationTokenSource.CreateLinkedTokenSource(
                cancellationToken);

        deliveryCancellation.CancelAfter(
            TimeSpan.FromSeconds(settings.TimeoutSeconds));

        try
        {
            await client.SendMailAsync(
                message, deliveryCancellation.Token);
        }
        catch (OperationCanceledException)
            when (!cancellationToken.IsCancellationRequested
                && deliveryCancellation.IsCancellationRequested)
        {
            throw new TimeoutException(
                "SMTP delivery deadline exceeded.");
        }
    }
}
