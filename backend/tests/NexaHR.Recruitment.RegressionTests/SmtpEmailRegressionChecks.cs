using Microsoft.Extensions.Configuration;
using NexaHR.Infrastructure.Services.Auth;

internal static class SmtpEmailRegressionChecks
{
    private static int _passed;

    private static Dictionary<string, string?> Valid()
    {
        return new Dictionary<string, string?>
        {
            ["Email:Enabled"] = "true",
            ["Email:SmtpHost"] = "smtp.example.test",
            ["Email:SmtpPort"] = "587",
            ["Email:Username"] = "sender@example.test",
            ["Email:Password"] = "SyntheticTestSecret!123",
            ["Email:SenderEmail"] = "sender@example.test",
            ["Email:FrontendBaseUrl"] =
                "http://localhost:4200"
        };
    }

    private static IConfiguration Build(
        Dictionary<string, string?> values)
    {
        return new ConfigurationBuilder()
            .AddInMemoryCollection(values)
            .Build();
    }

    private static void Require(
        bool condition,
        string description)
    {
        if (!condition)
            throw new InvalidOperationException(description);
    }

    private static void Check(
        string description,
        Action action)
    {
        action();
        _passed++;
        Console.WriteLine($"PASS | SMTP | {description}");
    }

    private static void Reject(
        string key,
        string? value,
        string description)
    {
        Check(description, () =>
        {
            var values = Valid();
            values[key] = value;

            var accepted = SmtpEmailSettings.TryCreate(
                Build(values),
                out var settings,
                out var error);

            Require(!accepted, description);
            Require(settings is null, description);
            Require(
                !string.IsNullOrWhiteSpace(error),
                description);

            Require(
                !error.Contains(
                    "SyntheticTestSecret!123",
                    StringComparison.Ordinal),
                "Credential disclosure detected.");
        });
    }

    private static void Accept(
        string key,
        string? value,
        string description)
    {
        Check(description, () =>
        {
            var values = Valid();
            values[key] = value;

            Require(
                SmtpEmailSettings.TryCreate(
                    Build(values),
                    out var settings,
                    out var error)
                && settings is not null
                && string.IsNullOrEmpty(error),
                description);
        });
    }

    internal static void Run()
    {
        _passed = 0;

        Check("Valid existing configuration keys", () =>
        {
            Require(
                SmtpEmailSettings.TryCreate(
                    Build(Valid()),
                    out var settings,
                    out _),
                "Valid settings rejected.");

            Require(
                settings is not null
                && settings.Host == "smtp.example.test"
                && settings.Port == 587
                && settings.Username == "sender@example.test"
                && settings.Password == "SyntheticTestSecret!123"
                && settings.SenderEmail == "sender@example.test"
                && settings.FrontendBaseUrl ==
                    "http://localhost:4200"
                && settings.TimeoutSeconds == 30,
                "Validated settings mismatch.");
        });

        Check("Default SMTP port is 587", () =>
        {
            var values = Valid();
            values.Remove("Email:SmtpPort");

            Require(
                SmtpEmailSettings.TryCreate(
                    Build(values),
                    out var settings,
                    out _)
                && settings?.Port == 587,
                "Default port mismatch.");
        });

        Reject("Email:Enabled", "false", "Disabled email");
        Reject("Email:Enabled", "invalid", "Invalid enable flag");
        Reject("Email:Enabled", null, "Missing enable flag");

        Reject("Email:SmtpHost", "", "Missing SMTP host");
        Reject("Email:SmtpHost", "smtp host", "Host whitespace");
        Reject("Email:SmtpHost", "https://smtp.example.test",
            "Host must not contain URL scheme");

        Reject("Email:SmtpPort", "0", "Port zero");
        Reject("Email:SmtpPort", "65536", "Port overflow");
        Reject("Email:SmtpPort", "465", "Implicit TLS unsupported");
        Reject("Email:SmtpPort", "abc", "Invalid port format");

        Reject("Email:Username", "", "Missing username");
        Reject("Email:Username", "user\nname", "Username control character");
        Reject("Email:Password", "", "Missing password");
        Reject("Email:Password", "secret\r\nvalue",
            "Password control character");

        Reject("Email:SenderEmail", "invalid", "Invalid sender");
        Reject("Email:SenderEmail", "Name <sender@example.test>",
            "Sender display name rejected");

        Reject("Email:FrontendBaseUrl", "http://example.test",
            "Remote insecure HTTP");
        Reject("Email:FrontendBaseUrl", "ftp://example.test",
            "Unsupported URL scheme");
        Reject("Email:FrontendBaseUrl", "/verify-email",
            "Relative frontend URL");
        Reject("Email:FrontendBaseUrl", "https://user@example.test",
            "URL user information");
        Reject("Email:FrontendBaseUrl", "https://example.test?x=1",
            "URL query rejected");
        Reject("Email:FrontendBaseUrl", "https://example.test#fragment",
            "URL fragment rejected");
        Reject("Email:FrontendBaseUrl", "https://example.test/app",
            "Non-root frontend path rejected");
        Reject("Email:FrontendBaseUrl", "https://example.test\\path",
            "URL backslash rejected");

        Reject("Email:TimeoutSeconds", "4", "Timeout below minimum");
        Reject("Email:TimeoutSeconds", "121", "Timeout above maximum");
        Reject("Email:TimeoutSeconds", "abc", "Invalid timeout");

        Accept("Email:TimeoutSeconds", "5", "Minimum timeout");
        Accept("Email:TimeoutSeconds", "120", "Maximum timeout");

        Accept("Email:FrontendBaseUrl", "https://hr.example.test",
            "HTTPS frontend");
        Accept("Email:FrontendBaseUrl", "http://127.0.0.1:4200",
            "IPv4 loopback frontend");
        Accept("Email:FrontendBaseUrl", "http://[::1]:4200",
            "IPv6 loopback frontend");

        Check("Frontend origin normalized", () =>
        {
            var values = Valid();
            values["Email:FrontendBaseUrl"] =
                "https://hr.example.test:8443/";

            Require(
                SmtpEmailSettings.TryCreate(
                    Build(values),
                    out var settings,
                    out _)
                && settings?.FrontendBaseUrl ==
                    "https://hr.example.test:8443",
                "Frontend origin normalization failed.");
        });

        Require(_passed == 35, "Unexpected SMTP test count.");

        Console.WriteLine(
            $"{_passed}/35 SMTP regression checks passed.");
    }
}
