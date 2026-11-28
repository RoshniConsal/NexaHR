using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Activation;

public sealed class OnboardingTaskConfiguration
    : IEntityTypeConfiguration<OnboardingTask>
{
    public void Configure(
        EntityTypeBuilder<OnboardingTask> builder)
    {
        builder.ToTable(
            "OnboardingTasks",
            table =>
            {
                table.HasCheckConstraint(
                    "CK_OnboardingTask_Version",
                    "[TaskVersion] >= 1");

                table.HasCheckConstraint(
                    "CK_OnboardingTask_Status",
                    "[Status] IN ('Pending', 'Completed')");

                table.HasCheckConstraint(
                    "CK_OnboardingTask_OwnerRole",
                    "[OwnerRole] IN ('Employee', 'HRManager')");

                table.HasCheckConstraint(
                    "CK_OnboardingTask_Type",
                    "[TaskType] IN (" +
                    "'ProfileCompletion', " +
                    "'PolicyAcknowledgement', " +
                    "'EquipmentProvision', " +
                    "'TeamInduction', " +
                    "'ExternalAccountConfirmation')");

                table.HasCheckConstraint(
                    "CK_OnboardingTask_Completion",
                    "([Status] = 'Pending' AND " +
                    "[CompletedByUserId] IS NULL AND " +
                    "[CompletedAtUtc] IS NULL AND " +
                    "[CompletionNote] IS NULL) OR " +
                    "([Status] = 'Completed' AND " +
                    "[CompletedByUserId] IS NOT NULL AND " +
                    "[CompletedAtUtc] IS NOT NULL AND " +
                    "[CompletedAtUtc] >= [CreatedAtUtc])");

                table.HasCheckConstraint(
                    "CK_OnboardingTask_PolicyVersion",
                    "([TaskType] = 'PolicyAcknowledgement' AND " +
                    "[PolicyVersionId] IS NOT NULL) OR " +
                    "([TaskType] <> 'PolicyAcknowledgement' AND " +
                    "[PolicyVersionId] IS NULL AND " +
                    "[PolicyAcknowledgementId] IS NULL)");

                table.HasCheckConstraint(
                    "CK_OnboardingTask_PolicyEvidence",
                    "([Status] = 'Pending' AND " +
                    "[PolicyAcknowledgementId] IS NULL) OR " +
                    "([Status] = 'Completed' AND " +
                    "([TaskType] <> 'PolicyAcknowledgement' OR " +
                    "[PolicyAcknowledgementId] IS NOT NULL))");

                table.HasCheckConstraint(
                    "CK_OnboardingTask_Ownership",
                    "([TaskType] IN (" +
                    "'ProfileCompletion', 'PolicyAcknowledgement') " +
                    "AND [OwnerRole] = 'Employee' " +
                    "AND [AssignedUserId] IS NOT NULL) OR " +
                    "([TaskType] IN (" +
                    "'EquipmentProvision', 'TeamInduction', " +
                    "'ExternalAccountConfirmation') " +
                    "AND [OwnerRole] = 'HRManager')");
            });

        builder.HasKey(x => x.Id);

        builder.Property(x => x.TaskKey)
            .HasMaxLength(150)
            .IsRequired();

        builder.Property(x => x.TaskType)
            .HasMaxLength(50)
            .IsRequired();

        builder.Property(x => x.Title)
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(x => x.Description)
            .HasMaxLength(2000)
            .IsRequired();

        builder.Property(x => x.OwnerRole)
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(x => x.Status)
            .HasMaxLength(30)
            .IsRequired();

        builder.Property(x => x.CompletionNote)
            .HasMaxLength(2000);

        builder.Property(x => x.RowVersion)
            .IsRowVersion();

        builder.HasIndex(x => new
        {
            x.EmployeeId,
            x.TaskKey,
            x.TaskVersion
        })
        .IsUnique();

        builder.HasIndex(x => new
        {
            x.EmployeeId,
            x.Status
        });

        builder.HasIndex(x => new
        {
            x.OwnerRole,
            x.Status,
            x.DueDate
        });

        builder.HasOne<Employee>()
            .WithMany()
            .HasForeignKey(x => x.EmployeeId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<EmployeeActivation>()
            .WithMany()
            .HasForeignKey(x => x.ActivationId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.AssignedUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<HrPolicyVersion>()
            .WithMany()
            .HasForeignKey(x => x.PolicyVersionId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<PolicyAcknowledgement>()
            .WithMany()
            .HasForeignKey(x => x.PolicyAcknowledgementId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.CreatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.CompletedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
