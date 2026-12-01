using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Leave;

public sealed class LeaveBalanceLedgerConfiguration
    : IEntityTypeConfiguration<LeaveBalanceLedger>
{
    public void Configure(
        EntityTypeBuilder<LeaveBalanceLedger> builder)
    {
        builder.ToTable("LeaveBalanceLedger", table =>
        {
            table.HasCheckConstraint(
                "CK_LeaveBalanceLedger_Balance",
                "[BalanceBeforeDays] >= 0 AND [BalanceAfterDays] >= 0 AND " +
                "CAST([BalanceAfterDays] AS bigint) = CAST([BalanceBeforeDays] AS bigint) + [DaysDelta]");

            table.HasCheckConstraint(
                "CK_LeaveBalanceLedger_Reason",
                "LEN(LTRIM(RTRIM([Reason]))) > 0");

            table.HasCheckConstraint(
                "CK_LeaveBalanceLedger_Entry",
                "([EntryType] = 'Opening' AND [DaysDelta] >= 0 AND [BalanceBeforeDays] = 0 AND " +
                "[LeaveRequestId] IS NULL AND [LeaveDecisionId] IS NULL AND [LeaveCancellationDecisionId] IS NULL) OR " +
                "([EntryType] = 'Adjustment' AND [DaysDelta] <> 0 AND " +
                "[LeaveRequestId] IS NULL AND [LeaveDecisionId] IS NULL AND [LeaveCancellationDecisionId] IS NULL) OR " +
                "([EntryType] = 'ApprovalDebit' AND [DaysDelta] < 0 AND " +
                "[LeaveRequestId] IS NOT NULL AND [LeaveDecisionId] IS NOT NULL AND [LeaveCancellationDecisionId] IS NULL) OR " +
                "([EntryType] = 'CancellationCredit' AND [DaysDelta] > 0 AND " +
                "[LeaveRequestId] IS NOT NULL AND [LeaveDecisionId] IS NULL AND [LeaveCancellationDecisionId] IS NOT NULL)");
        });

        builder.HasKey(x => x.Id);

        builder.Property(x => x.EntryType)
            .HasMaxLength(40).IsRequired();

        builder.Property(x => x.Reason)
            .HasMaxLength(1000).IsRequired();

        builder.Property(x => x.IdempotencyKey)
            .HasMaxLength(128);

        builder.HasIndex(x => new
        {
            x.LeaveEntitlementId,
            x.CreatedAtUtc
        });

        builder.HasIndex(x => x.LeaveEntitlementId)
            .IsUnique()
            .HasFilter("[EntryType] = 'Opening'");

        builder.HasIndex(x => x.LeaveDecisionId)
            .IsUnique()
            .HasFilter("[LeaveDecisionId] IS NOT NULL");

        builder.HasIndex(x => x.LeaveCancellationDecisionId)
            .IsUnique()
            .HasFilter("[LeaveCancellationDecisionId] IS NOT NULL");

        builder.HasIndex(x => new
        {
            x.LeaveRequestId,
            x.EntryType
        })
            .IsUnique()
            .HasFilter("[LeaveRequestId] IS NOT NULL");

        builder.HasIndex(x => new
        {
            x.LeaveEntitlementId,
            x.IdempotencyKey
        })
            .IsUnique()
            .HasFilter("[IdempotencyKey] IS NOT NULL");

        builder.HasOne(x => x.LeaveEntitlement)
            .WithMany()
            .HasForeignKey(x => x.LeaveEntitlementId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.LeaveRequest)
            .WithMany()
            .HasForeignKey(x => x.LeaveRequestId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.LeaveDecision)
            .WithMany()
            .HasForeignKey(x => x.LeaveDecisionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.LeaveCancellationDecision)
            .WithMany()
            .HasForeignKey(x => x.LeaveCancellationDecisionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.CreatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
