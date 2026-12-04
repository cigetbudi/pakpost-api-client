using Pakpost.Application.Common.Exceptions;

namespace Pakpost.Application.Internal.Collections.Services;

public static class RequestGroupOrder
{
    public static void Validate(Guid[] selected, Guid target, string placement)
    {
        if (selected.Length is < 1 or > 200 || target == Guid.Empty ||
            selected.Contains(Guid.Empty) || selected.Contains(target) ||
            selected.Distinct().Count() != selected.Length || placement is not ("before" or "after"))
            throw AppException.BadRequest("Choose 1 to 200 unique requests and a different before/after target");
    }

    public static IReadOnlyList<Guid> Plan(IReadOnlyList<Guid> ordered, Guid[] selected, Guid target, string placement)
    {
        Validate(selected, target, placement);
        var ids = selected.ToHashSet();
        var moving = ordered.Where(ids.Contains).ToArray();
        var remaining = ordered.Where(id => !ids.Contains(id)).ToList();
        var index = remaining.IndexOf(target);
        if (moving.Length != ids.Count || index < 0)
            throw AppException.BadRequest("Requests must be in the same folder and collection");
        remaining.InsertRange(index + (placement == "after" ? 1 : 0), moving);
        return remaining;
    }
}
