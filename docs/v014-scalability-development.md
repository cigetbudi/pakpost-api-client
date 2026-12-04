# v0.1.4 Phase 1 — scalability batch

Baseline: phase-1 core checkpoint `0205f64ae7b54532158f32332cd2ed98e9262d3b` (provided source archive).

## Scope and limits

- Optimized Local explorer: one flat window per open dense collection (folders, requests, drafts, and expanded response examples). Selection order uses the same flat model, including unmounted items. Standard mode retains the recursive rendering path. Collection headers are still mounted (limit 60).
- Optimized Cloud explorer: flat window per dense non-paged collection when examples are closed and search is empty; server-paged branches retain bounded paging and use the common pinned request window. Expanded Cloud examples and search retain their existing rendering path. This is not yet a single global virtual tree across all collections and server pages.
- Desktop Local library: up to 10,000 requests across 60 collections, 64 MiB serialized entity payload total, 8 MiB per entity. Browser Local remains 500 requests and existing storage limits. Import format limits and Cloud limits are unchanged.
- Local bulk selection supports 10,000 selected items, with a separate 500-independent-folder move guard. Cloud bulk move supports up to 200 selected items in one source collection, including mixed folders/requests; selected descendants are covered by selected ancestors. Cloud folder bulk move is via the Move dialog (not multi-folder drag). Existing per-item server authorization, versions and transactions apply. The batch itself is non-atomic and stops on the first failure.
- Local mutations preserve unrelated collection references; folder lookup uses indexed siblings; queued desktop saves coalesce obsolete snapshots.

## Desktop SQLite

`local_collections_v2` stores metadata and ordering per collection; `local_requests_v2` stores request payload and ordering per collection/request identity. `local_state` still stores environment/history and the v2 marker. Existing collections snapshot is read until the first successful v2 write. That write upserts rows, removes stale rows and the old snapshot, and commits the marker in one transaction. A failed write rolls back. Existing frontend redaction policy is retained. Reads and writes run in a native blocking worker rather than on the UI thread. The JS/native IPC boundary still sends a complete redacted snapshot; only changed SQL rows are rewritten (and reorder changes ordinals). A future delta IPC protocol is a separate optimization.

**Downgrade warning:** v0.1.3 cannot read the v2 collection tables. Before first launch with a new native build, close PakPost and back up the entire local application data directory if you want rollback. Do not delete SQLite WAL/SHM files while the app is running. No PostgreSQL migration or deployment is required.

## Checks

From `frontend/` run `bun run quality:check`, then `node scripts/benchmark-local-library.mjs` (synthetic JS timings, not FPS). Run `PAKPOST_CROSS_BROWSER=1 bun run test:e2e e2e/explorer-scalability.spec.js e2e/explorer-bulk-selection.spec.js e2e/folderMove.spec.js e2e/stability.spec.js --project=chromium --project=webkit --workers=1`. From `desktop/src-tauri/`, run `cargo test --locked --lib collection_tests` and `cargo check --locked`. Use a disposable Local desktop library and a dedicated Cloud test collection, not production data, for manual persistence and mixed-folder move checks. Verify restart restores data; verify a QA user cannot modify Cloud items. Actual desktop FPS, full native compilation, and SMTP delivery still require environment-specific checks.
