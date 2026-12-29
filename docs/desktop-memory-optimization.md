# Desktop memory optimization (measured follow-up)

Baseline Linux release binary, Local profile: initial PSS 317.68 MiB, peak 505.69 MiB, final 430.63 MiB. Renderer final increase 102.22 MiB; Rust 10.23 MiB; network 0.49 MiB. This is not proof of a memory leak or a QuickJS-specific cause.

This patch removes the module-level recovery graph, avoids repeated initial example sanitation, sanitizes each captured example once per conversion, releases the terminated worker reference even if an authorized host promise is pending, and defers the single-request execution pipeline until Send. The first Send may pay a module-load cost. No worker reuse, capability expansion, response eviction, storage format changes, font removal, dependency change or budget increase.

Validation on the complete checkout:

```sh
make test-frontend
make test-security
make test-e2e
cd frontend
bun run perf:audit
bun x playwright test --config playwright.profiling.config.js
```

Compare production bundle metrics, first Send latency and startup against the previous build. Rebuild the release binary with `cd desktop && bun run tauri build --no-bundle`. Repeat the same Local workload at least three times with a new process and a separate JSONL file per run: idle 60 s, 20 tabs, 10 plain requests, 10 scripted requests, close all except one, cooldown 120 s. Mark each phase in the monitor; use the same endpoint, scripts, response size, theme and hardware. Record PSS and private dirty per process, not just RSS. Repeat cycles within one run to distinguish a plateau from ongoing growth. No claim of reduced native PSS until measured. Existing Cheerio dependency findings and release gates remain open.
