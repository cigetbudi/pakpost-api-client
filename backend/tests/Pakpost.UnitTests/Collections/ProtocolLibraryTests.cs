using System.Text.Json;
using NSubstitute;
using Pakpost.Application.Common.Exceptions;
using Pakpost.Application.Common.Interfaces;
using Pakpost.Application.Internal.Protocols.Commands;
using Pakpost.Application.Internal.Protocols.DTOs;
using Pakpost.Application.Internal.Protocols.Handlers;
using Pakpost.Application.Internal.Protocols.Queries;
using Pakpost.Application.Internal.Protocols.Services;
using Pakpost.Domain.Entities;
using Pakpost.Domain.Enums;

namespace Pakpost.UnitTests;

public sealed class ProtocolLibraryTests
{
    private static string Document(string token = "{{token}}", string headers = "{}", string url = "https://example.test/graphql") => JsonSerializer.Serialize(new
    {
        version = 1, protocol = "graphql",
        requests = new[] { new { id = "r1", name = "Demo", collection = "Demo", folder = "", url, headers, query = "query { ping }", variables = "{}", operation = "", mode = "http", token } },
        collections = new[] { new { id = "c1", name = "Demo", parentCollectionId = (string?)null, sortOrder = 1, folders = Array.Empty<string[]>() } }
    });
    [Fact]
    public void OnlyProtocolTemplatesAndReferencesAreAccepted()
    {
        ProtocolLibraryRules.Validate("graphql", Document());
        Assert.Throws<AppException>(() => ProtocolLibraryRules.Validate("graphql", Document(token: "literal")));
        Assert.Throws<AppException>(() => ProtocolLibraryRules.Validate("graphql", Document(headers: "{\"X-Secret\":\"literal\"}")));
        Assert.Throws<AppException>(() => ProtocolLibraryRules.Validate("graphql", Document(url: "https://user:pass@example.test")));
        Assert.Throws<AppException>(() => ProtocolLibraryRules.Validate("graphql", Document(url: "https://example.test?token=literal")));
        Assert.Throws<AppException>(() => ProtocolLibraryRules.Validate("grpc", Document()));
        Assert.Throws<AppException>(() => ProtocolLibraryRules.Validate("graphql", Document().Replace("\"version\":1", "\"version\":1,\"response\":{}")));
    }
    [Fact]
    public void VersionTwoAcceptsOnlyBoundedExplicitResponseExamples()
    {
        var document = Document().Replace("\"version\":1", "\"version\":2").Replace("\"mode\":\"http\"", "\"mode\":\"http\",\"responseExamples\":[{\"id\":\"e1\",\"name\":\"Example\",\"label\":\"HTTP 200\",\"body\":\"pong\",\"statusCode\":200}]");
        ProtocolLibraryRules.Validate("graphql", document);
        Assert.Throws<AppException>(() => ProtocolLibraryRules.Validate("graphql", document.Replace("\"version\":2", "\"version\":1")));
        Assert.Throws<AppException>(() => ProtocolLibraryRules.Validate("graphql", document.Replace("\"statusCode\":200", "\"statusCode\":700")));
        Assert.Throws<AppException>(() => ProtocolLibraryRules.Validate("graphql", document.Replace("\"body\":\"pong\"", "\"body\":\"pong\",\"headers\":{}")));
    }
    [Fact]
    public void VersionFourValidatesCollectionDefaultsAndRejectsSecrets()
    {
        const string document = """
        {"version":4,"protocol":"graphql","requests":[],"collections":[{"id":"c1","name":"Demo","parentCollectionId":null,"sortOrder":1,"folders":[],"variables":[{"key":"base_url","value":"https://example.test","isSecret":false},{"key":"api_token","value":"","isSecret":true}]}]}
        """;
        ProtocolLibraryRules.Validate("graphql", document);
        Assert.Throws<AppException>(() => ProtocolLibraryRules.Validate("graphql", document.Replace("\"value\":\"\"", "\"value\":\"literal\"")));
        Assert.Throws<AppException>(() => ProtocolLibraryRules.Validate("graphql", document.Replace("\"version\":4", "\"version\":3")));
        Assert.Throws<AppException>(() => ProtocolLibraryRules.Validate("graphql", document.Replace("\"api_token\"", "\"BASE_URL\"")));
    }
    [Fact]
    public void VersionFiveProtectedDefaultsArePreservedAndRedactedForRestrictedReaders()
    {
        const string incoming = """
        {"version":5,"protocol":"graphql","requests":[],"collections":[{"id":"c1","name":"Demo","parentCollectionId":null,"sortOrder":1,"folders":[],"variables":[{"key":"base_url","value":"https://example.test","isSecret":false},{"key":"api_token","value":"test-only-secret","isSecret":false}]}]}
        """;
        var stored = ProtocolLibrarySecretAccess.PrepareWrite("graphql", incoming, null, true);
        var current = new ProtocolLibraryDto(1, stored);
        Assert.Contains("test-only-secret", ProtocolLibrarySecretAccess.ForReader(current, true).Document);
        var restricted = ProtocolLibrarySecretAccess.ForReader(current, false).Document;
        Assert.DoesNotContain("test-only-secret", restricted);
        Assert.Contains("isRedacted", restricted);
        Assert.Contains("https://example.test", restricted);
        Assert.Throws<AppException>(() => ProtocolLibraryRules.Validate("graphql", restricted));
        var updated = ProtocolLibrarySecretAccess.PrepareWrite("graphql", restricted.Replace("https://example.test", "https://new.test"), current, false);
        Assert.Contains("test-only-secret", updated);
        Assert.DoesNotContain("isRedacted", updated);
        Assert.Throws<AppException>(() => ProtocolLibrarySecretAccess.PrepareWrite("graphql", restricted.Replace("c1", "c2"), current, false));
        Assert.Throws<AppException>(() => ProtocolLibrarySecretAccess.PrepareWrite("graphql", ProtocolLibraryRules.Empty("graphql"), current, true));
    }
    [Fact]
    public async Task RestrictedWriterPreservesSecretAndCannotReadItThroughSaveOrHistory()
    {
        var workspace = Guid.NewGuid(); var actor = Guid.NewGuid(); var owner = Guid.NewGuid();
        var workspaces = Substitute.For<IWorkspaceRepository>(); var libs = Substitute.For<IProtocolLibraryRepository>();
        workspaces.FindMemberAsync(workspace, actor, Arg.Any<CancellationToken>()).Returns(Task.FromResult<WorkspaceMember?>(new WorkspaceMember(workspace, actor, WorkspaceRole.Member, [WorkspaceAccessRole.Developer])));
        workspaces.FindMemberAsync(workspace, owner, Arg.Any<CancellationToken>()).Returns(Task.FromResult<WorkspaceMember?>(new WorkspaceMember(workspace, owner, WorkspaceRole.Member, [WorkspaceAccessRole.TeamLead])));
        const string document = """
        {"version":5,"protocol":"graphql","requests":[],"collections":[{"id":"c1","name":"Demo","parentCollectionId":null,"sortOrder":1,"folders":[],"variables":[{"key":"api_token","value":"test-only-secret","isSecret":true}]}]}
        """;
        libs.ReadAsync(workspace, "graphql", Arg.Any<CancellationToken>()).Returns(Task.FromResult<ProtocolLibraryDto?>(new(1, document)));
        libs.ReadRevisionAsync(workspace, "graphql", 1, Arg.Any<CancellationToken>()).Returns(Task.FromResult<ProtocolLibraryDto?>(new(1, document)));
        var read = new GetProtocolLibraryHandler(workspaces, libs);
        var restricted = await read.Handle(new GetProtocolLibraryQuery(actor, workspace, "graphql"), default);
        Assert.DoesNotContain("test-only-secret", restricted.Document);
        Assert.Contains("test-only-secret", (await read.Handle(new GetProtocolLibraryQuery(owner, workspace, "graphql"), default)).Document);
        var history = new GetProtocolLibraryRevisionHandler(workspaces, libs);
        Assert.DoesNotContain("test-only-secret", (await history.Handle(new GetProtocolLibraryRevisionQuery(actor, workspace, "graphql", 1), default)).Document);
        var tx = Substitute.For<ITransactionManager>();
        tx.BeginSerializableAsync(Arg.Any<CancellationToken>()).Returns(Task.FromResult(Substitute.For<ITransactionScope>()));
        libs.ReplaceAsync(workspace, "graphql", 1, Arg.Any<string>(), Arg.Any<CancellationToken>()).Returns(call => Task.FromResult(new ProtocolLibraryDto(2, call.ArgAt<string>(3))));
        var write = new SaveProtocolLibraryHandler(workspaces, libs, tx);
        var result = await write.Handle(new SaveProtocolLibraryCommand(actor, workspace, "graphql", 1, restricted.Document.Replace("Demo", "Renamed")), default);
        Assert.DoesNotContain("test-only-secret", result.Document);
        await libs.Received(1).ReplaceAsync(workspace, "graphql", 1, Arg.Is<string>(v => v.Contains("test-only-secret") && v.Contains("Renamed") && !v.Contains("isRedacted")), Arg.Any<CancellationToken>());
    }
    [Fact]
    public async Task QaCanReadButCannotWriteAndNonmemberCannotRead()
    {
        var workspace = Guid.NewGuid(); var actor = Guid.NewGuid(); var other = Guid.NewGuid();
        var workspaces = Substitute.For<IWorkspaceRepository>(); var libs = Substitute.For<IProtocolLibraryRepository>();
        workspaces.FindMemberAsync(workspace, actor, Arg.Any<CancellationToken>()).Returns(Task.FromResult<WorkspaceMember?>(new WorkspaceMember(workspace, actor, WorkspaceRole.Member, [WorkspaceAccessRole.QA])));
        workspaces.FindMemberAsync(other, actor, Arg.Any<CancellationToken>()).Returns(Task.FromResult<WorkspaceMember?>(null));
        libs.ReadAsync(workspace, "graphql", Arg.Any<CancellationToken>()).Returns(Task.FromResult<ProtocolLibraryDto?>(new(1, Document())));
        var read = new GetProtocolLibraryHandler(workspaces, libs);
        Assert.Equal(1, (await read.Handle(new GetProtocolLibraryQuery(actor, workspace, "graphql"), default)).Revision);
        var denied = await Assert.ThrowsAsync<AppException>(async () => await read.Handle(new GetProtocolLibraryQuery(actor, other, "graphql"), default));
        Assert.Equal(403, denied.StatusCode);
        libs.ListRevisionsAsync(workspace, "graphql", Arg.Any<CancellationToken>()).Returns(Task.FromResult<IReadOnlyList<ProtocolLibraryRevisionDto>>([new(1, null, true)]));
        libs.ReadRevisionAsync(workspace, "graphql", 1, Arg.Any<CancellationToken>()).Returns(Task.FromResult<ProtocolLibraryDto?>(new(1, Document())));
        var history = new GetProtocolLibraryRevisionsHandler(workspaces, libs);
        var detail = new GetProtocolLibraryRevisionHandler(workspaces, libs);
        Assert.Single(await history.Handle(new GetProtocolLibraryRevisionsQuery(actor, workspace, "graphql"), default));
        Assert.Equal(1, (await detail.Handle(new GetProtocolLibraryRevisionQuery(actor, workspace, "graphql", 1), default)).Revision);
        denied = await Assert.ThrowsAsync<AppException>(async () => await history.Handle(new GetProtocolLibraryRevisionsQuery(actor, other, "graphql"), default));
        Assert.Equal(403, denied.StatusCode);
        denied = await Assert.ThrowsAsync<AppException>(async () => await detail.Handle(new GetProtocolLibraryRevisionQuery(actor, other, "graphql", 1), default));
        Assert.Equal(403, denied.StatusCode);
        await libs.DidNotReceive().ReadRevisionAsync(other, "graphql", 1, Arg.Any<CancellationToken>());
        var tx = Substitute.For<ITransactionManager>();
        tx.BeginSerializableAsync(Arg.Any<CancellationToken>()).Returns(Task.FromResult(Substitute.For<ITransactionScope>()));
        var write = new SaveProtocolLibraryHandler(workspaces, libs, tx);
        denied = await Assert.ThrowsAsync<AppException>(async () => await write.Handle(new SaveProtocolLibraryCommand(actor, workspace, "graphql", 1, Document()), default));
        Assert.Equal(403, denied.StatusCode);
        await libs.DidNotReceiveWithAnyArgs().ReplaceAsync(default, "", default, "", default);
    }
    [Fact]
    public void VersionSixDocumentationIsBoundedAndPreservesProtectedDefaults()
    {
        const string doc = """
        {"version":6,"protocol":"graphql","requests":[],"collections":[{"id":"c1","name":"Demo","parentCollectionId":null,"sortOrder":1,"folders":[["Users"]],"variables":[{"key":"api_token","value":"test-only-secret","isSecret":true}],"documentation":"# Collection notes","folderDocumentation":[{"path":["Users"],"text":"# Folder notes"}]}]}
        """;
        ProtocolLibraryRules.Validate("graphql", doc);
        Assert.Throws<AppException>(() => ProtocolLibraryRules.Validate("graphql", doc.Replace("\"path\":[\"Users\"]", "\"path\":[\"Missing\"]")));
        Assert.Throws<AppException>(() => ProtocolLibraryRules.Validate("graphql", doc.Replace("# Folder notes", new string('x', 16001))));
        var current = new ProtocolLibraryDto(1, doc);
        var masked = ProtocolLibrarySecretAccess.ForReader(current, false).Document;
        Assert.DoesNotContain("test-only-secret", masked);
        var saved = ProtocolLibrarySecretAccess.PrepareWrite("graphql", masked.Replace("# Collection notes", "# Revised notes"), current, false);
        Assert.Contains("# Revised notes", saved);
        Assert.Contains("test-only-secret", saved);
        Assert.Throws<AppException>(() => ProtocolLibrarySecretAccess.PrepareWrite("graphql", ProtocolLibraryRules.Empty("graphql"), current, true));
    }

}
