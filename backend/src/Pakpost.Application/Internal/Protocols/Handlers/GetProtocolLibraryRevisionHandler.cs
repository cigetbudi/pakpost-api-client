using Mediator;
using Pakpost.Application.Common.Interfaces;
using Pakpost.Application.Common.Security;
using Pakpost.Application.Common.Exceptions;
using Pakpost.Application.Internal.Protocols.DTOs;
using Pakpost.Application.Internal.Protocols.Queries;
using Pakpost.Application.Internal.Protocols.Services;
namespace Pakpost.Application.Internal.Protocols.Handlers;
public sealed class GetProtocolLibraryRevisionHandler(IWorkspaceRepository workspaces, IProtocolLibraryRepository libraries) : IRequestHandler<GetProtocolLibraryRevisionQuery, ProtocolLibraryDto>
{
    public async ValueTask<ProtocolLibraryDto> Handle(GetProtocolLibraryRevisionQuery query, CancellationToken ct)
    {
        var member = await WorkspacePermissions.RequireAsync(workspaces, query.WorkspaceId, query.ActorId, WorkspacePermissions.CollectionRead, ct);
        ProtocolLibraryRules.RequireProtocol(query.Protocol);
        if (query.Revision <= 0) throw AppException.BadRequest("Invalid revision");
        var saved = await libraries.ReadRevisionAsync(query.WorkspaceId, query.Protocol, query.Revision, ct) ?? throw AppException.NotFound("Protocol revision not found");
        return ProtocolLibrarySecretAccess.ForReader(saved, WorkspacePermissions.Can(member, WorkspacePermissions.EnvironmentSecretRead));
    }
}
