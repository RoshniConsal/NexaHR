using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Interviews;

public sealed class InterviewScheduleHistoryConfiguration
    : IEntityTypeConfiguration<InterviewScheduleHistory>
{
    public void Configure(
        EntityTypeBuilder<InterviewScheduleHistory> builder)
    {
        builder.ToTable("InterviewScheduleHistories", table =>
        {
            table.HasCheckConstraint(
                "CK_InterviewScheduleHistories_Sequence",
                "[Sequence] > 0");

            table.HasCheckConstraint(
                "CK_InterviewScheduleHistories_Action",
                "[Action] IN ('Scheduled','Rescheduled','Cancelled')");
        });

        builder.HasKey(x => x.Id);

        builder.Property(x => x.Action)
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(x => x.PreviousMode)
            .HasMaxLength(30);

        builder.Property(x => x.NewMode)
            .HasMaxLength(30);

        builder.Property(x => x.PreviousLocation)
            .HasMaxLength(2000);

        builder.Property(x => x.NewLocation)
            .HasMaxLength(2000);

        builder.Property(x => x.Reason)
            .HasMaxLength(1000);

        builder.HasIndex(x => new
        {
            x.InterviewRoundId,
            x.Sequence
        }).IsUnique();

        builder.HasOne<InterviewRound>()
            .WithMany()
            .HasForeignKey(x => x.InterviewRoundId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.ActorUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
