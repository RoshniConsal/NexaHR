using System.Net.Mail;
using Microsoft.Extensions.Configuration;

namespace NexaHR.Infrastructure.Services.Auth;

public sealed class SmtpEmailSettings
{
    public string Host { get; private init; } = string.Empty;
    public int Port { get; private init; }
    public string Username { get; private init; } = string.Empty;
    public string Password { get; private init; } = string.Empty;
    public string SenderEmail { get; private init; } = string.Empty;
    public string FrontendBaseUrl { get; private init; } = string.Empty;
    public int TimeoutSeconds { get; private init; }

    public static bool TryCreate(
        IConfiguration configuration,
        out SmtpEmailSettings? settings,
        out string error)
    {
        settings = null;
        error = string.Empty;

        var host = configuration["Email:SmtpHost"] ?? "";
        var username = configuration["Email:Username"] ?? "";
        var password = configuration["Email:Password"] ?? "";
        var sender = configuration["Email:SenderEmail"] ?? "";
        var frontend = configuration["Email:FrontendBaseUrl"] ?? "";

        if (!bool.TryParse(
                configuration["Email:Enabled"], out var enabled)
            || !enabled)
        {
            error = "Email delivery is disabled.";
            return false;
        }

        if (string.IsNullOrWhiteSpace(host)
            || host.Any(char.IsWhiteSpace)
            || host.Any(char.IsControl)
            || Uri.CheckHostName(host) == UriHostNameType.Unknown)
        {
            error = "Invalid Email:SmtpHost.";
            return false;
        }

        if (!int.TryParse(
                configuration["Email:SmtpPort"] ?? "587",
                out var port)
            || port is < 1 or > 65535
            || port == 465)
        {
            error = "Invalid STARTTLS SMTP port.";
            return false;
        }

        if (string.IsNullOrWhiteSpace(username)
            || username.Any(char.IsControl))
        {
            error = "Invalid Email:Username.";
            return false;
        }

        if (string.IsNullOrWhiteSpace(password)
            || password.Any(char.IsControl))
        {
            error = "Invalid Email:Password.";
            return false;
        }

        if (sender.Any(char.IsControl)
            || !MailAddress.TryCreate(sender, out var address)
            || !string.Equals(
                address.Address,
                sender,
                StringComparison.OrdinalIgnoreCase))
        {
            error = "Invalid Email:SenderEmail.";
            return false;
        }

        if (frontend.Any(char.IsWhiteSpace)
            || frontend.Any(char.IsControl)
            || frontend.Contains('\\')
            || !Uri.TryCreate(
                frontend, UriKind.Absolute, out var uri)
            || !string.IsNullOrEmpty(uri.UserInfo)
            || !string.IsNullOrEmpty(uri.Query)
            || !string.IsNullOrEmpty(uri.Fragment)
            || uri.AbsolutePath != "/"
            || !(uri.Scheme == Uri.UriSchemeHttps
                || (uri.Scheme == Uri.UriSchemeHttp
                    && uri.IsLoopback)))
        {
            error = "Invalid Email:FrontendBaseUrl.";
            return false;
        }

        if (!int.TryParse(
                configuration["Email:TimeoutSeconds"] ?? "30",
                out var timeout)
            || timeout is < 5 or > 120)
        {
            error = "Invalid Email:TimeoutSeconds.";
            return false;
        }

        settings = new SmtpEmailSettings
        {
            Host = host,
            Port = port,
            Username = username,
            Password = password,
            SenderEmail = address.Address,
            FrontendBaseUrl =
                uri.GetLeftPart(UriPartial.Authority),
            TimeoutSeconds = timeout
        };

        return true;
    }
}
