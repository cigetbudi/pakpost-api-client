using Pakpost.Application.Common.Exceptions;
using Pakpost.Application.Internal.Collections.Services;

namespace Pakpost.UnitTests;

public sealed class RequestGroupOrderTests
{
    [Fact]
    public void MovesGroupInStoredOrderRegardlessOfSelectionOrder()
    {
        var a = Guid.NewGuid(); var b = Guid.NewGuid(); var c = Guid.NewGuid(); var d = Guid.NewGuid(); var e = Guid.NewGuid();
        Guid[] ordered = [a, b, c, d, e];
        Assert.Equal(new[] { a, c, e, b, d }, RequestGroupOrder.Plan(ordered, [d, b], e, "after").ToArray());
        Assert.Equal(new[] { b, d, a, c, e }, RequestGroupOrder.Plan(ordered, [d, b], a, "before").ToArray());
        Assert.Equal(new[] { a, b, c, d, e }, ordered);
    }

    [Fact]
    public void RejectsMissingOrSelectedAnchorAndInvalidPlacement()
    {
        var a = Guid.NewGuid(); var b = Guid.NewGuid(); var c = Guid.NewGuid();
        Guid[] ordered = [a, b, c];
        Assert.Throws<AppException>(() => RequestGroupOrder.Plan(ordered, [a, Guid.NewGuid()], c, "before"));
        Assert.Throws<AppException>(() => RequestGroupOrder.Plan(ordered, [a, b], b, "before"));
        Assert.Throws<AppException>(() => RequestGroupOrder.Plan(ordered, [a, a], c, "before"));
        Assert.Throws<AppException>(() => RequestGroupOrder.Plan(ordered, [a], c, "inside"));
        Assert.Throws<AppException>(() => RequestGroupOrder.Plan(ordered, [], c, "before"));
        Assert.Throws<AppException>(() => RequestGroupOrder.Plan(ordered, Enumerable.Range(0,201).Select(_=>Guid.NewGuid()).ToArray(), c, "before"));
    }
}
