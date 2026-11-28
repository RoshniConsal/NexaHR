using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Offers;

public sealed class OfferVersionConfiguration
    : IEntityTypeConfiguration<OfferVersion>
{
    public void Configure(EntityTypeBuilder<OfferVersion> builder)
    {
        builder.ToTable("OfferVersions", table =>
        {
            table.HasCheckConstraint(
                "CK_OfferVersions_Version",
                "[Version] >= 1");

            table.HasCheckConstraint(
                "CK_OfferVersions_Deadline",
                "[ResponseDeadlineUtc] > [IssuedAtUtc]");

            table.HasCheckConstraint(
                "CK_OfferVersions_Status",
                "[Status] IN ('AwaitingResponse', 'Accepted', " +
                "'Declined', 'Expired', 'Withdrawn', " +
                "'Superseded', 'ApplicationWithdrawn')");

            table.HasCheckConstraint(
                "CK_OfferVersions_StatusTimestamp",
                "([Status] = 'AwaitingResponse' AND " +
                "[StatusChangedAtUtc] IS NULL) OR " +
                "([Status] <> 'AwaitingResponse' AND " +
                "[StatusChangedAtUtc] IS NOT NULL AND " +
                "[StatusChangedAtUtc] >= [IssuedAtUtc])");
        });

        builder.HasKey(x => x.Id);

        builder.HasIndex(x => new
        {
            x.OfferId,
            x.Version
        }).IsUnique();

        builder.HasIndex(x => x.OfferId)
            .HasDatabaseName("UX_OfferVersions_ActiveOffer")
            .IsUnique()
            .HasFilter(
                "[Status] IN ('AwaitingResponse', 'Accepted')");

        builder.HasIndex(x => new
        {
            x.Status,
            x.ResponseDeadlineUtc
        });

        builder.Property(x => x.Position)
            .IsRequired()
            .HasMaxLength(200);

        builder.Property(x => x.EmploymentType)
            .IsRequired()
            .HasMaxLength(100);

        builder.Property(x => x.Terms)
            .IsRequired()
            .HasMaxLength(20000);

        builder.Property(x => x.SelectionReason)
            .IsRequired()
            .HasMaxLength(2000);

        builder.Property(x => x.CandidateInterestConfirmation)
            .HasMaxLength(2000);

        builder.Property(x => x.Status)
            .IsRequired()
            .HasMaxLength(40);

        builder.Property(x => x.RowVersion)
            .IsRowVersion();

        builder.HasOne<Offer>()
            .WithMany()
            .HasForeignKey(x => x.OfferId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<VacancyRevision>()
            .WithMany()
            .HasForeignKey(x => x.VacancyRevisionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.IssuedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
