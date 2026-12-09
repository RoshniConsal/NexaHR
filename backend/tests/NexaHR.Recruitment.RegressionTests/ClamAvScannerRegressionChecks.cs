using System.Diagnostics;
using System.Globalization;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using NexaHR.Application.Interfaces.CvDocuments;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Services.CvDocuments;

internal static class ClamAvScannerRegressionChecks
{
    private const string FixtureMode = "--scanner-fixture";
    private const string SensitiveMarker = "synthetic-private-output";
    private static readonly TimeSpan NormalTimeout = TimeSpan.FromSeconds(20);
    private static readonly TimeSpan TestWait = TimeSpan.FromSeconds(9);
    private static readonly TimeSpan FixtureWatchdog = TimeSpan.FromSeconds(35);

    public static async Task<int> RunAsync()
    {
        var tests = new (string Name, Func<Fixture, Task> Run)[]
        {
            ("Linux and Windows default executable paths", Defaults),
            ("Explicit path validation", ExplicitPaths),
            ("Timeout bounds and malformed configuration binding", InvalidConfiguration),
            ("Missing executable fails closed", MissingExecutable),
            ("Script wrappers are rejected", ScriptWrapper),
            ("Native-header file that cannot launch fails closed", LaunchFailure),
            ("Missing input is rejected before launch", MissingInput),
            ("Process receives fixed flags and a single literal Unicode path", ArgumentBoundaries),
            ("Verified clean response", f => Match(f, "clean", CvScanStatuses.Clean, "scan_clean")),
            ("Infected response remains blocked", f => Match(f, "infected", CvScanStatuses.Infected, "malware_detected")),
            ("Engine or database error remains blocked", f => Failure(f, "engine", "engine_or_database_error")),
            ("Unexpected exit remains blocked", f => Failure(f, "unexpected-exit", "unexpected_exit_code")),
            ("Malformed clean response remains blocked", f => Failure(f, "malformed", "unexpected_output")),
            ("Nonblank stderr prevents clean result", f => Failure(f, "stderr", "unexpected_output")),
            ("Malformed UTF-8 prevents clean result", f => Failure(f, "invalid-utf8", "unexpected_output")),
            ("Truncated UTF-8 at EOF prevents a clean result", f => Failure(f, "truncated-utf8", "unexpected_output")),
            ("Multibyte UTF-8 survives reads split at every byte", SplitUtf8),
            ("Exact stdout limit is accepted", f => Match(f, "stdout-limit", CvScanStatuses.Clean, "scan_clean")),
            ("Exact stderr limit is accepted", f => Match(f, "stderr-limit", CvScanStatuses.Clean, "scan_clean")),
            ("Stdout overflow stops the root promptly", f => PromptOverflow(f, "stdout-overflow")),
            ("Stderr overflow stops the root promptly", f => PromptOverflow(f, "stderr-overflow")),
            ("Concurrent stdout and stderr overflow stops the root promptly", f => PromptOverflow(f, "both-overflow")),
            ("Repeated success and failure close both pipes", RepeatedPipeRelease),
            ("Partial reader initialization closes the acquired pipe", PartialPipeInitialization),
            ("Timeout kills and observes the root process", TimeoutAndCleanup),
            ("Caller cancellation propagates and stops the root process", CallerCancellation),
            ("Timeout completes before a cancellation-resistant read is released", f => HeldRead(f, cancel: false)),
            ("Caller cancellation completes before a cancellation-resistant read is released", f => HeldRead(f, cancel: true)),
            ("Cleanup remains bounded when a descendant retains the pipes", DescendantCleanup),
            ("Diagnostics omit paths, raw output and exceptions", SafeDiagnostics),
        };

        var passed = 0;
        var failed = 0;
        var skipped = 0;
        foreach (var (name, run) in tests)
        {
            if (!OperatingSystem.IsLinux() && !OperatingSystem.IsWindows())
            {
                skipped++;
                Console.WriteLine($"SKIP scanner: {name} (requires Linux or Windows)");
                continue;
            }

            try
            {
                using (var fixture = new Fixture())
                    await run(fixture);

                passed++;
                Console.WriteLine($"PASS scanner: {name}");
            }
            catch (Exception error)
            {
                failed++;
                Console.Error.WriteLine($"FAIL scanner: {name}: {error}");
            }
        }

        Console.WriteLine($"Scanner regressions: {passed} passed, {failed} failed, {skipped} skipped.");
        Console.WriteLine("Real ClamAV integration is not part of these simulated process tests.");
        return failed;
    }

    private static Task Defaults(Fixture fixture)
    {
        Require(ClamAvScannerOptions.ResolvePath(null, PlatformID.Unix, "") == "/usr/bin/clamscan",
            "The Ubuntu default differs.");
        Require(ClamAvScannerOptions.ResolvePath(null, PlatformID.Win32NT, @"C:\Program Files") ==
            @"C:\Program Files\ClamAV\clamscan.exe", "The Windows default differs.");
        Require(ClamAvScannerOptions.ResolvePath(null, PlatformID.Win32NT, "") is null,
            "Missing Program Files yielded a default.");
        Require(ClamAvScannerOptions.ResolvePath(null, PlatformID.MacOSX, "") is null,
            "Unsupported platform yielded a default.");
        Require(new ClamAvScannerOptions().TimeoutSeconds == 90, "Default timeout differs.");
        return Task.CompletedTask;
    }

    private static async Task ExplicitPaths(Fixture fixture)
    {
        var windowsPath = @"D:\Scanner tools\検証\clamscan.exe";
        Require(ClamAvScannerOptions.ResolvePath(windowsPath, PlatformID.Win32NT, "") == windowsPath,
            "The Windows override lost spaces or Unicode.");
        foreach (var path in new[] { @"\\server\share\clamscan.exe", @"\\?\C:\tools\clamscan.exe",
            @"\\.\C:\tools\clamscan.exe", @"C:tools\clamscan.exe", @"C:\tools\clamscan.cmd",
            @"C:\tools\scanner.exe:other.exe", @"C:\NUL.exe", @"C:\tools\COM¹.exe",
            @"C:\tools\scan?.exe", "C:\\tools\\clamscan.exe --stdout" })
        {
            Require(ClamAvScannerOptions.ResolvePath(path, PlatformID.Win32NT, "") is null,
                "Unsafe Windows executable path accepted.");
        }

        if (OperatingSystem.IsLinux())
        {
            var localPath = Path.Combine(fixture.Directory, "検証 scanner");
            Require(ClamAvScannerOptions.ResolvePath(localPath, PlatformID.Unix, "") == localPath,
                "The Linux override lost spaces or Unicode.");
            foreach (var path in new[] { "/dev/fd/1", "/tmp/../proc/self/exe", "//server/share/clamscan" })
                Require(ClamAvScannerOptions.ResolvePath(path, PlatformID.Unix, "") is null,
                    "Unsafe Linux executable path accepted.");
        }

        foreach (var path in new[] { "", "clamscan", "clamscan --stdout", "\"clamscan\"", "scan\nnow" })
        {
            fixture.Options.ExecutablePath = path;
            Expect(await fixture.Scanner.ScanAsync(fixture.Input), CvScanStatuses.Failed, "scanner_unavailable");
            Require(fixture.Log.Contains("invalid_configuration"), "Invalid override fell back to the default.");
            fixture.Log.Clear();
        }
    }

    private static async Task InvalidConfiguration(Fixture fixture)
    {
        foreach (var seconds in new[] { 5, 90, 180 })
        {
            fixture.Options.TimeoutSeconds = seconds;
            Require(fixture.Options.HasValidTimeout, "A supported timeout was rejected.");
        }

        foreach (var seconds in new[] { 4, 181 })
        {
            fixture.Options.TimeoutSeconds = seconds;
            Expect(await fixture.Scanner.ScanAsync(fixture.Input), CvScanStatuses.Failed, "scanner_unavailable");
            Require(fixture.Log.Contains("invalid_configuration"), "Timeout validation was not reported.");
            fixture.Log.Clear();
        }

        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            [$"{ClamAvScannerOptions.SectionName}:TimeoutSeconds"] = "invalid"
        }).Build();
        var services = new ServiceCollection();
        services.AddOptions<ClamAvScannerOptions>().Bind(configuration.GetSection(ClamAvScannerOptions.SectionName));
        using var provider = services.BuildServiceProvider();
        var scanner = new ClamAvMalwareScanner(provider.GetRequiredService<IOptions<ClamAvScannerOptions>>(), fixture.Log);
        Expect(await scanner.ScanAsync(fixture.Input), CvScanStatuses.Failed, "scanner_unavailable");
        Require(fixture.Log.Contains("invalid_configuration"), "Malformed binding did not fail closed.");
    }

    private static async Task MissingExecutable(Fixture fixture)
    {
        fixture.Options.ExecutablePath = Path.Combine(fixture.Directory, "missing scanner.exe");
        Expect(await fixture.Scanner.ScanAsync(fixture.Input), CvScanStatuses.Failed, "scanner_unavailable");
        Require(fixture.Log.Contains("executable_missing"), "Missing executable diagnostic was absent.");
    }

    private static async Task ScriptWrapper(Fixture fixture)
    {
        var path = Path.Combine(fixture.Directory, "script wrapper.exe");
        File.WriteAllText(path, "#!/bin/sh\nexit 0\n");
        if (OperatingSystem.IsLinux())
            File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserExecute);

        fixture.Options.ExecutablePath = path;
        Expect(await fixture.Scanner.ScanAsync(fixture.Input), CvScanStatuses.Failed, "scanner_unavailable");
        Require(fixture.Log.Contains("invalid_configuration"), "A script wrapper reached process launch.");
    }

    private static async Task LaunchFailure(Fixture fixture)
    {
        var path = Path.Combine(fixture.Directory, "invalid native 検証.exe");
        File.WriteAllBytes(path, OperatingSystem.IsWindows() ? "MZ00"u8.ToArray() : "\u007fELF"u8.ToArray());
        if (OperatingSystem.IsLinux())
            File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserExecute);

        fixture.Options.ExecutablePath = path;
        Expect(await fixture.Scanner.ScanAsync(fixture.Input), CvScanStatuses.Failed, "scanner_unavailable");
        Require(fixture.Log.Contains("process_launch_failed"), "Launch failure diagnostic was absent.");
    }

    private static async Task MissingInput(Fixture fixture)
    {
        Expect(await fixture.Scanner.ScanAsync(Path.Combine(fixture.Directory, "missing input")),
            CvScanStatuses.Failed, "file_not_found");
        Require(fixture.Log.Entries.Count == 0, "An invalid input reached scanner configuration or startup.");
    }

    private static async Task ArgumentBoundaries(Fixture fixture)
    {
        var info = FixtureStartInfo("arguments", fixture.Input);
        Require(!info.UseShellExecute, "The runner enables shell execution.");
        if (OperatingSystem.IsLinux())
        {
            var executable = Path.Combine(fixture.Directory, Path.GetFileName(info.FileName));
            File.CreateSymbolicLink(executable, info.FileName);
            info.FileName = executable;
        }

        Expect(await fixture.Scanner.RunProcessAsync(info, fixture.Input, NormalTimeout, default),
            CvScanStatuses.Clean, "scan_clean");
    }

    private static async Task Match(Fixture fixture, string mode, string status, string code)
    {
        Expect(await ScanFixture(fixture, mode), status, code);
    }

    private static async Task Failure(Fixture fixture, string mode, string category)
    {
        Expect(await ScanFixture(fixture, mode), CvScanStatuses.Failed, "scanner_error");
        Require(fixture.Log.Contains(category), $"Expected diagnostic category {category}.");
    }

    private static async Task SplitUtf8(Fixture fixture)
    {
        var text = $"{fixture.Input}: OK";
        using var stream = new SingleByteStream(Encoding.UTF8.GetBytes(text));
        var decoded = await ClamAvMalwareScanner.CaptureAsync(stream, default);
        Require(decoded == text, "A UTF-8 code point split across reads was corrupted.");
    }

    private static async Task PromptOverflow(Fixture fixture, string mode)
    {
        using var abort = new CancellationTokenSource();
        var run = fixture.Scanner.RunProcessAsync(FixtureStartInfo(mode, fixture.Input),
            fixture.Input, NormalTimeout, abort.Token);
        Process? root = null;
        try
        {
            root = await OpenFixtureProcess(fixture.Input + ".root");
            Require(!run.IsCompleted && !root.HasExited, "Overflow fixture did not wait for the start signal.");
            File.WriteAllText(fixture.Input + ".go", "");
            var elapsed = Stopwatch.StartNew();
            Expect(await run.WaitAsync(TestWait), CvScanStatuses.Failed, "scanner_error");
            Require(elapsed.Elapsed < TestWait && fixture.Log.Contains("output_overflow"),
                "The runner did not report overflow before its normal scan deadline.");
            Require(root.HasExited, "Overflow left the root process running.");
            Require(!File.Exists(fixture.Input + ".watchdog"), "The root exited through its emergency watchdog.");
        }
        finally
        {
            await FinishFixtureAsync(abort, run, root);
        }
    }

    private static async Task RepeatedPipeRelease(Fixture fixture)
    {
        for (var iteration = 0; iteration < 8; iteration++)
        {
            foreach (var mode in new[] { "clean", "malformed" })
            {
                var handles = new List<ObservedPipe>(2);
                var result = await fixture.Scanner.RunProcessAsync(FixtureStartInfo(mode, fixture.Input),
                    fixture.Input, NormalTimeout, default, TrackPipes(handles));
                if (mode == "clean")
                    Expect(result, CvScanStatuses.Clean, "scan_clean");
                else
                    Expect(result, CvScanStatuses.Failed, "scanner_error");

                AssertPipesClosed(handles, expected: 2);
            }
        }
    }

    private static async Task PartialPipeInitialization(Fixture fixture)
    {
        var handles = new List<ObservedPipe>(1);
        var start = FixtureStartInfo("clean", fixture.Input);
        start.RedirectStandardError = false;
        var result = await fixture.Scanner.RunProcessAsync(start, fixture.Input, NormalTimeout,
            default, TrackPipes(handles));
        Expect(result, CvScanStatuses.Failed, "scanner_unavailable");
        Require(fixture.Log.Contains("process_io_failed"), "Missing second reader was not reported.");
        AssertPipesClosed(handles, expected: 1);
    }

    private static async Task HeldRead(Fixture fixture, bool cancel)
    {
        var held = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        var handles = new List<ObservedPipe>(2);
        var capture = TrackPipes(handles, held.Task);
        using var caller = new CancellationTokenSource();
        var timeout = cancel ? NormalTimeout : TimeSpan.FromSeconds(6);
        var run = fixture.Scanner.RunProcessAsync(FixtureStartInfo("gated-clean", fixture.Input),
            fixture.Input, timeout, caller.Token, capture);
        Process? root = null;
        try
        {
            root = await OpenFixtureProcess(fixture.Input + ".root");
            File.WriteAllText(fixture.Input + ".go", "");
            await root.WaitForExitAsync().WaitAsync(TestWait);
            Require(File.Exists(fixture.Input + ".finished") && !run.IsCompleted,
                "The scan was not held open after the root completed normally.");

            if (cancel)
            {
                await caller.CancelAsync().WaitAsync(TestWait);
                try
                {
                    await run.WaitAsync(TestWait);
                    throw new InvalidOperationException("Caller cancellation was converted into a result.");
                }
                catch (OperationCanceledException error)
                {
                    Require(error.CancellationToken == caller.Token, "The caller cancellation token was lost.");
                }

                Require(!fixture.Log.Contains("scan_timeout"), "Caller cancellation was reported as a timeout.");
            }
            else
            {
                Expect(await run.WaitAsync(TestWait), CvScanStatuses.Failed, "scan_timeout");
            }

            Require(!held.Task.IsCompleted, "The held capture completed before the scanner returned.");
            AssertPipesClosed(handles, expected: 2);
        }
        finally
        {
            // A fault after the cleanup deadline must be safe to collect and observe.
            held.TrySetException(new IOException("Synthetic late capture fault."));
            await FinishFixtureAsync(caller, run, root);
        }
    }

    private static Func<Stream, CancellationToken, Task<string>> TrackPipes(
        List<ObservedPipe> handles, Task<string>? heldOutput = null)
    {
        return (stream, token) =>
        {
            SafeHandle handle = stream switch
            {
                PipeStream pipe => pipe.SafePipeHandle,
                FileStream file => file.SafeFileHandle,
                _ => throw new InvalidOperationException("Unknown redirected pipe type.")
            };
            string? descriptor = null;
            string? target = null;
            if (OperatingSystem.IsLinux())
            {
                descriptor = $"/proc/self/fd/{handle.DangerousGetHandle()}";
                target = new FileInfo(descriptor).LinkTarget;
                Require(target?.StartsWith("pipe:[", StringComparison.Ordinal) == true,
                    "The Linux pipe descriptor could not be identified.");
            }

            // Hold a strong reference so the assertion cannot pass through GC.
            handles.Add(new ObservedPipe(handle, descriptor, target));
            return handles.Count == 1 && heldOutput is not null
                ? heldOutput
                : ClamAvMalwareScanner.CaptureAsync(stream, token);
        };
    }

    private static void AssertPipesClosed(List<ObservedPipe> handles, int expected)
    {
        Require(handles.Count == expected, "An unexpected number of redirected readers were acquired.");
        foreach (var (handle, descriptor, target) in handles)
        {
            Require(handle.IsClosed, "A redirected reader retained its native handle.");
            if (descriptor is not null)
            {
                Require(new FileInfo(descriptor).LinkTarget != target,
                    "The original pipe is still open in the Linux descriptor table.");
            }
        }
    }

    private static async Task FinishFixtureAsync(CancellationTokenSource abort, Task run, Process? process)
    {
        var cancellation = run.IsCompleted ? Task.CompletedTask : abort.CancelAsync();
        try
        {
            if (process is not null)
                StopFixture(process);
        }
        finally
        {
            process?.Dispose();
            var completion = Task.WhenAll(cancellation, run);
            try
            {
                await completion.WaitAsync(TestWait);
            }
            catch (OperationCanceledException) when (run.IsCanceled && cancellation.IsCompletedSuccessfully)
            {
                // The test already asserts its own cancellation outcome.
            }
        }
    }

    private sealed record ObservedPipe(SafeHandle Handle, string? Descriptor, string? Target);

    private sealed class SingleByteStream(byte[] bytes) : MemoryStream(bytes)
    {
        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default) =>
            base.ReadAsync(buffer[..Math.Min(buffer.Length, 1)], cancellationToken);
    }

    private static async Task TimeoutAndCleanup(Fixture fixture)
    {
        using var abort = new CancellationTokenSource();
        var elapsed = Stopwatch.StartNew();
        var run = fixture.Scanner.RunProcessAsync(FixtureStartInfo("wait", fixture.Input),
            fixture.Input, TimeSpan.FromSeconds(5), abort.Token);
        Process? root = null;
        try
        {
            root = await OpenFixtureProcess(fixture.Input + ".root");
            Expect(await run.WaitAsync(TestWait), CvScanStatuses.Failed, "scan_timeout");
            Require(elapsed.Elapsed < TestWait, "Timeout and cleanup exceeded the test bound.");
            Require(root.HasExited, "The timed-out root process is still running.");
            Require(fixture.Log.Contains("descendant_cleanup_unconfirmed"),
                "The diagnostic did not distinguish root exit from descendant cleanup.");
        }
        finally
        {
            await FinishFixtureAsync(abort, run, root);
        }
    }

    private static async Task CallerCancellation(Fixture fixture)
    {
        using var cancellation = new CancellationTokenSource();
        var run = fixture.Scanner.RunProcessAsync(FixtureStartInfo("wait", fixture.Input),
            fixture.Input, NormalTimeout, cancellation.Token);
        Process? root = null;
        try
        {
            root = await OpenFixtureProcess(fixture.Input + ".root");
            await cancellation.CancelAsync().WaitAsync(TestWait);
            try
            {
                await run.WaitAsync(TestWait);
                throw new InvalidOperationException("Cancellation was converted into an ordinary scan result.");
            }
            catch (OperationCanceledException error)
            {
                Require(error.CancellationToken == cancellation.Token, "The caller token was lost.");
            }

            Require(root.HasExited, "The canceled root process is still running.");
            Require(!fixture.Log.Contains("scan_timeout"), "Caller cancellation was logged as a timeout.");
        }
        finally
        {
            await FinishFixtureAsync(cancellation, run, root);
        }

        try
        {
            await fixture.Scanner.ScanAsync(fixture.Input, cancellation.Token);
            throw new InvalidOperationException("Pre-canceled scan did not propagate cancellation.");
        }
        catch (OperationCanceledException error)
        {
            Require(error.CancellationToken == cancellation.Token, "Pre-cancellation token was lost.");
        }
    }

    private static async Task DescendantCleanup(Fixture fixture)
    {
        using var abort = new CancellationTokenSource();
        var elapsed = Stopwatch.StartNew();
        var handles = new List<ObservedPipe>(2);
        var run = fixture.Scanner.RunProcessAsync(FixtureStartInfo("leave-descendant", fixture.Input),
            fixture.Input, TimeSpan.FromSeconds(5), abort.Token, TrackPipes(handles));
        Process? descendant = null;
        try
        {
            descendant = await OpenFixtureProcess(fixture.Input + ".child");
            Expect(await run.WaitAsync(TestWait), CvScanStatuses.Failed, "scan_timeout");
            Require(elapsed.Elapsed < TestWait, "Inherited pipes stalled cleanup.");
            Require(!descendant.HasExited, "The fixture released the descendant pipes before the scanner returned.");
            AssertPipesClosed(handles, expected: 2);
            Require(fixture.Log.Contains("descendant_cleanup_unconfirmed"), "Descendant cleanup was overstated.");
        }
        finally
        {
            await FinishFixtureAsync(abort, run, descendant);
        }
    }

    private static async Task SafeDiagnostics(Fixture fixture)
    {
        await Failure(fixture, "engine", "engine_or_database_error");
        await Failure(fixture, "stderr", "unexpected_output");
        await LaunchFailure(fixture);
        Require(fixture.Log.Entries.Count >= 3, "Diagnostics were missing.");
        foreach (var entry in fixture.Log.Entries)
        {
            Require(!entry.Contains(fixture.Directory, StringComparison.Ordinal) &&
                !entry.Contains(SensitiveMarker, StringComparison.Ordinal),
                "A diagnostic exposed a fixture path or raw scanner output.");
        }

        Require(!fixture.Log.LoggedException, "A diagnostic exposed an exception object.");
    }

    private static Task<CvMalwareScanResult> ScanFixture(Fixture fixture, string mode) =>
        fixture.Scanner.RunProcessAsync(FixtureStartInfo(mode, fixture.Input), fixture.Input, NormalTimeout, default);

    private static ProcessStartInfo FixtureStartInfo(string mode, string input)
    {
        var host = Environment.ProcessPath ?? throw new InvalidOperationException("The regression host is unavailable.");
        var info = ClamAvMalwareScanner.CreateStartInfo(host, input);
        var scanArguments = info.ArgumentList.ToArray();
        info.ArgumentList.Clear();
        if (string.Equals(Path.GetFileNameWithoutExtension(host), "dotnet", StringComparison.OrdinalIgnoreCase))
            info.ArgumentList.Add(typeof(ClamAvScannerRegressionChecks).Assembly.Location);

        // A killed .NET fixture cannot remove the diagnostic sockets itself.
        info.Environment["DOTNET_EnableDiagnostics"] = "0";
        info.ArgumentList.Add(FixtureMode);
        info.ArgumentList.Add(mode);
        foreach (var argument in scanArguments)
            info.ArgumentList.Add(argument);

        return info;
    }

    internal static int RunFixture(string[] args)
    {
        if (args.Length < 2)
            return 2;

        var input = args[^1];
        Console.OutputEncoding = new UTF8Encoding(false);
        switch (args[0])
        {
            case "arguments":
                var expected = new[]
                {
                    "arguments", "--no-summary", "--stdout", "--alert-encrypted=yes", "--alert-exceeds-max=yes",
                    "--max-filesize=5M", "--max-scansize=100M", "--max-recursion=16", "--max-files=2000",
                    "--bytecode-unsigned=no", "--", input
                };
                if (!args.SequenceEqual(expected) || !File.Exists(input))
                    return 2;

                goto case "clean";
            case "clean":
                Console.WriteLine($"{input}: OK");
                return 0;
            case "infected":
                Console.WriteLine($"{input}: Synthetic.Test FOUND");
                return 1;
            case "engine":
                Console.Error.WriteLine($"{input}: {SensitiveMarker}");
                return 2;
            case "unexpected-exit":
                Console.WriteLine($"{input}: OK");
                return 23;
            case "malformed":
                Console.WriteLine($"{input}: OK\nextra");
                return 0;
            case "stderr":
                Console.WriteLine($"{input}: OK");
                Console.Error.WriteLine($"{input}: {SensitiveMarker}");
                return 0;
            case "invalid-utf8":
                Console.OpenStandardOutput().WriteByte(0xff);
                return 0;
            case "truncated-utf8":
                Console.OpenStandardOutput().Write([0xE2, 0x82]);
                return 0;
            case "stdout-limit":
                var response = $"{input}: OK";
                Console.Out.Write(new string(' ', ClamAvMalwareScanner.OutputByteLimit - Encoding.UTF8.GetByteCount(response)));
                Console.Out.Write(response);
                return 0;
            case "stderr-limit":
                Console.Error.Write(new string(' ', ClamAvMalwareScanner.OutputByteLimit));
                Console.Error.Flush();
                goto case "clean";
            case "stdout-overflow":
            case "stderr-overflow":
            case "both-overflow":
                return RunGatedFixture(args[0], input);
            case "gated-clean":
                if (RunGatedFixture(args[0], input) != 0)
                    return WatchdogExitCode;
                Console.Out.WriteLine($"{input}: OK");
                Console.Out.Flush();
                File.WriteAllText(input + ".finished", "");
                return 0;
            case "wait":
                WriteProcessId(input + ".root", Environment.ProcessId);
                Thread.Sleep(FixtureWatchdog);
                return WatchdogExitCode;
            case "leave-descendant":
                var childInfo = FixtureStartInfo("sleep", input);
                childInfo.RedirectStandardOutput = false;
                childInfo.RedirectStandardError = false;
                using (var child = Process.Start(childInfo) ?? throw new InvalidOperationException("Fixture child did not start."))
                    WriteProcessId(input + ".child", child.Id);

                return 0;
            case "sleep":
                Thread.Sleep(FixtureWatchdog);
                return WatchdogExitCode;
            default:
                return 2;
        }
    }

    private const int WatchdogExitCode = 3;

    private static int RunGatedFixture(string mode, string input)
    {
        using var watchdog = new CancellationTokenSource(FixtureWatchdog);
        WriteProcessId(input + ".root", Environment.ProcessId);
        try
        {
            while (!File.Exists(input + ".go"))
                Task.Delay(20, watchdog.Token).GetAwaiter().GetResult();

            if (mode == "gated-clean")
                return 0;

            var overflow = new string('x', ClamAvMalwareScanner.OutputByteLimit + 1);
            var writers = new List<Task>(2);
            if (mode == "both-overflow")
            {
                using var ready = new Barrier(2);
                writers.Add(Task.Run(() => WriteConcurrentOverflow(Console.Out, overflow, ready, watchdog.Token)));
                writers.Add(Task.Run(() => WriteConcurrentOverflow(Console.Error, overflow, ready, watchdog.Token)));
                Task.WhenAll(writers).WaitAsync(watchdog.Token).GetAwaiter().GetResult();
            }
            else
            {
                var writer = mode == "stdout-overflow" ? Console.Out : Console.Error;
                Task.Run(() => WriteOverflow(writer, overflow)).WaitAsync(watchdog.Token).GetAwaiter().GetResult();
            }

            Task.Delay(Timeout.InfiniteTimeSpan, watchdog.Token).GetAwaiter().GetResult();
        }
        catch (OperationCanceledException) when (watchdog.IsCancellationRequested)
        {
            // The watchdog exits even if a writer wedged on a pipe.
        }

        File.WriteAllText(input + ".watchdog", "");
        return WatchdogExitCode;
    }

    private static void WriteConcurrentOverflow(TextWriter writer, string payload, Barrier ready, CancellationToken token)
    {
        writer.Write(payload.AsSpan(0, ClamAvMalwareScanner.OutputByteLimit / 2));
        writer.Flush();
        ready.SignalAndWait(token);
        WriteOverflow(writer, payload);
    }

    private static void WriteOverflow(TextWriter writer, string payload)
    {
        writer.Write(payload);
        writer.Flush();
    }

    private static void WriteProcessId(string path, int pid)
    {
        File.WriteAllText(path + ".tmp", pid.ToString(CultureInfo.InvariantCulture));
        File.Move(path + ".tmp", path);
    }

    private static async Task<Process> OpenFixtureProcess(string marker)
    {
        using var deadline = new CancellationTokenSource(TestWait);
        while (!File.Exists(marker))
            await Task.Delay(20, deadline.Token);

        return Process.GetProcessById(int.Parse(File.ReadAllText(marker), CultureInfo.InvariantCulture));
    }

    private static void StopFixture(Process process)
    {
        try
        {
            if (!process.HasExited)
                process.Kill();
        }
        catch (InvalidOperationException) when (process.HasExited)
        {
            // The fixture finished before the kill request.
        }

        Require(process.WaitForExit(3000), "Test fixture did not stop.");
    }

    private static void Expect(CvMalwareScanResult result, string status, string code) =>
        Require(result.Status == status && result.ResultCode == code,
            $"Expected {status}/{code}, received {result.Status}/{result.ResultCode}.");

    private static void Require(bool condition, string message)
    {
        if (!condition)
            throw new InvalidOperationException(message);
    }

    private sealed class Fixture : IDisposable
    {
        public Fixture()
        {
            Directory = System.IO.Directory.CreateTempSubdirectory("nexahr scanner 検証 ").FullName;
            Input = Path.Combine(Directory, "input ; & --flag.bin");
            File.WriteAllBytes(Input, [1, 2, 3]);
            Scanner = new ClamAvMalwareScanner(Microsoft.Extensions.Options.Options.Create(Options), Log);
        }

        public string Directory { get; }
        public string Input { get; }
        public ClamAvScannerOptions Options { get; } = new();
        public CaptureLogger Log { get; } = new();
        public ClamAvMalwareScanner Scanner { get; }

        public void Dispose() => System.IO.Directory.Delete(Directory, recursive: true);
    }

    private sealed class CaptureLogger : ILogger<ClamAvMalwareScanner>
    {
        public List<string> Entries { get; } = [];
        public bool LoggedException { get; private set; }

        public bool Contains(string category) => Entries.Any(entry => entry.Contains(category, StringComparison.Ordinal));
        public void Clear() => Entries.Clear();
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter)
        {
            LoggedException |= exception is not null;
            Entries.Add(formatter(state, exception));
        }
    }
}
