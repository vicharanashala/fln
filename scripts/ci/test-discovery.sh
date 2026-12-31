#!/usr/bin/env bash
# Discovers backend test files for CI.
#
# Usage:
#   bash scripts/ci/test-discovery.sh           — print absolute paths to stdout
#   bash scripts/ci/test-discovery.sh --check   — verify inclusions and exclusions
#
# Excluded files and why:
#   aadhaar-*                        need an esbuild step; none exist on main today but kept as a guard
#   manual-e2e-totp.cjs              manual TOTP workflow; not a CI test
#   students-search-index.test.ts    requires Atlas *_ci search indexes (skips when MONGODB_URI is unset,
#                                    but kept excluded so the intent is explicit)
#   diagnostic-results-entry.test.ts esbuild + node bundle step; already in npm test
#   balvatika-worksheet-routes.test.ts esbuild + bcrypt native stub; run via test:assessment-mode-routes
#   repo-health.test.cjs             checks CHANGELOG.md staleness (always fails outside release cycles)
#                                    and reads Research/fln_L_to_S_crosswalk.json not committed to git
#   backend/src/__checks__/          manual DB-connected assert scripts; the three safe to run in CI
#                                    already have dedicated test: scripts
set -u
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

discover() {
  find "$ROOT/backend/tests" "$ROOT/backend/src" \
    \( -name '*.test.ts' -o -name '*.test.cjs' -o -name '*.check.ts' \) \
    | grep -v node_modules \
    | grep -v '/tests/dist/' \
    | grep -v 'aadhaar-' \
    | grep -v 'manual-e2e' \
    | grep -v 'students-search-index' \
    | grep -v 'diagnostic-results-entry' \
    | grep -v 'balvatika-worksheet-routes' \
    | grep -v 'repo-health' \
    | grep -v '/__checks__/' \
    | sort
}

if [ "${1:-}" = "--check" ]; then
  all=$(discover)
  ok=0 fail=0

  check_found() {
    if echo "$all" | grep -qF "$ROOT/$1"; then
      printf '  FOUND     %s\n' "$1"; ok=$((ok + 1))
    else
      printf '  MISSING   %s\n' "$1"; fail=$((fail + 1))
    fi
  }
  check_excluded() {
    if echo "$all" | grep -qF "$ROOT/$1"; then
      printf '  UNEXPECTED %s\n' "$1"; fail=$((fail + 1))
    else
      printf '  EXCLUDED  %s\n' "$1"; ok=$((ok + 1))
    fi
  }

  echo "=== Required inclusions (files previously missing from CI) ==="
  check_found "backend/tests/paper-generator.test.ts"
  check_found "backend/tests/user-scoping.test.ts"
  check_found "backend/tests/teacher-roster-pagination.test.cjs"
  check_found "backend/src/scanQuality.test.ts"

  echo "=== Required exclusions ==="
  check_excluded "backend/tests/repo-health.test.cjs"
  check_excluded "backend/tests/balvatika-worksheet-routes.test.ts"
  check_excluded "backend/tests/diagnostic-results-entry.test.ts"
  check_excluded "backend/tests/students-search-index.test.ts"
  check_excluded "backend/src/__checks__/balvatikaMasteryRating.check.ts"
  check_excluded "backend/src/__checks__/certification.check.ts"

  printf '\n%d/%d checks passed\n' "$ok" "$((ok + fail))"
  [ "$fail" -eq 0 ]
else
  discover
fi
