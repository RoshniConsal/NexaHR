using NexaHR.Application.DTOs.Calendar;
using NexaHR.Application.Interfaces.Calendar;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Calendar;

internal sealed class CalendarRevisionPersistence
{
    private readonly NexaHRDbContext _db;
    private readonly CalendarRevisionWriter _writer;

    public CalendarRevisionPersistence(
        NexaHRDbContext db)
    {
        _db = db;
        _writer = new CalendarRevisionWriter(db);
    }

    public async Task<
        CalendarServiceResult<CalendarChangeResponse>>
        PersistAsync(
            CalendarPolicyVersion revision,
            CalendarImpactPreviewResponse impact,
            Action stageAudit,
            HolidayResponse? holiday = null,
            CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(revision);
        ArgumentNullException.ThrowIfNull(impact);
        ArgumentNullException.ThrowIfNull(stageAudit);

        cancellationToken.ThrowIfCancellationRequested();

        if (impact.EffectiveFrom != revision.EffectiveFrom)
        {
            throw new InvalidOperationException(
                "The impact evaluation does not match the revision date.");
        }

        if (impact.AffectedPendingRequestCount !=
            impact.AffectedPendingRequests.Count)
        {
            throw new InvalidOperationException(
                "The impact evaluation count is inconsistent.");
        }

        // StageRevision enforces an active serializable
        // transaction and validates the proposed policy.

        _writer.StageRevision(revision);

        // The caller must stage an approved audit event
        // using the same request-scoped DbContext.

        stageAudit();

        // Persist the revision and audit together.
        // The transaction executor owns the final commit.

        await _db.SaveChangesAsync(cancellationToken);

        if (revision.RowVersion.Length != 8)
        {
            throw new InvalidOperationException(
                "The persisted calendar concurrency token is invalid.");
        }

        var response = new CalendarChangeResponse
        {
            Calendar =
                CalendarResponseMapper.ToCalendar(revision),

            Impact = impact,

            Holiday = holiday
        };

        return CalendarServiceResult<
            CalendarChangeResponse>.Ok(response);
    }
}
