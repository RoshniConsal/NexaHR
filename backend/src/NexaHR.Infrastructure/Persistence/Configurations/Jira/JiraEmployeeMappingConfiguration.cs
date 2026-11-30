using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Jira;

public sealed class JiraEmployeeMappingConfiguration
    : IEntityTypeConfiguration<JiraEmployeeMapping>
{
    public void Configure(
        EntityTypeBuilder<JiraEmployeeMapping> builder)
    {
        builder.ToTable("JiraEmployeeMappings", table =>
        {
            table.HasCheckConstraint(
                "CK_JiraEmployeeMappings_MappingVersion",
                "[MappingVersion] >= 1");

            table.HasCheckConstraint(
                "CK_JiraEmployeeMappings_VerificationMethod",
                "[VerificationMethod] IN " +
                "('AuthorizedLookup','ExternalVerification')");
        });

        builder.HasKey(e => e.Id);

        builder.Property(e => e.JiraAccountId)
            .HasMaxLength(255)
            .IsRequired();

        builder.Property(e => e.VerificationMethod)
            .HasMaxLength(50)
            .IsRequired();

        builder.HasIndex(e => new
        {
            e.JiraConnectionId,
            e.EmployeeId
        })
        .IsUnique()
        .HasFilter("[IsActive] = 1");

        builder.HasIndex(e => new
        {
            e.JiraConnectionId,
            e.JiraAccountId
        })
        .IsUnique()
        .HasFilter("[IsActive] = 1");

        builder.Property(e => e.RowVersion)
            .IsRowVersion();

        builder.HasOne<JiraConnection>()
            .WithMany()
            .HasForeignKey(e => e.JiraConnectionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<Employee>()
            .WithMany()
            .HasForeignKey(e => e.EmployeeId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(e => e.VerifiedByUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(e => e.CreatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(e => e.UpdatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
