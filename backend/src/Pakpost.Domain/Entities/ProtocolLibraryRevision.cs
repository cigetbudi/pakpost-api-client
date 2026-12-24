namespace Pakpost.Domain.Entities;

public sealed class ProtocolLibraryRevision
{
    public Guid WorkspaceId { get; private set; }
    public string Protocol { get; private set; } = "";
    public int Revision { get; private set; }
    public string Ciphertext { get; private set; } = "";
    public string WrappedKey { get; private set; } = "";
    public string MasterKeyId { get; private set; } = "";
    public DateTimeOffset ArchivedAt { get; private set; }
    private ProtocolLibraryRevision() { }
    public ProtocolLibraryRevision(ProtocolLibrary source)
    {
        WorkspaceId = source.WorkspaceId; Protocol = source.Protocol; Revision = source.Revision;
        Ciphertext = source.Ciphertext; WrappedKey = source.WrappedKey; MasterKeyId = source.MasterKeyId;
        ArchivedAt = DateTimeOffset.UtcNow;
    }
}
