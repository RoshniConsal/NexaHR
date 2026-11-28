using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Offers;

public sealed class OfferLifecycleEventConfiguration
    : IEntityTypeConfiguration<OfferLifecycleEvent>
{
    public void Configure(
        EntityTypeBuilder<OfferLifecycleEvent> builder)
    {
        builder.ToTable("OfferLifecycleEvents", table =>
        {
            table.HasCheckConstraint(
                "CK_OfferLifecycleEvents_Sequence",
                "[Sequence] >= 1");
        });

        builder.HasKey(x => x.Id);

        builder.HasIndex(x => new
        {
            x.OfferVersionId,
            x.Sequence
        }).IsUnique();

        builder.Property(x => x.Action)
            .IsRequired()
            .HasMaxLength(60);

        builder.Property(x => x.PreviousStatus)
            .HasMaxLength(40);

        builder.Property(x => x.NewStatus)
            .IsRequired()
            .HasMaxLength(40);

        builder.Property(x => x.ActorRole)
            .IsRequired()
            .HasMaxLength(30);

        builder.Property(x => x.Reason)
            .HasMaxLength(2000);

        builder.HasOne<OfferVersion>()
            .WithMany()
            .HasForeignKey(x => x.OfferVersionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.ActorUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
