using System.Reflection;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Pakpost.Api.Controllers;

namespace Pakpost.UnitTests;

public sealed class SystemVersionTests
{
    [Fact]
    public void MetadataIsPublicRateLimitedAndContainsOnlyVersionContract()
    {
        var controller = typeof(SystemVersionController);
        Assert.NotNull(controller.GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.Equal("api/system/version", controller.GetCustomAttribute<RouteAttribute>()?.Template);
        var method = controller.GetMethod(nameof(SystemVersionController.Get))!;
        Assert.NotNull(method.GetCustomAttribute<HttpGetAttribute>());
        Assert.NotNull(method.GetCustomAttribute<EnableRateLimitingAttribute>());
        var result = Assert.IsType<OkObjectResult>(new SystemVersionController().Get());
        var data = JsonSerializer.SerializeToElement(result.Value);
        Assert.Equal("pakpost-api", data.GetProperty("service").GetString());
        Assert.False(string.IsNullOrWhiteSpace(data.GetProperty("version").GetString()));
        Assert.Equal(1, data.GetProperty("apiVersion").GetInt32());
        Assert.Equal(1, data.GetProperty("minClientApiVersion").GetInt32());
        Assert.Equal(1, data.GetProperty("maxClientApiVersion").GetInt32());
        Assert.Equal(5, data.EnumerateObject().Count());
        Assert.NotNull(typeof(SystemHealthController).GetCustomAttribute<AuthorizeAttribute>());
    }
}
