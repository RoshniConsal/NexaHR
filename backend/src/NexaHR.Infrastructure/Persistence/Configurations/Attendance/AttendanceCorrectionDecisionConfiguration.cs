using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Attendance;

public sealed class AttendanceCorrectionDecisionConfiguration
    : IEntityTypeConfiguration<AttendanceCorrectionDecision>
{
    public void Configure(
        EntityTypeBuilder<AttendanceCorrectionDecision> builder)
    {
        builder.ToTable("AttendanceCorrectionDecisions", table =>
        {
            table.HasCheckConstraint(
                "CK_AttendanceCorrectionDecisions_Decision",
                "[Decision] IN ('Approved','Rejected')");

            table.HasCheckConstraint(
                "CK_AttendanceCorrectionDecisions_Comment",
                "[Decision] <> 'Rejected' OR " +
                "([Comment] IS NOT NULL AND " +
                "LEN(LTRIM(RTRIM([Comment]))) > 0)");

            table.HasCheckConstraint(
                "CK_AttendanceCorrectionDecisions_Role",
                "[DecidedByRole] IN ('HRManager','CEO')");

            table.HasCheckConstraint(
                "CK_AttendanceCorrectionDecisions_Applied",
                "([Decision] = 'Approved' AND " +
                "[AppliedSnapshotId] IS NOT NULL AND " +
                "[AppliedAttendanceSessionId] IS NOT NULL) OR " +
                "([Decision] = 'Rejected' AND " +
                "[AppliedSnapshotId] IS NULL AND " +
                "[AppliedAttendanceSessionId] IS NULL)");

            table.HasCheckConstraint(
                "CK_AttendanceCorrectionDecisions_Snapshots",
                "[OriginalSnapshotId] <> [ProposedSnapshotId] AND " +
                "([AppliedSnapshotId] IS NULL OR " +
                "([AppliedSnapshotId] <> [OriginalSnapshotId] AND " +
                "[AppliedSnapshotId] <> [ProposedSnapshotId]))");

            table.HasCheckConstraint(
                "CK_AttendanceCorrectionDecisions_RequestVersion",
                "DATALENGTH([RequestRowVersionSnapshot]) = 8");
        });

        builder.HasKey(x => x.Id);

        builder.HasIndex(x => x.AttendanceCorrectionRequestId)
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

        builder.HasOne(x => x.AttendanceCorrectionRequest)
            .WithMany()
            .HasForeignKey(x => x.AttendanceCorrectionRequestId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.OriginalSnapshot)
            .WithMany()
            .HasForeignKey(x => new
            {
                x.AttendanceCorrectionRequestId,
                x.OriginalSnapshotId
            })
            .HasPrincipalKey(x => new
            {
                x.AttendanceCorrectionRequestId,
                x.Id
            })
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.ProposedSnapshot)
            .WithMany()
            .HasForeignKey(x => new
            {
                x.AttendanceCorrectionRequestId,
                x.ProposedSnapshotId
            })
            .HasPrincipalKey(x => new
            {
                x.AttendanceCorrectionRequestId,
                x.Id
            })
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.AppliedSnapshot)
            .WithMany()
            .HasForeignKey(x => new
            {
                x.AttendanceCorrectionRequestId,
                x.AppliedSnapshotId
            })
            .HasPrincipalKey(x => new
            {
                x.AttendanceCorrectionRequestId,
                x.Id
            })
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.AppliedAttendanceSession)
            .WithMany()
            .HasForeignKey(x => x.AppliedAttendanceSessionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.DecidedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
