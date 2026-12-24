using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Pakpost.Application.Common.Exceptions;

namespace Pakpost.Application.Internal.Protocols.Services;

public static class ProtocolLibraryRules
{
    private const int MaxItems = 200, MaxBytes = 1024 * 1024;
    private static readonly Regex Reference = new(@"\A\{\{\s*[\w.-]+\s*\}\}\z", RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(100));
    private static readonly Regex HeaderReference = new(@"\A(?:(?:Bearer|Basic|Token)\s+)?\{\{\s*[\w.-]+\s*\}\}\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(100));
    private static readonly Regex TemplatePart = new(@"\{\{\s*[\w.-]+\s*\}\}", RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(100));
    private static readonly Regex Identifier = new(@"\A[-\w]{1,80}\z", RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(100));
    private static readonly Regex HeaderName = new(@"\A[!#$%&'*+.^_`|~0-9A-Za-z-]+\z", RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(100));
    private static AppException Invalid() => AppException.BadRequest("Invalid protocol library or unsupported literal credential");
    public static void RequireProtocol(string protocol)
    {
        if (protocol is not ("graphql" or "websocket" or "sse" or "grpc")) throw Invalid();
    }
    public static string Empty(string protocol) => JsonSerializer.Serialize(new { version = 1, protocol, requests = System.Array.Empty<object>(), collections = System.Array.Empty<object>() });
    public static void Validate(string protocol, string document, bool allowRedacted = false)
    {
        RequireProtocol(protocol);
        if (string.IsNullOrEmpty(document) || Encoding.UTF8.GetByteCount(document) > MaxBytes) throw Invalid();
        try
        {
            using var json = JsonDocument.Parse(document, new JsonDocumentOptions { MaxDepth = 24 });
            var root = Object(json.RootElement, ["version", "protocol", "requests", "collections"]);
            var version = root["version"].GetInt32();
            if (version is not (1 or 2 or 3 or 4 or 5 or 6) || Text(root["protocol"], 16) != protocol) throw Invalid();
            var collections = new Dictionary<string, string?>(StringComparer.Ordinal);
            var names = new HashSet<string>(StringComparer.Ordinal);
            foreach (var value in Array(root["collections"]))
            {
                var c = Object(value, version >= 6 ? ["id", "name", "parentCollectionId", "sortOrder", "folders", "variables", "documentation", "folderDocumentation"] : version >= 4 ? ["id", "name", "parentCollectionId", "sortOrder", "folders", "variables"] : ["id", "name", "parentCollectionId", "sortOrder", "folders"]);
                if (version >= 4)
                {
                    var vars = Array(c["variables"]);
                    if (vars.Length > 100) throw Invalid();
                    var keys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    foreach (var item in vars)
                    {
                        var redacted = allowRedacted && item.ValueKind == JsonValueKind.Object && item.TryGetProperty("isRedacted", out _);
                        var row = Object(item, redacted ? ["key", "value", "isSecret", "isRedacted"] : ["key", "value", "isSecret"]);
                        var key = Text(row["key"], 120);
                        if (!Regex.IsMatch(key, @"\A[A-Za-z_][A-Za-z0-9_]*\z", RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(100)) || !keys.Add(key)) throw Invalid();
                        var text = Text(row["value"], 8192);
                        var secret = row["isSecret"].GetBoolean();
                        if (redacted && (!row["isRedacted"].GetBoolean() || !secret || text.Length != 0)) throw Invalid();
                        if (version < 5 && text.Length != 0 && (secret || ProtocolLibrarySecretAccess.IsSensitive(key))) throw Invalid();
                    }
                }
                var id = Name(c["id"], 280); var name = Name(c["name"], 128);
                var parent = c["parentCollectionId"].ValueKind == JsonValueKind.Null ? null : Name(c["parentCollectionId"], 280);
                if (!collections.TryAdd(id, parent) || !names.Add(name) || !double.IsFinite(c["sortOrder"].GetDouble())) throw Invalid();
                var folders = new HashSet<string>(StringComparer.Ordinal);
                foreach (var folder in Array(c["folders"]))
                {
                    var parts = Array(folder).Select(x => Name(x, 512)).ToArray();
                    if (parts.Length is < 1 or > 12 || !ValidPath(string.Join('/', parts)) || parts.Any(x => x.Contains('/')) || !folders.Add(string.Join('/', parts))) throw Invalid();
                }
                if (version >= 6)
                {
                    Text(c["documentation"], 16000);
                    var documented = new HashSet<string>(StringComparer.Ordinal);
                    foreach (var note in Array(c["folderDocumentation"]))
                    {
                        var n = Object(note, ["path", "text"]);
                        var path = Array(n["path"]).Select(x => Name(x, 512)).ToArray();
                        var key = string.Join('/', path);
                        if (path.Any(x => x.Contains('/')) || !folders.Contains(key) || !documented.Add(key)) throw Invalid();
                        Text(n["text"], 16000);
                    }
                }
            }
            foreach (var id in collections.Keys)
            {
                var seen = new HashSet<string>(StringComparer.Ordinal) { id };
                var parent = collections[id];
                while (parent != null)
                {
                    if (seen.Count >= 12 || !seen.Add(parent) || !collections.TryGetValue(parent, out var next)) throw Invalid();
                    parent = next;
                }
            }
            string[] extra = protocol switch
            {
                "graphql" => ["url", "headers", "query", "variables", "operation", "mode", "token"],
                "websocket" => ["url", "message"],
                "sse" => ["url", "headers", "token"],
                _ => ["url", "headers", "token", "method", "protobuf"]
            };
            var ids = new HashSet<string>(StringComparer.Ordinal);
            foreach (var value in Array(root["requests"]))
            {
                var r = Object(value, version >= 6 ? ["id", "name", "collection", "folder", .. extra, "responseExamples", "settings", "documentation"] : version >= 3 ? ["id", "name", "collection", "folder", .. extra, "responseExamples", "settings"] : version == 2 ? ["id", "name", "collection", "folder", .. extra, "responseExamples"] : ["id", "name", "collection", "folder", .. extra]);
                if (version >= 6) Text(r["documentation"], 16000);
                if (version >= 2)
                {
                    var examples = Array(r["responseExamples"]);
                    if (examples.Length > 15) throw Invalid();
                    var exampleIds = new HashSet<string>(StringComparer.Ordinal);
                    var exampleNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    foreach (var example in examples)
                    {
                        var hasSnapshot = version >= 3 && protocol == "graphql" && example.ValueKind == JsonValueKind.Object && example.TryGetProperty("requestSnapshot", out _);
                        var ex = Object(example, hasSnapshot ? ["id", "name", "label", "body", "statusCode", "requestSnapshot"] : ["id", "name", "label", "body", "statusCode"]);
                        if (hasSnapshot)
                        {
                            var snapshot = Object(ex["requestSnapshot"], ["url", "body", "headerNames"]);
                            var rawUrl = Text(snapshot["url"], 8192);
                            if (!Uri.TryCreate(rawUrl, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https") || uri.UserInfo.Length != 0 || uri.Query.Length != 0 || uri.Fragment.Length != 0) throw Invalid();
                            Text(snapshot["body"], 64000);
                            var headerNames = Array(snapshot["headerNames"]);
                            if (headerNames.Length > 64 || headerNames.Any(h => !HeaderName.IsMatch(Text(h, 200)))) throw Invalid();
                        }
                        var id = Text(ex["id"], 80);
                        var status = ex["statusCode"].GetInt32();
                        if (!Identifier.IsMatch(id) || !exampleIds.Add(id) || !exampleNames.Add(Name(ex["name"], 140)) || (status != 0 && (status < 100 || status > 599))) throw Invalid();
                        Name(ex["label"], 128);
                        Text(ex["body"], 64000);
                    }
                }
                if (!Identifier.IsMatch(Text(r["id"], 80)) || !ids.Add(Text(r["id"], 80)) || !names.Contains(Name(r["collection"], 128))) throw Invalid();
                Name(r["name"], 128);
                if (!ValidPath(Text(r["folder"], 512))) throw Invalid();
                var mode = protocol == "graphql" ? Text(r["mode"], 32) : "";
                if (protocol == "graphql" && mode is not ("http" or "subscription")) throw Invalid();
                ValidateUrl(Text(r["url"], 8192), protocol == "websocket" || mode == "subscription");
                if (version >= 3) ValidateSettings(protocol, mode, Text(r["settings"], MaxBytes));
                if (r.TryGetValue("token", out var token)) { var t = Text(token, 8192); if (t.Length != 0 && !Reference.IsMatch(t)) throw Invalid(); }
                if (r.TryGetValue("headers", out var headers))
                {
                    using var h = JsonDocument.Parse(Text(headers, 16384), new JsonDocumentOptions { MaxDepth = 2 });
                    if (h.RootElement.ValueKind != JsonValueKind.Object) throw Invalid();
                    var keys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    foreach (var item in h.RootElement.EnumerateObject())
                        if (!keys.Add(item.Name) || keys.Count > 64 || !HeaderName.IsMatch(item.Name) || !HeaderReference.IsMatch(Text(item.Value, 8192))) throw Invalid();
                }
                foreach (var key in new[] { "query", "protobuf", "variables", "message", "method", "operation" })
                    if (r.TryGetValue(key, out var field)) Text(field, key switch { "variables" => 32768, "message" => 16384, "method" => 512, "operation" => 128, _ => 65536 });
            }
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or FormatException or RegexMatchTimeoutException or OverflowException) { throw Invalid(); }
    }
    private static void ValidateSettings(string protocol, string mode, string raw)
    {
        using var json = JsonDocument.Parse(raw, new JsonDocumentOptions { MaxDepth = 12 });
        var s = Object(json.RootElement, ["rows", "auth", "preScript", "postScript"]);
        Text(s["preScript"], 32768); Text(s["postScript"], 32768);
        var rows = Array(s["rows"]);
        if (rows.Length > 64 || (protocol == "websocket" && rows.Length != 0)) throw Invalid();
        foreach (var value in rows)
        {
            var r = Object(value, ["key", "value", "enabled", "description"]);
            var key = Text(r["key"], 200); var v = Text(r["value"], 8192);
            if (key.Length != 0 && !HeaderName.IsMatch(key)) throw Invalid();
            if (v.Length != 0 && !HeaderReference.IsMatch(v)) throw Invalid();
            _ = r["enabled"].GetBoolean(); Text(r["description"], 512);
        }
        var auth = Object(s["auth"], ["authType", "bearerToken", "basicUsername", "basicPassword", "apiKeyName", "apiKeyValue", "apiKeyIn"]);
        var type = Text(auth["authType"], 16); var location = Text(auth["apiKeyIn"], 8);
        if (type is not ("none" or "bearer" or "basic" or "apiKey") || location is not ("header" or "query") || (protocol == "websocket" && type != "none") || (mode == "subscription" && type == "apiKey" && location == "query")) throw Invalid();
        var apiName = Text(auth["apiKeyName"], 120);
        if (apiName.Length != 0 && !HeaderName.IsMatch(apiName)) throw Invalid();
        foreach (var key in new[] { "bearerToken", "basicUsername", "basicPassword", "apiKeyValue" })
        {
            var v = Text(auth[key], 8192); if (v.Length != 0 && !Reference.IsMatch(v)) throw Invalid();
        }
    }
    private static Dictionary<string, JsonElement> Object(JsonElement value, string[] fields)
    {
        if (value.ValueKind != JsonValueKind.Object) throw Invalid();
        var result = new Dictionary<string, JsonElement>(StringComparer.Ordinal);
        foreach (var item in value.EnumerateObject())
            if (!fields.Contains(item.Name, StringComparer.Ordinal) || !result.TryAdd(item.Name, item.Value)) throw Invalid();
        if (result.Count != fields.Length) throw Invalid();
        return result;
    }
    private static JsonElement[] Array(JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.Array || value.GetArrayLength() > MaxItems) throw Invalid();
        return value.EnumerateArray().ToArray();
    }
    private static string Text(JsonElement value, int max)
    {
        if (value.ValueKind != JsonValueKind.String) throw Invalid();
        var text = value.GetString()!;
        if (text.Length > max) throw Invalid();
        return text;
    }
    private static string Name(JsonElement value, int max)
    {
        var s = Text(value, max);
        if (s.Length == 0 || s.Trim() != s || s.Any(char.IsControl)) throw Invalid();
        return s;
    }
    private static bool ValidPath(string value) => value.Length <= 512 && (value.Length == 0 || (value.Split('/').Length <= 12 && value.Split('/').All(p => p.Length > 0 && p.Trim() == p && p != "." && p != ".." && !p.Any(char.IsControl))));
    private static void ValidateUrl(string raw, bool ws)
    {
        if (raw.Length == 0 || Reference.IsMatch(raw)) return;
        // A marker must not be confused with a literal query value supplied by the client.
        var marker = "pakpostvar" + Guid.NewGuid().ToString("N");
        var replaced = TemplatePart.Replace(raw, marker);
        if (raw.StartsWith("{{", StringComparison.Ordinal) && replaced.StartsWith(marker, StringComparison.Ordinal)) replaced = (ws ? "wss://" : "https://") + replaced;
        if (raw.Any(char.IsControl) || raw.Contains('\\') || raw.Contains('#') || !Uri.TryCreate(replaced, UriKind.Absolute, out var uri) ||
            (ws ? uri.Scheme is not ("ws" or "wss") : uri.Scheme is not ("http" or "https")) || uri.UserInfo.Length != 0 || uri.Host.Length == 0) throw Invalid();
        foreach (var pair in uri.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var eq = pair.IndexOf('=');
            if (eq >= 0 && eq < pair.Length - 1 && Uri.UnescapeDataString(pair[(eq+1)..]) != marker) throw Invalid();
        }
    }
}
