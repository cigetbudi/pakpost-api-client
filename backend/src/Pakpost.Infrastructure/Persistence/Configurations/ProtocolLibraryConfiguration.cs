using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Pakpost.Domain.Entities;

namespace Pakpost.Infrastructure.Persistence.Configurations;
public sealed class ProtocolLibraryConfiguration : IEntityTypeConfiguration<ProtocolLibrary>
{
    public void Configure(EntityTypeBuilder<ProtocolLibrary> builder)
    {
        builder.ToTable("protocol_libraries", "collection");
        builder.HasKey(x => new { x.WorkspaceId, x.Protocol });
        builder.Property(x => x.Protocol).HasMaxLength(16);
        builder.Property(x => x.Revision).IsConcurrencyToken();
        builder.Property(x => x.MasterKeyId).HasMaxLength(100).IsRequired();
        builder.Property(x => x.WrappedKey).HasColumnType("text").IsRequired();
        builder.Property(x => x.Ciphertext).HasColumnType("text").IsRequired();
        builder.HasOne<Workspace>().WithMany().HasForeignKey(x => x.WorkspaceId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class ProtocolLibraryRevisionConfiguration : IEntityTypeConfiguration<ProtocolLibraryRevision>
{
    public void Configure(EntityTypeBuilder<ProtocolLibraryRevision> builder)
    {
        builder.ToTable("protocol_library_revisions", "collection");
        builder.HasKey(x => new { x.WorkspaceId, x.Protocol, x.Revision });
        builder.Property(x => x.Protocol).HasMaxLength(16);
        builder.Property(x => x.MasterKeyId).HasMaxLength(100).IsRequired();
        builder.Property(x => x.WrappedKey).HasColumnType("text").IsRequired();
        builder.Property(x => x.Ciphertext).HasColumnType("text").IsRequired();
        builder.HasOne<ProtocolLibrary>().WithMany().HasForeignKey(x => new { x.WorkspaceId, x.Protocol }).HasConstraintName("FK_protocol_library_revisions_protocol_libraries").OnDelete(DeleteBehavior.Cascade);
    }
}
