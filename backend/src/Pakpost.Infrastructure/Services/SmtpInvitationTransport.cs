using System.Net.Mail;
using System.Net.Sockets;
using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Configuration;
using MimeKit;
using Pakpost.Application.Common.Exceptions;

namespace Pakpost.Infrastructure.Services;

/// <summary>Shared TLS-required SMTP transport. Provider credentials never reach the caller.</summary>
public static class SmtpInvitationTransport
{
    public static SecureSocketOptions ResolveSecurity(string? mode, int port)
    {
        if (port is < 1 or > 65535) throw AppException.BadRequest("Invalid SMTP port");
        return (mode ?? "Auto").Trim().ToUpperInvariant() switch
        {
            "AUTO" => port == 465 ? SecureSocketOptions.SslOnConnect : SecureSocketOptions.StartTls,
            "SSLONCONNECT" => SecureSocketOptions.SslOnConnect,
            "STARTTLS" => SecureSocketOptions.StartTls,
            _ => throw AppException.BadRequest("SMTP security must be Auto, SslOnConnect or StartTls")
        };
    }

    public static async Task SendAsync(IConfiguration configuration, Func<string, MailMessage> createMessage, CancellationToken ct)
    {
        var host = configuration["Invitations:Smtp:Host"];
        var from = configuration["Invitations:Smtp:From"];
        var username = configuration["Invitations:Smtp:Username"];
        var password = configuration["Invitations:Smtp:Password"];
        if (string.IsNullOrWhiteSpace(host) || string.IsNullOrWhiteSpace(from) ||
            string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(password))
            throw AppException.BadRequest("Email invitations are not configured on this PakPost server");
        var port = configuration.GetValue("Invitations:Smtp:Port", 587);
        var security = ResolveSecurity(configuration["Invitations:Smtp:Security"], port);
        var senderName = configuration["Invitations:Smtp:SenderName"];
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(15));
        try
        {
            var sender = new MailAddress(from);
            if (!string.IsNullOrWhiteSpace(senderName)) sender = new MailAddress(sender.Address, senderName);
            using var message = createMessage(sender.ToString());
            using var mime = MimeMessage.CreateFromMailMessage(message);
            // Default certificate verification stays enabled; no plaintext fallback.
            using var client = new MailKit.Net.Smtp.SmtpClient { Timeout = 15000 };
            await client.ConnectAsync(host, port, security, timeout.Token);
            await client.AuthenticateAsync(username, password, timeout.Token);
            await client.SendAsync(mime, timeout.Token);
            // The server accepted the message. QUIT failure must not imply that
            // the message failed, since that can cause duplicate invitations.
            try { await client.DisconnectAsync(true, timeout.Token); }
            catch (Exception) { /* Dispose closes the connection. */ }
        }
        catch (Exception ex) when (!ct.IsCancellationRequested &&
            (ex is IOException || ex is SocketException || ex is MailKit.Security.AuthenticationException ||
             ex is SslHandshakeException || ex is SmtpCommandException || ex is SmtpProtocolException ||
             ex is System.Security.Authentication.AuthenticationException || ex is OperationCanceledException ||
             ex is NotSupportedException || ex is FormatException || ex is ArgumentException))
        {
            throw AppException.BadRequest("Invitation email could not be delivered. Check server SMTP configuration");
        }
    }
}
