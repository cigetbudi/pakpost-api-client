using Pakpost.Domain.Entities;

namespace Pakpost.Application.Common.Interfaces;

public interface IGoogleIdentityVerifier
{
    Task<GoogleIdentity> VerifyAsync(string idToken, CancellationToken ct);
    Task<GoogleIdentity> VerifyDesktopAsync(string idToken, CancellationToken ct)
        => throw new NotSupportedException("Desktop Google sign-in is not configured");
}
