# Multi-protocol workbench — local foundation

This development patch moves GraphQL, WebSocket and SSE out of Tools and adds a separate gRPC-Web workbench. The REST library, backend API, PostgreSQL schema, Tauri commands and existing local SQLite database remain unchanged. The patch is intentionally not a complete native gRPC/cloud implementation.

## Implemented

- Four independent module-rail entries and lazy workbench loading. Tools keeps Compare, Tests, Workflow, Toolbox and Security.
- Local template collections grouped by collection name and nested folder path, with search, save/delete, versioned JSON import/export and at most 200 requests/1 MiB per protocol/account. Import appends new identities; no implicit network activity. Empty folders are not separate records.
- Up to 12 independent draft tabs per protocol. Drafts survive module navigation in memory only. Account, workspace or active environment changes reset in-memory drafts. Switching tabs, modules, or context cancels operations and clears live results; no connection is left running in a hidden tab.
- Active environment variables, literal or referenced bearer token (masked by default) and JSON headers for HTTP-based transports. The native HTTP transport is reused for Desktop GraphQL; GraphQL HTTP on Web uses browser CORS. Introspection and bounded schema search; GraphQL subscriptions use `graphql-transport-ws` with acknowledgement, ping/pong and completion.
- WebSocket uses browser/WebView connection semantics, supports text messages and a saved message template per saved request; no custom handshake headers or Socket.IO support. SSE supports bearer/headers, event filter and manual reconnect with Last-Event-ID. Streams are bounded to two minutes, 100 retained messages/256 Ki characters, and the existing transport's incoming message/byte caps.
- gRPC-Web binary unary only: enter server origin, `package.Service/Method`, and encoded Protobuf bytes in hexadecimal. The workbench writes and parses uncompressed gRPC-Web frames and reads `grpc-status` from the trailer frame. Requires an actual gRPC-Web-compatible endpoint (e.g. gateway with CORS); a native HTTP/2 gRPC server is not interchangeable. Compressed, streaming, and trailers-only HTTP-header variants are not supported. This is not a native gRPC client.

## Local storage and privacy

New templates use separate account/protocol keys in browser/WebView localStorage, not the REST SQLite collection repository or cloud workspace. The storage is unencrypted. Only explicit save/import writes a template. Literal bearer values and literal headers are removed (only variable references and recognized authorization-prefix references are saved); URLs with embedded credentials or literal query values are refused. Query text, GraphQL variables, URL path and message/Protobuf payloads can still contain sensitive literals. Review and use variable references before saving or sharing/exporting a template. Responses, resolved environment values, connection state and event history are not stored. No REST cookies, Vault, collection scripts, or REST collection metadata are inherited. Browser-managed WebSocket cookies and Origin can still apply; a confirmation warns before connecting.

## Verification

Run from `frontend`:

```sh
node --test tests/protocols/protocolWorkbench.test.js tests/advanced-workbench/advancedWorkbench.test.js tests/requests/v015MockWorkbench.test.js
bun run test:node
bun run build
bun run perf:check
bunx playwright install chromium
bunx playwright test e2e/protocol-workbench.spec.js --workers=1 --max-failures=1
```

The three test files (33 tests) were run on the supplied snapshot and passed. The full Node suite without dependencies reports the same 30 failing test names before and after, caused by missing installed packages; 12 new tests pass. The dependency-complete build, performance-budget check and browser E2E require the developer environment. Do not publish before all pass. No new dependency or budget increase is included.

## Deferred scope (not implemented)

- Cloud protocol collections with workspace RBAC, encrypted storage, migrations and concurrency control; desktop SQLite persistence of protocol collections. Do not migrate the existing PostgreSQL production database for this patch.
- Native gRPC HTTP/2 using verified Rust transport, .proto import and descriptor resolution, server reflection, unary/client/server/bidirectional streaming; native WebSocket handshake metadata.
- GraphQL language-aware autocomplete, shared vault and collection-scoped variables/scripts, protocol-specific complete import/export interoperability (Postman/Bruno/Insomnia), comprehensive real-server/browser/Desktop testing. Current export is a PakPost-specific JSON template format.

For Cloud/SQLite development integration, see [Multi-protocol storage](protocol-cloud-storage.md).
