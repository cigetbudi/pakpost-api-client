# Advanced API Workbench

Open **Tools** on the main rail. The existing REST client, collections, environments, runner and QuickJS remain unchanged. The new module is lazy-loaded. There are no new dependencies, database migrations, backend endpoints, gRPC, or CLI changes.

## What works in the first integrated implementation

- Compare: manually capture two existing REST responses (captures survive returning to REST in the same account/workspace), or send a dedicated request to two selected environments. Compare exact JSON number tokens, ignore JSON Pointer paths, compare status/headers; duplicate keys or invalid JSON fall back to raw text comparison. Numeric notation differences (1 vs 1.0) are intentionally reported. Truncated/binary bodies cannot be compared.
- Tests: visual assertions for status, elapsed time, headers, JSON Pointer, equality/contains/exists/less/greater, and JSON Schema draft-07 via the existing QuickJS/Ajv sandbox. Run data rows sequentially. Reports retain metadata rather than full responses. Export reports as JSON. Configuration can be copied/pasted manually.
- Workflow: drag to reorder request nodes (or use arrows), select a success and failure destination, extract response fields into local variables, delay, retry GET/HEAD only. Branches are explicit and can be cyclic, but bounded. URLs are resolved before approval; extracted values cannot modify destinations. Copy/paste configuration for reuse.
- Toolbox: JWT decode/expiry inspection (not verification), HMAC-SHA256 Base64, SHA-256 hex, UTF-8 Base64, URL encoding, UUID, JSON formatting, and regex in a time-limited separate worker.
- Security: passive inspection of an existing REST response; HTTP/HTTPS scheme, exposed headers, possible sensitive JSON fields. Does not verify TLS certificates independently, exploit vulnerabilities, probe servers or promise that missing headers are vulnerabilities. JWT inspection uses Toolbox.
- WebSocket: WebView/browser text messages, binary size metadata, connect/disconnect, bounded history. No custom handshake headers or native WebSocket transport; browser-managed cookies and Origin may apply. Only connect to trusted destinations.
- SSE: fetch streaming, credentials omitted, redirect blocked, event ID and manual reconnect, bounded history. No native SSE transport or custom auth headers. CORS / mixed-content / WebView policies may apply.
- GraphQL: HTTP POST query/mutation, variables, operation name, headers and limited introspection-based type/field explorer. No subscription transport, schema autocomplete or full schema IDE.

## Scope and behavior

The dedicated HTTP composer uses existing Native (desktop) or Browser (CORS) transport. It does not inherit existing request scripts, collection authorization, proxy/extension modes, dynamic variables, Vault or Cookie Jar. Only readable values from the selected environment are used, with `{{name}}` substitution. Cloud-masked values are not retrieved. Template replacements in raw bodies are literal; use JSON-safe values. Use explicit headers for authentication. Environment and workspace data are not written. Request drafts and results are in RAM; leaving the module clears them except the two explicitly captured REST responses. Account/workspace changes clear the session. Test/workflow configuration can be copied/pasted, but it may contain credentials: redact before saving or sharing. This is not yet a new persisted collection item or Cloud-synchronized workflow model.

Limits: input 256 Ki characters, transport response max 1 MiB (existing interceptor), at most 20 suite data rows and 30 rules, up to five 16 Ki-character schemas per rule group, 20 workflow nodes / 30 executed steps / 40 actual requests, retry max twice for GET/HEAD, delay max 5 seconds, streaming max 2 minutes / 2000 incoming messages or 4 MiB total, 100 retained messages / 256 Ki characters. Two REST captures max. Preview shows at most 8192 characters. Regex timeout 1 second. Browser WebSocket messages are only bounded after receipt (the browser can buffer a frame before delivery).

## Local smoke test (no credentials, no Internet)

From `frontend`, run `python3 -u scripts/advanced-workbench-mock.py` in a separate terminal. This binds `127.0.0.1:18891`, independent of the earlier port 18890. The GraphQL route returns canned fixture data, not a real GraphQL engine. Then run `node scripts/advanced-workbench-smoke.mjs` (Node 22+). It checks HTTP diff, workflow, GraphQL fixture, actual SSE and actual WebSocket echo.

Manual UI checks in the desktop dev build:

1. REST: send GET `http://127.0.0.1:18891/a`; open Tools / Compare and capture A. Return to REST and GET `/b`; capture B. Ignore `/traceId`. Compare captures: `/data/amount` differs.
2. Tests: GET `http://127.0.0.1:18891/echo`, add JSON rule `/responseCode` equals `"00"`, add JSON Schema with `{"type":"object","required":["data"]}`; run. Export report. Use two data rows for variable templates if needed.
3. Workflow: first node POST `/auth`, body `{}`, extract `{"id":"/id"}`. Add POST `/echo` node with body `{"id":{{id}}}` and JSON rule `/data/id` equals `42`. Both should pass. Change the first URL to `/failure` with GET to test a failure branch.
4. Toolbox: HMAC input `The quick brown fox jumps over the lazy dog`, key `key`, expected Base64 `97yD9DBThCSxMpjmqm+xQ+9NWaFJRhdZl0edvC0aPNg=`.
5. Security: inspect the REST GET `/a` result. Plain HTTP and wildcard CORS are expected observations on the local fixture.
6. WebSocket: connect `ws://127.0.0.1:18891/ws`, send `hello`, expect `hello` echoed. Disconnect. SSE: connect `http://127.0.0.1:18891/events`, expect five update events; reconnect to resume IDs.
7. GraphQL: endpoint `http://127.0.0.1:18891/graphql`, query `query { __typename }`, execute. Load schema shows `Query` and `Fixture`.
8. Switch account/workspace or leave Tools; verify connection cancellation, capture clearing on scope change, and existing REST UI unchanged. Verify all three themes.

## Regression and performance gates

```sh
node --test tests/advanced-workbench/advancedWorkbench.test.js
bunx playwright test --config=playwright.security.config.js advanced-workbench.spec.js sandbox.spec.js
bun run test:node
bun run build
bun run perf:check
bun audit
```

Keep the existing 300 KiB initial JS / 75 KiB initial CSS budgets; do not increase them for the new feature. Verify actual Tauri/WebKit UI, production bundle and memory usage locally before considering production-ready. No deploy or release is involved.
