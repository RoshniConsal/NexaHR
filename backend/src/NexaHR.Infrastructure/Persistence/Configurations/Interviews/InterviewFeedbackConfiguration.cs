using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Interviews;

public sealed class InterviewFeedbackConfiguration
    : IEntityTypeConfiguration<InterviewFeedback>
{
    public void Configure(
        EntityTypeBuilder<InterviewFeedback> builder)
    {
        builder.ToTable("InterviewFeedbacks", table =>
        {
            table.HasCheckConstraint(
                "CK_InterviewFeedbacks_Version",
                "[Version] > 0");

            table.HasCheckConstraint(
                "CK_InterviewFeedbacks_Recommendation",
                "[Recommendation] IN ('Proceed','Hold','Reject')");
        });

        builder.HasKey(x => x.Id);

        builder.Property(x => x.Recommendation)
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(x => x.Summary)
            .HasMaxLength(5000)
            .IsRequired();

        builder.HasIndex(x => new
        {
            x.InterviewRoundId,
            x.Version
        }).IsUnique();

        builder.HasOne<InterviewRound>()
            .WithMany()
            .HasForeignKey(x => x.InterviewRoundId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.ReviewerUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
