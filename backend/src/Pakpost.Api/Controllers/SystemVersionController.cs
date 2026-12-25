using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Pakpost.Api.Controllers;

[ApiController]
[AllowAnonymous]
[Route("api/system/version")]
public sealed class SystemVersionController : ControllerBase
{
    [HttpGet]
    [EnableRateLimiting("health-readiness")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public IActionResult Get()
    {
        var version = typeof(SystemVersionController).Assembly
            .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion;
        return Ok(new
        {
            service = "pakpost-api",
            version = version?.Split('+')[0],
            apiVersion = 1,
            minClientApiVersion = 1,
            maxClientApiVersion = 1
        });
    }
}
