#!/usr/bin/env bash
# All the automatic tests of TamaLife, in one command:  bash tests/run-all.sh
#   1. PHP unit tests (Pest, tests/Unit/)                         docker compose exec -T app vendor/bin/pest
#   2. JavaScript unit tests (Vitest, tests/js/)                  docker compose exec -T node npm test
#   3. integration tests on an ISOLATED database (tamalife_test)  bash tests/server/run.sh  (it runs Pest again first)
# The browser tests (tests/browser/*/*.mjs) are run one by one: see README.md, « Tests ».
set -uo pipefail
cd "$(dirname "$0")/.."
status=0
echo "== 1. Pest (PHP)";        docker compose exec -T app vendor/bin/pest --colors=never 2>&1 | tail -3 || status=1
echo "== 2. Vitest (JavaScript)"; docker compose exec -T node npm test --silent 2>&1 | grep -E "Test Files|Tests|FAIL|✗" || status=1
echo "== 3. Intégration (base isolée)"; bash tests/server/run.sh 2>&1 | grep -E "Résultat|prouvées|ÉCHEC|Tests:" || status=1
exit $status
