using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Leave;

public sealed class LeaveEntitlementConfiguration
    : IEntityTypeConfiguration<LeaveEntitlement>
{
    public void Configure(
        EntityTypeBuilder<LeaveEntitlement> builder)
    {
        builder.ToTable("LeaveEntitlements", table =>
        {
            table.HasCheckConstraint(
                "CK_LeaveEntitlements_LeaveYear",
                "[LeaveYear] BETWEEN 1 AND 9999");

            table.HasCheckConstraint(
                "CK_LeaveEntitlements_OpeningAllowance",
                "[OpeningAllowanceDays] >= 0");

            table.HasCheckConstraint(
                "CK_LeaveEntitlements_RemainingDays",
                "[RemainingDays] >= 0");
        });

        builder.HasKey(x => x.Id);

        builder.HasIndex(x => new
        {
            x.EmployeeId,
            x.LeaveTypeId,
            x.LeaveYear
        }).IsUnique();

        builder.HasIndex(x => new
        {
            x.LeaveYear,
            x.LeaveTypeId
        });

        builder.Property(x => x.RowVersion)
            .IsRowVersion();

        builder.HasOne(x => x.Employee)
            .WithMany()
            .HasForeignKey(x => x.EmployeeId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.LeaveType)
            .WithMany()
            .HasForeignKey(x => x.LeaveTypeId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.CreatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.UpdatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
