#!/usr/bin/env bash
# Fixed local development target. No migrations, writes, or real payload output.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
[[ ${PAKPOST_DEV_CONFIRMED:-} == YES ]] || { echo 'DEV confirmation required' >&2; exit 2; }
# Eliminate service overrides and hostaddr overrides. Credentials may come from
# a local .pgpass file or an explicitly exported PGPASSWORD; never echo them.
unset PGSERVICE PGSERVICEFILE PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGOPTIONS PGSSLMODE PGREQUIREPEER PGTARGETSESSIONATTRS
export PGHOSTADDR=127.0.0.1 PGSSLMODE=disable PGCONNECT_TIMEOUT=5
export PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=5000 -c lock_timeout=1000'
psql -X -w -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 5433 -U pakpost_dev -d pakpost_dev -f scripts/load/profile-dev-postgres.sql
