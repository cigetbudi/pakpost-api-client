# Combined performance batch

Baseline: `19be85a48684627e4f80092fa2869298b809ac2c`.

- Frontend: reuse locale collator, skip sorting reachable rows a second time, index children when validating collection moves. No changed sort semantics or UI layout.
- System Health: a valid authenticated detail response already runs readiness. Do not also issue a public readiness request; guests, unavailable or malformed details fall back to the existing public check. Local mode remains offline.
- Backend: reuse the materialized read-only request index list instead of allocating a second array; retain encryption and cursor logic; observe cancellation during decryption. No database schema or pool size change.
- Desktop: share a reqwest client for PakPost remote API traffic only; cap idle connections per host and idle timeout. Keep TLS verification, disabled redirects, request-scoped credentials, profile validation, and arbitrary user HTTP/ALPN behavior unchanged. Restart desktop to reload OS trust/proxy configuration.

## Validation (development only)

From the repository root:

```sh
node frontend/scripts/benchmark-combined-performance.mjs
node --test frontend/tests/collections/collectionHierarchyPerformance.test.js frontend/tests/settings/databaseHealthProbe.test.js
make test-frontend && make test-backend && make test-desktop && make test-docker
```

For browser runtime checks use existing explorer scalability and interaction performance Playwright tests with the development server. Verify desktop reconnect, profile switch, logout and native HTTP with ALPN enabled/disabled. Verify System Health as guest, authenticated, local and degraded; browser network should show three requests per normal authenticated refresh instead of four. When the private health endpoint fails, a public readiness fallback is expected.

For DB latency, run measurements against the disposable dev database only. Do not change pool sizes, indexes, retry policy, encryption or production data without measuring real query plans and workload. Record process memory, startup time, response percentiles and query plans before further optimization. This patch is a first cross-stack pass, not a completed end-to-end performance audit.
