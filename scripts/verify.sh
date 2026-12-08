#!/usr/bin/env bash
# Pre-push gate (CLAUDE.md "Definition of done"): format, lint, typecheck and tests must all pass.
# Run from anywhere: `pnpm verify`. Needs local Postgres + Redis for the API tests.
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n==> %s\n' "$1"; }

step "format:check"; pnpm format:check
step "lint";         pnpm lint
step "typecheck";    pnpm typecheck
step "test";         pnpm test
printf '\nverify: all checks passed\n'
