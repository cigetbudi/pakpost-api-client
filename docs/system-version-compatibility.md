# System versioning and diagnostics

Desktop uses the native Tauri application version. Web uses `frontend/package.json`
and emits `version.json` at build time. Backend uses the API project assembly version
(`backend/src/Pakpost.Api/Pakpost.Api.csproj`). All start at 0.1.6; this patch does not publish a release.
Maintain independent product versions, and retain the existing common Git release tag
and signed desktop updater workflow. Do not change release scripts or tags until release policy is reviewed.

`GET /api/system/version` returns public, non-secret version metadata and the inclusive
supported client API contract range. Product SemVer is not an API compatibility test.
A new incompatible contract must explicitly adjust the advertised range and client contract.
A missing or invalid manifest is unknown (legacy); it does not block sign-in. An explicit
range mismatch blocks new Desktop sign-in; the web UI and existing sessions show status only.

The System Health panel uses the current origin for Web and the selected native HTTPS
profile for Desktop. Local mode skips remote checks (SQLite itself is not probed).
The public endpoints report liveness and readiness. Database latency remains authenticated;
its value includes connection opening, `SELECT 1`, and any transient retry. It is not a network-only RTT.
Desktop diagnostics use fixed paths, no credentials, no redirects and bounded response bodies.

Optional Compose image tags (defaults remain `local`):

```sh
PAKPOST_BACKEND_IMAGE_TAG=0.1.6 PAKPOST_WEB_IMAGE_TAG=0.1.6 docker compose config --images
```

Tags are operator-selected labels and must match the actual built component versions.
No database schema changes, deployments, or production operations are required for this patch.
