using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Leave;

public sealed class LeaveCancellationRequestConfiguration
    : IEntityTypeConfiguration<LeaveCancellationRequest>
{
    public void Configure(
        EntityTypeBuilder<LeaveCancellationRequest> builder)
    {
        builder.ToTable("LeaveCancellationRequests", table =>
        {
            table.HasCheckConstraint(
                "CK_LeaveCancellationRequests_Status",
                "[Status] IN ('Pending','Approved','Rejected')");

            table.HasCheckConstraint(
                "CK_LeaveCancellationRequests_Reason",
                "LEN(LTRIM(RTRIM([Reason]))) > 0");

            table.HasCheckConstraint(
                "CK_LeaveCancellationRequests_Routing",
                "([RequesterRole] = 'Employee' AND [RequiredApproverRole] = 'HRManager') OR " +
                "([RequesterRole] = 'HRManager' AND [RequiredApproverRole] = 'CEO')");

            table.HasCheckConstraint(
                "CK_LeaveCancellationRequests_LeaveVersion",
                "DATALENGTH([LeaveRequestRowVersionSnapshot]) = 8");
        });

        builder.HasKey(x => x.Id);

        builder.Property(x => x.Status)
            .HasMaxLength(30).IsRequired();

        builder.Property(x => x.Reason)
            .HasMaxLength(1000).IsRequired();

        builder.Property(x => x.RequesterRole)
            .HasMaxLength(30).IsRequired();

        builder.Property(x => x.RequiredApproverRole)
            .HasMaxLength(30).IsRequired();

        builder.Property(x => x.LeaveRequestRowVersionSnapshot)
            .HasMaxLength(8).IsRequired();

        builder.Property(x => x.RowVersion)
            .IsRowVersion();

        builder.HasIndex(x => x.LeaveRequestId)
            .IsUnique()
            .HasFilter("[Status] IN ('Pending','Approved')");

        builder.HasIndex(x => new
        {
            x.RequiredApproverRole,
            x.Status,
            x.CreatedAtUtc
        });

        builder.HasOne(x => x.LeaveRequest)
            .WithMany()
            .HasForeignKey(x => x.LeaveRequestId)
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
