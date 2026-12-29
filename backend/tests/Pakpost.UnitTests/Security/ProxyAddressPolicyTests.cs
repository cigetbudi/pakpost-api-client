using System.Net;
using System.Reflection;
using Pakpost.Infrastructure.Services;

namespace Pakpost.UnitTests;

public sealed class ProxyAddressPolicyTests
{
    // Test the production classifier without exposing it as public API or making
    // any network calls. The socket connection itself still needs integration tests.
    private static bool IsPublic(string address)
    {
        var policy = typeof(SafeHttpRequestRunner).Assembly.GetType(
            "Pakpost.Infrastructure.Services.ProxyAddressPolicy", throwOnError: true)!;
        var classify = policy.GetMethod("IsPublic", BindingFlags.Static | BindingFlags.NonPublic)!;
        return (bool)classify.Invoke(null, new object[] { IPAddress.Parse(address) })!;
    }

    [Theory]
    [InlineData("127.0.0.1")]
    [InlineData("0.0.0.0")]
    [InlineData("10.0.0.1")]
    [InlineData("172.16.0.1")]
    [InlineData("192.168.1.1")]
    [InlineData("169.254.169.254")]
    [InlineData("100.64.0.1")]
    [InlineData("224.0.0.1")]
    [InlineData("240.0.0.1")]
    [InlineData("203.0.113.1")]
    [InlineData("::")]
    [InlineData("::1")]
    [InlineData("::ffff:127.0.0.1")]
    [InlineData("::ffff:169.254.169.254")]
    [InlineData("fd00::1")]
    [InlineData("fe80::1")]
    [InlineData("ff00::1")]
    [InlineData("64:ff9b::a00:1")]
    [InlineData("2002:a00:1::")]
    [InlineData("2001:db8::1")]
    [InlineData("100.127.255.255")]
    [InlineData("172.31.255.255")]
    [InlineData("::ffff:10.0.0.1")]
    [InlineData("::ffff:192.168.1.1")]
    [InlineData("2001::1")]
    [InlineData("3fff:0fff::1")]
    [InlineData("198.18.0.1")]
    public void RejectsNonPublicAddress(string address) => Assert.False(IsPublic(address));

    [Theory]
    [InlineData("8.8.8.8")]
    [InlineData("1.1.1.1")]
    [InlineData("2606:4700:4700::1111")]
    [InlineData("::ffff:8.8.8.8")]
    public void AllowsRepresentativePublicAddress(string address) => Assert.True(IsPublic(address));
}
