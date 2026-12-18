using System.Security.Cryptography;
using Mediator;
using Pakpost.Application.Internal.Auth.DTOs;

namespace Pakpost.Application.Internal.Auth.Commands;

public sealed record GoogleLoginCommand(string Credential) : IRequest<LoginResult>
{
    // Only server-side native code exchange may select the desktop audience.
    [System.Text.Json.Serialization.JsonIgnore]
    public bool DesktopOAuth { get; init; }
}
