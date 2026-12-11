using System.Text.Json.Nodes;
using Mediator;
using Pakpost.Application.Common.Exceptions;
using Pakpost.Application.Common.Interfaces;
using Pakpost.Application.Common.Security;
using Pakpost.Application.Internal.Collections.Commands;
using Pakpost.Application.Internal.Collections.DTOs;
using Pakpost.Application.Internal.Collections.Services;
using Pakpost.Domain.Entities;

namespace Pakpost.Application.Internal.Collections.Handlers;

public sealed class DuplicateFolderHandler(
    IWorkspaceRepository workspaces,
    ICollectionRepository collections,
    ICollectionFolderRepository folders,
    ISavedRequestRepository requests,
    ISavedRequestRevisionRepository revisions,
    IEnvironmentValueCipher cipher,
    IUnitOfWork unitOfWork,
    ITransactionManager transactions) : IRequestHandler<DuplicateFolderCommand, FolderDto>
{
    public async ValueTask<FolderDto> Handle(DuplicateFolderCommand command, CancellationToken ct)
    {
        await using var transaction = await transactions.BeginSerializableAsync(ct);
        await CloudFolderRules.CheckAccess(command.ActorId, command.WorkspaceId, command.CollectionId,
            true, workspaces, collections, ct);
        var original = await folders.ListAsync(command.CollectionId, ct);
        var source = original.SingleOrDefault(f => f.Id == command.FolderId);
        if (source is null) throw AppException.NotFound("Folder not found");
        if (command.ExpectedVersion <= 0 || source.Version != command.ExpectedVersion)
            throw AppException.Conflict("Folder changed: reload first");
        var subtree = CloudFolderRules.ExpandSubtrees(original, new[] { source.Id });
        if (original.Count + subtree.Count > 500) throw AppException.BadRequest("Folder limit: 500 per collection");
        var references = await requests.ListFolderRequestReferencesAsync(command.CollectionId, subtree, ct);
        if (references.Count > 100) throw AppException.BadRequest("Duplicate limit: 100 saved requests per operation");
        // Resolve only this subtree's payloads; the serializable transaction protects the
        // source snapshot. No partial folder/request creation is committed on failure.
        var sourceRequests = new List<SavedRequest>();
        foreach (var reference in references)
        {
            var request = await requests.FindInCollectionAsync(reference.Id, command.CollectionId, ct);
            if (request is null || request.Revision != reference.Revision || request.FolderId is not Guid folderId || !subtree.Contains(folderId))
                throw AppException.Conflict("Source requests changed: reload first");
            sourceRequests.Add(request);
        }
        var siblingNames = original.Where(f => f.ParentFolderId == source.ParentFolderId)
            .Select(f => f.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var name = CopyName(source.Name, siblingNames);
        var byParent = original.ToLookup(f => f.ParentFolderId);
        var all = original.ToList();
        var copies = new Dictionary<Guid, CollectionFolder>();
        CollectionFolder CopyTree(CollectionFolder old, Guid? parent, string copyName)
        {
            CloudFolderRules.ValidatePlacement(all, command.CollectionId, parent, copyName);
            var copy = new CollectionFolder(command.CollectionId, parent, copyName);
            copies.Add(old.Id, copy);
            all.Add(copy);
            folders.Add(copy);
            foreach (var child in byParent[old.Id]) CopyTree(child, copy.Id, child.Name);
            return copy;
        }
        var root = CopyTree(source, source.ParentFolderId, name);
        foreach (var old in sourceRequests.OrderBy(r => r.SortOrder).ThenBy(r => r.Id))
        {
            var headers = CopyHeaders(old.HeadersJson);
            SavedHeaderPolicy.EnsureSafe(headers);
            var copy = new SavedRequest(command.CollectionId, old.Name, old.Method, old.Url,
                headers, old.Body, old.BodyMode, old.ContentType, old.FormFieldsJson,
                old.PreRequestScript, old.PostResponseScript, copies[old.FolderId!.Value].Id);
            copy.Reorder(old.SortOrder);
            requests.Add(copy);
            revisions.Add(SavedRequestHistoryCodec.Capture(copy, command.ActorId, "created", cipher));
        }
        await unitOfWork.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return CloudFolderRules.ToDto(root);
    }

    private static string CopyName(string source, HashSet<string> names)
    {
        for (var i = 1; ; i++)
        {
            var suffix = i == 1 ? " (copy)" : $" (copy {i})";
            var name = source[..Math.Min(source.Length, 120 - suffix.Length)] + suffix;
            if (!names.Contains(name)) return name;
        }
    }

    private static string CopyHeaders(string source)
    {
        // Never copy literal credentials from legacy stored headers. Keep the
        // remaining request metadata and assign independent example identifiers.
        var headers = SavedHeaderPolicy.RedactLegacyCredentials(source);
        var root = JsonNode.Parse(headers) as JsonObject ?? throw AppException.BadRequest("Invalid saved headers");
        if (root["__pakpost_request_meta_v1__"] is JsonObject metadata && metadata["responseExamples"] is JsonArray examples)
            foreach (var example in examples.OfType<JsonObject>()) example["id"] = Guid.NewGuid().ToString();
        return root.ToJsonString();
    }
}
