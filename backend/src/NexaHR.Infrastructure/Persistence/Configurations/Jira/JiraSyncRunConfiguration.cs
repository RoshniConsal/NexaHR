using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Jira;

public sealed class JiraSyncRunConfiguration
    : IEntityTypeConfiguration<JiraSyncRun>
{
    public void Configure(
        EntityTypeBuilder<JiraSyncRun> builder)
    {
        builder.ToTable("JiraSyncRuns", table =>
        {
            table.HasCheckConstraint(
                "CK_JiraSyncRuns_Status",
                "[Status] IN " +
                "('Pending','Running','Succeeded'," +
                "'Failed','Superseded')");

            table.HasCheckConstraint(
                "CK_JiraSyncRuns_Scope",
                "([Scope] = 'Project' AND " +
                "[JiraEmployeeMappingId] IS NULL AND " +
                "[MappingVersion] IS NULL) OR " +
                "([Scope] = 'Employee' AND " +
                "[JiraEmployeeMappingId] IS NOT NULL AND " +
                "[MappingVersion] IS NOT NULL AND " +
                "[MappingVersion] >= 1)");

            table.HasCheckConstraint(
                "CK_JiraSyncRuns_ConfigurationVersion",
                "[ConfigurationVersion] >= 1");

            table.HasCheckConstraint(
                "CK_JiraSyncRuns_PagesFetched",
                "[PagesFetched] >= 0 AND " +
                "[PagesFetched] <= 20");

            table.HasCheckConstraint(
                "CK_JiraSyncRuns_IssuesFetched",
                "[IssuesFetched] >= 0 AND " +
                "[IssuesFetched] <= 2000");
        });

        builder.HasKey(e => e.Id);

        builder.Property(e => e.RequestedByRole)
            .HasMaxLength(50)
            .IsRequired();

        builder.Property(e => e.Scope)
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(e => e.Status)
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(e => e.ErrorCode)
            .HasMaxLength(100);

        builder.HasIndex(e => new
        {
            e.Status,
            e.RequestedAtUtc
        });

        builder.HasIndex(e => new
        {
            e.JiraConnectionId,
            e.ConfigurationVersion,
            e.Status
        });

        builder.HasIndex(e => new
        {
            e.JiraEmployeeMappingId,
            e.MappingVersion,
            e.Status
        });

        builder.Property(e => e.RowVersion)
            .IsRowVersion();

        builder.HasOne<JiraConnection>()
            .WithMany()
            .HasForeignKey(e => e.JiraConnectionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<JiraEmployeeMapping>()
            .WithMany()
            .HasForeignKey(e => e.JiraEmployeeMappingId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(e => e.RequestedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
