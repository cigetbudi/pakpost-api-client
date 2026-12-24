using System.Security.Cryptography;
using System.Text;
using Pakpost.Infrastructure.Services;

namespace Pakpost.UnitTests;

public sealed class ProtocolLibraryCryptographyTests
{
    [Fact]
    public void IndependentRandomKeysPerProtocolWorkspaceAndRevision()
    {
        var master = RandomNumberGenerator.GetBytes(32);
        using var crypto = new WorkspaceCryptography(Convert.ToBase64String(master), "master-v1");
        var workspace = Guid.NewGuid();
        var otherWorkspace = Guid.NewGuid();
        var contexts = new[] { (workspace, "graphql", 1), (workspace, "graphql", 2),
            (workspace, "websocket", 1), (workspace, "sse", 1), (workspace, "grpc", 1),
            (otherWorkspace, "graphql", 1), (workspace, "graphql", 1) };
        var keys = new List<byte[]>();
        try
        {
            foreach (var (id, protocol, revision) in contexts)
            {
                var envelope = crypto.ProtectProtocolLibrary(id, protocol, revision, "private document");
                Assert.StartsWith("p1:", envelope.WrappedKey);
                Assert.StartsWith("p1:", envelope.Ciphertext);
                Assert.Equal("private document", crypto.UnprotectProtocolLibrary(id, protocol, revision, envelope));
                var wrapped = Convert.FromBase64String(envelope.WrappedKey[3..]);
                var dek = new byte[32];
                keys.Add(dek);
                using var aes = new AesGcm(master, 16);
                aes.Decrypt(wrapped.AsSpan(0, 12), wrapped.AsSpan(28), wrapped.AsSpan(12, 16), dek,
                    Encoding.UTF8.GetBytes(FormattableString.Invariant($"pakpost|protocol-dek-wrap|master-v1|pakpost|protocol-library|{id:D}|{protocol}|{revision}|v1")));
                // Verify actual DEKs, not just differing random wrapping nonces.
                Assert.False(keys.Take(keys.Count - 1).Any(other => CryptographicOperations.FixedTimeEquals(other, dek)));
            }
            var legacyDek = crypto.Unwrap(workspace, crypto.Wrap(workspace, RandomNumberGenerator.GetBytes(32)));
            try
            {
                Assert.False(keys.Any(other => CryptographicOperations.FixedTimeEquals(other, legacyDek)));
            }
            finally { CryptographicOperations.ZeroMemory(legacyDek); }
        }
        finally
        {
            CryptographicOperations.ZeroMemory(master);
            foreach (var key in keys) CryptographicOperations.ZeroMemory(key);
        }
    }

    [Fact]
    public void WrongContextTamperingAndKeySubstitutionFailClosed()
    {
        using var crypto = Create("master-v1");
        using var wrong = Create("master-v1");
        var workspace = Guid.NewGuid();
        var envelope = crypto.ProtectProtocolLibrary(workspace, "graphql", 1, "private");
        var other = crypto.ProtectProtocolLibrary(workspace, "graphql", 1, "other");
        Assert.ThrowsAny<CryptographicException>(() => crypto.UnprotectProtocolLibrary(Guid.NewGuid(), "graphql", 1, envelope));
        Assert.ThrowsAny<CryptographicException>(() => crypto.UnprotectProtocolLibrary(workspace, "grpc", 1, envelope));
        Assert.ThrowsAny<CryptographicException>(() => crypto.UnprotectProtocolLibrary(workspace, "graphql", 2, envelope));
        Assert.ThrowsAny<CryptographicException>(() => wrong.UnprotectProtocolLibrary(workspace, "graphql", 1, envelope));
        Assert.ThrowsAny<CryptographicException>(() => crypto.UnprotectProtocolLibrary(workspace, "graphql", 1, envelope with { MasterKeyId = "other" }));
        Assert.ThrowsAny<CryptographicException>(() => crypto.UnprotectProtocolLibrary(workspace, "graphql", 1, envelope with { WrappedKey = other.WrappedKey }));
        Assert.ThrowsAny<CryptographicException>(() => crypto.UnprotectProtocolLibrary(workspace, "graphql", 1, envelope with { Ciphertext = Tamper(envelope.Ciphertext) }));
        Assert.ThrowsAny<CryptographicException>(() => crypto.UnprotectProtocolLibrary(workspace, "graphql", 1, envelope with { WrappedKey = Tamper(envelope.WrappedKey) }));
        Assert.ThrowsAny<CryptographicException>(() => crypto.UnprotectProtocolLibrary(workspace, "graphql", 1, envelope with { WrappedKey = "w1:" + envelope.WrappedKey[3..] }));
    }

    [Fact]
    public void MasterRotationRewrapsWithoutReencryptingDocumentAndRejectsCorruption()
    {
        using var oldCrypto = Create("master-v1");
        using var newCrypto = Create("master-v2");
        var workspace = Guid.NewGuid();
        var envelope = oldCrypto.ProtectProtocolLibrary(workspace, "sse", 8, "private");
        var wrapped = oldCrypto.RewrapProtocolLibrary(workspace, "sse", 8, envelope, newCrypto);
        var rotated = envelope with { WrappedKey = wrapped, MasterKeyId = newCrypto.MasterKeyId };
        Assert.NotEqual(envelope.WrappedKey, rotated.WrappedKey);
        Assert.Equal(envelope.Ciphertext, rotated.Ciphertext);
        Assert.Equal("private", newCrypto.UnprotectProtocolLibrary(workspace, "sse", 8, rotated));
        Assert.ThrowsAny<CryptographicException>(() => oldCrypto.UnprotectProtocolLibrary(workspace, "sse", 8, rotated));
        Assert.ThrowsAny<CryptographicException>(() => oldCrypto.RewrapProtocolLibrary(workspace, "sse", 8, envelope with { Ciphertext = Tamper(envelope.Ciphertext) }, newCrypto));
    }

    [Fact]
    public void LegacyWorkspaceEncryptionRemainsCompatible()
    {
        using var crypto = Create("master-v1");
        var workspace = Guid.NewGuid();
        var key = RandomNumberGenerator.GetBytes(32);
        try
        {
            var wrapped = crypto.Wrap(workspace, key);
            var body = crypto.Protect(key, workspace, "request", workspace, "Body", "legacy REST");
            Assert.StartsWith("w1:", wrapped);
            Assert.StartsWith("w1:", body);
            var recovered = crypto.Unwrap(workspace, wrapped);
            try { Assert.Equal("legacy REST", crypto.Unprotect(recovered, workspace, "request", workspace, "Body", body)); }
            finally { CryptographicOperations.ZeroMemory(recovered); }
            Assert.ThrowsAny<CryptographicException>(() => crypto.UnprotectProtocolLibrary(workspace, "graphql", 1, new(crypto.MasterKeyId, wrapped, body)));
        }
        finally { CryptographicOperations.ZeroMemory(key); }
    }

    private static string Tamper(string input)
    {
        var bytes = Convert.FromBase64String(input[3..]);
        bytes[^1] ^= 1;
        return input[..3] + Convert.ToBase64String(bytes);
    }

    private static WorkspaceCryptography Create(string id) =>
        new(Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)), id);
}
