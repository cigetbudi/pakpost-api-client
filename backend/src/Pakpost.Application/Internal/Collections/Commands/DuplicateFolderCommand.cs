using Mediator;
using Pakpost.Application.Internal.Collections.DTOs;

namespace Pakpost.Application.Internal.Collections.Commands;

public sealed record DuplicateFolderCommand(Guid ActorId, Guid WorkspaceId, Guid CollectionId, Guid FolderId, int ExpectedVersion) : IRequest<FolderDto>;
