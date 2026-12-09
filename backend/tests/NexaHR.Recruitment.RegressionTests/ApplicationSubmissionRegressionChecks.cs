using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using NexaHR.Api.Controllers;
using NexaHR.Application.DTOs.Applications;
using NexaHR.Application.Interfaces.Applications;
using NexaHR.Domain.Constants;

internal static class ApplicationSubmissionRegressionChecks
{
    private const string Key =
        "Recruitment:ApplicationSubmission:Enabled";

    public static (string Name, Action Run)[] Tests =>
    [
        ("Submission: Development default permits submission",
            () => Check("Development", null, true)),

        ("Submission: Production default blocks submission",
            () => Check("Production", null, false)),

        ("Submission: Staging default blocks submission",
            () => Check("Staging", null, false)),

        ("Submission: Production explicit true permits submission",
            () => Check("Production", "true", true)),

        ("Submission: Production explicit false blocks submission",
            () => Check("Production", "false", false)),

        ("Submission: Development explicit false blocks submission",
            () => Check("Development", "false", false)),

        ("Submission: Development invalid setting blocks submission",
            () => Check("Development", "invalid", false)),

        ("Submission: Production invalid setting blocks submission",
            () => Check("Production", "invalid", false)),

        ("Submission: Empty setting blocks submission",
            () => Check("Development", "", false)),

        ("Submission: Numeric setting blocks submission",
            () => Check("Production", "1", false)),

        ("Submission: Boolean parsing is case insensitive",
            () => Check("Production", "TRUE", true)),

        ("Submission: Enabled gate still requires valid identity",
            CheckIdentity),

        ("Submission: Enabled gate preserves service failure",
            CheckServiceFailure),

        ("Submission: Candidate authorization remains required",
            CheckAuthorization)
    ];

    private static void Require(bool condition, string message)
    {
        if (!condition)
            throw new InvalidOperationException(message);
    }

    private static ApplicationsController Create(
        string environment,
        string? setting,
        out SubmissionServiceProxy proxy,
        bool validIdentity = true)
    {
        var values = new Dictionary<string, string?>();

        if (setting is not null)
            values[Key] = setting;

        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(values)
            .Build();

        var service = DispatchProxy.Create<
            IApplicationService,
            SubmissionServiceProxy>();

        proxy = (SubmissionServiceProxy)(object)service;

        var controller = new ApplicationsController(
            service,
            new TestEnvironment
            {
                EnvironmentName = environment
            },
            configuration);

        var claims = new List<Claim>
        {
            new(ClaimTypes.Role, AppRoles.Candidate)
        };

        if (validIdentity)
        {
            claims.Add(new Claim(
                ClaimTypes.NameIdentifier,
                Guid.NewGuid().ToString()));
        }

        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(
                    new ClaimsIdentity(claims, "RegressionTest"))
            }
        };

        return controller;
    }

    private static void Check(
        string environment,
        string? setting,
        bool expectedEnabled)
    {
        var controller = Create(
            environment, setting, out var proxy);

        var request = new SubmitApplicationRequest();

        var result = controller.Submit(
            request,
            CancellationToken.None)
            .GetAwaiter().GetResult();

        Require(
            result is ObjectResult,
            "Expected an ObjectResult.");

        var response = (ObjectResult)result;

        Require(
            response.StatusCode ==
                (expectedEnabled ? 201 : 503),
            "Unexpected submission status.");

        Require(
            proxy.Calls == (expectedEnabled ? 1 : 0),
            "Unexpected application service invocation.");

        if (expectedEnabled)
        {
            Require(
                ReferenceEquals(proxy.Request, request),
                "Submission request was not preserved.");

            Require(
                proxy.ActorUserId != Guid.Empty,
                "Candidate identity was not forwarded.");
        }
        else
        {
            var json = JsonSerializer.Serialize(
                response.Value,
                new JsonSerializerOptions(
                    JsonSerializerDefaults.Web));

            using var document = JsonDocument.Parse(json);

            Require(
                document.RootElement
                    .GetProperty("code")
                    .GetString() == "submission_not_enabled",
                "Disabled submission error contract changed.");
        }
    }

    private static void CheckIdentity()
    {
        var controller = Create(
            "Production",
            "true",
            out var proxy,
            validIdentity: false);

        var result = controller.Submit(
            new SubmitApplicationRequest(),
            CancellationToken.None)
            .GetAwaiter().GetResult();

        Require(
            result is UnauthorizedResult,
            "Missing identity must be rejected.");

        Require(
            proxy.Calls == 0,
            "Invalid identity reached the service.");
    }

    private static void CheckServiceFailure()
    {
        var controller = Create(
            "Production", "true", out var proxy);

        proxy.Response = new ApplicationOperationResponse
        {
            Success = false,
            Code = "duplicate_application",
            Message = "Duplicate application."
        };

        var result = controller.Submit(
            new SubmitApplicationRequest(),
            CancellationToken.None)
            .GetAwaiter().GetResult();

        Require(
            result is ConflictObjectResult,
            "Duplicate application must return HTTP 409.");

        Require(
            proxy.Calls == 1,
            "Application service must be invoked once.");
    }

    private static void CheckAuthorization()
    {
        var method = typeof(ApplicationsController)
            .GetMethod(nameof(ApplicationsController.Submit))!;

        Require(
            method.GetCustomAttributes<AuthorizeAttribute>()
                .Any(a => a.Roles == AppRoles.Candidate),
            "Candidate role authorization is missing.");

        Require(
            !method.IsDefined(
                typeof(AllowAnonymousAttribute), true),
            "Anonymous submission must not be allowed.");
    }

    public class SubmissionServiceProxy : DispatchProxy
    {
        public int Calls { get; private set; }

        public Guid ActorUserId { get; private set; }

        public SubmitApplicationRequest? Request
        {
            get;
            private set;
        }

        public ApplicationOperationResponse Response
        {
            get;
            set;
        } = new()
        {
            Success = true,
            Code = "application_submitted",
            Message = "Application submitted successfully."
        };

        protected override object? Invoke(
            MethodInfo? targetMethod,
            object?[]? args)
        {
            if (targetMethod?.Name !=
                nameof(IApplicationService.SubmitAsync))
            {
                throw new InvalidOperationException(
                    "Unexpected service invocation.");
            }

            Calls++;

            ActorUserId = (Guid)args![0]!;

            Request = (SubmitApplicationRequest)args[1]!;

            return Task.FromResult(Response);
        }
    }

    private sealed class TestEnvironment : IWebHostEnvironment
    {
        public string EnvironmentName { get; set; } = "";

        public string ApplicationName { get; set; } = "";

        public string ContentRootPath { get; set; } = "";

        public IFileProvider ContentRootFileProvider
        {
            get;
            set;
        } = new NullFileProvider();

        public string WebRootPath { get; set; } = "";

        public IFileProvider WebRootFileProvider
        {
            get;
            set;
        } = new NullFileProvider();
    }
}
