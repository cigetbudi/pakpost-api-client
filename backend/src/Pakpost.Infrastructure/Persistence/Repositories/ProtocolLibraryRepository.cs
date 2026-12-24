using Microsoft.EntityFrameworkCore;
using Pakpost.Application.Common.Exceptions;
using Pakpost.Application.Common.Interfaces;
using Pakpost.Application.Internal.Protocols.DTOs;
using Pakpost.Domain.Entities;
namespace Pakpost.Infrastructure.Persistence.Repositories;
public sealed class ProtocolLibraryRepository(PakpostDbContext db) : IProtocolLibraryRepository
{
    public async Task<ProtocolLibraryDto?> ReadAsync(Guid workspaceId, string protocol, CancellationToken ct)
    {
        var row = await db.ProtocolLibraries.AsNoTracking().SingleOrDefaultAsync(x => x.WorkspaceId == workspaceId && x.Protocol == protocol, ct);
        return row is null ? null : new(row.Revision, db.UnprotectProtocolLibrary(row));
    }
    public async Task<IReadOnlyList<ProtocolLibraryRevisionDto>> ListRevisionsAsync(Guid workspaceId, string protocol, CancellationToken ct)
    {
        var current = db.ProtocolLibraries.AsNoTracking().Where(x => x.WorkspaceId == workspaceId && x.Protocol == protocol)
            .Select(x => new { x.Revision, ArchivedAt = (DateTimeOffset?)null, Current = true });
        var archived = db.ProtocolLibraryRevisions.AsNoTracking().Where(x => x.WorkspaceId == workspaceId && x.Protocol == protocol)
            .Select(x => new { x.Revision, ArchivedAt = (DateTimeOffset?)x.ArchivedAt, Current = false });
        return await current.Concat(archived).OrderByDescending(x => x.Revision).Take(21)
            .Select(x => new ProtocolLibraryRevisionDto(x.Revision, x.ArchivedAt, x.Current)).ToListAsync(ct);
    }
    public async Task<ProtocolLibraryDto?> ReadRevisionAsync(Guid workspaceId, string protocol, int revision, CancellationToken ct)
    {
        var current = await db.ProtocolLibraries.AsNoTracking().SingleOrDefaultAsync(x => x.WorkspaceId == workspaceId && x.Protocol == protocol && x.Revision == revision, ct);
        if (current is not null) return new(current.Revision, db.UnprotectProtocolLibrary(current));
        var row = await db.ProtocolLibraryRevisions.AsNoTracking().SingleOrDefaultAsync(x => x.WorkspaceId == workspaceId && x.Protocol == protocol && x.Revision == revision, ct);
        return row is null ? null : new(row.Revision, db.UnprotectProtocolLibrary(row));
    }
    public async Task<ProtocolLibraryDto> ReplaceAsync(Guid workspaceId, string protocol, int revision, string document, CancellationToken ct)
    {
        var row = await db.ProtocolLibraries.SingleOrDefaultAsync(x => x.WorkspaceId == workspaceId && x.Protocol == protocol, ct);
        if ((row?.Revision ?? 0) != revision || revision == int.MaxValue)
            throw AppException.Conflict("Protocol collections changed. Reload before saving.");
        // Refuse to replace data if its existing envelope cannot be authenticated.
        if (row is not null) _ = db.UnprotectProtocolLibrary(row);
        var encrypted = await db.ProtectProtocolLibraryAsync(workspaceId, protocol, checked(revision + 1), document, ct);
        if (row is null) { row = new ProtocolLibrary(workspaceId, protocol, encrypted.Ciphertext, encrypted.WrappedKey, encrypted.MasterKeyId); db.ProtocolLibraries.Add(row); }
        else
        {
            // Archive the authenticated envelope, never the clear document. Keep the 20 previous revisions.
            db.ProtocolLibraryRevisions.Add(new ProtocolLibraryRevision(row));
            var expired = await db.ProtocolLibraryRevisions.Where(x => x.WorkspaceId == workspaceId && x.Protocol == protocol && x.Revision <= revision - 20).ToListAsync(ct);
            db.ProtocolLibraryRevisions.RemoveRange(expired);
            row.Replace(encrypted.Ciphertext, encrypted.WrappedKey, encrypted.MasterKeyId);
        }
        await db.SaveChangesAsync(ct);
        return new(row.Revision, document);
    }
}
