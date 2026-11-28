using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Persistence.Configurations.Interviews;

public sealed class InterviewRatingConfiguration
    : IEntityTypeConfiguration<InterviewRating>
{
    public void Configure(
        EntityTypeBuilder<InterviewRating> builder)
    {
        builder.ToTable("InterviewRatings", table =>
        {
            table.HasCheckConstraint(
                "CK_InterviewRatings_Rating",
                "[Rating] BETWEEN 1 AND 5");
        });

        builder.HasKey(x => x.Id);

        builder.Property(x => x.CriterionLabel)
            .HasMaxLength(500)
            .IsRequired();

        builder.Property(x => x.EvidenceComment)
            .HasMaxLength(2000)
            .IsRequired();

        builder.HasIndex(x => new
        {
            x.InterviewFeedbackId,
            x.VacancyCriterionId
        }).IsUnique();

        builder.HasOne<InterviewFeedback>()
            .WithMany()
            .HasForeignKey(x => x.InterviewFeedbackId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<VacancyCriterion>()
            .WithMany()
            .HasForeignKey(x => x.VacancyCriterionId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
