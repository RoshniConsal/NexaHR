using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Persistence.Configurations.Leave;

public sealed class LeaveTypePolicyVersionConfiguration
    : IEntityTypeConfiguration<LeaveTypePolicyVersion>
{
    public void Configure(
        EntityTypeBuilder<LeaveTypePolicyVersion> builder)
    {
        builder.ToTable(
            "LeaveTypePolicyVersions",
            table =>
            {
                table.HasCheckConstraint(
                    "CK_LeaveTypePolicyVersions_VersionNumber",
                    "[VersionNumber] > 0");

                table.HasCheckConstraint(
                    "CK_LeaveTypePolicyVersions_Name",
                    "LEN(LTRIM(RTRIM([Name]))) > 0");

                table.HasCheckConstraint(
                    "CK_LeaveTypePolicyVersions_NormalizedName",
                    "LEN(LTRIM(RTRIM([NormalizedName]))) > 0");

                table.HasCheckConstraint(
                    "CK_LeaveTypePolicyVersions_ChangeReason",
                    "LEN(LTRIM(RTRIM([ChangeReason]))) > 0");
            });

        builder.HasKey(x => x.Id);

        builder.Property(x => x.Name)
            .HasMaxLength(150)
            .IsRequired();

        builder.Property(x => x.NormalizedName)
            .HasMaxLength(150)
            .IsRequired();

        builder.Property(x => x.Description)
            .HasMaxLength(500);

        builder.Property(x => x.ChangeReason)
            .HasMaxLength(500)
            .IsRequired();

        builder.Property(x => x.CreatedAtUtc)
            .IsRequired();

        builder.HasIndex(x => new
        {
            x.LeaveTypeId,
            x.VersionNumber
        })
        .IsUnique();

        builder.HasOne(x => x.LeaveType)
            .WithMany()
            .HasForeignKey(x => x.LeaveTypeId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.CreatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
