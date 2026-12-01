using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Interviews;

public sealed class InterviewRoundConfiguration
    : IEntityTypeConfiguration<InterviewRound>
{
    public void Configure(
        EntityTypeBuilder<InterviewRound> builder)
    {
        builder.ToTable("InterviewRounds", table =>
        {
            table.HasCheckConstraint(
                "CK_InterviewRounds_RoundNumber",
                "[RoundNumber] > 0");

            table.HasCheckConstraint(
                "CK_InterviewRounds_TimeRange",
                "[EndsAtUtc] > [StartsAtUtc]");

            table.HasCheckConstraint(
                "CK_InterviewRounds_Status",
                "[Status] IN ('Scheduled','Completed','Cancelled')");

            table.HasCheckConstraint(
                "CK_InterviewRounds_Mode",
                "[Mode] IN ('Online','Onsite')");

            table.HasCheckConstraint(
                "CK_InterviewRounds_FeedbackVersion",
                "[CurrentFeedbackVersion] >= 0");
        });

        builder.HasKey(x => x.Id);

        builder.Property(x => x.Label)
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(x => x.Mode)
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(x => x.Location)
            .HasMaxLength(2000)
            .IsRequired();

        builder.Property(x => x.Interviewers)
            .HasMaxLength(1000);

        builder.Property(x => x.Status)
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(x => x.RowVersion)
            .IsRowVersion();

        builder.HasIndex(x => new
        {
            x.ApplicationId,
            x.RoundNumber
        }).IsUnique();

        builder.HasIndex(x => new
        {
            x.ApplicationId,
            x.Status,
            x.StartsAtUtc,
            x.EndsAtUtc
        });

        builder.HasIndex(x => new
        {
            x.Status,
            x.StartsAtUtc
        });

        builder.HasOne<CandidateApplication>()
            .WithMany()
            .HasForeignKey(x => x.ApplicationId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.CreatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.UpdatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.CompletedByUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.CancelledByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
