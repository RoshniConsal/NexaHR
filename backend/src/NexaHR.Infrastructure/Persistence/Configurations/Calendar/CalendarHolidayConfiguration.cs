using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Persistence.Configurations.Calendar;

public sealed class CalendarHolidayConfiguration
    : IEntityTypeConfiguration<CalendarHoliday>
{
    public void Configure(
        EntityTypeBuilder<CalendarHoliday> builder)
    {
        builder.ToTable("CalendarHolidays");

        builder.HasKey(e => e.Id);

        builder.HasIndex(e => new
        {
            e.CalendarPolicyVersionId,
            e.HolidayId
        }).IsUnique();

        builder.HasIndex(e => new
        {
            e.CalendarPolicyVersionId,
            e.HolidayDate
        }).IsUnique();

        builder.Property(e => e.HolidayDate)
            .HasColumnType("date");

        builder.Property(e => e.Name)
            .HasMaxLength(200)
            .IsRequired();

        builder.HasOne(e => e.CalendarPolicyVersion)
            .WithMany(e => e.Holidays)
            .HasForeignKey(e => e.CalendarPolicyVersionId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
