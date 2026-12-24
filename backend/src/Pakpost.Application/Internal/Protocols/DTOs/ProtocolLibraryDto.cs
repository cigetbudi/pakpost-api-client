namespace Pakpost.Application.Internal.Protocols.DTOs;
public sealed record ProtocolLibraryDto(int Revision, string Document);
public sealed record ProtocolLibraryRevisionDto(int Revision, DateTimeOffset? ArchivedAt, bool Current);
