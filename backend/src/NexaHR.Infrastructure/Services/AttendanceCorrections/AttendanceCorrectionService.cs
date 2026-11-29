using Microsoft.AspNetCore.Identity;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Application.Interfaces.Attendance;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;
using NexaHR.Infrastructure.Services.Attendance;

namespace NexaHR.Infrastructure.Services.AttendanceCorrections;

public sealed partial class AttendanceCorrectionService
    : NexaHR.Application.Interfaces.AttendanceCorrections.IAttendanceCorrectionService
{
    private readonly AttendanceCorrectionAuditEvents _audit;

    private readonly NexaHRDbContext _db;

    private readonly UserManager<ApplicationUser> _users;

    private readonly AttendanceCorrectionAccess _access;

    private readonly AttendanceTransactionExecutor _transactions;

    private readonly AttendanceCalendarContext _calendar;

    public AttendanceCorrectionService(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users,
        IAuditWriter audit)
    {
        _audit = new AttendanceCorrectionAuditEvents(audit);

        _db = db;
        _users = users;

        _access = new AttendanceCorrectionAccess(
            db,
            users);

        _transactions =
            new AttendanceTransactionExecutor(db);

        _calendar =
            new AttendanceCalendarContext(db);
    }

    private static AttendanceServiceResult<TTarget>
        ForwardFailure<TSource, TTarget>(
            AttendanceServiceResult<TSource> result)
    {
        if (result.IsSuccess)
        {
            throw new InvalidOperationException(
                "Cannot forward a successful result as a failure.");
        }

        return AttendanceServiceResult<TTarget>.Fail(
            result.Status,
            result.ErrorCode ?? "CORRECTION_OPERATION_FAILED",
            result.Message ?? "Correction operation failed.");
    }
}
