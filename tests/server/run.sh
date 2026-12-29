#!/usr/bin/env bash
# =====================================================================================================================
# Server tests of TamaLife, on an ISOLATED database (never the database with the players' data).
#
#   bash tests/server/run.sh              everything: the unit tests (Pest, tests/Unit/) and tests/server/t_*.php
#   bash tests/server/run.sh actions      only tests/server/t_actions.php (several names are allowed)
#
# What it does, each time:
#   1. drops and creates again the database `tamalife_test` (and ONLY it: the name is checked), creates the tables by the migrations
#      (the same path as a new installation), undoes them (rollback) and makes them again: every migration is reversible;
#   2. starts a second web server inside the "app" container, on 127.0.0.1:8099, connected to `tamalife_test`
#      (the site on http://localhost:8080 keeps its own database and is not touched);
#   3. runs the tests (PHP, inside the container) against that server and that database;
#   4. stops the second server.
# Needs: the containers started (docker compose up -d). Nothing else: no dependency is added.
# =====================================================================================================================
set -euo pipefail
cd "$(dirname "$0")/../.."

TEST_DB="tamalife_test"
PORT=8099
REAL_DB="$(grep -E '^DB_DATABASE=' .env | cut -d= -f2- | tr -d '"' || true)"

# --- safety: never anything else than a database whose name ends with _test, never the database of the site ---
if [[ "$TEST_DB" != *_test ]] || [[ "$TEST_DB" == "${REAL_DB:-tamalife}" ]]; then
  echo "REFUS : la base de test doit finir par _test et différer de la base du site (${REAL_DB:-tamalife})." >&2
  exit 2
fi

echo "== Base isolée : $TEST_DB (la base du site, ${REAL_DB:-tamalife}, n'est pas touchée)"
docker compose exec -T db sh -c "mariadb -uroot -p\"\$MARIADB_ROOT_PASSWORD\" -e \"
  DROP DATABASE IF EXISTS \\\`$TEST_DB\\\`;
  CREATE DATABASE \\\`$TEST_DB\\\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  GRANT ALL PRIVILEGES ON \\\`$TEST_DB\\\`.* TO '\$MARIADB_USER'@'%';\""
# the tables are created by the migrations (database/migrations/), as for a new installation; then they are undone and made again
# (every migration must be reversible), and the seeders fill the catalogue: php leaf db:migrate | db:rollback | db:seed
docker compose exec -T -e DB_DATABASE="$TEST_DB" app php leaf db:migrate | tail -1
docker compose exec -T -e DB_DATABASE="$TEST_DB" app php leaf db:rollback | tail -1
docker compose exec -T -e DB_DATABASE="$TEST_DB" app php leaf db:migrate | tail -1
docker compose exec -T -e DB_DATABASE="$TEST_DB" app php leaf db:seed | tail -1

echo "== Serveur de test : 127.0.0.1:$PORT (dans le conteneur app)"
docker compose exec -T app sh -c "pkill -f '[p]hp .*-S 127.0.0.1:$PORT' || true"
# tests/server/router.php opens the connection of the application on the test database before the application starts
docker compose exec -T -d app php -S 127.0.0.1:$PORT -t public tests/server/router.php
for i in $(seq 1 40); do
  if [ "$(docker compose exec -T app sh -c "curl -s http://127.0.0.1:$PORT/__test/database" 2>/dev/null)" = "$TEST_DB" ]; then break; fi
  sleep 0.25
done

status=0
# the unit tests of the rules (Pest, tests/Unit/: no server, no database)
if [ $# -eq 0 ]; then
  echo "-- Pest (tests/Unit)"
  docker compose exec -T app vendor/bin/pest --colors=never 2>&1 | grep -E "Tests:|FAIL|✗|⨯" | sed 's/^/   /' || true
  docker compose exec -T app vendor/bin/pest --colors=never >/dev/null 2>&1 || status=1
fi
docker compose exec -T -e DB_DATABASE="$TEST_DB" -e TEST_URL="http://127.0.0.1:$PORT" -e REAL_DB="${REAL_DB:-tamalife}" \
  app php tests/server/all.php "$@" || status=$?

docker compose exec -T app sh -c "pkill -f '[p]hp .*-S 127.0.0.1:$PORT' || true"
exit $status
