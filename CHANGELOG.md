# Changelog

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
