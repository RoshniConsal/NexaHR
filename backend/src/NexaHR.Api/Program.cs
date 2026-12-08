using NexaHR.Application.Interfaces.Offers;
using NexaHR.Infrastructure.Services.Offers;
using NexaHR.Infrastructure.Services.CvAiAnalysis;
using NexaHR.Application.Interfaces.CvAiAnalysis;
using NexaHR.Application.Interfaces.CvMatching;
using NexaHR.Infrastructure.Services.CvMatching;
using NexaHR.Application.Interfaces.CvExtractions;
using NexaHR.Infrastructure.Services.CvExtractions;
using NexaHR.Application.Interfaces.Applications;
using NexaHR.Application.Interfaces.CvReviews;
using NexaHR.Infrastructure.Services.CvReviews;
using NexaHR.Infrastructure.Services.Applications;
using NexaHR.Application.Interfaces.CvDocuments;
using NexaHR.Infrastructure.Services.CvDocuments;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Application.Interfaces.Privacy;
using NexaHR.Infrastructure.Services.Audit;
using NexaHR.Infrastructure.Services.Privacy;
using NexaHR.Application.Interfaces.Dashboard;
using NexaHR.Infrastructure.Services.Dashboard;
using NexaHR.Application.Interfaces.Notifications;
using NexaHR.Infrastructure.Services.Notifications;
using NexaHR.Application.Interfaces.Vacancies;
using NexaHR.Infrastructure.Services.Vacancies;
using NexaHR.Application.Interfaces.Departments;
using NexaHR.Infrastructure.Services.Departments;
using NexaHR.Infrastructure.Services.Company;
using NexaHR.Application.Interfaces.Company;
using NexaHR.Infrastructure.Services.Invitations;
using NexaHR.Application.Interfaces.Invitations;
using NexaHR.Infrastructure.Services.Accounts;
using NexaHR.Application.Interfaces.Accounts;
using NexaHR.Infrastructure.Services.Profile;
using NexaHR.Application.Interfaces.Profile;
using NexaHR.Infrastructure.Identity;
using Microsoft.AspNetCore.Identity;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

using Microsoft.EntityFrameworkCore;
using NexaHR.Infrastructure.Persistence;
using NexaHR.Api.Extensions;
using NexaHR.Application.Interfaces.Auth;
using NexaHR.Infrastructure.Services.Auth;

const string initializeAccountsCommand =
    "--initialize-accounts";

var initializeAccounts = args.Any(argument =>
    argument.StartsWith(
        initializeAccountsCommand,
        StringComparison.OrdinalIgnoreCase));

if (initializeAccounts &&
    (args.Length != 1 ||
     args[0] != initializeAccountsCommand))
{
    Console.Error.WriteLine(
        "Initial account setup requires the exact standalone command.");
    Environment.ExitCode = 1;
    return;
}

var builder = WebApplication.CreateBuilder(
    initializeAccounts ? Array.Empty<string>() : args);

// Register API services
builder.Services.AddControllers();

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode =
        StatusCodes.Status429TooManyRequests;

    options.AddPolicy("auth-sensitive", context =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey:
                context.Connection.RemoteIpAddress?.ToString()
                ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            }));
});

builder.Services.AddNexaHRSwaggerSecurity();

// Register SQL Server database context
var connectionString = builder.Configuration
    .GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException(
        "DefaultConnection is not configured.");

builder.Services.AddDbContext<NexaHRDbContext>(options =>
    options.UseSqlServer(connectionString));

// Register Identity and JWT authentication
builder.Services.AddNexaHRAuthentication(
    builder.Configuration);

builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IProfileService, ProfileService>();
builder.Services.AddScoped<IAccountService, AccountService>();
builder.Services.AddScoped<IInvitationService, InvitationService>();
builder.Services.AddScoped<ICompanySettingsService, CompanySettingsService>();
builder.Services.AddScoped<IAuthEmailService, AuthEmailService>();
builder.Services.AddScoped<InitialAccountSetupService>();
builder.Services.AddHostedService<AuthEmailWorker>();
builder.Services.AddDataProtection();

builder.Services.AddScoped<JwtTokenService>();

builder.Services.AddScoped<IDepartmentService, DepartmentService>();

builder.Services.AddScoped<IVacancyService, VacancyService>();


builder.Services.AddScoped<INotificationService, NotificationService>();

builder.Services.AddScoped<IDashboardService, DashboardService>();

builder.Services.AddScoped<IAuditService, AuditService>();
builder.Services.AddScoped<IAuditWriter, AuditWriter>();
builder.Services.AddScoped<IPrivacyService, PrivacyService>();
builder.Services.AddScoped<RetentionExecutionGate>();
builder.Services.AddScoped<RetentionRunProcessor>();
builder.Services.AddHostedService<RetentionWorker>();

// Register private CV document services
builder.Services.AddScoped<ICvDocumentService, CvDocumentService>();
builder.Services.AddScoped<IApplicationService, ApplicationService>();
builder.Services.AddScoped<ICvReviewService, CvReviewService>();
builder.Services.AddScoped<ICvExtractionService, CvExtractionService>();
builder.Services.AddScoped<CvMatchingService>();

builder.Services.AddScoped<ICvMatchingService>(
    services => services.GetRequiredService<CvMatchingService>());

// AI recruitment services.
builder.Services.AddScoped<AiProcessingAuthorizationService>();
builder.Services.AddScoped<ICvAiAnalysisService, CvAiAnalysisService>();
builder.Services.AddScoped<CvAiAnalysisProcessor>();
builder.Services.AddScoped<CvAiAnalysisRecoveryService>();

builder.Services.AddHttpClient<
    IAiAnalysisProvider,
    OllamaAnalysisProvider>(client =>
{
    client.Timeout = System.Threading.Timeout.InfiniteTimeSpan;
})
.ConfigurePrimaryHttpMessageHandler(() =>
    new System.Net.Http.HttpClientHandler
    {
        AllowAutoRedirect = false,
        UseProxy = false,
        UseCookies = false
    });

builder.Services.AddHostedService<CvAiAnalysisWorker>();
builder.Services.AddScoped<ISkillCatalogueService, SkillCatalogueService>();
builder.Services.AddScoped<CvExtractionProcessor>();
builder.Services.AddHostedService<CvExtractionWorker>();
builder.Services.AddScoped<ICvFileStorage, CvFileStorage>();
builder.Services.AddScoped<ICvFileValidator, CvFileValidator>();
builder.Services.AddScoped<ICvMalwareScanner, ClamAvMalwareScanner>();

// Package 3: Employee Management
builder.Services.AddScoped<
    NexaHR.Application.Interfaces.Employees.IEmployeeService,
    NexaHR.Infrastructure.Services.Employees.EmployeeService>();

// Package 3: HR Policies
builder.Services.AddScoped<
    NexaHR.Application.Interfaces.Policies.IHrPolicyService,
    NexaHR.Infrastructure.Services.Policies.HrPolicyService>();

// Package 3: Interview Management
builder.Services.AddScoped<
    NexaHR.Application.Interfaces.Interviews.IInterviewService,
    NexaHR.Infrastructure.Services.Interviews.InterviewService>();

// Package 3: Offer Management (API-105 to API-110).
builder.Services.AddScoped<OfferService>();

builder.Services.AddScoped<IOfferService>(
    services => services.GetRequiredService<OfferService>());

// Enable automatic offer expiry after database deployment.
if (builder.Configuration.GetValue<bool>(
        "Offers:ExpiryWorkerEnabled"))
{
    builder.Services.AddHostedService<OfferExpiryWorker>();
}


// Employee activation (API-111 to API-113).
builder.Services.AddScoped<
    NexaHR.Application.Interfaces.Activation.IEmployeeActivationService,
    NexaHR.Infrastructure.Services.Activation.EmployeeActivationService>();

// Package 3: Onboarding API-114 to API-116.
builder.Services.AddScoped<
    NexaHR.Application.Interfaces.Onboarding.IOnboardingService,
    NexaHR.Infrastructure.Services.Onboarding.OnboardingService>();


// Calendar module: API-027 to API-034.
builder.Services.AddScoped<
    NexaHR.Application.Interfaces.Calendar.IWorkCalendarService,
    NexaHR.Infrastructure.Services.Calendar.WorkCalendarService>();

builder.Services.AddScoped<
    NexaHR.Application.Interfaces.Calendar.IHolidayService,
    NexaHR.Infrastructure.Services.Calendar.HolidayService>();

builder.Services.AddScoped<
    NexaHR.Application.Interfaces.Leave.ILeaveTypeService,
    NexaHR.Infrastructure.Services.Leave.LeaveTypeService>();

builder.Services.AddScoped<
    NexaHR.Application.Interfaces.Leave.ILeaveEntitlementService,
    NexaHR.Infrastructure.Services.Leave.LeaveEntitlementService>();

builder.Services.AddScoped<
    NexaHR.Application.Interfaces.Attendance.IAttendanceService,
    NexaHR.Infrastructure.Services.Attendance.AttendanceService>();


builder.Services.AddScoped<
    NexaHR.Application.Interfaces.AttendanceCorrections.IAttendanceCorrectionService,
    NexaHR.Infrastructure.Services.AttendanceCorrections.AttendanceCorrectionService>();

// Package 4: Leave Management API-126 to API-135.
builder.Services.AddScoped<
    NexaHR.Application.Interfaces.LeaveManagement.ILeaveManagementService,
    NexaHR.Infrastructure.Services.LeaveManagement.LeaveManagementService>();

NexaHR.Infrastructure.Services.Jira.JiraClientServiceCollectionExtensions.AddJiraReadOnlyClient(builder.Services);

// API-150 and API-151: Reports and CSV export.
builder.Services.AddScoped<
    NexaHR.Application.Interfaces.Reports.IReportService,
    NexaHR.Infrastructure.Services.Reports.ReportService>();

var app = builder.Build();

if (initializeAccounts)
{
    await using var setupApplication = app;

    using var cancellation = new CancellationTokenSource();

    var accountWritesMayBegin = 0;

    ConsoleCancelEventHandler cancelHandler = (_, eventArgs) =>
    {
        if (Volatile.Read(ref accountWritesMayBegin) == 0)
        {
            // No account writes have started.
            // Do not suppress normal terminal termination.
            return;
        }

        eventArgs.Cancel = true;
        cancellation.Cancel();
    };

    Console.CancelKeyPress += cancelHandler;

    try
    {
        if (!app.Configuration.GetValue<bool>("Email:Enabled"))
        {
            Console.Error.WriteLine(
                "Initial account setup requires email delivery to be enabled.");

            Environment.ExitCode = 1;
            return;
        }

        // Validate email settings before collecting passwords
        // or creating any initial account records.
        var smtpHost = app.Configuration["Email:SmtpHost"];
        var smtpUsername = app.Configuration["Email:Username"];
        var smtpPassword = app.Configuration["Email:Password"];
        var senderEmail = app.Configuration["Email:SenderEmail"];
        var frontendBaseUrl =
            app.Configuration["Email:FrontendBaseUrl"];

        var smtpPort =
            app.Configuration.GetValue<int>("Email:SmtpPort", 587);

        var invalidEmailSettings = new List<string>();

        if (string.IsNullOrWhiteSpace(smtpHost) ||
            Uri.CheckHostName(smtpHost) == UriHostNameType.Unknown)
        {
            invalidEmailSettings.Add("Email:SmtpHost");
        }

        if (smtpPort is < 1 or > 65535 || smtpPort == 465)
        {
            invalidEmailSettings.Add("Email:SmtpPort");
        }

        if (string.IsNullOrWhiteSpace(smtpUsername) ||
            smtpUsername.Any(char.IsControl))
        {
            invalidEmailSettings.Add("Email:Username");
        }

        if (string.IsNullOrWhiteSpace(smtpPassword))
        {
            invalidEmailSettings.Add("Email:Password");
        }

        if (string.IsNullOrWhiteSpace(senderEmail) ||
            !System.Net.Mail.MailAddress.TryCreate(
                senderEmail, out var parsedSender) ||
            !string.Equals(
                parsedSender.Address,
                senderEmail,
                StringComparison.OrdinalIgnoreCase))
        {
            invalidEmailSettings.Add("Email:SenderEmail");
        }

        if (!Uri.TryCreate(
                frontendBaseUrl,
                UriKind.Absolute,
                out var frontendUri) ||
            string.IsNullOrWhiteSpace(frontendUri.Host) ||
            !string.IsNullOrEmpty(frontendUri.UserInfo) ||
            !string.IsNullOrEmpty(frontendUri.Query) ||
            !string.IsNullOrEmpty(frontendUri.Fragment) ||
            frontendUri.AbsolutePath != "/" ||
            !(frontendUri.Scheme == Uri.UriSchemeHttps ||
              (frontendUri.Scheme == Uri.UriSchemeHttp &&
               frontendUri.IsLoopback)))
        {
            invalidEmailSettings.Add("Email:FrontendBaseUrl");
        }

        if (invalidEmailSettings.Count != 0)
        {
            Console.Error.WriteLine(
                "Initial account setup requires valid email configuration.");

            foreach (var setting in invalidEmailSettings)
            {
                Console.Error.WriteLine(
                    $"Invalid or missing setting: {setting}");
            }

            Environment.ExitCode = 1;
            return;
        }

        Console.WriteLine(
            "Email configuration validation passed.");

        Console.WriteLine(
            "SMTP connectivity and delivery have not yet been verified.");

        await using var scope =
            app.Services.CreateAsyncScope();

        // Initial account setup must use an explicitly
        // confirmed, migrated and unused account database.
        if (Console.IsInputRedirected ||
            Console.IsOutputRedirected ||
            Console.IsErrorRedirected)
        {
            Console.Error.WriteLine(
                "Initial setup requires an interactive terminal.");

            Environment.ExitCode = 1;
            return;
        }

        var db = scope.ServiceProvider
            .GetRequiredService<NexaHRDbContext>();

        var sqlConnection =
            new Microsoft.Data.SqlClient.SqlConnectionStringBuilder(
                connectionString);

        var targetServer = sqlConnection.DataSource;
        var targetDatabase = sqlConnection.InitialCatalog;

        if (string.IsNullOrWhiteSpace(targetServer) ||
            string.IsNullOrWhiteSpace(targetDatabase) ||
            targetServer.Any(char.IsControl) ||
            targetDatabase.Any(char.IsControl) ||
            !string.IsNullOrWhiteSpace(
                sqlConnection.AttachDBFilename) ||
            new[] { "master", "model", "msdb", "tempdb" }
                .Contains(
                    targetDatabase,
                    StringComparer.OrdinalIgnoreCase))
        {
            Console.Error.WriteLine(
                "An explicit application database is required.");

            Environment.ExitCode = 1;
            return;
        }

        Console.WriteLine();
        Console.WriteLine("INITIAL ACCOUNT DATABASE TARGET");
        Console.WriteLine($"Configured server: {targetServer}");
        Console.WriteLine($"Configured database: {targetDatabase}");

        // Keep the verified connection open for the
        // lifetime of this account initialization scope.
        await db.Database.OpenConnectionAsync(
            cancellation.Token);

        var connectedDatabase = db.Database.GetDbConnection();

        string? actualDatabase;

        await using (var identityCommand =
            connectedDatabase.CreateCommand())
        {
            identityCommand.CommandText = "SELECT DB_NAME()";
            identityCommand.CommandTimeout = 10;

            actualDatabase =
                await identityCommand.ExecuteScalarAsync(
                    cancellation.Token) as string;
        }

        if (string.IsNullOrWhiteSpace(actualDatabase) ||
            actualDatabase.Any(char.IsControl) ||
            !string.Equals(
                actualDatabase,
                targetDatabase,
                StringComparison.Ordinal))
        {
            Console.Error.WriteLine(
                "Connected database identity does not match the configured target.");

            Environment.ExitCode = 1;
            return;
        }

        Console.WriteLine(
            $"Verified connected database: {actualDatabase}");

        Console.WriteLine(
            "Database identity verification passed.");

        var pendingMigrations =
            await db.Database.GetPendingMigrationsAsync(
                cancellation.Token);

        if (pendingMigrations.Any())
        {
            Console.Error.WriteLine(
                "Apply the required database migrations before initial setup.");

            Environment.ExitCode = 1;
            return;
        }

        if (await db.Users.AnyAsync(cancellation.Token) ||
            await db.Employees.AnyAsync(cancellation.Token) ||
            await db.WorkEmailVerifications.AnyAsync(
                cancellation.Token) ||
            await db.ApplicationWorkEmailVerifications.AnyAsync(
                cancellation.Token) ||
            await db.AccountInvitations.AnyAsync(
                cancellation.Token))
        {
            Console.Error.WriteLine(
                "Initial setup requires an unused account database.");

            Environment.ExitCode = 1;
            return;
        }

        Console.WriteLine(
            "Database account preflight validation passed.");

        Console.Write(
            "Type the exact database name to confirm the target: ");

        var confirmedDatabase = Console.ReadLine();

        cancellation.Token.ThrowIfCancellationRequested();

        if (!string.Equals(
                confirmedDatabase,
                targetDatabase,
                StringComparison.Ordinal))
        {
            Console.Error.WriteLine(
                "Database confirmation did not match. Setup cancelled.");

            Environment.ExitCode = 2;
            return;
        }

        Console.WriteLine(
            "Database target confirmed.");

        var service = scope.ServiceProvider
            .GetRequiredService<InitialAccountSetupService>();

        var completed =
            await NexaHR.Api.InitialAccountSetupConsole.RunAsync(
                service,
                targetDatabase,
                () => Interlocked.Exchange(
                    ref accountWritesMayBegin, 1),
                cancellation.Token);

        Environment.ExitCode = completed ? 0 : 2;
    }
    catch (OperationCanceledException)
    {
        Console.Error.WriteLine(
            "Initial account setup cancelled. Verify database state before retrying.");

        Environment.ExitCode = 2;
    }
    catch (Microsoft.Data.SqlClient.SqlException exception)
        when (exception.Number == 1205)
    {
        Console.Error.WriteLine(
            "Initial account setup encountered a database concurrency conflict.");

        Console.Error.WriteLine(
            "Another operation may have completed. Verify database state before retrying.");

        Environment.ExitCode = 1;
    }
    catch (Microsoft.EntityFrameworkCore.DbUpdateException exception)
        when (exception.InnerException is Microsoft.Data.SqlClient.SqlException
            { Number: 1205 })
    {
        Console.Error.WriteLine(
            "Initial account setup encountered a database concurrency conflict.");

        Console.Error.WriteLine(
            "Another operation may have completed. Verify database state before retrying.");

        Environment.ExitCode = 1;
    }
    catch (Exception)
    {
        Console.Error.WriteLine(
            "Initial account setup failed. Verify configuration and database state before retrying.");

        Environment.ExitCode = 1;
    }
    finally
    {
        Console.CancelKeyPress -= cancelHandler;
    }

    return;
}

// Initialize configured application roles
if (app.Configuration.GetValue<bool>(
    "Database:SeedRoles"))
{
    await using var scope =
        app.Services.CreateAsyncScope();

    var roleManager = scope.ServiceProvider
        .GetRequiredService<
            RoleManager<IdentityRole<Guid>>>();

    await RoleSeeder.SeedAsync(roleManager);
}


// Development configuration
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();

    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint(
            "/openapi/v1.json",
            "NexaHR API v1");

        options.RoutePrefix = "swagger";
        options.DocumentTitle = "NexaHR API Documentation";
    });
}

// Configure middleware
app.UseHttpsRedirection();

app.UseRouting();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();
