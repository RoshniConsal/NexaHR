using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Persistence.Configurations.Jira;

public sealed class JiraCachedIssueConfiguration
    : IEntityTypeConfiguration<JiraCachedIssue>
{
    public void Configure(
        EntityTypeBuilder<JiraCachedIssue> builder)
    {
        builder.ToTable("JiraCachedIssues", table =>
        {
            table.HasCheckConstraint(
                "CK_JiraCachedIssues_ConfigurationVersion",
                "[ConfigurationVersion] >= 1");
        });

        builder.HasKey(e => e.Id);

        builder.Property(e => e.JiraIssueId)
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(e => e.IssueKey)
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(e => e.Summary)
            .HasMaxLength(1000)
            .IsRequired();

        builder.Property(e => e.Status)
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(e => e.Priority)
            .HasMaxLength(100);

        builder.Property(e => e.ProjectId)
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(e => e.ProjectKey)
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(e => e.AssigneeAccountId)
            .HasMaxLength(255);

        builder.HasIndex(e => new
        {
            e.JiraSyncRunId,
            e.JiraIssueId
        })
        .IsUnique();

        builder.HasIndex(e => new
        {
            e.JiraSyncRunId,
            e.IssueKey
        })
        .IsUnique();

        builder.HasIndex(e => new
        {
            e.JiraConnectionId,
            e.ConfigurationVersion,
            e.AssigneeAccountId
        });

        builder.Property(e => e.RowVersion)
            .IsRowVersion();

        builder.HasOne<JiraConnection>()
            .WithMany()
            .HasForeignKey(e => e.JiraConnectionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<JiraSyncRun>()
            .WithMany()
            .HasForeignKey(e => e.JiraSyncRunId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
