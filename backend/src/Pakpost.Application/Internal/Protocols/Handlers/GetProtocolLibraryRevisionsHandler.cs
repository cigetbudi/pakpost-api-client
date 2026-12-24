using Mediator;
using Pakpost.Application.Common.Interfaces;
using Pakpost.Application.Common.Security;
using Pakpost.Application.Common.Exceptions;
using Pakpost.Application.Internal.Protocols.DTOs;
using Pakpost.Application.Internal.Protocols.Queries;
using Pakpost.Application.Internal.Protocols.Services;
namespace Pakpost.Application.Internal.Protocols.Handlers;
public sealed class GetProtocolLibraryRevisionsHandler(IWorkspaceRepository workspaces, IProtocolLibraryRepository libraries) : IRequestHandler<GetProtocolLibraryRevisionsQuery, IReadOnlyList<ProtocolLibraryRevisionDto>>
{
    public async ValueTask<IReadOnlyList<ProtocolLibraryRevisionDto>> Handle(GetProtocolLibraryRevisionsQuery query, CancellationToken ct)
    {
        await WorkspacePermissions.RequireAsync(workspaces, query.WorkspaceId, query.ActorId, WorkspacePermissions.CollectionRead, ct);
        ProtocolLibraryRules.RequireProtocol(query.Protocol);
        return await libraries.ListRevisionsAsync(query.WorkspaceId, query.Protocol, ct);
    }
}
