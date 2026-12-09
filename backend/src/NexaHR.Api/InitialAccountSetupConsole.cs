using NexaHR.Infrastructure.Identity;

namespace NexaHR.Api;

internal static class InitialAccountSetupConsole
{
    private const int MaximumPasswordLength = 256;

    internal static async Task<bool> RunAsync(
        InitialAccountSetupService service,
        string expectedDatabase,
        Action beforeAccountWrites,
        CancellationToken cancellationToken = default)
    {
        if (Console.IsInputRedirected ||
            Console.IsOutputRedirected ||
            Console.IsErrorRedirected)
        {
            throw new InvalidOperationException(
                "Initial setup requires an interactive terminal.");
        }

        cancellationToken.ThrowIfCancellationRequested();

        Console.WriteLine();
        Console.WriteLine("HR360 - Initial Account Setup");
        Console.WriteLine(
            "Create the first CEO and HR Manager accounts.");
        Console.WriteLine(
            "Use real email addresses and private passwords.");
        Console.WriteLine(
            "Press Ctrl+C to cancel before completion.");

        Console.WriteLine();
        Console.WriteLine("CEO ACCOUNT");

        var ceoName = ReadRequired(
            "CEO full name: ", 200);

        var ceoEmail = ReadRequired(
            "CEO email: ", 256);

        var ceoPassword = ReadConfirmedPassword(
            "CEO password: ");

        cancellationToken.ThrowIfCancellationRequested();

        Console.WriteLine();
        Console.WriteLine("HR MANAGER ACCOUNT");

        var hrName = ReadRequired(
            "HR Manager full name: ", 200);

        var hrEmail = ReadRequired(
            "HR Manager email: ", 256);

        var hrPassword = ReadConfirmedPassword(
            "HR Manager password: ");

        if (string.Equals(
            ceoEmail,
            hrEmail,
            StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException(
                "The two accounts require distinct email addresses.");
        }

        if (string.Equals(
            ceoPassword,
            hrPassword,
            StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                "The two accounts require different passwords.");
        }

        Console.WriteLine();
        Console.WriteLine(
            "Privacy governance grants additional sensitive permissions.");

        var privacyAccess = ReadConfirmation(
            "Grant privacy governance access to HR Manager? [y/N]: ");

        Console.WriteLine();
        Console.WriteLine(
            $"CEO email: {ceoEmail}");

        Console.WriteLine(
            "CEO role: CEO");

        Console.WriteLine(
            $"HR Manager email: {hrEmail}");

        Console.WriteLine(
            "HR Manager role: HRManager");

        Console.WriteLine(
            "HR privileged account management: Enabled");

        Console.WriteLine(
            $"HR privacy governance: {(privacyAccess ? "Enabled" : "Disabled")}");

        Console.WriteLine(
            "Email confirmation is required before login.");

        if (!ReadConfirmation(
            "Create both initial accounts? [y/N]: "))
        {
            Console.WriteLine(
                "Initial account setup cancelled.");

            return false;
        }

        cancellationToken.ThrowIfCancellationRequested();

        // All interactive input has completed.
        // Switch to cooperative cancellation before
        // entering the account creation transaction.
        beforeAccountWrites();

        cancellationToken.ThrowIfCancellationRequested();

        await service.InitializeAsync(
            ceoName,
            ceoEmail,
            ceoPassword,
            hrName,
            hrEmail,
            hrPassword,
            privacyAccess,
            expectedDatabase,
            cancellationToken);

        Console.WriteLine();
        Console.WriteLine(
            "Initial account creation completed.");

        Console.WriteLine(
            "Both accounts require email verification before login.");

        Console.WriteLine(
            "Account creation does not confirm email delivery.");

        return true;
    }

    private static string ReadRequired(
        string prompt,
        int maximumLength)
    {
        Console.Write(prompt);

        var value = Console.ReadLine()?.Trim();

        if (string.IsNullOrWhiteSpace(value) ||
            value.Length > maximumLength ||
            value.Any(char.IsControl))
        {
            throw new InvalidOperationException(
                "Invalid or missing account information.");
        }

        return value;
    }

    private static bool ReadConfirmation(string prompt)
    {
        Console.Write(prompt);

        var value = Console.ReadLine()?.Trim();

        if (value is null)
        {
            throw new OperationCanceledException(
                "Terminal input ended.");
        }

        return string.Equals(
            value,
            "y",
            StringComparison.OrdinalIgnoreCase);
    }

    private static string ReadConfirmedPassword(
        string prompt)
    {
        var password = ReadHiddenPassword(prompt);

        var confirmation = ReadHiddenPassword(
            "Confirm password: ");

        if (!string.Equals(
            password,
            confirmation,
            StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                "Password confirmation does not match.");
        }

        return password;
    }

    private static string ReadHiddenPassword(
        string prompt)
    {
        Console.Write(prompt);

        var buffer = new char[MaximumPasswordLength];
        var length = 0;

        try
        {
            while (true)
            {
                var key = Console.ReadKey(intercept: true);

                if (key.Key == ConsoleKey.Enter)
                {
                    break;
                }

                if (key.Key == ConsoleKey.Escape)
                {
                    throw new OperationCanceledException(
                        "Password input cancelled.");
                }

                if (key.Key == ConsoleKey.Backspace)
                {
                    if (length > 0)
                    {
                        buffer[--length] = '\0';
                    }

                    continue;
                }

                if (char.IsControl(key.KeyChar))
                {
                    continue;
                }

                if (length == buffer.Length)
                {
                    throw new InvalidOperationException(
                        "Password exceeds the permitted length.");
                }

                buffer[length++] = key.KeyChar;
            }

            if (length == 0)
            {
                throw new InvalidOperationException(
                    "Password must not be empty.");
            }

            return new string(buffer, 0, length);
        }
        finally
        {
            Array.Clear(buffer, 0, buffer.Length);
            Console.WriteLine();
        }
    }
}
