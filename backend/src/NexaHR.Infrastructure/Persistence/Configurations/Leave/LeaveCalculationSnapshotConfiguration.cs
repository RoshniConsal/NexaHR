using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Leave;

public sealed class LeaveCalculationSnapshotConfiguration
    : IEntityTypeConfiguration<LeaveCalculationSnapshot>
{
    public void Configure(
        EntityTypeBuilder<LeaveCalculationSnapshot> builder)
    {
        builder.ToTable("LeaveCalculationSnapshots", table =>
        {
            table.HasCheckConstraint(
                "CK_LeaveCalculationSnapshots_Revision",
                "[RevisionNumber] > 0");

            table.HasCheckConstraint(
                "CK_LeaveCalculationSnapshots_Dates",
                "[EndDate] >= [StartDate] AND " +
                "YEAR([StartDate]) = YEAR([EndDate])");

            table.HasCheckConstraint(
                "CK_LeaveCalculationSnapshots_Days",
                "[CalculatedDays] >= 0 AND " +
                "[CalculatedDays] <= DATEDIFF(day,[StartDate],[EndDate])+1");

            table.HasCheckConstraint(
                "CK_LeaveCalculationSnapshots_Json",
                "ISJSON([CalculationDetailsJson]) = 1");
        });

        builder.HasKey(x => x.Id);

        builder.HasOne(x => x.LeaveTypePolicyVersion)
            .WithMany()
            .HasForeignKey(x => x.LeaveTypePolicyVersionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasAlternateKey(x => new
        {
            x.LeaveRequestId,
            x.Id
        });

        builder.HasIndex(x => new
        {
            x.LeaveRequestId,
            x.RevisionNumber
        }).IsUnique();

        builder.Property(x => x.StartDate)
            .HasColumnType("date");

        builder.Property(x => x.EndDate)
            .HasColumnType("date");

        builder.Property(x => x.CalculationDetailsJson)
            .HasColumnType("nvarchar(max)")
            .IsRequired();

        builder.HasOne(x => x.LeaveRequest)
            .WithMany(x => x.CalculationSnapshots)
            .HasForeignKey(x => x.LeaveRequestId)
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
