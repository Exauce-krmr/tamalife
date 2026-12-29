# Bilan de la finalisation (22 décembre 2026)

## Couverture réelle des fonctionnalités

| Fonctionnalité | Tests | Niveau |
|---|---|---|
| Inscription, connexion, déconnexion | `tests/server/t_comptes.php` (validations, pseudo pris, session), `journey.mjs` | couvert |
| CSRF, accès sans session, fichiers sensibles | `t_comptes.php`, `t_compte.php` (403 sans jeton, 401 visiteur) | couvert |
| Limitation des tentatives de connexion | ajoutée en fin de mission : `t_comptes.php` (6e essai refusé) | couvert |
| Changer le mot de passe, supprimer le compte | `t_compte.php` (13 vérifications), `account.mjs` (5) | couvert |
| Adoption, cinq espèces | `adopt.mjs`, `t_comptes.php`, `pad-pages.mjs` | couvert |
| Besoins, sommeil, absence, temps | `tests/Unit/TimeTest.php`, `MoodTest.php`, `t_temps.php` | couvert |
| Nourriture, objets, sac, boutique | `CareTest.php`, `t_actions.php`, `t_boutique.php`, `foods.mjs`, `kitchen.mjs`, `feeding.mjs` | couvert |
| Pièces, décorations, interactions | `t_boutique.php` (décor), `activities.mjs`, `doors.mjs`, `bathroom.mjs`, `zones.mjs` (images) | couvert |
| Activités et mini-jeux | `t_minijeux.php`, `activities.mjs`, `journey.mjs` (balle, mémoire) | couvert |
| Mort et nouvelle adoption | règles : `t_temps.php` ; écran d'adieu : vérifié à l'œil et au clavier (focus sur « Adopter ») | **sans test automatique du parcours navigateur** |
| Album, affection, caractère | `BondTest.php`, `t_affection.php`, `t_caractere.php` | couvert |
| Maladie, rêves | `IllnessTest.php`, `t_maladie.php`, `t_reves.php`, `illness.mjs` | couvert |
| API, erreurs réseau, persistance | `t_*.php` (vraies requêtes HTTP, base isolée créée par les migrations) | erreurs réseau côté navigateur : **non testées** |
| Manette, clavier, souris, tactile | `pad.mjs` (manette simulée Xbox / PlayStation / non standard, clavier), `journey.mjs` (souris, tactile), `tests/js/pad*.test.mjs` | vraie manette et vrai téléphone : **non vérifiés** |
| Moteur PixiJS | parcours ci-dessus + `doors`, `pond`, `swing-attach` mesurés dans la scène | couvert (rendu jugé sur captures) |

Tests manquants les plus utiles : le parcours navigateur de la mort et de la nouvelle adoption (y compris à la manette) ; le
comportement du jeu quand le réseau coupe (`postJson` en échec) ; les Réglages au clavier et à la manette (le panneau est déclaré
dans les couches de la manette et du clavier virtuel, mais aucun scénario ne le joue).

## Eloquent et SQL

Modèles réellement utilisés : `User`, `Pet`, `Inventory`, `RoomDecor`, `Memory`, `ActionLog`, `PetHabit`, `AffectionLog`,
`MiniGame` (base commune `Model`). Une seule connexion : `App\Services\Database::connection()` (Illuminate). PDO n'est plus utilisé
directement nulle part.

SQL écrit à la main restant (tous passés à la connexion Illuminate, paramètres liés) :

| Où | Pourquoi |
|---|---|
| `Inventory::add` | `INSERT … ON DUPLICATE KEY UPDATE quantity = quantity + …` : deux ajouts simultanés comptent tous les deux |
| `Inventory::grant` | Donner une récompense une seule fois, en une instruction (le nombre de lignes touchées dit si elle a été donnée) |
| `PetHabit::hit` | Compter une habitude en une instruction |
| `selectRaw` (`Bond::favorite`, `AffectionLog`) | Un `COUNT(*)` / `SUM` dans une requête Eloquent |

## Migrations

`database/migrations/` : neuf migrations Illuminate (une par table, `up()` et `down()`), exécutées par `database/migrate.php`
(`status`, `rollback` réservé aux bases `…_test`). La vraie base, créée par l'ancien système, a été reconnue sans aucune
modification (sauvegarde juste avant). Les tests d'intégration créent la base de test par les migrations, les défont et les
refont à chaque lancement. L'ancien système est dans `database/history/`.

## Rôle de chaque fichier de `app/config/`

| Fichier | Rôle |
|---|---|
| `game.php` | Règles et équilibrage : besoins, sommeil, maladie, affection, mini-jeux, espèces, départ |
| `memories.php` | Textes des souvenirs de l'album |
| `personality.php` | Noms et descriptions des traits et des habitudes (source unique, aussi pour la carte du nom) |

Le catalogue des objets et les emplacements de la chambre ne sont plus dans `app/config/` : ils sont dans MariaDB (tables `items`,
`item_effects`, `toys`, `decorations`, `recipes`, `room_slots`), remplis par `database/seeders/CatalogSeeder.php` et lus par
`app/services/Catalog.php`. La forme des données reçues est vérifiée par Symfony Validator (`app/validation/`).

## Ce qui reste

- **PixiJS** : la salle de bain et le compagnon sont encore en SVG (voir `docs/rendu-graphique.md`, « Ce qui reste à migrer »).
- **GSAP est conservé** : PixiJS n'a pas de moteur d'animation ; le remplacer demanderait un moteur maison.
- **Lisibilité** : les tests navigateur les plus anciens (`pad.mjs`, `journey.mjs`…) restent longs et denses ; le nouveau
  `account.mjs` montre la forme visée (préparation, action, vérification). `game.js` et `pet/view.js` restent les plus gros modules.
- **Non vérifié sur matériel réel** : vraie manette, vrai téléphone, carte graphique modeste.
