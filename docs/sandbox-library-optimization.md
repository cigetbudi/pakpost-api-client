# Sandbox library optimization and dependency hardening

Measured baseline: Linux release initial PSS 304.16 MiB, peak 485.36 MiB, final 395.27 MiB (workload timing not controlled); sandbox worker 1806.0 KiB raw / 1053.6 KiB gzip. The renderer is a major contributor but QuickJS has not been isolated as the cause of retained memory.

## Default build

- Count UTF-8 input/output bytes without allocating an extra encoded array. Existing quotas, per-phase worker termination, 48 MiB guest memory limit, 3.5 s interrupt deadline and host timeout are unchanged.
- Decode only requested packages, use native base64 decoding when available, and retain only the latest source on the host side. The guest's existing require cache preserves package identity.
- Apply the upstream one-line parse5 surrogate-pair fix (commit `9b57bf8`, GHSA-wp8c-jm64-5g84) to the pinned parse5 7.3.0 source when esbuild bundles Cheerio for the guest. Fail the guest-library build on an unexpected source/version or a missing match. Neither node_modules nor the lockfile is changed. Review/remove this backport when switching to a fixed upstream dependency. This is a scoped mitigation of the shipped guest code, not a dependency upgrade or clean dependency audit.

## Opt-in production split experiment

`PAKPOST_SPLIT_SANDBOX_LIBRARIES=1 bun run build` emits one local data asset per package and a lightweight manifest in the worker. Synchronous guest require() reads only the named allowlisted package from a fixed build-generated URL via a dedicated worker's synchronous XHR. Package data is decoded and evaluated only in QuickJS, not executed as host JS. No arbitrary URL is passed by the guest; no network capability, CSP change, replay of script, or remote CDN is introduced. Normal builds and Vite dev stay inline. Asset loading and Vite worker emission must be verified on the full checkout and Linux WebKit/Tauri before promotion. Failure is explicit; there is no automatic replay or fallback mid-script. A normal build restores the inline catalog.

Audit now separately reports the worker JS and external data assets, so the smaller worker is not confused with a smaller total distribution. Use offline Local profile for native smoke tests. Keep all current libraries and test dynamic require(), aliases, first-use latency, package identity, unknown-name rejection and normal/scripted requests. Compare identical workloads at least three times in fresh desktop processes and record phase markers.

## Dependency status (2026-12-25)

- GHSA-wp8c-jm64-5g84: parse5 7.3.0, upstream patched in 8.1.1. Guest build backport above needs full integration validation.
- GHSA-42h4-gpjh-8xhf, GHSA-qx47-vpjg-465w, GHSA-f3vc-4w2g-4762, GHSA-5pwf-qwq7-cwxj, GHSA-pvqx-4ghw-x6gp, GHSA-67qx-9g9r-35qr: domutils 3.x via Cheerio and its dependency tree. The published fix is in the 4.x line; advisory explicitly states Cheerio 1.2.0 does not work with domutils 4. No blanket override, unsupported upgrade or audit suppression. Existing guest CPU/memory caps mitigate but do not remediate these advisories.
- Keep the audit/release gate open. All seven findings may still be reported because dependency versions are unchanged. Revisit on a compatible Cheerio release; run full scripting compatibility, dependency audit and legal notice checks before release.

References: https://github.com/advisories/GHSA-42h4-gpjh-8xhf ; https://github.com/advisories/GHSA-wp8c-jm64-5g84 ; https://github.com/inikulin/parse5/commit/9b57bf8 .

## Validation

From repository root, `make test-frontend && make test-security && make test-e2e`. From frontend, run `bun run build && bun run perf:audit && bun run perf:check && bun x playwright test --config playwright.profiling.config.js sandbox-split.spec.js`. Then run `PAKPOST_SPLIT_SANDBOX_LIBRARIES=1 bun run build && bun run perf:audit && bun run perf:check && PAKPOST_EXPECT_SPLIT_LIBRARIES=1 bun x playwright test --config playwright.profiling.config.js sandbox-split.spec.js`. Run `bun audit` separately; do not interpret remaining findings as resolved. For experimental native binary: `cd ../desktop && PAKPOST_SPLIT_SANDBOX_LIBRARIES=1 bun run tauri build --no-bundle`. Close old binary, open the new one, verify normal/scripted Local requests, and benchmark with the same script workload and a fresh JSONL file. Rebuild without the flag to return to the default. No deployment, migration, version bump, production credentials or data changes.
