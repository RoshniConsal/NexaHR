using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Leave;

public sealed class LeaveCancellationDecisionConfiguration
    : IEntityTypeConfiguration<LeaveCancellationDecision>
{
    public void Configure(
        EntityTypeBuilder<LeaveCancellationDecision> builder)
    {
        builder.ToTable("LeaveCancellationDecisions", table =>
        {
            table.HasCheckConstraint(
                "CK_LeaveCancellationDecisions_Decision",
                "[Decision] IN ('Approved','Rejected')");

            table.HasCheckConstraint(
                "CK_LeaveCancellationDecisions_Comment",
                "[Decision] <> 'Rejected' OR " +
                "([Comment] IS NOT NULL AND LEN(LTRIM(RTRIM([Comment]))) > 0)");

            table.HasCheckConstraint(
                "CK_LeaveCancellationDecisions_Role",
                "[DecidedByRole] IN ('HRManager','CEO')");

            table.HasCheckConstraint(
                "CK_LeaveCancellationDecisions_RestoredDays",
                "[RestoredDays] >= 0 AND " +
                "([Decision] <> 'Rejected' OR [RestoredDays] = 0)");

            table.HasCheckConstraint(
                "CK_LeaveCancellationDecisions_Balance",
                "([PreviousBalanceDays] IS NULL AND [ResultingBalanceDays] IS NULL AND [RestoredDays] = 0) OR " +
                "([PreviousBalanceDays] IS NOT NULL AND [ResultingBalanceDays] IS NOT NULL AND " +
                "[PreviousBalanceDays] >= 0 AND [ResultingBalanceDays] >= 0 AND " +
                "CAST([ResultingBalanceDays] AS bigint) = CAST([PreviousBalanceDays] AS bigint) + [RestoredDays])");

            table.HasCheckConstraint(
                "CK_LeaveCancellationDecisions_RequestVersion",
                "DATALENGTH([CancellationRowVersionSnapshot]) = 8");
        });

        builder.HasKey(x => x.Id);

        builder.HasIndex(x => x.LeaveCancellationRequestId)
            .IsUnique();

        builder.Property(x => x.Decision)
            .HasMaxLength(30).IsRequired();

        builder.Property(x => x.Comment)
            .HasMaxLength(1000);

        builder.Property(x => x.DecidedByRole)
            .HasMaxLength(30).IsRequired();

        builder.Property(x => x.CancellationRowVersionSnapshot)
            .HasMaxLength(8).IsRequired();

        builder.Property(x => x.IdempotencyKey)
            .HasMaxLength(128);

        builder.HasOne(x => x.LeaveCancellationRequest)
            .WithMany()
            .HasForeignKey(x => x.LeaveCancellationRequestId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.DecidedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
