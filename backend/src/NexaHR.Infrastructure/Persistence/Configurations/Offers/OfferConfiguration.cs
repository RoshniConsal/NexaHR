using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Offers;

public sealed class OfferConfiguration
    : IEntityTypeConfiguration<Offer>
{
    public void Configure(EntityTypeBuilder<Offer> builder)
    {
        builder.ToTable("Offers", table =>
        {
            table.HasCheckConstraint(
                "CK_Offers_CurrentVersion",
                "[CurrentVersion] >= 1");
        });

        builder.HasKey(x => x.Id);

        builder.HasIndex(x => x.ApplicationId)
            .IsUnique();

        builder.Property(x => x.RowVersion)
            .IsRowVersion();

        builder.HasOne<CandidateApplication>()
            .WithMany()
            .HasForeignKey(x => x.ApplicationId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.CreatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
