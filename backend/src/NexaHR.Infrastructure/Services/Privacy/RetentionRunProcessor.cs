using System.Data;
using Microsoft.EntityFrameworkCore;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Privacy;

public sealed class RetentionRunProcessor
{
    private readonly NexaHRDbContext _db;
    private readonly RetentionExecutionGate _gate;

    public RetentionRunProcessor(
        NexaHRDbContext db,
        RetentionExecutionGate gate)
    {
        _db = db;
        _gate = gate;
    }

    public async Task<List<Guid>> GetPendingIdsAsync(
        CancellationToken cancellationToken)
    {
        if (!await _gate.VerifyConnectedDatabaseAsync(
                cancellationToken))
        {
            return [];
        }

        return await _db.RetentionRuns
            .AsNoTracking()
            .Where(r =>
                r.Status == RetentionExecutionRules.Pending)
            .OrderBy(r => r.CreatedAtUtc)
            .ThenBy(r => r.Id)
            .Select(r => r.Id)
            .Take(10)
            .ToListAsync(cancellationToken);
    }

    public async Task ProcessAsync(
        Guid runId,
        CancellationToken cancellationToken)
    {
        if (!await _gate.VerifyConnectedDatabaseAsync(
                cancellationToken))
        {
            return;
        }

        await using var transaction =
            await _db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable,
                cancellationToken);

        var run = await _db.RetentionRuns
            .SingleOrDefaultAsync(
                r => r.Id == runId,
                cancellationToken);

        if (run is null ||
            run.Status != RetentionExecutionRules.Pending)
        {
            return;
        }

        var latestPolicy = await _db.ProcessingPolicies
            .AsNoTracking()
            .OrderByDescending(p => p.Version)
            .FirstOrDefaultAsync(cancellationToken);

        string resultCode;

        if (latestPolicy is null ||
            latestPolicy.Id != run.ProcessingPolicyId)
        {
            resultCode = "version_conflict";
        }
        else if (!RetentionExecutionRules
                     .IsValidBatchSize(run.MaxRecords) ||
                 !RetentionExecutionRules
                     .IsSupportedCategory(run.DataCategory) ||
                 !RetentionExecutionRules
                     .IsSupportedAction(run.Action))
        {
            resultCode = "invalid_request";
        }
        else
        {
            resultCode = run.DataCategory switch
            {
                RetentionExecutionRules.Employment =>
                    RetentionExecutionRules
                        .EmploymentEvidenceRequired,

                RetentionExecutionRules.Audit =>
                    RetentionExecutionRules
                        .AuditMappingRequired,

                _ => RetentionExecutionRules
                    .IntegrationPending
            };
        }

        // Fail closed until a category-specific
        // retention operation is implemented and tested.
        run.Status = RetentionExecutionRules.Blocked;
        run.ResultCode = resultCode;
        run.CompletedAtUtc = DateTime.UtcNow;

        await _db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }
}
