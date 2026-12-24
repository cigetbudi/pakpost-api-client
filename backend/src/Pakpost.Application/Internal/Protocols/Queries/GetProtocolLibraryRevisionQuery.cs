using Mediator;
using Pakpost.Application.Internal.Protocols.DTOs;
namespace Pakpost.Application.Internal.Protocols.Queries;
public sealed record GetProtocolLibraryRevisionQuery(Guid ActorId, Guid WorkspaceId, string Protocol, int Revision) : IRequest<ProtocolLibraryDto>;
