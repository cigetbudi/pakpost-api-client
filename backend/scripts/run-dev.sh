#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

exec env -i HOME="$HOME" PATH="$PATH" \
  bash --noprofile --norc -c '
    set -euo pipefail

    set -a
    source ./.env.dev
    set +a

    expected="Host=127.0.0.1;Port=5433;Database=pakpost_dev;Username=pakpost_dev;Password=pakpost_dev_local;SSL Mode=Disable;"

    if [[ "$ConnectionStrings__Postgres" != "$expected" ]]; then
        echo "BLOCKED: Invalid development database."
        exit 1
    fi

    if [[ "$WorkspaceEncryption__MasterKeyId" != "dev-master-v1" ]]; then
        echo "BLOCKED: Invalid development master key ID."
        exit 1
    fi

    echo "======================================"
    echo " PakPost Development Backend"
    echo " Database : pakpost_dev"
    echo " Host     : 127.0.0.1:5433"
    echo " API      : http://127.0.0.1:5080"
    echo "======================================"

    exec dotnet run \
        --project src/Pakpost.Api/Pakpost.Api.csproj \
        --no-launch-profile
  '
