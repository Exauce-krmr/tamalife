# Architecture de TamaLife

Ce document explique où se trouve chaque chose et comment les parties se parlent. L'installation et les commandes sont dans le
[README](../README.md).

## Vue d'ensemble

```
Navigateur                                              Serveur (conteneur app : PHP 8.5, Leaf MVC)
┌──────────────────────────────────────────┐            ┌─────────────────────────────────────────────┐
│ resources/js/pages/game.js  (assemble l'écran) │  fetch     │ app/routes/_app.php    adresse → contrôleur │
│  ├ scene/   PixiJS : les pièces          │ ─────────► │ app/controllers/       requête, CSRF, JSON  │
│  ├ pet/     le compagnon (SVG + GSAP)    │  JSON      │ app/services/          RÈGLES DU JEU        │
│  ├ room/ house/ kitchen/ bathroom/       │ ◄───────── │ app/models/            Eloquent (tables)    │
│  │          activités, objets, portes    │            │ app/validation/        format des données   │
│  │                                       │            │ app/config/            règles chiffrées     │
│  ├ pad/ input/ ui/  contrôles, panneaux  │            └──────────────────┬──────────────────────────┘
│  └ game/    textes, petits outils        │                               │ Illuminate Database
└──────────────────────────────────────────┘                    MariaDB (conteneur db, volume db_data)
```

**Le serveur décide, le navigateur montre.** Les besoins, le temps, les récompenses, les prix, la maladie, l'affection sont
calculés en PHP. Le JavaScript affiche l'état reçu et anime ; il n'invente aucun nombre du jeu.

## Serveur (PHP)

| Dossier | Responsabilité |
|---|---|
| `app/routes/_app.php` | La liste des adresses : une ligne par route, vers `Contrôleur@méthode`. |
| `app/controllers/` | Lire la requête, vérifier la session et le jeton CSRF (`Controller::checkCsrf`), faire vérifier la forme des champs (`app/validation/`), appeler les règles, répondre (page Blade ou JSON). Aucune règle du jeu ici. |
| `app/validation/` | **La forme des données reçues**, avec Symfony Validator (composant seul) : `Rules.php` (toutes les règles de format, une fonction par formulaire ou route), `InputCheck.php` (les applique et rend le premier champ en faute), `FormatError.php`. |
| `app/services/` | **Les règles du jeu.** `GameEngine` (temps réel, sommeil, soins, boutique, humeur), `Bond` (affection, caractère, souvenirs, habitudes), `Illness`, `Dreams`, `MiniGames`, `PetFaces` (visages SVG), `Catalog` (le contenu du jeu, lu dans MariaDB), `Database` (la connexion). |
| `app/models/` | Un modèle Eloquent par table : colonnes, conversions de types, relations (`$user->pet`, `$pet->memories()`…) et les méthodes du sac et du journal (`$user->addItem()`, `$pet->logAction()`…). |
| `app/console/` | Les commandes de la base, à la manière de Laravel : `php leaf db:migrate`, `db:status`, `db:rollback`, `db:seed`. |
| `app/config/` | Les **règles chiffrées** du jeu et quelques textes liés au code (voir plus bas). |
| `app/views/` | Blade : `layouts/`, `pages/`, `components/` (les dessins des pièces et des compagnons, les panneaux). |
| `database/migrations/` | Le schéma, une migration par table (et une pour relier les tables des joueurs au catalogue). |
| `database/seeders/` | `DatabaseSeeder.php` (lancé par `php leaf db:seed`) appelle `CatalogSeeder.php` : le contenu de départ du jeu (objets, jouets, décorations, recettes, emplacements). `DemoSeeder.php` : un compte de démonstration. |

Une action du joueur, de bout en bout : le navigateur envoie `POST /game/action {action: "feed", item: "apple"}` →
`GameController@act` vérifie la session et le jeton, puis la forme des champs (`Rules::gameAction`) → `GameEngine::play` ouvre une transaction, rattrape le temps écoulé, applique
la règle, enregistre → le contrôleur renvoie le nouvel état → `game.js` l'affiche.

### Données : contenu, joueurs, règles

**Tout ce qui est une donnée est dans MariaDB ; ce qui est un calcul reste du code PHP.**

| Où | Quoi | Qui le modifie |
|---|---|---|
| MariaDB, **contenu du jeu** (6 tables) | `items` (clé, catégorie, soin qui l'utilise, nom, icône, description, prix ou palier d'affection, ordre), `item_effects` (bonus d'un objet sur un besoin, une ligne par besoin), `toys` (place de jeu, trait nourri, place du dessin), `decorations` (emplacement, place du dessin ou couleurs), `recipes` (préparation d'un aliment : couper, empiler, décorer), `room_slots` (emplacements de la chambre) | Le développeur, par le seeder |
| MariaDB, **joueurs** (10 tables) | Compte, compagnons et leur état, sac, décorations posées, souvenirs, historique, affection gagnée, habitudes, sessions de mini-jeux, tentatives de connexion | Le jeu |
| `app/config/game.php` | Les **règles chiffrées** : vitesse des besoins, seuils, sommeil, maladie, affection (paliers), mini-jeux, espèces, pièces et objets de départ | Le développeur |
| `app/config/memories.php`, `personality.php` | Les textes des souvenirs et des traits : chacun correspond à un événement ou un calcul du code (un nouveau souvenir n'existe que si le code le déclenche) | Le développeur |

**Relations.** `items` 1—n `item_effects` ; `items` 1—0..1 `toys`, `decorations`, `recipes` ; `room_slots` 1—n `decorations`.
Les tables des joueurs sont reliées au catalogue par des clés étrangères : `inventory.item_key` et `room_decor.item_key` → `items.key`,
`room_decor.slot` → `room_slots.key` (`ON DELETE RESTRICT` : un objet possédé ne peut pas disparaître du catalogue). Les clés
(`apple`, `rug`) n'ont pas changé : les sacs et les chambres existants sont restés liés sans aucune conversion.

**Lecture centralisée.** Seul `app/services/Catalog.php` lit ces tables (modèles `Item`, `ItemEffect`, `Toy`, `Decoration`,
`Recipe`, `RoomSlot`) : quatre requêtes par page, puis le catalogue reste en mémoire. Il rend chaque objet sous la forme que le jeu
utilisait déjà (`GameEngine::items()`), si bien que les règles, les vues et le JavaScript n'ont pas changé.

**Ajouter du contenu.** Ajouter une entrée dans `database/seeders/CatalogSeeder.php`, puis `docker compose exec app php leaf db:seed`
(le seeder insère ou met à jour d'après la clé, sans doublon et sans rien supprimer). Un aliment est prêt tout de suite (il apparaît
dans la boutique et dans le frigo ; sans dessin propre, il prend celui de la friandise). Un jouet ou une décoration a aussi besoin de
son dessin dans `resources/svg/items/art.svg`. Les règles (effet de base d'un soin, plafonds) restent dans `game.php`.

**Migrations.** Les tables du catalogue sont créées par `2026_12_22_000002` à `000007` ; `000008` remplit le catalogue puis ajoute les
clés étrangères. Toutes ont un `down()` (montée, descente et remontée vérifiées à chaque `bash tests/server/run.sh`). Les nouvelles
tables prennent la collation de leur base, sans quoi MariaDB refuse les clés étrangères.

### Validation des données reçues : Symfony Validator

Trois vérifications, toujours dans cet ordre, chacune à sa place :

| Sorte | Question | Où | Réponse en cas de refus |
|---|---|---|---|
| Autorisation | Le joueur est-il connecté ? Le jeton CSRF est-il bon ? | `Controller::requireLogin`, `requireJsonLogin`, `checkCsrf` | 401 / 403, ou retour à `/login` |
| Format | Le champ est-il présent, du texte (pas un tableau), de la bonne longueur, une valeur connue ? | `app/validation/Rules.php`, appliqué par `InputCheck` | 422 `{error, field}`, ou message sur le formulaire |
| Métier | Le jeu le permet-il ? (assez de pièces, animal réveillé, pseudo libre, mot de passe actuel juste) | `GameEngine`, `MiniGames`, `Illness` (`GameException`), contrôleurs de compte | 422 `{error}`, ou message sur le formulaire |

`symfony/validator` est utilisé comme composant indépendant (`Validation::createValidator()`), sans le framework Symfony ni son
traducteur : chaque règle porte directement son message français. `Rules.php` a une fonction par formulaire ou route
(`registration`, `login`, `currentPassword`, `newPassword`, `accountDeletion`, `adoption`, `gameAction`, `care`, `dream`,
`interaction`, `purchase`, `decorPlacement`, `decorRemoval`, `miniGameStart`, `miniGameFinish`) et des briques réutilisées
(`requiredText`, `oneOf`, `requiredKey`, `optionalKey`). `Sequentially` arrête la vérification d'un champ à sa première faute :
une règle de longueur n'est jamais appliquée à un tableau. Les mots de passe sont mesurés en **octets** (`Length::COUNT_BYTES`),
comme bcrypt. Les contrôles du moteur sont gardés : une valeur bien formée mais inconnue du catalogue est refusée par le moteur.
Tests : `tests/Unit/ValidationTest.php` (entrées manquantes, mauvais types, longueurs limites, valeurs inconnues).

### Persistance : Eloquent (Illuminate Database), sans Laravel

**Choix.** Eloquent a été comparé à Doctrine ORM. Doctrine sépare entités et `EntityManager` (Data Mapper), avec un mapping à
écrire pour chaque classe et une unité de travail à comprendre : c'est puissant pour un grand domaine, mais lourd pour neuf tables
et un petit moteur de jeu. Eloquent (Active Record) se lit directement, ses migrations font partie du même
paquet, et il s'utilise seul avec `Capsule`. Il n'y a qu'**un** ORM et **une** connexion.

- `App\Services\Database::connection()` ouvre la connexion Illuminate une seule fois et démarre Eloquent dessus.
- **Les modèles** (`app/models/`, base commune `App\Models\Model`) lisent et écrivent les lignes et portent les relations :
  `User` → `pet` (l'animal actif), `pets`, `inventory`, `decorations`, `actions` et `miniGames` (à travers ses animaux) ;
  `Pet` → `user`, `memories`, `actions`, `habits`, `affectionLogs`, `miniGames`.
- **Les règles** (`GameEngine`, `Bond`, `Illness`, `MiniGames`) reçoivent le modèle `Pet`, le modifient et l'enregistrent
  (`$pet->save()`, les besoins arrondis à 3 décimales par le modèle). Elles passent par les relations : `$pet->user->addCoins(2)`,
  `$pet->user->useItem('apple')`, `$pet->remember('first_play', $now)`, `$pet->logAction('feed', 'apple', $now)`.
  Aucun SQL n'est écrit à la main. Les tests (Pest, `tests/Unit/`) donnent aux règles un `Pet` jamais enregistré (`aPet()`).
- **Plusieurs requêtes à la fois** : l'animal est lu verrouillé (`Pet::activeOf($id)->lockForUpdate()->first()`), un achat verrouille
  le joueur (`User::findLocked($id)`) ; les quantités changent par un seul UPDATE (`increment`, `decrement`), et une ligne du sac
  est créée par `createOrFirst` (deux créations au même moment ne font pas de doublon).
- **Clés sur deux colonnes** (le sac : joueur + objet ; la chambre ; les habitudes ; les effets des objets) : le modèle les donne dans
  `$compositeKey`, et `save()` les utilise toutes (`App\Models\Model::setKeysForSaveQuery`).
- **Les transactions** du jeu s'ouvrent sur cette connexion (`$db = Database::connection(); $db->beginTransaction(); … $db->commit();`),
  sous une forme explicite : quand une action est refusée (`GameException`), on valide quand même le rattrapage du temps.

**Ajouter un modèle et une relation.**

```php
// app/models/Toy.php
namespace App\Models;

class Toy extends Model                       // Model : pas d'horodatage automatique, Eloquent démarré pour vous
{
    protected $table = 'toys';
    protected $casts = ['wear' => 'integer'];
    public function pet() { return $this->belongsTo(Pet::class); }
}
// et dans Pet : public function toys() { return $this->hasMany(Toy::class); }
```

### Migrations

`database/migrations/` contient une migration Illuminate par table (`2026_11_01_000001_create_users_table.php`…), appliquées dans
l'ordre de leur nom et notées dans la table `migrations`.

```bash
docker compose exec app php leaf db:migrate     # appliquer celles qui manquent (fait aussi au démarrage du conteneur)
docker compose exec app php leaf db:status      # lesquelles sont appliquées
docker compose exec app php leaf db:seed        # remplir le catalogue (DatabaseSeeder) ; db:seed DemoSeeder : un compte de démonstration
```

**Ajouter une migration** : copier un fichier de `database/migrations/`, le nommer `2026_12_31_000001_add_xxx_to_pets_table.php`,
écrire `up()` (le changement) et `down()` (le retour en arrière), puis lancer `php leaf db:migrate`. Ne jamais modifier une migration
déjà appliquée : en écrire une nouvelle. Le retour en arrière (`php leaf db:rollback`) n'est permis que sur une base de test
(`…_test`) ; les tests d'intégration le font à chaque lancement pour vérifier que chaque migration est réversible.

Les commandes sont dans `app/console/` (une classe par commande, chargée par la console Leaf) ; elles utilisent le « migrator »
d'Illuminate (`App\Services\Database::migrator()`), le même que celui de Laravel.

## Navigateur (JavaScript)

| Dossier | Responsabilité |
|---|---|
| `game.js` | Assemble l'écran de jeu : crée les modules dans le bon ordre et leur passe leurs dépendances. |
| `game/` | `session.js` : l'état reçu du serveur et **tous les appels à PHP** (`/game/state`, `/game/action`, `/game/care`, `/game/interact`, `/game/dream`) ; `needs-view.js` : l'affichage de l'état ; `cares.js` : les soins ; `room-objects.js` : ce que fait chaque objet ; `room-navigation.js` : les déplacements entre pièces ; `pet-caress.js` : toucher le compagnon ; `picker.js`, `farewell.js`, `texts.js`. |
| `scene/` | **Le moteur graphique PixiJS** des pièces : voir [rendu-graphique.md](rendu-graphique.md). Tout objet de pièce s'anime par `scene/objects.js`. |
| `pet/view.js`, `pet/` | Le compagnon : visages, gestes, marche, réactions, vie autonome ; un fichier par espèce (`pet/species/`). |
| `house/` | Les pièces et les portes, le directeur d'activités (une activité à la fois), la caméra sur téléphone. |
| `room/` | Les zones touchables, le sol (où le compagnon peut se tenir), les activités du jardin et de la salle de jeux (`activities.js`) et les mouvements des objets (`object-motions.js`), la lumière du jour. |
| `kitchen/`, `bathroom/`, `minigames/` | Frigo, recettes, gamelle ; étagère, bain, pharmacie ; jeu de mémoire. |
| `pad/`, `input/` | Manette (lecture par Gamepads.js, patte, navigation, symboles) et clavier : voir [manette.md](manette.md). |
| `ui/` | Panneaux et listes, sélection commune, clavier virtuel, infobulles, Réglages (onglets Jeu et Compte), écran de rotation. |
| `motion.js` | « Moins d'animations » : le réglage du système ou le choix du joueur. |

**Animations.** GSAP est le seul moteur d'animation du jeu (PixiJS n'en a pas : il dessine). Il anime le compagnon (SVG) et les
objets des pièces (nœuds PixiJS, par `scene/objects.js`). Les transitions de l'interface (menus, pages) restent en CSS.

**Contrôles.** Souris, toucher, clavier et manette agissent de la même façon : la manette et les flèches déplacent une « patte » qui
envoie les mêmes événements qu'une souris. Les objets touchables sont des zones HTML posées sur les dessins (`room/zones.js`) : ils
restent atteignables au clavier (Tab) et lisibles par un lecteur d'écran.

## Tests

| Où | Outil | Ce qui est vérifié |
|---|---|---|
| `tests/Unit/` | Pest | Les règles pures du moteur (humeur, temps, soins, affection, maladie) |
| `tests/js/` | Vitest | Les fonctions JavaScript sans page : textes de l'état, sol, manette (lecture, répétitions, choix spatial), balle, animations bloquées |
| `tests/server/` | PHP + HTTP | Toutes les routes sur une base isolée `tamalife_test` créée par les migrations : comptes, compte (mot de passe, suppression), actions, boutique, temps, maladie, rêves, mini-jeux, sécurité (CSRF, accès) |
| `tests/browser/` | Chromium piloté | Les parcours d'un joueur, voir [tests/browser/README.md](../tests/browser/README.md) |
