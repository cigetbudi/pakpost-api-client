# Combined batches 5–9: measurement and release readiness

Based on `d0e86063a7051c1b2583e5c3554d6a95aea29620`. No application behavior, dependency, version, index, migration or deployment changes are included. This batch collects evidence; do not claim a performance gain or release approval before comparing results.

## Run from the repository root

```sh
bash scripts/quality/release-readiness.sh --dry-run
bash scripts/quality/release-readiness.sh
```

Requires existing Bun/Node/.NET/Rust/Playwright prerequisites. Install the locked dependencies as described in `docs/testing.md`; install Chromium using `cd frontend && bun x playwright install chromium` if missing. Stop any other preview server on ports 4173/4174 before running. Tests use the existing local build and test commands; no production configuration is loaded by this runner. The summary is written to a private directory under `/tmp`, and all independent stages are attempted even if one fails. A failed stage makes the runner exit nonzero. Missing prerequisites are failures, not silent passes. Some test stages rebuild assets; this prioritizes reuse of existing quality gates over speed of the runner.

### Optional online and local database/load stages

Start the isolated development backend (`backend/scripts/run-dev.sh`) and frontend (`bun run dev` from `frontend`) first. Verify that the backend is using `pakpost_dev` on local port 5433 and the frontend points to the local backend. Never use a tunnel to production on these ports. k6 uses only the existing guest read-only scenario, at most five VUs; no authenticated traffic or database readiness hammering. `psql` requires the dev password via a local `.pgpass` (mode 0600) or an explicitly exported `PGPASSWORD`; the script never prints it. The query plan uses a fixed dev database, read-only transaction, bounded timeouts, and no result rows.

```sh
PAKPOST_DEV_CONFIRMED=YES bash scripts/quality/release-readiness.sh --audit --load --db
```

`--audit` is optional and queries public advisory services, and also runs a redacted Gitleaks history scan (requires `gitleaks` and `cargo-audit`). Review all Bun, NuGet and Rust reports; a successful command does not prove zero vulnerabilities. No dependency upgrades are applied automatically. This runner does not execute authenticated k6, remote load, or migrations. The tracked-tree check inspects HEAD, not the uncommitted patch; repeat on the candidate commit. If needed, run the existing integration suite separately against a verified disposable **local** `pakpost_integration_*` DB, following `docs/testing.md`. Do not reuse the production DB.

## Interpret evidence

| Area | Evidence | Interpretation |
|---|---|---|
| Frontend startup | STARTUP_PROFILE: five fresh contexts; median ready, navigation and paint timings | Compare same browser/OS, same build type and workload; guest, mocked auth, not cold process launch or real login |
| Browser retention | HEAP_PROFILE: post-GC heap, DOM nodes, documents, listeners after five eight-tab cycles | Investigate repeatable upward trends after warm-up; a single increase is not proof of a leak; does not measure native memory |
| Explorer | standard vs optimized 500-row Playwright tests; mounted rows, p95 frame time | Compare real browser measurements, not 10,000-request native capacity |
| Synthetic CPU | hierarchy, local-library and script-scope microbenchmarks | Isolated algorithm timings, not end-to-end speed |
| Bundle | existing gzip budget plus detailed audit | Keep limits JS 300 KiB, CSS 75 KiB, editor 250 KiB, console 10 KiB |
| Backend load | k6 p95 and errors | Guest smoke only; not authenticated throughput or maximum capacity |
| PostgreSQL | query plans, actual rows, buffers, execution time | Sample collection may be small/empty; inspect representative data before changing indexes; not exact EF SQL plan |
| Security | backend/browser checks and optional advisories | No claim of penetration test or comprehensive audit |

Keep the report directory private. Do not share full logs without checking for secrets. Store before/after reports from identical machines and conditions outside the repository. A small difference may be noise.

## Native desktop memory (Linux)

Start the actual desktop app in DEV or Local mode. Use the root PakPost process PID, not Bun/Vite or Cargo's PID. Find it with `pgrep -af pakpost` and verify the process. Record baseline, repeated tab/request workloads, close tabs and allow cooldown; compare equivalent states. Use an empty/synthetic Local workspace or isolated test account. Never use production data.

```sh
node frontend/scripts/benchmark-desktop-memory.mjs <PID>
node frontend/scripts/benchmark-memory-retention.mjs <PID> /tmp/pakpost-memory-$(date +%s).jsonl 5000
```

Type phase labels (`idle`, `tabs`, `cooldown`, `release`) while sampling. Ctrl+C stops. Prefer PSS, note missing PSS processes, and remember only descendants are included. WebView heap and process memory differ; retained caches are not automatically leaks.

## Release gates still requiring explicit review

- Review all failures, advisories and warnings, then rerun targeted checks after actual changes. Never raise budgets just to pass.
- Compare repeated startup, RAM, DB, and HTTP measurements before choosing further optimization. No global decrypted-data cache, relaxed TLS, weakened auth, or unbounded pooling.
- Run local integration and authenticated flows (Google login, account/profile switches, sign-out, RBAC, offline/mismatch, ALPN and real scripts). Validate cross-platform packaged desktop separately.
- Review the optional full history secret scan and dependency reports; backup/restore drill remains separate. Do not copy secret values into reports.
- Before any later approved deployment, verify a restorable backup of the VPS PostgreSQL (not Neon), preserve its volume, plan rollback, and review independent version compatibility and signed artifacts. Follow `docs/deployment.md`, `docs/backup-and-recovery.md`, and `docs/updater-release.md`. No push, merge, tag, signing or production deployment is performed here.
