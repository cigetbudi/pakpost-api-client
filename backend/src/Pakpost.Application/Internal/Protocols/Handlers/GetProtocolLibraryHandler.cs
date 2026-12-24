using Mediator;
using Pakpost.Application.Common.Interfaces;
using Pakpost.Application.Common.Security;
using Pakpost.Application.Internal.Protocols.DTOs;
using Pakpost.Application.Internal.Protocols.Queries;
using Pakpost.Application.Internal.Protocols.Services;
namespace Pakpost.Application.Internal.Protocols.Handlers;
public sealed class GetProtocolLibraryHandler(IWorkspaceRepository workspaces, IProtocolLibraryRepository libraries)
    : IRequestHandler<GetProtocolLibraryQuery, ProtocolLibraryDto>
{
    public async ValueTask<ProtocolLibraryDto> Handle(GetProtocolLibraryQuery query, CancellationToken ct)
    {
        var member = await WorkspacePermissions.RequireAsync(workspaces, query.WorkspaceId, query.ActorId, WorkspacePermissions.CollectionRead, ct);
        ProtocolLibraryRules.RequireProtocol(query.Protocol);
        var saved = await libraries.ReadAsync(query.WorkspaceId, query.Protocol, ct) ?? new(0, ProtocolLibraryRules.Empty(query.Protocol));
        return ProtocolLibrarySecretAccess.ForReader(saved, WorkspacePermissions.Can(member, WorkspacePermissions.EnvironmentSecretRead));
    }
}
