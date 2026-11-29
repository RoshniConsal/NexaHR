using Microsoft.EntityFrameworkCore;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Calendar;

internal sealed class CalendarPolicyResolver
{
    private readonly NexaHRDbContext _db;

    public CalendarPolicyResolver(
        NexaHRDbContext db)
    {
        _db = db;
    }

    public Task<CalendarPolicyVersion?> GetEffectiveAsync(
        DateOnly businessDate,
        CancellationToken cancellationToken = default)
    {
        return _db.CalendarPolicyVersions
            .AsNoTracking()
            .Include(x => x.Holidays)
            .Where(x => x.EffectiveFrom <= businessDate)
            .OrderByDescending(x => x.EffectiveFrom)
            .ThenByDescending(x => x.VersionNumber)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public Task<CalendarPolicyVersion?> GetLatestAsync(
        CancellationToken cancellationToken = default)
    {
        return _db.CalendarPolicyVersions
            .AsNoTracking()
            .Include(x => x.Holidays)
            .OrderByDescending(x => x.VersionNumber)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public Task<List<CalendarPolicyVersion>> GetHistoryAsync(
        CancellationToken cancellationToken = default)
    {
        return _db.CalendarPolicyVersions
            .AsNoTracking()
            .Include(x => x.Holidays)
            .OrderByDescending(x => x.VersionNumber)
            .ToListAsync(cancellationToken);
    }
}
