using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Activation;

public sealed class EmployeeActivationConfiguration
    : IEntityTypeConfiguration<EmployeeActivation>
{
    public void Configure(
        EntityTypeBuilder<EmployeeActivation> builder)
    {
        builder.ToTable(
            "EmployeeActivations",
            table =>
            {
                table.HasCheckConstraint(
                    "CK_EmployeeActivation_OpeningNumber",
                    "[AllocatedOpeningNumber] >= 1");
            });

        builder.HasKey(x => x.Id);

        builder.Property(x => x.IdempotencyKeyHash)
            .HasMaxLength(64)
            .IsRequired();

        builder.Property(x => x.RequestFingerprint)
            .HasMaxLength(64)
            .IsRequired();

        builder.HasIndex(x => x.ApplicationId)
            .IsUnique();

        builder.HasIndex(x => x.EmployeeId)
            .IsUnique();

        builder.HasIndex(x => x.CandidateUserId)
            .IsUnique();

        builder.HasIndex(x => x.OfferVersionId)
            .IsUnique();

        builder.HasIndex(x => x.WorkEmailVerificationId)
            .IsUnique();

        builder.HasIndex(x => new
        {
            x.ActivatedByUserId,
            x.IdempotencyKeyHash
        })
        .IsUnique();

        builder.HasIndex(x => new
        {
            x.VacancyId,
            x.AllocatedOpeningNumber
        })
        .IsUnique();

        builder.HasOne<CandidateApplication>()
            .WithMany()
            .HasForeignKey(x => x.ApplicationId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<OfferVersion>()
            .WithMany()
            .HasForeignKey(x => x.OfferVersionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationWorkEmailVerification>()
            .WithMany()
            .HasForeignKey(x => x.WorkEmailVerificationId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<Employee>()
            .WithMany()
            .HasForeignKey(x => x.EmployeeId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.CandidateUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<Vacancy>()
            .WithMany()
            .HasForeignKey(x => x.VacancyId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<VacancyRevision>()
            .WithMany()
            .HasForeignKey(x => x.VacancyRevisionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.ActivatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
