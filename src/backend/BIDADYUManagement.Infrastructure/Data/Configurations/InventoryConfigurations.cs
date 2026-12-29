using BIDADYUManagement.Domain.Entities.Auth;
using BIDADYUManagement.Domain.Entities.Inventory;
using BIDADYUManagement.Domain.Entities.System;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BIDADYUManagement.Infrastructure.Data.Configurations;

public class AssetConfiguration : IEntityTypeConfiguration<Asset>
{
    public void Configure(EntityTypeBuilder<Asset> builder)
    {
        builder.HasIndex(a => a.Tag).IsUnique();
        builder.HasIndex(a => a.Category);
        builder.HasOne(a => a.Computer).WithMany().HasForeignKey(a => a.ComputerId).IsRequired(false).OnDelete(DeleteBehavior.SetNull);
        builder.HasMany(a => a.Events).WithOne().HasForeignKey(e => e.AssetId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class StockItemConfiguration : IEntityTypeConfiguration<StockItem>
{
    public void Configure(EntityTypeBuilder<StockItem> builder) =>
        builder.HasMany(s => s.Movements).WithOne().HasForeignKey(m => m.StockItemId).OnDelete(DeleteBehavior.Cascade);
}

public class TicketCommentConfiguration : IEntityTypeConfiguration<TicketComment>
{
    public void Configure(EntityTypeBuilder<TicketComment> builder) =>
        builder.HasOne<Notification>().WithMany().HasForeignKey(c => c.NotificationId).OnDelete(DeleteBehavior.Cascade);
}

public class TicketFieldsConfiguration : IEntityTypeConfiguration<Notification>
{
    public void Configure(EntityTypeBuilder<Notification> builder)
    {
        builder.Property(n => n.Priority).HasDefaultValue("Normal");
        builder.HasOne<User>().WithMany().HasForeignKey(n => n.AssignedToId).IsRequired(false).OnDelete(DeleteBehavior.SetNull);
    }
}
