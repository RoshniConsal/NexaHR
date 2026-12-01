using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Attendance;

public sealed class AttendanceSessionConfiguration
    : IEntityTypeConfiguration<AttendanceSession>
{
    public void Configure(
        EntityTypeBuilder<AttendanceSession> builder)
    {
        builder.ToTable("AttendanceSessions", table =>
        {
            table.HasCheckConstraint(
                "CK_AttendanceSessions_ClockOrder",
                "[ClockOutAtUtc] IS NULL OR " +
                "[ClockOutAtUtc] > [ClockInAtUtc]");

            table.HasCheckConstraint(
                "CK_AttendanceSessions_Location",
                "LEN(LTRIM(RTRIM([Location]))) > 0");

            table.HasCheckConstraint(
                "CK_AttendanceSessions_LateWorkingDay",
                "[IsLate] = 0 OR [IsWorkingDay] = 1");
        });

        builder.HasKey(x => x.Id);

        builder.Property(x => x.BusinessDate)
            .HasColumnType("date");

        builder.Property(x => x.ClockInAtUtc)
            .HasColumnType("datetime2");

        builder.Property(x => x.ClockOutAtUtc)
            .HasColumnType("datetime2");

        builder.Property(x => x.Location)
            .HasMaxLength(200)
            .IsRequired();

        builder.HasIndex(x => new
        {
            x.EmployeeId,
            x.BusinessDate
        }).IsUnique();

        builder.HasIndex(x => x.BusinessDate);

        builder.Property(x => x.RowVersion)
            .IsRowVersion();

        builder.HasOne(x => x.Employee)
            .WithMany()
            .HasForeignKey(x => x.EmployeeId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(x => x.CalendarPolicyVersion)
            .WithMany()
            .HasForeignKey(x => x.CalendarPolicyVersionId)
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
