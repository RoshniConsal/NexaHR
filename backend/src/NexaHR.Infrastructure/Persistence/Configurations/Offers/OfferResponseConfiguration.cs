using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Offers;

public sealed class OfferResponseConfiguration
    : IEntityTypeConfiguration<OfferResponse>
{
    public void Configure(EntityTypeBuilder<OfferResponse> builder)
    {
        builder.ToTable("OfferResponses", table =>
        {
            table.HasCheckConstraint(
                "CK_OfferResponses_Decision",
                "[Decision] IN ('Accept', 'Decline')");

            table.HasCheckConstraint(
                "CK_OfferResponses_Acknowledgement",
                "[AcknowledgedTerms] = 1");

            table.HasCheckConstraint(
                "CK_OfferResponses_Timestamps",
                "[RespondedAtUtc] >= [AcknowledgedAtUtc]");
        });

        builder.HasKey(x => x.Id);

        builder.HasIndex(x => x.OfferVersionId)
            .IsUnique();

        builder.Property(x => x.Decision)
            .IsRequired()
            .HasMaxLength(20);

        builder.HasOne<OfferVersion>()
            .WithMany()
            .HasForeignKey(x => x.OfferVersionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.CandidateUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
