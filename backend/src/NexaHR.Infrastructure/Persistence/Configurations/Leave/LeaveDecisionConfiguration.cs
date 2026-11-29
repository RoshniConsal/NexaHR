using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Leave;

public sealed class LeaveDecisionConfiguration
    : IEntityTypeConfiguration<LeaveDecision>
{
    public void Configure(EntityTypeBuilder<LeaveDecision> builder)
    {
        builder.ToTable("LeaveDecisions", table =>
        {
            table.HasCheckConstraint(
                "CK_LeaveDecisions_Decision",
                "[Decision] IN ('Approved','Rejected')");

            table.HasCheckConstraint(
                "CK_LeaveDecisions_RejectionComment",
                "[Decision] <> 'Rejected' OR " +
                "([Comment] IS NOT NULL AND LEN(LTRIM(RTRIM([Comment]))) > 0)");

            table.HasCheckConstraint(
                "CK_LeaveDecisions_ApproverRole",
                "[DecidedByRole] IN ('HRManager','CEO')");

            table.HasCheckConstraint(
                "CK_LeaveDecisions_Balance",
                "([PreviousBalanceDays] IS NULL AND [ResultingBalanceDays] IS NULL) OR " +
                "([PreviousBalanceDays] IS NOT NULL AND [ResultingBalanceDays] IS NOT NULL AND " +
                "[PreviousBalanceDays] >= 0 AND [ResultingBalanceDays] >= 0 AND " +
                "(([Decision] = 'Rejected' AND [ResultingBalanceDays] = [PreviousBalanceDays]) OR " +
                "([Decision] = 'Approved' AND [ResultingBalanceDays] < [PreviousBalanceDays])))");

            table.HasCheckConstraint(
                "CK_LeaveDecisions_RequestVersion",
                "DATALENGTH([RequestRowVersionSnapshot]) = 8");
        });

        builder.HasKey(x => x.Id);

        builder.HasIndex(x => x.LeaveRequestId)
            .IsUnique();

        builder.Property(x => x.Decision)
            .HasMaxLength(30).IsRequired();

        builder.Property(x => x.Comment)
            .HasMaxLength(1000);

        builder.Property(x => x.DecidedByRole)
            .HasMaxLength(30).IsRequired();

        builder.Property(x => x.RequestRowVersionSnapshot)
            .HasMaxLength(8).IsRequired();

        builder.Property(x => x.IdempotencyKey)
            .HasMaxLength(128);

        builder.HasOne(x => x.LeaveRequest)
            .WithMany()
            .HasForeignKey(x => x.LeaveRequestId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.LeaveCalculationSnapshot)
            .WithMany()
            .HasForeignKey(x => new
            {
                x.LeaveRequestId,
                x.LeaveCalculationSnapshotId
            })
            .HasPrincipalKey(x => new
            {
                x.LeaveRequestId,
                x.Id
            })
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.DecidedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
