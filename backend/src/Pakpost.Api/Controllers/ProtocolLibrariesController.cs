using Mediator;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Pakpost.Api.Extensions;
using Pakpost.Application.Internal.Protocols.Commands;
using Pakpost.Application.Internal.Protocols.DTOs;
using Pakpost.Application.Internal.Protocols.Queries;
namespace Pakpost.Api.Controllers;
[ApiController]
[Authorize]
[Route("api/workspaces/{workspaceId:guid}/protocol-libraries/{protocol}")]
public sealed class ProtocolLibrariesController(ISender sender) : ControllerBase
{
    public sealed record SaveBody(int Revision, string Document);
    [HttpGet]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<ActionResult<ProtocolLibraryDto>> Read(Guid workspaceId, string protocol, CancellationToken ct)
        => Ok(await sender.Send(new GetProtocolLibraryQuery(User.GetUserId(), workspaceId, protocol), ct));
    [HttpGet("revisions")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<ActionResult<IReadOnlyList<ProtocolLibraryRevisionDto>>> Revisions(Guid workspaceId, string protocol, CancellationToken ct)
        => Ok(await sender.Send(new GetProtocolLibraryRevisionsQuery(User.GetUserId(), workspaceId, protocol), ct));
    [HttpGet("revisions/{revision:int}")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<ActionResult<ProtocolLibraryDto>> Revision(Guid workspaceId, string protocol, int revision, CancellationToken ct)
        => Ok(await sender.Send(new GetProtocolLibraryRevisionQuery(User.GetUserId(), workspaceId, protocol, revision), ct));
    [HttpPut]
    [RequestSizeLimit(7_500_000)]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<ActionResult<ProtocolLibraryDto>> Save(Guid workspaceId, string protocol, [FromBody] SaveBody body, CancellationToken ct)
        => Ok(await sender.Send(new SaveProtocolLibraryCommand(User.GetUserId(), workspaceId, protocol, body.Revision, body.Document), ct));
}
