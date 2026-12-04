using MailKit.Security;
using MimeKit;
using Pakpost.Application.Common.Exceptions;
using Pakpost.Infrastructure.Services;

namespace Pakpost.UnitTests;

public sealed class SmtpInvitationTransportTests
{
    [Theory]
    [InlineData(null,465,SecureSocketOptions.SslOnConnect)]
    [InlineData("Auto",587,SecureSocketOptions.StartTls)]
    [InlineData("Auto",2525,SecureSocketOptions.StartTls)]
    [InlineData("SslOnConnect",2465,SecureSocketOptions.SslOnConnect)]
    [InlineData("StartTls",587,SecureSocketOptions.StartTls)]
    public void ResolvesOnlyEncryptedSecurityModes(string? mode,int port,SecureSocketOptions expected) =>
        Assert.Equal(expected,SmtpInvitationTransport.ResolveSecurity(mode,port));

    [Theory]
    [InlineData("None",25)]
    [InlineData("StartTlsWhenAvailable",587)]
    [InlineData("Auto",0)]
    public void RejectsInsecureOrInvalidConfiguration(string mode,int port) =>
        Assert.Throws<AppException>(()=>SmtpInvitationTransport.ResolveSecurity(mode,port));

    [Fact]
    public void MimeConversionPreservesWorkspaceInvitationAndInlineLogo()
    {
        using var original=WorkspaceInvitationEmailMessage.Create("PakPost <noreply@example.test>","user@example.test","API Team","https://example.test/?invite=abc");
        using var message=MimeMessage.CreateFromMailMessage(original);
        Assert.Contains("API Team",message.TextBody);
        Assert.Contains("cid:pakpost-logo",message.HtmlBody);
        Assert.Contains(message.BodyParts.OfType<MimePart>(),part=>part.ContentId=="pakpost-logo"&&part.ContentType.MimeType=="image/png");
    }

    [Fact]
    public void MimeConversionPreservesCreatorInvitation()
    {
        using var original=PlatformCreatorInvitationEmailMessage.Create("PakPost <noreply@example.test>","user@example.test","https://example.test/?creatorInvite=abc");
        using var message=MimeMessage.CreateFromMailMessage(original);
        Assert.Contains("Google",message.TextBody);
        Assert.Contains("cid:pakpost-logo",message.HtmlBody);
    }
}
