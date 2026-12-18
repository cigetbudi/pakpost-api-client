using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Net.Http.Json;
using Mediator;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.WebUtilities;
using Pakpost.Api.Security;
using Pakpost.Application.Internal.Auth.Commands;

namespace Pakpost.Api.Controllers;

[ApiController]
[Route("api/desktop-auth/oauth")]
public sealed class DesktopOAuthController(
    ISender sender, ServerSessionStore sessions, IConfiguration configuration) : ControllerBase
{
    private static readonly HttpClient Google = new(new HttpClientHandler { AllowAutoRedirect = false })
    {
        Timeout = TimeSpan.FromSeconds(12)
    };

    private string? ClientId => configuration["Google:DesktopClientId"];
    private string? ClientSecret => configuration["Google:DesktopClientSecret"];
    private bool Enabled => configuration.GetValue<bool>("DesktopAuth:Enabled") &&
        !string.IsNullOrWhiteSpace(ClientId) && !string.IsNullOrWhiteSpace(ClientSecret);

    private static string Proof() => WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
    private static string Redirect(int port) => $"http://127.0.0.1:{port}/oauth2redirect";
    private static bool ValidPort(int port) => port is >= 1024 and <= 65535;
    private static bool ValidProof(string? value) => value is { Length: 43 } &&
        value.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');

    // No browser cookie or existing session can silently authorize a desktop.
    // The selected backend brokers the code exchange; the verifier is returned
    // only over HTTPS to Rust, never to the system browser or React.
    [HttpPost("start"), AllowAnonymous, EnableRateLimiting("auth")]
    public IActionResult Start(StartRequest input)
    {
        Response.Headers.CacheControl = "no-store";
        if (!Enabled) return NotFound(); // Old servers / unconfigured servers use explicit pairing.
        if (!Request.IsHttps) return StatusCode(403);
        if (!ValidPort(input.Port)) return BadRequest(new { message = "Invalid callback port" });
        var state = Proof();
        var verifier = Proof();
        var challenge = WebEncoders.Base64UrlEncode(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        var authorizationUrl = QueryHelpers.AddQueryString("https://accounts.google.com/o/oauth2/v2/auth",
            new Dictionary<string, string?>
            {
                ["client_id"] = ClientId,
                ["redirect_uri"] = Redirect(input.Port),
                ["response_type"] = "code",
                ["scope"] = "openid email profile",
                ["state"] = state,
                ["code_challenge"] = challenge,
                ["code_challenge_method"] = "S256",
                ["prompt"] = "select_account"
            });
        return Ok(new { authorizationUrl, state, codeVerifier = verifier });
    }

    [HttpPost("exchange"), AllowAnonymous, EnableRateLimiting("auth")]
    public async Task<IActionResult> Exchange(ExchangeRequest input, CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        if (!Enabled) return NotFound();
        if (!Request.IsHttps) return StatusCode(403);
        if (!ValidPort(input.Port) || !ValidProof(input.CodeVerifier) ||
            string.IsNullOrWhiteSpace(input.Code) || input.Code.Length > 4096 || input.Code.Any(char.IsControl))
            return BadRequest(new { message = "Invalid OAuth callback" });

        // Fixed Google endpoint, no redirects and no credential values in logs.
        // Google binds the single-use authorization code to client, redirect and PKCE.
        using var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "authorization_code",
            ["client_id"] = ClientId!,
            ["client_secret"] = ClientSecret!,
            ["redirect_uri"] = Redirect(input.Port),
            ["code"] = input.Code,
            ["code_verifier"] = input.CodeVerifier!
        });
        string? credential;
        try
        {
            using var response = await Google.PostAsync("https://oauth2.googleapis.com/token", form, ct);
            if (!response.IsSuccessStatusCode)
                return Unauthorized(new { message = "Google rejected the authorization code. Sign in again." });
            var token = await response.Content.ReadFromJsonAsync<GoogleTokenResponse>(cancellationToken: ct);
            credential = token?.IdToken;
        }
        catch (Exception e) when (e is HttpRequestException or JsonException || e is OperationCanceledException && !ct.IsCancellationRequested)
        {
            return StatusCode(502, new { message = "Google token exchange unavailable" });
        }
        if (string.IsNullOrWhiteSpace(credential))
            return Unauthorized(new { message = "Google did not return an identity token" });

        var result = await sender.Send(new GoogleLoginCommand(credential) { DesktopOAuth = true }, ct);
        var fresh = await sessions.CreateAsync(result.User.Id, ct, "PakPost Desktop", result.User.AvatarUrl);
        // The Google access/refresh token and internal JWT are never returned.
        return Ok(new { desktopToken = fresh.OpaqueToken, fresh.ExpiresAt });
    }

    public sealed record StartRequest(int Port);
    public sealed record ExchangeRequest(int Port, string Code, string? CodeVerifier);
    private sealed record GoogleTokenResponse([property: JsonPropertyName("id_token")] string? IdToken);
}
