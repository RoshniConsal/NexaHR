using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Attendance;

public sealed class AttendanceCorrectionSnapshotConfiguration
    : IEntityTypeConfiguration<AttendanceCorrectionSnapshot>
{
    public void Configure(
        EntityTypeBuilder<AttendanceCorrectionSnapshot> builder)
    {
        builder.ToTable("AttendanceCorrectionSnapshots", table =>
        {
            table.HasCheckConstraint(
                "CK_AttendanceCorrectionSnapshots_Kind",
                "[SnapshotKind] IN ('Original','Proposed','Applied')");

            table.HasCheckConstraint(
                "CK_AttendanceCorrectionSnapshots_ClockOrder",
                "[ClockOutAtUtc] IS NULL OR " +
                "([ClockInAtUtc] IS NOT NULL AND " +
                "[ClockOutAtUtc] > [ClockInAtUtc])");

            table.HasCheckConstraint(
                "CK_AttendanceCorrectionSnapshots_Record",
                "([RecordExists] = 1 AND " +
                "[ClockInAtUtc] IS NOT NULL AND " +
                "[Location] IS NOT NULL AND " +
                "LEN(LTRIM(RTRIM([Location]))) > 0 AND " +
                "[CalendarPolicyVersionId] IS NOT NULL AND " +
                "[IsWorkingDay] IS NOT NULL AND " +
                "[IsLate] IS NOT NULL AND " +
                "[IsAttendanceOnApprovedLeave] IS NOT NULL) OR " +
                "([RecordExists] = 0 AND " +
                "[ClockInAtUtc] IS NULL AND " +
                "[ClockOutAtUtc] IS NULL AND " +
                "[Location] IS NULL AND " +
                "[CalendarPolicyVersionId] IS NULL AND " +
                "[IsWorkingDay] IS NULL AND " +
                "[IsLate] IS NULL AND " +
                "[IsAttendanceOnApprovedLeave] IS NULL AND " +
                "[AttendanceRowVersionSnapshot] IS NULL)");

            table.HasCheckConstraint(
                "CK_AttendanceCorrectionSnapshots_Late",
                "[IsLate] IS NULL OR [IsLate] = 0 OR [IsWorkingDay] = 1");

            table.HasCheckConstraint(
                "CK_AttendanceCorrectionSnapshots_Version",
                "[AttendanceRowVersionSnapshot] IS NULL OR " +
                "DATALENGTH([AttendanceRowVersionSnapshot]) = 8");
        });

        builder.HasKey(x => x.Id);

        builder.HasAlternateKey(x => new
        {
            x.AttendanceCorrectionRequestId,
            x.Id
        });

        builder.HasIndex(x => new
        {
            x.AttendanceCorrectionRequestId,
            x.SnapshotKind
        }).IsUnique();

        builder.Property(x => x.SnapshotKind)
            .HasMaxLength(30).IsRequired();

        builder.Property(x => x.BusinessDate)
            .HasColumnType("date");

        builder.Property(x => x.ClockInAtUtc)
            .HasColumnType("datetime2");

        builder.Property(x => x.ClockOutAtUtc)
            .HasColumnType("datetime2");

        builder.Property(x => x.Location)
            .HasMaxLength(200);

        builder.Property(x => x.AttendanceRowVersionSnapshot)
            .HasMaxLength(8);

        builder.HasOne(x => x.AttendanceCorrectionRequest)
            .WithMany(x => x.Snapshots)
            .HasForeignKey(x => x.AttendanceCorrectionRequestId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.CalendarPolicyVersion)
            .WithMany()
            .HasForeignKey(x => x.CalendarPolicyVersionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.CreatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
