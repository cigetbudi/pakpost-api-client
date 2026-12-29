# Changelog

## 0.1.7 — Workbench, Performance & Privacy

### Added

- Expanded multi-protocol workbenches and REST interoperability.
- Independent Web, Backend and Desktop product version reporting, API compatibility checks and system health visibility.
- Dedicated read-only History Workbench with options to inspect or reconstruct requests.

### Improved

- Collection hierarchy and explorer rendering, database health probes and desktop connection pooling.
- Application startup, lazy loading, response retention and scripting runtime efficiency.

### Security and privacy

- Restrict new persistent desktop history metadata to explicitly Local requests; Cloud history stays session-scoped.
- Sanitize recognized literal credentials and execution output from draft recovery while preserving authored content and variable references.
- Strengthen native history IPC validation and expand proxy address-policy regression coverage.

### Known limitations

- Legacy history storage is retained on disk but no longer loaded by the new history implementation. Downgrading may expose it again.
- Sanitized recovery may require re-entering credentials; it is not a general secret scanner or encrypted vault.
- Outstanding dependency advisories and native platform verification requirements are documented in `docs/security/combined-source-security-batch.md`.
- Optional sandbox splitting remains opt-in pending native verification.

## 0.1.6 — Advanced API Workbench, Security & Performance

### Added

- Response Compare with JSON differences and environment comparison.
- API Test Suite with no-code assertions and data-driven testing.
- Visual API Workflow with branching, retries and variable extraction.
- Developer Toolbox with JWT, HMAC, hashing and encoding utilities.
- Passive API Security Inspector.
- WebSocket client with bounded message history.
- Server-Sent Events (SSE) client.
- GraphQL client with variables, introspection and schema explorer.
- Optional native Google OAuth with PKCE and automatic loopback callback.
- Session cookie manager and global ALPN configuration.
- Multiple environment file imports.
- Hoppscotch collection export.
- Searchable environment selector.
- Manual release of inactive request responses.

### Improved

- Legacy and modern Postman scripting compatibility.
- Native Bruno scripting and collection interoperability.
- Insomnia import and export compatibility.
- Built-in scripting libraries and sandbox APIs.
- Collection settings caching and explorer performance.
- Runtime variable previews and unresolved variable indicators.
- Session history and response memory retention.
- Lazy loading and QuickJS initialization.
- Background response formatting.
- Collection Runner state updates.
- Request editor, response viewer and example saving.
- Consistent Tools UI across Light, Dark and OLED themes.

### Security

- Hardened QuickJS scripting isolation and resource limits.
- Remediated identified vulnerable dependencies.
- Expanded HTTP proxy address policy regression coverage.
- Bounded realtime message history and workflow execution.
- Isolated regular expression execution with timeout.
- Preserved existing authentication and encryption policies.

### Quality

- Expanded frontend, backend and scripting regression coverage.
- Validated production bundle performance budgets.
- Validated local GraphQL, WebSocket and SSE smoke tests.
- Verified production Web and Backend deployment.

### Known Limitations

- Test Suite and Workflow configurations are session-scoped with manual JSON import/export.
- WebSocket and SSE use browser/WebView transport.
- GraphQL subscriptions are not supported.
- Native Google OAuth requires optional server-side configuration.
- gRPC and CLI are outside the scope of this release.

## 0.1.5

### Added

- Native Desktop Local Mock Server.
- Password-protected encrypted backups.
- Built-in dynamic variables.
- Request execution timeline.
- URL undo and redo.
- Request body variable autocomplete.
- Recursive folder duplication.
- Explorer keyboard navigation and bulk selection.
- Dedicated read-only request and response example workbench.

### Improved

- Postman, Bruno, Insomnia, Hoppscotch and OpenAPI compatibility.
- Imported request and response example snapshots.
- Cloud example navigation without unnecessary endpoint loading.
- Active request and example highlighting.
- Request and response editor spacing.
- Workbench layout controls.
- Unified Beautify and Comment toolbar.
- Google sign-in and Desktop approval interfaces.
- Five-second auto-close countdown after successful Desktop approval,
  where supported by the browser.

### Quality

- Expanded frontend, backend, desktop and browser regression coverage.
- Validated production bundle performance budgets.
- Preserved existing authentication, encryption and permission policies.

## 0.1.0 — Initial REST release

Feature baseline (not a commit-by-commit chronology):

- REST workbench with local/cloud storage, collections, folders, environment and collection variables, cURL import and code generation.
- Google sign-in, workspace roles, invitations, membership removal and realtime member updates.
- Workspace envelope encryption, session revocation and authorization hardening.
- Desktop Tauri app with native HTTP, cancellation, SQLite, connection profiles, browser pairing, OS credential-vault login and native realtime fallback.
- Adaptive web/mobile layout, Light/Dark/AMOLED, command palette, pin tabs, script snippets and response analysis.
- Collection Runner with CSV/JSON iteration data and JSON/JUnit reports; extended but incomplete Postman-style scripting and JSONPath support.
- QuickJS resource limits, desktop CSP, production logging/redaction, persistent Data Protection, deployment readiness, backup utilities and read-only k6 baseline.

Known limitations: Cloud undo-delete, full JSONPath/Postman parity, granular DNS/TCP/TLS timings, signed installer distribution and auto-update are not complete. No multi-instance realtime guarantee or independent security certification. Feature-frozen; subsequent changes should be fixes and maintenance.
