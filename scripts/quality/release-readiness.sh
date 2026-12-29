#!/usr/bin/env bash
# Local-only evidence runner; never deploys, migrates, commits or changes versions.
set -uo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")/../.." || exit 2
root=$PWD
audit=0; load=0; db=0; dry=0
usage() { cat <<'HELP'
Usage: bash scripts/quality/release-readiness.sh [--audit] [--load] [--db] [--dry-run]
Default: full regression/build/security, browser profiling, bundle and CPU metrics,
         tracked-tree and legal source checks. Logs in a private /tmp directory.
--audit  Online dependency advisories + redacted Gitleaks history scan
--load   Guest read-only k6 at http://127.0.0.1:5173 (start DEV first)
--db     Read-only query plans at 127.0.0.1:5433/pakpost_dev (psql, .pgpass)
--dry-run  Print selected stages without executing them
--load/--db require PAKPOST_DEV_CONFIRMED=YES; never target production.
HELP
}
for arg in "$@"; do
  case "$arg" in
    --audit) audit=1;; --load) load=1;; --db) db=1;; --dry-run) dry=1;;
    --help|-h) usage; exit 0;; *) usage >&2; exit 2;;
  esac
done
if (( (load || db) && !dry )) && [[ ${PAKPOST_DEV_CONFIRMED:-} != YES ]]; then
  echo 'Confirm the loopback services are DEV: PAKPOST_DEV_CONFIRMED=YES' >&2; exit 2
fi
if (( !dry )); then
  report=$(mktemp -d /tmp/pakpost-readiness.XXXXXX) || exit 2
  printf 'Evidence directory: %s\n' "$report"
  { git rev-parse HEAD; git status --short; node --version; } > "$report/context.txt" 2>&1
  printf 'stage\tstatus\tseconds\n' > "$report/summary.tsv"
fi
failed=0; skipped=0
run() {
  local name=$1; shift
  if (( dry )); then printf 'RUN %s\n' "$name"; return 0; fi
  local start=$SECONDS status rc
  printf '\n=== %s ===\n' "$name"
  "$@" 2>&1 | tee "$report/$name.log"
  local results=("${PIPESTATUS[@]}")
  rc=${results[0]}; if (( results[1] != 0 )); then rc=1; fi
  if (( rc == 0 )); then status=PASS; else status="FAIL($rc)"; failed=$((failed+1)); fi
  printf '%s\t%s\t%s\n' "$name" "$status" "$((SECONDS-start))" >> "$report/summary.tsv"
}
skip() {
  local name=$1 reason=$2
  printf 'SKIP %s: %s\n' "$name" "$reason"
  if (( !dry )); then printf '%s\tSKIP\t0\n' "$name" >> "$report/summary.tsv"; fi
  skipped=$((skipped+1))
}
# Independent stages keep later evidence available if one test group fails.
run frontend make test-frontend
run backend make test-backend
run static-server make test-docker
run build make build
run desktop make test-desktop
run browser make test-e2e
run security make test-security
run bundle bash -c 'cd frontend && node scripts/performance-audit.mjs'
run browser-profile bash -c 'cd frontend && bun x playwright test --config playwright.profiling.config.js'
run explorer-standard bash -c 'cd frontend && PAKPOST_BENCH_MODE=standard PAKPOST_BENCH_ROWS=500 bun x playwright test e2e/explorer-scalability.spec.js -g "large Local explorer" --workers=1'
run explorer-optimized bash -c 'cd frontend && PAKPOST_BENCH_MODE=optimized PAKPOST_BENCH_ROWS=500 bun x playwright test e2e/explorer-scalability.spec.js -g "large Local explorer" --workers=1'
run hierarchy node frontend/scripts/benchmark-combined-performance.mjs
run local-library node frontend/scripts/benchmark-local-library.mjs
run script-scope node frontend/scripts/benchmark-script-scope.mjs
run diff-check git diff --check
run staged-diff-check git diff --cached --check
run tracked-tree python3 scripts/release/audit-tracked.py HEAD
run release-legal python3 scripts/release/verify-legal.py source
# Advisory sources require network; dotnet listing exit code alone is not an advisory gate.
if (( audit )); then
  run audit-bun bash -c 'cd frontend && bun audit'
  run audit-nuget bash -c 'cd backend && dotnet list Pakpost.slnx package --vulnerable --include-transitive'
  run audit-rust bash -c 'cd desktop/src-tauri && cargo audit'
  run audit-gitleaks gitleaks git --redact=100 --no-banner --log-opts=--all .
  echo 'Inspect advisory output manually, especially NuGet; command success does not mean no CVEs.'
else skip advisories 'opt in with --audit'; fi
if (( load )); then
  # No remote override, no authenticated token and no proxy environment.
  run load env -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY -u http_proxy -u https_proxy -u all_proxy -u PAKPOST_SESSION -u ALLOW_REMOTE BASE_URL=http://127.0.0.1:5173 MODE=guest NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost k6 run scripts/load/pakpost-readonly.k6.js
else skip load 'opt in with --load against DEV'; fi
if (( db )); then
  run postgres-plan bash scripts/load/profile-dev-postgres.sh
else skip postgres-plan 'opt in with --db against DEV'; fi
skip native-memory 'measure actual desktop PID separately; see docs'
skip integration 'requires separate disposable DB confirmation; see docs'
skip release-artifacts 'signing, backup restore, deployment and cross-platform smoke are separate approvals'
if (( dry )); then exit 0; fi
printf '\n=== Summary ===\n'; cat "$report/summary.tsv"
printf '\nFailed stages: %s; skipped stages: %s\nEvidence: %s\n' "$failed" "$skipped" "$report"
echo 'PASS means the command succeeded, not that every performance/security/release criterion is satisfied.'
if (( failed )); then exit 1; fi
