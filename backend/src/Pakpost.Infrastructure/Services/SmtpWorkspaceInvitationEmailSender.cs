using Microsoft.Extensions.Configuration;
using Pakpost.Application.Common.Interfaces;
namespace Pakpost.Infrastructure.Services;

public sealed class SmtpWorkspaceInvitationEmailSender(IConfiguration configuration):IWorkspaceInvitationEmailSender
{
    public Task SendAsync(string email,string workspaceName,string invitationUrl,CancellationToken ct) =>
        SmtpInvitationTransport.SendAsync(configuration,from=>WorkspaceInvitationEmailMessage.Create(from,email,workspaceName,invitationUrl),ct);
}
