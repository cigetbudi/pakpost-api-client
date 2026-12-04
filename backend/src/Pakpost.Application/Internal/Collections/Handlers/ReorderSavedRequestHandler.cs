using Mediator;
using Pakpost.Application.Common.Exceptions;
using Pakpost.Application.Common.Interfaces;
using Pakpost.Application.Internal.Collections.Commands;
using Pakpost.Application.Internal.Collections.Services;

namespace Pakpost.Application.Internal.Collections.Handlers;

public sealed class ReorderSavedRequestHandler(
    IWorkspaceRepository workspaces,
    ICollectionRepository collections,
    ISavedRequestRepository requests,
    IUnitOfWork unitOfWork,
    ITransactionManager transactions)
    : IRequestHandler<ReorderSavedRequestCommand>
{
    public async ValueTask<Unit> Handle(ReorderSavedRequestCommand command, CancellationToken ct)
    {
        var ids = command.RequestIds ?? [command.RequestId];
        RequestGroupOrder.Validate(ids, command.TargetRequestId, command.Placement);
        await using var transaction = await transactions.BeginSerializableAsync(ct);
        await SavedRequestsAccess.Check(command.ActorId, command.WorkspaceId,
            command.CollectionId, workspaces, collections, ct, destructive: true);
        var target = await requests.FindInCollectionAsync(command.TargetRequestId, command.CollectionId, ct);
        if (target is null) throw AppException.BadRequest("Target request not found");
        var ordered = await requests.ListForReorderAsync(command.CollectionId, target.FolderId, ct);
        var order = RequestGroupOrder.Plan(ordered.Select(row => row.Id).ToArray(), ids,
            command.TargetRequestId, command.Placement);
        var byId = ordered.ToDictionary(row => row.Id);
        for (var index = 0; index < order.Count; index++) byId[order[index]].Reorder(index + 1);
        await unitOfWork.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Unit.Value;
    }
}
