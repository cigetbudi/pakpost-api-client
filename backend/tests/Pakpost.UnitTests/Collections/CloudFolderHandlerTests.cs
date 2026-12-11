using NSubstitute;
using Pakpost.Application.Common.Exceptions;
using Pakpost.Application.Common.Interfaces;
using Pakpost.Application.Internal.Collections.Commands;
using Pakpost.Application.Internal.Collections.Handlers;
using Pakpost.Domain.Entities;
using Pakpost.Domain.Enums;

namespace Pakpost.UnitTests;

public sealed class CloudFolderHandlerTests
{
    [Fact]
    public async Task CreateFolderPersistsOnceForDeveloper()
    {
        var context = MakeContext(WorkspaceAccessRole.Developer);
        var saved = new List<CollectionFolder>();

        context.Folders.ListAsync(context.Collection.Id, Arg.Any<CancellationToken>())
            .Returns(Task.FromResult<IReadOnlyList<CollectionFolder>>([]));

        context.Folders.When(repository => repository.Add(Arg.Any<CollectionFolder>()))
            .Do(call => saved.Add(call.Arg<CollectionFolder>()));

        var handler = new CreateFolderHandler(
            context.Workspaces,
            context.Collections,
            context.Folders,
            context.UnitOfWork,
            context.Transactions);

        var command = new CreateFolderCommand(
            context.ActorId,
            context.WorkspaceId,
            context.Collection.Id,
            null,
            "Authentication");

        var result = await handler.Handle(command, CancellationToken.None);

        Assert.Equal("Authentication", result.Name);
        Assert.Single(saved);

        await context.UnitOfWork.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
        await context.Transaction.Received(1).CommitAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task QaCannotCreateCloudFolderOrPersistChanges()
    {
        var context = MakeContext(WorkspaceAccessRole.QA);
        var handler = new CreateFolderHandler(
            context.Workspaces,
            context.Collections,
            context.Folders,
            context.UnitOfWork,
            context.Transactions);

        var command = new CreateFolderCommand(
            context.ActorId,
            context.WorkspaceId,
            context.Collection.Id,
            null,
            "Restricted");

        var error = await Assert.ThrowsAsync<AppException>(async () =>
        {
            await handler.Handle(command, CancellationToken.None);
        });

        Assert.Equal(403, error.StatusCode);
        context.Folders.DidNotReceive().Add(Arg.Any<CollectionFolder>());
        await context.UnitOfWork.DidNotReceive().SaveChangesAsync(Arg.Any<CancellationToken>());
        await context.Transaction.DidNotReceive().CommitAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task MoveFolderRejectsStaleVersionWithoutSaving()
    {
        var context = MakeContext(WorkspaceAccessRole.Developer);
        var folder = new CollectionFolder(context.Collection.Id, null, "Accounts");

        context.Folders.FindAsync(folder.Id, Arg.Any<CancellationToken>())
            .Returns(Task.FromResult<CollectionFolder?>(folder));

        var handler = new MoveFolderHandler(
            context.Workspaces,
            context.Collections,
            context.Folders,
            context.UnitOfWork,
            context.Transactions,
            Substitute.For<ISavedRequestRepository>());

        var command = new MoveFolderCommand(
            context.ActorId,
            context.WorkspaceId,
            context.Collection.Id,
            folder.Id,
            null,
            999);

        var error = await Assert.ThrowsAsync<AppException>(async () =>
        {
            await handler.Handle(command, CancellationToken.None);
        });

        Assert.Equal(409, error.StatusCode);
        await context.UnitOfWork.DidNotReceive().SaveChangesAsync(Arg.Any<CancellationToken>());
        await context.Transaction.DidNotReceive().CommitAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task DuplicateFolderCopiesTreeAndExamplesWithIndependentIdentities()
    {
        var context = MakeContext(WorkspaceAccessRole.Developer);
        var root = new CollectionFolder(context.Collection.Id, null, "Payments");
        var child = new CollectionFolder(context.Collection.Id, root.Id, "Nested");
        var existing = new CollectionFolder(context.Collection.Id, null, "Payments (copy)");
        IReadOnlyList<CollectionFolder> source = [root, child, existing];
        context.Folders.ListAsync(context.Collection.Id, Arg.Any<CancellationToken>()).Returns(Task.FromResult(source));
        var requests = Substitute.For<ISavedRequestRepository>();
        var revisions = Substitute.For<ISavedRequestRevisionRepository>();
        var cipher = Substitute.For<IEnvironmentValueCipher>();
        cipher.Protect(Arg.Any<string>()).Returns(call => call.Arg<string>());
        var original = new SavedRequest(context.Collection.Id, "Payment", "POST", "https://example.test/",
            "{\"__pakpost_request_meta_v1__\":{\"version\":2,\"headers\":[],\"responseExamples\":[{\"id\":\"old-example\",\"body\":\"{}\"}]}}", "{}", folderId: child.Id);
        IReadOnlyList<MovedFolderRequestReference> refs = [new(original.Id, original.Revision)];
        requests.ListFolderRequestReferencesAsync(context.Collection.Id, Arg.Any<IReadOnlyCollection<Guid>>(), Arg.Any<CancellationToken>()).Returns(Task.FromResult(refs));
        requests.FindInCollectionAsync(original.Id, context.Collection.Id, Arg.Any<CancellationToken>()).Returns(Task.FromResult<SavedRequest?>(original));
        var addedFolders = new List<CollectionFolder>();
        var addedRequests = new List<SavedRequest>();
        context.Folders.When(r => r.Add(Arg.Any<CollectionFolder>())).Do(c => addedFolders.Add(c.Arg<CollectionFolder>()));
        requests.When(r => r.Add(Arg.Any<SavedRequest>())).Do(c => addedRequests.Add(c.Arg<SavedRequest>()));
        var handler = new DuplicateFolderHandler(context.Workspaces, context.Collections, context.Folders,
            requests, revisions, cipher, context.UnitOfWork, context.Transactions);
        var result = await handler.Handle(new DuplicateFolderCommand(context.ActorId, context.WorkspaceId,
            context.Collection.Id, root.Id, root.Version), CancellationToken.None);
        Assert.Equal("Payments (copy 2)", result.Name);
        Assert.Equal(2, addedFolders.Count);
        var nested = Assert.Single(addedFolders.Where(f => f.ParentFolderId == result.Id));
        var copied = Assert.Single(addedRequests);
        Assert.Equal(nested.Id, copied.FolderId);
        Assert.NotEqual(original.Id, copied.Id);
        Assert.DoesNotContain("old-example", copied.HeadersJson);
        Assert.Contains("old-example", original.HeadersJson);
        Assert.Equal(original.Body, copied.Body);
        revisions.Received(1).Add(Arg.Any<SavedRequestRevision>());
        await context.UnitOfWork.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
        await context.Transaction.Received(1).CommitAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task DuplicateFolderRejectsQaBeforeSaving()
    {
        var context = MakeContext(WorkspaceAccessRole.QA);
        var handler = new DuplicateFolderHandler(context.Workspaces, context.Collections, context.Folders,
            Substitute.For<ISavedRequestRepository>(), Substitute.For<ISavedRequestRevisionRepository>(),
            Substitute.For<IEnvironmentValueCipher>(), context.UnitOfWork, context.Transactions);
        var error = await Assert.ThrowsAsync<AppException>(async () =>
        {
            await handler.Handle(new DuplicateFolderCommand(context.ActorId, context.WorkspaceId,
                context.Collection.Id, Guid.NewGuid(), 1), CancellationToken.None);
        });
        Assert.Equal(403, error.StatusCode);
        context.Folders.DidNotReceive().Add(Arg.Any<CollectionFolder>());
        await context.UnitOfWork.DidNotReceive().SaveChangesAsync(Arg.Any<CancellationToken>());
        await context.Transaction.DidNotReceive().CommitAsync(Arg.Any<CancellationToken>());
    }

    private static TestContext MakeContext(WorkspaceAccessRole role)
    {
        var workspaceId = Guid.NewGuid();
        var actorId = Guid.NewGuid();
        var collection = new Collection(workspaceId, "API", actorId);
        var workspaces = Substitute.For<IWorkspaceRepository>();
        var collections = Substitute.For<ICollectionRepository>();
        var folders = Substitute.For<ICollectionFolderRepository>();
        var unitOfWork = Substitute.For<IUnitOfWork>();
        var transactions = Substitute.For<ITransactionManager>();
        var transaction = Substitute.For<ITransactionScope>();

        transactions.BeginSerializableAsync(Arg.Any<CancellationToken>())
            .Returns(Task.FromResult(transaction));

        transaction.CommitAsync(Arg.Any<CancellationToken>())
            .Returns(Task.CompletedTask);

        workspaces.FindMemberAsync(workspaceId, actorId, Arg.Any<CancellationToken>())
            .Returns(Task.FromResult<WorkspaceMember?>(
                new WorkspaceMember(workspaceId, actorId, WorkspaceRole.Member, [role])));

        collections.ExistsInWorkspaceAsync(collection.Id, workspaceId, Arg.Any<CancellationToken>())
            .Returns(Task.FromResult(true));

        unitOfWork.SaveChangesAsync(Arg.Any<CancellationToken>())
            .Returns(Task.FromResult(1));

        return new TestContext(
            workspaceId,
            actorId,
            collection,
            workspaces,
            collections,
            folders,
            unitOfWork,
            transactions,
            transaction);
    }

    private sealed record TestContext(
        Guid WorkspaceId,
        Guid ActorId,
        Collection Collection,
        IWorkspaceRepository Workspaces,
        ICollectionRepository Collections,
        ICollectionFolderRepository Folders,
        IUnitOfWork UnitOfWork,
        ITransactionManager Transactions,
        ITransactionScope Transaction);
}
