using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.Interfaces.Calendar;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Calendar;

internal sealed class CalendarTransactionExecutor
{
    private readonly NexaHRDbContext _db;

    public CalendarTransactionExecutor(
        NexaHRDbContext db)
    {
        _db = db;
    }

    public async Task<CalendarServiceResult<T>>
        ExecuteAsync<T>(
            Func<CancellationToken,
                Task<CalendarServiceResult<T>>> operation,
            CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(operation);

        cancellationToken.ThrowIfCancellationRequested();

        if (_db.Database.CurrentTransaction is not null)
        {
            throw new InvalidOperationException(
                "An existing transaction is not supported.");
        }

        if (_db.ChangeTracker.HasChanges())
        {
            throw new InvalidOperationException(
                "Pending database changes are not supported.");
        }

        try
        {
            await using var transaction =
                await _db.Database.BeginTransactionAsync(
                    IsolationLevel.Serializable,
                    cancellationToken);

            try
            {
                var result =
                    await operation(cancellationToken);

                if (!result.IsSuccess)
                {
                    await transaction.RollbackAsync(
                        CancellationToken.None);

                    _db.ChangeTracker.Clear();

                    return result;
                }

                if (_db.ChangeTracker.HasChanges())
                {
                    throw new InvalidOperationException(
                        "The operation must save its staged changes before returning success.");
                }

                await transaction.CommitAsync(
                    cancellationToken);

                return result;
            }
            catch
            {
                try
                {
                    await transaction.RollbackAsync(
                        CancellationToken.None);
                }
                catch
                {
                    // Preserve the original operation error.
                    // SQL Server may already have rolled back
                    // a deadlock victim transaction.
                }

                _db.ChangeTracker.Clear();

                throw;
            }
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict<T>();
        }
        catch (DbUpdateException exception)
            when (IsConcurrencyConflict(exception))
        {
            return Conflict<T>();
        }
        catch (SqlException exception)
            when (IsConcurrencyConflict(exception))
        {
            return Conflict<T>();
        }
        catch (InvalidOperationException exception)
            when (IsConcurrencyConflict(exception))
        {
            // EF Core may wrap SQL Server concurrency failures
            // inside an InvalidOperationException.
            // Only recognized SQL conflict codes are handled.
            return Conflict<T>();
        }
    }

    private static bool IsConcurrencyConflict(
        Exception exception)
    {
        for (Exception? current = exception;
             current is not null;
             current = current.InnerException)
        {
            if (current is not SqlException sqlException)
            {
                continue;
            }

            foreach (SqlError error in sqlException.Errors)
            {
                if (error.Number is
                    1205 or 1222 or 2601 or 2627)
                {
                    return true;
                }
            }
        }

        return false;
    }

    private static CalendarServiceResult<T> Conflict<T>()
    {
        return CalendarServiceResult<T>.Fail(
            CalendarResultStatus.Conflict,
            "CALENDAR_WRITE_CONFLICT",
            "A concurrent calendar change occurred. Reload and retry.");
    }
}
