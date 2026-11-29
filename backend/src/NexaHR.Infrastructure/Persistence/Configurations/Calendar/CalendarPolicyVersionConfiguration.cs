using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Calendar;

public sealed class CalendarPolicyVersionConfiguration
    : IEntityTypeConfiguration<CalendarPolicyVersion>
{
    public void Configure(
        EntityTypeBuilder<CalendarPolicyVersion> builder)
    {
        builder.ToTable("CalendarPolicyVersions", table =>
        {
            table.HasCheckConstraint(
                "CK_CalendarPolicyVersions_VersionNumber",
                "[VersionNumber] > 0");

            table.HasCheckConstraint(
                "CK_CalendarPolicyVersions_WorkingDaysMask",
                "[WorkingDaysMask] BETWEEN 1 AND 127");

            table.HasCheckConstraint(
                "CK_CalendarPolicyVersions_GraceMinutes",
                "[GraceMinutes] BETWEEN 0 AND 1439");

            table.HasCheckConstraint(
                "CK_CalendarPolicyVersions_TimeZone",
                "[BusinessTimeZone] = 'Asia/Colombo'");
        });

        builder.HasKey(e => e.Id);

        builder.HasIndex(e => e.VersionNumber)
            .IsUnique();

        builder.HasIndex(e => new
        {
            e.EffectiveFrom,
            e.VersionNumber
        }).IsUnique();

        builder.Property(e => e.EffectiveFrom)
            .HasColumnType("date");

        builder.Property(e => e.StandardStartTime)
            .HasColumnType("time(0)");

        builder.Property(e => e.BusinessTimeZone)
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(e => e.ChangeReason)
            .HasMaxLength(500)
            .IsRequired();

        builder.Property(e => e.RowVersion)
            .IsRowVersion();

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(e => e.CreatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
