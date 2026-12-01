using Microsoft.AspNetCore.Identity;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Application.Interfaces.LeaveManagement;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;
using NexaHR.Infrastructure.Services.Calendar;
using NexaHR.Infrastructure.Services.Leave;

namespace NexaHR.Infrastructure.Services.LeaveManagement;

public sealed partial class LeaveManagementService
    : ILeaveManagementService
{
    private readonly NexaHRDbContext _db;

    private readonly UserManager<ApplicationUser> _users;

    private readonly LeaveManagementAccess _access;

    private readonly LeaveAuthorization _authorization;

    private readonly LeaveTransactionExecutor _transactions;

    private readonly CalendarPolicyResolver _calendar;

    private readonly IAuditWriter _audit;

    public LeaveManagementService(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users,
        IAuditWriter audit)
    {
        ArgumentNullException.ThrowIfNull(db);
        ArgumentNullException.ThrowIfNull(users);
        ArgumentNullException.ThrowIfNull(audit);

        _db = db;
        _users = users;
        _audit = audit;

        _access = new LeaveManagementAccess(
            db,
            users);

        _authorization =
            new LeaveAuthorization(users);

        _transactions =
            new LeaveTransactionExecutor(db);

        _calendar =
            new CalendarPolicyResolver(db);
    }

    private static LeaveServiceResult<TTarget>
        ForwardFailure<TSource, TTarget>(
            LeaveServiceResult<TSource> source)
    {
        return LeaveServiceResult<TTarget>.Fail(
            source.Status,
            source.ErrorCode ?? "LEAVE_OPERATION_FAILED",
            source.Message ?? "The leave operation failed.");
    }
}
