using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Jira;

public sealed class JiraConnectionConfiguration
    : IEntityTypeConfiguration<JiraConnection>
{
    public void Configure(
        EntityTypeBuilder<JiraConnection> builder)
    {
        builder.ToTable("JiraConnections", table =>
        {
            table.HasCheckConstraint(
                "CK_JiraConnections_ConfigurationVersion",
                "[ConfigurationVersion] >= 1");
        });

        builder.HasKey(e => e.Id);

        builder.Property(e => e.CloudId)
            .HasMaxLength(64)
            .IsRequired();

        builder.Property(e => e.SiteUrl)
            .HasMaxLength(500)
            .IsRequired();

        builder.Property(e => e.ProjectId)
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(e => e.ProjectKey)
            .HasMaxLength(100)
            .IsRequired();

        builder.HasIndex(e => e.IsActive)
            .IsUnique()
            .HasFilter("[IsActive] = 1");

        builder.Property(e => e.RowVersion)
            .IsRowVersion();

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
