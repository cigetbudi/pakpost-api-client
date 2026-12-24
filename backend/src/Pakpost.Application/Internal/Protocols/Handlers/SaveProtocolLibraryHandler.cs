using Mediator;
using Pakpost.Application.Common.Interfaces;
using Pakpost.Application.Common.Security;
using Pakpost.Application.Internal.Protocols.Commands;
using Pakpost.Application.Internal.Protocols.DTOs;
using Pakpost.Application.Internal.Protocols.Services;
using Pakpost.Application.Common.Exceptions;
namespace Pakpost.Application.Internal.Protocols.Handlers;
public sealed class SaveProtocolLibraryHandler(IWorkspaceRepository workspaces, IProtocolLibraryRepository libraries, ITransactionManager transactions)
    : IRequestHandler<SaveProtocolLibraryCommand, ProtocolLibraryDto>
{
    public async ValueTask<ProtocolLibraryDto> Handle(SaveProtocolLibraryCommand cmd, CancellationToken ct)
    {
        await using var transaction = await transactions.BeginSerializableAsync(ct);
        var member = await WorkspacePermissions.RequireAsync(workspaces, cmd.WorkspaceId, cmd.ActorId, WorkspacePermissions.CollectionWrite, ct);
        if (cmd.Revision < 0) throw AppException.BadRequest("Invalid revision");
        ProtocolLibraryRules.Validate(cmd.Protocol, cmd.Document, allowRedacted: true);
        var current = await libraries.ReadAsync(cmd.WorkspaceId, cmd.Protocol, ct);
        if ((current?.Revision ?? 0) != cmd.Revision) throw AppException.Conflict("Cloud collections changed. Reload before saving.");
        var canReadSecrets = WorkspacePermissions.Can(member, WorkspacePermissions.EnvironmentSecretRead);
        var document = ProtocolLibrarySecretAccess.PrepareWrite(cmd.Protocol, cmd.Document, current, canReadSecrets);
        var result = await libraries.ReplaceAsync(cmd.WorkspaceId, cmd.Protocol, cmd.Revision, document, ct);
        await transaction.CommitAsync(ct);
        return ProtocolLibrarySecretAccess.ForReader(result, canReadSecrets);
    }
}
