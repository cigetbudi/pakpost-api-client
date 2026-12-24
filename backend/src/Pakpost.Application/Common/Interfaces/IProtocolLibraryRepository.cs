using Pakpost.Application.Internal.Protocols.DTOs;
namespace Pakpost.Application.Common.Interfaces;
public interface IProtocolLibraryRepository
{
    Task<ProtocolLibraryDto?> ReadAsync(Guid workspaceId, string protocol, CancellationToken ct);
    Task<IReadOnlyList<ProtocolLibraryRevisionDto>> ListRevisionsAsync(Guid workspaceId, string protocol, CancellationToken ct);
    Task<ProtocolLibraryDto?> ReadRevisionAsync(Guid workspaceId, string protocol, int revision, CancellationToken ct);
    Task<ProtocolLibraryDto> ReplaceAsync(Guid workspaceId, string protocol, int revision, string document, CancellationToken ct);
}
