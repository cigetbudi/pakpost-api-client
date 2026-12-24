using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace Pakpost.Infrastructure.Services;

public sealed record ProtocolLibraryEnvelope(string MasterKeyId, string WrappedKey, string Ciphertext);

public sealed partial class WorkspaceCryptography
{
    public const string ProtocolContentPrefix = "p1:";

    // One independent random DEK per immutable library revision. Replacing a snapshot
    // replaces both its wrapper and ciphertext in the same database transaction.
    public ProtocolLibraryEnvelope ProtectProtocolLibrary(Guid workspaceId, string protocol, int revision, string document)
    {
        var context = ProtocolContext(workspaceId, protocol, revision);
        var dek = RandomNumberGenerator.GetBytes(32);
        var clear = Encoding.UTF8.GetBytes(document);
        try
        {
            return new(MasterKeyId,
                Encrypt(_masterKey, dek, ProtocolWrapContext(context, MasterKeyId), ProtocolContentPrefix),
                Encrypt(dek, clear, context, ProtocolContentPrefix));
        }
        finally
        {
            CryptographicOperations.ZeroMemory(dek);
            CryptographicOperations.ZeroMemory(clear);
        }
    }

    public string UnprotectProtocolLibrary(Guid workspaceId, string protocol, int revision, ProtocolLibraryEnvelope envelope)
    {
        var context = ProtocolContext(workspaceId, protocol, revision);
        var dek = UnwrapProtocolKey(context, envelope.MasterKeyId, envelope.WrappedKey);
        try
        {
            var clear = Decrypt(dek, envelope.Ciphertext, context, ProtocolContentPrefix);
            try { return Encoding.UTF8.GetString(clear); }
            finally { CryptographicOperations.ZeroMemory(clear); }
        }
        finally { CryptographicOperations.ZeroMemory(dek); }
    }

    // Offline KEK rotation preserves the content ciphertext and revision. Verify
    // the old envelope and the new wrapper before allowing a database update.
    public string RewrapProtocolLibrary(Guid workspaceId, string protocol, int revision,
        ProtocolLibraryEnvelope envelope, WorkspaceCryptography destination)
    {
        if (MasterKeyId == destination.MasterKeyId ||
            CryptographicOperations.FixedTimeEquals(_masterKey, destination._masterKey))
            throw new CryptographicException("Protocol master key rotation requires a different key and identifier");
        var context = ProtocolContext(workspaceId, protocol, revision);
        var dek = UnwrapProtocolKey(context, envelope.MasterKeyId, envelope.WrappedKey);
        try
        {
            var clear = Decrypt(dek, envelope.Ciphertext, context, ProtocolContentPrefix);
            CryptographicOperations.ZeroMemory(clear);
            var wrapped = Encrypt(destination._masterKey, dek, ProtocolWrapContext(context, destination.MasterKeyId), ProtocolContentPrefix);
            var verified = destination.UnwrapProtocolKey(context, destination.MasterKeyId, wrapped);
            try
            {
                if (!CryptographicOperations.FixedTimeEquals(dek, verified))
                    throw new CryptographicException("Protocol key rewrap verification failed");
            }
            finally { CryptographicOperations.ZeroMemory(verified); }
            return wrapped;
        }
        finally { CryptographicOperations.ZeroMemory(dek); }
    }

    private byte[] UnwrapProtocolKey(byte[] context, string storedMasterKeyId, string wrappedKey)
    {
        if (!string.Equals(storedMasterKeyId, MasterKeyId, StringComparison.Ordinal))
            throw new CryptographicException("Protocol master key identifier mismatch");
        var dek = Decrypt(_masterKey, wrappedKey, ProtocolWrapContext(context, storedMasterKeyId), ProtocolContentPrefix);
        if (dek.Length == 32) return dek;
        CryptographicOperations.ZeroMemory(dek);
        throw new CryptographicException("Invalid protocol DEK length");
    }

    private static byte[] ProtocolContext(Guid workspaceId, string protocol, int revision)
    {
        if (workspaceId == Guid.Empty || revision <= 0 || protocol is not ("graphql" or "websocket" or "grpc" or "sse"))
            throw new CryptographicException("Invalid protocol encryption context");
        return Encoding.UTF8.GetBytes($"pakpost|protocol-library|{workspaceId:D}|{protocol}|{revision.ToString(CultureInfo.InvariantCulture)}|v1");
    }

    private static byte[] ProtocolWrapContext(byte[] context, string masterKeyId) =>
        Encoding.UTF8.GetBytes($"pakpost|protocol-dek-wrap|{masterKeyId}|{Encoding.UTF8.GetString(context)}");
}
