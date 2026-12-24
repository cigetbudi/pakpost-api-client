using Pakpost.Domain.Entities;
using Pakpost.Infrastructure.Services;

namespace Pakpost.Infrastructure.Persistence;
public sealed partial class PakpostDbContext
{
    internal async Task<ProtocolLibraryEnvelope> ProtectProtocolLibraryAsync(Guid workspaceId, string protocol, int revision, string document, CancellationToken ct)
    {
        // Verify that the configured master can still open the existing workspace key.
        // The workspace DEK is never used to encrypt the protocol document or wrap its key.
        await GetWorkspaceKeyAsync(workspaceId, ct);
        return _cryptography!.ProtectProtocolLibrary(workspaceId, protocol, revision, document);
    }
    internal string UnprotectProtocolLibrary(ProtocolLibraryRevision row) =>
        _cryptography!.UnprotectProtocolLibrary(row.WorkspaceId, row.Protocol, row.Revision,
            new(row.MasterKeyId, row.WrappedKey, row.Ciphertext));
    internal string UnprotectProtocolLibrary(ProtocolLibrary row) =>
        _cryptography!.UnprotectProtocolLibrary(row.WorkspaceId, row.Protocol, row.Revision,
            new(row.MasterKeyId, row.WrappedKey, row.Ciphertext));
}
