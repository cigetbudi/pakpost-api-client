# v0.1.4 development batch — Core

Development only. Keep published v0.1.3 untouched until the complete release gate passes.

- Local folders, requests and examples have typed selection keys. Ctrl/Cmd-click toggles, Shift-click extends the range, Ctrl/Cmd+A selects expanded/filtered rows, Escape clears selection. Delete is scoped to a focused explorer row. Bulk delete confirms the selected item types; selected folders include their children. Local bulk move supports folders and requests across collections, via dialog or folder/collection drop. Response examples are not independently movable. Collection hierarchy operations retain their existing single-item controls. Bulk row reorder is not implemented.
- Cloud response example Delete/Backspace/F2 acts on the example, not the parent request. Cloud bulk delete remains the existing server operation. Multi-request move reuses the existing revision-aware and authorization-checked API, including across collections in the same workspace. A failed move stops the batch and reports how many requests succeeded; completed moves are not rolled back. Cloud selection is scoped to one collection and the loaded rows (maximum 200 for bulk operations). Cloud multi-folder/mixed moves and multi-example selection are not implemented.
- SMTP delivery uses MailKit 5.0.0 and existing MIME renderers. `SMTP_SECURITY=Auto` maps 465 to implicit TLS and other ports to required STARTTLS. Explicit values: `SslOnConnect`, `StartTls`. `SMTP_SENDER_NAME` is optional. No disabled certificate validation, no plaintext fallback, and no SMTP provider-specific dependency. Existing credentials remain in the deployment environment, not source code. Refresh backend third-party license evidence before distribution.

## Release gates still required

- Full frontend build/unit/e2e tests; native Tauri smoke tests and Cloud permission/revision integration checks.
- .NET restore, vulnerability check, unit/integration tests, SMTP test with a controlled test recipient; confirm both invitation kinds render the embedded logo.
- Unified flat virtual tree, normalized SQLite storage and larger-capacity benchmarks are separate remaining Phase 1 work. No local or cloud storage reset/migration is performed by this batch.
