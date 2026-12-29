# Reprise du travail (état au 22 décembre, en cours de finalisation)

## État livrable
- Tests : Pest 42/42, Vitest 57/57, intégration 259/259 (base isolée créée par les migrations, avec aller-retour de rollback),
  build de production OK, parcours `journey` ×2, `account`, `pad`, `doors`, `pond`, `swing-attach`, `feeding`, `activities` passés
  sur l'avant-dernière version de la scène. La dernière campagne a été lancée sur la scène réécrite : à relancer
  (`docs/conception/reprise.md`, liste ci-dessous) pour confirmer.
- Sauvegardes : `database/backups/*-avant-migrations-illuminate.sql` et `*-avant-login-attempts.sql` (empreintes sha256).
- `compose.yaml` : le montage de `schema.sql` a été retiré (les migrations créent les tables). Au prochain `docker compose up`, le
  conteneur `db` sera recréé ; le volume `db_data` est conservé (ne jamais utiliser `-v`).

## Campagne à relancer en premier
```bash
bash tests/run-all.sh
docker compose exec -T node npm run build
node tests/browser/journeys/journey.mjs 1280 800 rabbit
node tests/browser/journeys/journey.mjs 844 390 blob 1
for t in account pad feeding activities doors kitchen adopt entry swing-attach pond bathroom; do node tests/browser/$t.mjs; done
```

## Lisibilité : fait / à faire
- Fait (noms complets, fonctions courtes, commentaires en français) : `resources/js/scene/*` (rasterize, objects, ambient,
  highlight, room-scene = classe `RoomScene`, stage), `app/services/Database.php`, `AccountController`, `AuthController::login`,
  `LoginAttempt`, `database/migrations/*`, `database/migrate.php`, `tests/browser/journeys/account.mjs`.
- À faire, dans cet ordre : `room/activities.js`, `room/zones.js`, `room/pond.js`, `room/shadow.js`, `house/doors.js` ; puis
  `game.js` ; puis `GameEngine.php`, `Bond.php`, contrôleurs ; puis `pet/view.js` et `pet/*` ; puis les anciens tests navigateur.
- Ancienne version de la scène (avant réécriture) gardée hors du projet le temps de la validation.
