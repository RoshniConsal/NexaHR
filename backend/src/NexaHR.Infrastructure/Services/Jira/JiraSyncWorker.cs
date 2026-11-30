using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using NexaHR.Application.Interfaces.Jira;

namespace NexaHR.Infrastructure.Services.Jira;

internal sealed class JiraSyncWorker : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<JiraSyncWorker> _logger;

    public JiraSyncWorker(
        IServiceScopeFactory scopeFactory,
        ILogger<JiraSyncWorker> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(
        CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            var processed = false;

            try
            {
                await using var scope =
                    _scopeFactory.CreateAsyncScope();

                var processor = scope.ServiceProvider
                    .GetRequiredService<IJiraSyncProcessor>();

                processed = await processor
                    .ProcessNextAsync(stoppingToken);
            }
            catch (OperationCanceledException)
                when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception)
            {
                // Never log Jira credentials, issue contents,
                // upstream responses or connection strings.
                _logger.LogWarning(
                    "Jira sync processing failed. " +
                    "The worker will retry polling.");
            }

            try
            {
                await Task.Delay(
                    processed
                        ? TimeSpan.FromMilliseconds(250)
                        : TimeSpan.FromSeconds(5),
                    stoppingToken);
            }
            catch (OperationCanceledException)
                when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
        }
    }
}
