using Microsoft.Extensions.Configuration;
using Pakpost.Application.Common.Interfaces;

namespace Pakpost.Infrastructure.Services;

/// <summary>Shares the TLS-required SMTP transport with workspace invitations.</summary>
public sealed class SmtpPlatformCreatorInvitationEmailSender(IConfiguration configuration)
    : IPlatformCreatorInvitationEmailSender
{
    public Task SendAsync(string email,string invitationUrl,CancellationToken ct) =>
        SmtpInvitationTransport.SendAsync(configuration,from=>PlatformCreatorInvitationEmailMessage.Create(from,email,invitationUrl),ct);
}
