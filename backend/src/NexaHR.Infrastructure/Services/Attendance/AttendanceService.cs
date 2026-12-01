using NexaHR.Application.Interfaces.Attendance;
using Microsoft.AspNetCore.Identity;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Attendance;

public sealed partial class AttendanceService : IAttendanceService
{
    private readonly NexaHRDbContext _db;

    private readonly AttendanceAccess _access;

    private readonly AttendanceTransactionExecutor _transactions;

    private readonly AttendanceCalendarContext _calendar;

    private readonly AttendanceAuditEvents _audit;

    public AttendanceService(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users,
        IAuditWriter audit)
    {
        _db = db;
        _access = new AttendanceAccess(db, users);
        _transactions = new AttendanceTransactionExecutor(db);
        _calendar = new AttendanceCalendarContext(db);
        _audit = new AttendanceAuditEvents(audit);
    }
}
