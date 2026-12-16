# Desktop Google OAuth callback (optional)

The desktop client can use Google Authorization Code + S256 PKCE via the system browser. The selected PakPost backend generates the random state and PKCE verifier, provides the authorization URL to Rust, and exchanges the Google code using the configured Desktop OAuth client. The verifier is never passed to JavaScript or the browser. Rust validates the callback state and accepts only the loopback listener's exact Host and callback path. The desktop session stays in Rust (optional existing OS credential vault). The existing browser login and explicit approval pairing are unchanged.

## Configure

1. In the same Google Cloud project, create a separate OAuth client of type **Desktop app**. Keep the existing Web OAuth client and consent screen. Use the Google-generated Desktop client ID and secret. Do not place the secret in VITE variables, source control, or desktop bundles.
2. In the server's root `.env` for Compose, set:

```dotenv
DESKTOP_AUTH_ENABLED=true
GOOGLE_DESKTOP_CLIENT_ID=YOUR_DESKTOP_CLIENT_ID.apps.googleusercontent.com
GOOGLE_DESKTOP_CLIENT_SECRET=YOUR_DESKTOP_CLIENT_SECRET
```

   Direct .NET environment names are `DesktopAuth__Enabled`, `Google__DesktopClientId`, and `Google__DesktopClientSecret`. The backend must be served over HTTPS. Google must be reachable from the backend. If the OAuth app is in Testing, add the accounts to Test users.
3. Rebuild/redeploy the backend, then build and install the updated desktop app. Do not publish a release before testing all supported desktop targets.
4. For older or unconfigured servers, a 404 from the new OAuth start endpoint falls back to existing explicit browser approval. Other errors do not silently downgrade. Old desktop clients can continue the previous flow.

## Expected behavior

Click Sign in with Google, choose an account in the system browser, then Google redirects to `http://127.0.0.1:<random-port>/oauth2redirect`. No manual PakPost approval is required. The local callback displays a completion page only after the selected backend creates a session. The desktop attempts to restore foreground focus (OS/window manager policy may prevent it), then reloads the workspace. The browser tab may need manual closing. Cancellation/expiry invalidate the pending native request and close the listener; browser callbacks with wrong state/host are rejected. No automatic account linking by email is introduced.

## Verify before release

- Run Rust unit tests for callback parsing and URL validation, backend build/tests, and frontend tests.
- Real Google sign-in on Linux, Windows, macOS Intel and Apple Silicon; cancel and deny access; sign in with a different account; switch server profiles; close settings while waiting; verify no stale session is accepted.
- Confirm Web Google login still uses the Web client audience; native login uses only the Desktop client audience; confirm legacy pairing and local mode still work.
- Confirm logs, UI, browser storage and persisted settings never contain Google codes, verifier, desktop OAuth secret or opaque desktop credentials. Do not disable TLS verification or old pairing CSRF protection.
