using NexaHR.Infrastructure.Identity;

namespace NexaHR.Api;

internal sealed class InitialAccountInputException
    : Exception
{
    internal InitialAccountInputException(string message)
        : base(message)
    {
    }
}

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
            throw new InitialAccountInputException(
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
            throw new InitialAccountInputException(
                "The two accounts require distinct email addresses.");
        }

        while (string.Equals(
            ceoPassword,
            hrPassword,
            StringComparison.Ordinal))
        {
            cancellationToken.ThrowIfCancellationRequested();

            Console.Error.WriteLine(
                "CEO and HR Manager must use different passwords.");

            hrPassword = ReadConfirmedPassword(
                "HR Manager password: ");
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
            throw new InitialAccountInputException(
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
        Console.WriteLine(
            "Use at least 8 characters, uppercase and lowercase letters, a number and a special character.");

        while (true)
        {
            var password = ReadHiddenPassword(prompt);

            if (string.IsNullOrWhiteSpace(password))
            {
                Console.Error.WriteLine(
                    "Password must not be empty or whitespace.");

                continue;
            }

            if (password.Length < 8 ||
                !password.Any(c => c >= 'A' && c <= 'Z') ||
                !password.Any(c => c >= 'a' && c <= 'z') ||
                !password.Any(c => c >= '0' && c <= '9') ||
                !password.Any(c =>
                    !(c >= 'A' && c <= 'Z') &&
                    !(c >= 'a' && c <= 'z') &&
                    !(c >= '0' && c <= '9')))
            {
                Console.Error.WriteLine(
                    "Password does not meet the required security rules. Try again.");

                continue;
            }

            var confirmation = ReadHiddenPassword(
                "Confirm password: ");

            if (!string.Equals(
                password,
                confirmation,
                StringComparison.Ordinal))
            {
                Console.Error.WriteLine(
                    "Password confirmation does not match. Try again.");

                continue;
            }

            return password;
        }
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
                    throw new InitialAccountInputException(
                        "Password exceeds the permitted length.");
                }

                buffer[length++] = key.KeyChar;
            }

            if (length == 0)
            {
                throw new InitialAccountInputException(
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
