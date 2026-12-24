namespace Pakpost.Domain.Entities;

public sealed class ProtocolLibrary
{
    public Guid WorkspaceId { get; private set; }
    public string Protocol { get; private set; } = "";
    public int Revision { get; private set; }
    public string Ciphertext { get; private set; } = "";
    public string WrappedKey { get; private set; } = "";
    public string MasterKeyId { get; private set; } = "";
    private ProtocolLibrary() { }
    public ProtocolLibrary(Guid workspaceId, string protocol, string ciphertext, string wrappedKey, string masterKeyId)
    {
        WorkspaceId = workspaceId; Protocol = protocol; Replace(ciphertext, wrappedKey, masterKeyId);
    }
    public void Replace(string ciphertext, string wrappedKey, string masterKeyId)
    {
        Ciphertext = ciphertext;
        WrappedKey = wrappedKey;
        MasterKeyId = masterKeyId;
        Revision = checked(Revision + 1);
    }
}
