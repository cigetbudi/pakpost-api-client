using Mediator;
using Pakpost.Application.Internal.Protocols.DTOs;
namespace Pakpost.Application.Internal.Protocols.Queries;
public sealed record GetProtocolLibraryQuery(Guid ActorId, Guid WorkspaceId, string Protocol) : IRequest<ProtocolLibraryDto>;
