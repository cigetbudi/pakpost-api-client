using Mediator;
using Pakpost.Application.Internal.Protocols.DTOs;
namespace Pakpost.Application.Internal.Protocols.Queries;
public sealed record GetProtocolLibraryRevisionsQuery(Guid ActorId, Guid WorkspaceId, string Protocol) : IRequest<IReadOnlyList<ProtocolLibraryRevisionDto>>;
