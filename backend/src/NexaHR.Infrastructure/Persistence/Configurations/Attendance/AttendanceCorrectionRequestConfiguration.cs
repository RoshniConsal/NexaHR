using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Attendance;

public sealed class AttendanceCorrectionRequestConfiguration
    : IEntityTypeConfiguration<AttendanceCorrectionRequest>
{
    public void Configure(
        EntityTypeBuilder<AttendanceCorrectionRequest> builder)
    {
        builder.ToTable("AttendanceCorrectionRequests", table =>
        {
            table.HasCheckConstraint(
                "CK_AttendanceCorrectionRequests_Status",
                "[Status] IN ('Pending','Approved','Rejected')");

            table.HasCheckConstraint(
                "CK_AttendanceCorrectionRequests_Reason",
                "LEN(LTRIM(RTRIM([Reason]))) > 0");

            table.HasCheckConstraint(
                "CK_AttendanceCorrectionRequests_Routing",
                "([RequesterRole] = 'Employee' AND [RequiredApproverRole] = 'HRManager') OR " +
                "([RequesterRole] = 'HRManager' AND [RequiredApproverRole] = 'CEO')");

            table.HasCheckConstraint(
                "CK_AttendanceCorrectionRequests_OriginalRecord",
                "([OriginalRecordExists] = 1 AND " +
                "[AttendanceSessionId] IS NOT NULL AND " +
                "[OriginalAttendanceRowVersion] IS NOT NULL AND " +
                "DATALENGTH([OriginalAttendanceRowVersion]) = 8) OR " +
                "([OriginalRecordExists] = 0 AND " +
                "[AttendanceSessionId] IS NULL AND " +
                "[OriginalAttendanceRowVersion] IS NULL)");
        });

        builder.HasKey(x => x.Id);

        builder.Property(x => x.BusinessDate)
            .HasColumnType("date");

        builder.Property(x => x.Reason)
            .HasMaxLength(1000).IsRequired();

        builder.Property(x => x.Status)
            .HasMaxLength(30).IsRequired();

        builder.Property(x => x.RequesterRole)
            .HasMaxLength(30).IsRequired();

        builder.Property(x => x.RequiredApproverRole)
            .HasMaxLength(30).IsRequired();

        builder.Property(x => x.OriginalAttendanceRowVersion)
            .HasMaxLength(8);

        builder.Property(x => x.RowVersion)
            .IsRowVersion();

        builder.HasIndex(x => new
        {
            x.EmployeeId,
            x.BusinessDate
        })
            .IsUnique()
            .HasFilter("[Status] = 'Pending'");

        builder.HasIndex(x => new
        {
            x.RequiredApproverRole,
            x.Status,
            x.CreatedAtUtc
        });

        builder.HasIndex(x => new
        {
            x.Status,
            x.BusinessDate
        });

        builder.HasOne(x => x.Employee)
            .WithMany()
            .HasForeignKey(x => x.EmployeeId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.AttendanceSession)
            .WithMany()
            .HasForeignKey(x => x.AttendanceSessionId)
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
