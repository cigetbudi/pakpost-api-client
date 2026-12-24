using Mediator;
using Pakpost.Application.Internal.Protocols.DTOs;
namespace Pakpost.Application.Internal.Protocols.Commands;
public sealed record SaveProtocolLibraryCommand(Guid ActorId, Guid WorkspaceId, string Protocol, int Revision, string Document) : IRequest<ProtocolLibraryDto>;
