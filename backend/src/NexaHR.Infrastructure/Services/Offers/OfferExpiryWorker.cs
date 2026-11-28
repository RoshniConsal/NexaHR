using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace NexaHR.Infrastructure.Services.Offers;

public sealed class OfferExpiryWorker : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<OfferExpiryWorker> _logger;

    public OfferExpiryWorker(
        IServiceScopeFactory scopeFactory,
        ILogger<OfferExpiryWorker> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(
        CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(
            TimeSpan.FromSeconds(30));

        try
        {
            do
            {
                try
                {
                    await ProcessBatchAsync(stoppingToken);
                }
                catch (OperationCanceledException)
                    when (stoppingToken.IsCancellationRequested)
                {
                    return;
                }
                catch (Exception exception)
                {
                    _logger.LogWarning(
                        "Offer expiry batch failed ({ErrorType}).",
                        exception.GetType().Name);
                }
            }
            while (await timer.WaitForNextTickAsync(
                stoppingToken));
        }
        catch (OperationCanceledException)
            when (stoppingToken.IsCancellationRequested)
        {
            // Normal application shutdown.
        }
    }

    private async Task ProcessBatchAsync(
        CancellationToken cancellationToken)
    {
        List<Guid> dueIds;

        await using (var scope =
            _scopeFactory.CreateAsyncScope())
        {
            var service = scope.ServiceProvider
                .GetRequiredService<OfferService>();

            dueIds = await service.GetDueOfferVersionIdsAsync(
                cancellationToken);
        }

        var expiredCount = 0;

        foreach (var id in dueIds)
        {
            cancellationToken.ThrowIfCancellationRequested();

            try
            {
                // Separate scope and DbContext per transaction.
                await using var scope =
                    _scopeFactory.CreateAsyncScope();

                var service = scope.ServiceProvider
                    .GetRequiredService<OfferService>();

                if (await service.ExpireOfferVersionAsync(
                        id,
                        cancellationToken))
                {
                    expiredCount++;
                }
            }
            catch (OperationCanceledException)
                when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception exception)
            {
                _logger.LogWarning(
                    "Offer expiry operation failed for {OfferVersionId} ({ErrorType}).",
                    id,
                    exception.GetType().Name);
            }
        }

        if (expiredCount > 0)
        {
            _logger.LogInformation(
                "Expired {Count} employment offers.",
                expiredCount);
        }
    }
}
