using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Activation;

public sealed class ApplicationWorkEmailVerificationConfiguration
    : IEntityTypeConfiguration<ApplicationWorkEmailVerification>
{
    public void Configure(
        EntityTypeBuilder<ApplicationWorkEmailVerification> builder)
    {
        builder.ToTable(
            "ApplicationWorkEmailVerifications",
            table =>
            {
                table.HasCheckConstraint(
                    "CK_ApplicationWorkEmailVerification_Expiry",
                    "[ExpiresAtUtc] > [CreatedAtUtc]");

                table.HasCheckConstraint(
                    "CK_ApplicationWorkEmailVerification_Confirmation",
                    "[ConfirmedAtUtc] IS NULL OR " +
                    "([ConfirmedAtUtc] >= [CreatedAtUtc] AND " +
                    "[ConfirmedAtUtc] < [ExpiresAtUtc])");

                table.HasCheckConstraint(
                    "CK_ApplicationWorkEmailVerification_Consumption",
                    "[ConsumedAtUtc] IS NULL OR " +
                    "([ConfirmedAtUtc] IS NOT NULL AND " +
                    "[RevokedAtUtc] IS NULL AND " +
                    "[ConsumedAtUtc] >= [ConfirmedAtUtc])");

                table.HasCheckConstraint(
                    "CK_ApplicationWorkEmailVerification_Revocation",
                    "[RevokedAtUtc] IS NULL OR " +
                    "[RevokedAtUtc] >= [CreatedAtUtc]");
            });

        builder.HasKey(x => x.Id);

        builder.Property(x => x.ProposedEmail)
            .HasMaxLength(256)
            .IsRequired();

        builder.Property(x => x.NormalizedProposedEmail)
            .HasMaxLength(256)
            .IsRequired();

        builder.Property(x => x.TokenHash)
            .HasMaxLength(64)
            .IsRequired();

        builder.Property(x => x.RowVersion)
            .IsRowVersion();

        builder.HasIndex(x => x.TokenHash)
            .IsUnique();

        builder.HasIndex(x => x.ApplicationId)
            .IsUnique()
            .HasFilter(
                "[RevokedAtUtc] IS NULL AND " +
                "[ConsumedAtUtc] IS NULL");

        builder.HasIndex(x => x.NormalizedProposedEmail);

        builder.HasIndex(x => x.OfferVersionId);

        builder.HasOne<CandidateApplication>()
            .WithMany()
            .HasForeignKey(x => x.ApplicationId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<OfferVersion>()
            .WithMany()
            .HasForeignKey(x => x.OfferVersionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.RequestedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
