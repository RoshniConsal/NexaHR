using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Leave;

public sealed class LeaveRequestConfiguration
    : IEntityTypeConfiguration<LeaveRequest>
{
    public void Configure(EntityTypeBuilder<LeaveRequest> builder)
    {
        builder.ToTable("LeaveRequests", table =>
        {
            table.HasCheckConstraint(
                "CK_LeaveRequests_DateRange",
                "[EndDate] >= [StartDate]");

            table.HasCheckConstraint(
                "CK_LeaveRequests_LeaveYear",
                "[LeaveYear] BETWEEN 1 AND 9999 AND " +
                "YEAR([StartDate]) = [LeaveYear] AND " +
                "YEAR([EndDate]) = [LeaveYear]");

            table.HasCheckConstraint(
                "CK_LeaveRequests_Days",
                "[RequestedDays] > 0 AND " +
                "[RequestedDays] <= DATEDIFF(day,[StartDate],[EndDate])+1");

            table.HasCheckConstraint(
                "CK_LeaveRequests_Status",
                "[Status] IN ('Pending','Approved','Rejected','Cancelled')");

            table.HasCheckConstraint(
                "CK_LeaveRequests_PaidEntitlement",
                "([IsPaidSnapshot] = 1 AND [LeaveEntitlementId] IS NOT NULL) OR " +
                "([IsPaidSnapshot] = 0 AND [LeaveEntitlementId] IS NULL)");

            table.HasCheckConstraint(
                "CK_LeaveRequests_ApprovalRouting",
                "([RequesterRole] = 'Employee' AND [RequiredApproverRole] = 'HRManager') OR " +
                "([RequesterRole] = 'HRManager' AND [RequiredApproverRole] = 'CEO')");
        });

        builder.HasKey(x => x.Id);

        builder.Property(x => x.StartDate)
            .HasColumnType("date");

        builder.Property(x => x.EndDate)
            .HasColumnType("date");

        builder.Property(x => x.Status)
            .HasMaxLength(30).IsRequired();

        builder.Property(x => x.RequesterRole)
            .HasMaxLength(30).IsRequired();

        builder.Property(x => x.RequiredApproverRole)
            .HasMaxLength(30).IsRequired();

        builder.Property(x => x.LeaveTypeNameSnapshot)
            .HasMaxLength(150).IsRequired();

        builder.Property(x => x.Reason)
            .HasMaxLength(1000);

        builder.Property(x => x.RowVersion)
            .IsRowVersion();

        builder.HasIndex(x => new
        {
            x.EmployeeId,
            x.Status,
            x.StartDate,
            x.EndDate
        });

        builder.HasIndex(x => new
        {
            x.RequiredApproverRole,
            x.Status,
            x.CreatedAtUtc
        });

        builder.HasOne(x => x.Employee)
            .WithMany()
            .HasForeignKey(x => x.EmployeeId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.LeaveType)
            .WithMany()
            .HasForeignKey(x => x.LeaveTypeId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.LeaveEntitlement)
            .WithMany()
            .HasForeignKey(x => x.LeaveEntitlementId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.CreatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.UpdatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.CancelledByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
