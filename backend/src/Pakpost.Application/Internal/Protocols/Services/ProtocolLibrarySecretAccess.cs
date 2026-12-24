using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Pakpost.Application.Common.Exceptions;
using Pakpost.Application.Internal.Protocols.DTOs;

namespace Pakpost.Application.Internal.Protocols.Services;

// The stored library (including its archived revisions) is envelope encrypted.
// Only API projections use isRedacted. Never persist a redacted placeholder.
public static class ProtocolLibrarySecretAccess
{
    private static readonly Regex Sensitive = new(@"token|passwd|password|secret|authorization|credential|bearer|jwt|api_?key|private_?key", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(100));
    private static IEnumerable<(string Collection, JsonObject Row)> Rows(JsonNode root)
    {
        foreach (var c in root["collections"]!.AsArray())
            if (c?["variables"] is JsonArray vars)
                foreach (var row in vars)
                    yield return (c["id"]!.GetValue<string>(), row!.AsObject());
    }
    private static string Key(JsonObject row) => row["key"]!.GetValue<string>();
    internal static bool IsSensitive(string key) => Sensitive.IsMatch(key);
    private static bool Secret(JsonObject row) => row["isSecret"]!.GetValue<bool>() || IsSensitive(Key(row));
    private static bool Redacted(JsonObject row) => row["isRedacted"]?.GetValue<bool>() == true;
    private static (string, string) Identity(string collection, JsonObject row) => (collection, Key(row).ToUpperInvariant());

    public static ProtocolLibraryDto ForReader(ProtocolLibraryDto saved, bool canReadSecrets)
    {
        if (canReadSecrets) return saved;
        var root = JsonNode.Parse(saved.Document)!;
        var changed = false;
        foreach (var (_, row) in Rows(root))
        {
            if (!Secret(row)) continue;
            row["isSecret"] = true;
            row["value"] = string.Empty;
            row["isRedacted"] = true;
            changed = true;
        }
        return changed ? saved with { Document = root.ToJsonString() } : saved;
    }

    public static string PrepareWrite(string protocol, string document, ProtocolLibraryDto? current, bool canReadSecrets)
    {
        ProtocolLibraryRules.Validate(protocol, document, allowRedacted: true);
        var root = JsonNode.Parse(document)!;
        var previousRoot = current is null ? null : JsonNode.Parse(current.Document)!;
        if ((previousRoot?["version"]?.GetValue<int>() ?? 0) >= 5 && root["version"]!.GetValue<int>() < previousRoot!["version"]!.GetValue<int>())
            throw AppException.Conflict("Update PakPost before saving this library.");
        var before = current is null ? new Dictionary<(string, string), JsonObject>() : Rows(previousRoot!).ToDictionary(x => Identity(x.Collection, x.Row), x => x.Row);
        var changed = false;
        foreach (var (collection, row) in Rows(root))
        {
            before.TryGetValue(Identity(collection, row), out var prior);
            if (Redacted(row))
            {
                if (prior is null || !Secret(prior)) throw AppException.BadRequest("Restricted collection variable no longer exists. Reload the library.");
                row["value"] = prior["value"]!.GetValue<string>();
                row.Remove("isRedacted");
                changed = true;
            }
            // A restricted writer may explicitly replace a secret, but may not
            // downgrade a protected row to a readable variable.
            if (!canReadSecrets && prior is not null && Secret(prior) && !Secret(row))
                throw AppException.Forbidden("Protected collection variable cannot be downgraded by this role.");
            if (Secret(row))
            {
                if (!row["isSecret"]!.GetValue<bool>()) { row["isSecret"] = true; changed = true; }
            }
        }
        var normalized = changed ? root.ToJsonString() : document;
        ProtocolLibraryRules.Validate(protocol, normalized);
        return normalized;
    }
}
