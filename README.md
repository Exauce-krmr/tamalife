# TamaLife

Un petit compagnon virtuel qui vit chez toi, même quand tu n'es pas là. Projet de l'atelier « Réalisation d'une app PHP » (CFPT 2026).

![La chambre](docs/captures/03-jeu-bedroom.png)

## Présentation

> Pour l'oral : [`presentation/LANCER-ET-PRESENTER.md`](presentation/LANCER-ET-PRESENTER.md) (lancer le projet, préparer la démonstration, présenter).

TamaLife est un Tamagotchi en ligne. Le joueur adopte un compagnon parmi cinq espèces et s'en occupe dans une maison de cinq pièces :
il le nourrit à la cuisine, le lave à la salle de bain, joue avec lui, le couche, le soigne quand il est malade. Le compagnon vit en
temps réel : ses besoins évoluent même quand la page est fermée, sans jamais le mettre en danger pendant une absence.

**Une application « tour par tour » en PHP.** Chaque action du joueur (nourrir, jouer, laver, coucher, acheter, caresser) est un
**tour** envoyé au serveur. **PHP valide l'action, calcule le nouvel état et l'enregistre** dans la base de données. Le navigateur
n'invente aucun chiffre : il affiche et anime la réponse du serveur. Entre deux tours, le temps qui passe est simulé par le serveur.

**Utilisation de l'IA.** Ce projet a été réalisé avec l'aide de l'assistant IA Claude (Anthropic). Le détail des demandes, des
vérifications et des décisions est dans [`docs/AI_USAGE.md`](docs/AI_USAGE.md).

## Fonctionnalités

- **Comptes** : inscription, connexion, déconnexion ; dans les Réglages du jeu, « Compte » : changer son mot de passe (l'actuel est demandé), supprimer son compte (mot de passe puis pseudo recopié). Les mots de passe sont hachés.
- **Réglages** : « Moins d'animations » (en plus du réglage du système), commandes de la manette.
- **Départ d'un compagnon** (très rare) : un écran d'adieu dit ce qu'ils ont vécu (jours, affection, souvenirs), puis la nouvelle adoption.
- **Adoption** : cinq espèces (chat, pousse, flamme, blob, lapin), chacune avec son dessin, ses expressions et sa façon de bouger. On
  lui donne un prénom.
- **Besoins en temps réel** : faim, bonheur, énergie, propreté, santé.
  - Ils baissent avec le temps.
  - Pendant une absence, des planchers les protègent et la santé ne baisse jamais.
- **La maison** : chambre, cuisine, salle de bain, salle de jeux et jardin. On touche les objets du décor pour agir :
  - le frigo et la gamelle pour nourrir, avec des recettes à préparer ;
  - la baignoire pour un bain en six gestes, la brosse, la pharmacie pour soigner ;
  - le lit pour coucher le compagnon ;
  - les jouets, la balle à lancer, le jeu de mémoire, la balançoire.
- **Une vie propre** : le compagnon se promène, explore, rêve en dormant, réclame de l'attention. Il a un caractère qui se découvre peu
  à peu et une affection qui grandit sur cinq paliers.
- **Boutique** (pièces d'or gagnées en prenant soin du compagnon) : nourriture, savons, jouets, décorations. Rien n'est obligatoire.
- **Sac** : les provisions, les jouets, et la décoration de la chambre.
- **Album** :
  - les souvenirs (uniquement de vrais événements) ;
  - la relation et le caractère découvert ;
  - « Le fil des jours », l'historique des dernières actions raconté en phrases.
- **Maladies et soins** : rares, jamais pendant une absence. On les soigne avec la pharmacie.
- **Quatre façons de jouer** :
  - la souris et le toucher ;
  - le clavier, où les flèches déplacent une patte ;
  - la manette (Xbox, PlayStation, générique), avec un clavier virtuel pour écrire.
- **Téléphone** : le jeu se joue couché (paysage). Tenu droit, le téléphone affiche « Tourne ton téléphone pour jouer ».
- **Accessibilité** : avec « réduire les animations », l'état reste lisible sans mouvement.

| | |
|---|---|
| ![Accueil](docs/captures/01-accueil.png) | ![Adoption](docs/captures/02-adoption.png) |
| ![Cuisine](docs/captures/04-jeu-kitchen.png) | ![Jardin](docs/captures/07-jeu-garden.png) |
| ![Boutique](docs/captures/08-boutique.png) | ![Album](docs/captures/10-album.png) |

## Pages PHP

| Adresse | Page |
|---|---|
| `/` | Accueil : adopter un compagnon ou retrouver le sien |
| `/register`, `/login` | Inscription et connexion (dans la scène de l'accueil) |
| `/pet/create` | Adoption |
| `/game` | La maison et le compagnon |
| `/shop` | La boutique |
| `/inventory` | Le sac |
| `/journal` | L'album (`/history` y mène aussi) |
| `/about` | À propos (le projet, les technologies, les commandes de la manette) |

Les échanges du jeu passent par des routes JSON : `/game/state`, `/game/action`, `/game/interact`, `/game/care`, `/shop/buy`…
Toutes sont listées dans [`app/routes/_app.php`](app/routes/_app.php).

## Technologies

| Rôle | Technologie |
|---|---|
| Serveur | PHP 8.5, Leaf MVC (routes, contrôleurs), Blade (vues) |
| Base de données | MariaDB ; Eloquent (`illuminate/database`, sans Laravel) pour les modèles et les transactions, migrations Illuminate, un seeder pour le contenu du jeu |
| Validation | Symfony Validator (`symfony/validator`, composant seul) : la forme de toutes les données reçues, `app/validation/` |
| Interface | PixiJS 8 (moteur des pièces, WebGL), dessins en fichiers SVG dans `resources/svg/` (les « assets »), Tailwind CSS, GSAP (animations), Lucide (icônes) |
| Manettes | Gamepads.js (`gamepads` : détection, appuis, joysticks) |
| Outils | Vite (compilation du CSS et du JavaScript), Docker et Docker Compose |
| Tests | Pest (PHP), Vitest (JavaScript), Chromium piloté (parcours) |

## Architecture

```
tamalife/
├── app/                      LE SERVEUR (PHP)
│   ├── routes/_app.php         chaque adresse → un contrôleur
│   ├── controllers/            lisent la requête, appellent les règles, choisissent la réponse (page ou JSON)
│   ├── services/               LES RÈGLES DU JEU
│   │   ├── GameEngine.php        temps réel, sommeil, soins, boutique, humeur
│   │   ├── Bond.php              affection, caractère, souvenirs
│   │   ├── Illness.php, Dreams.php, MiniGames.php
│   │   ├── Catalog.php           le catalogue (aliments, jouets, décorations), lu dans la base
│   │   └── PetFaces.php          les visages des compagnons (SVG)
│   ├── models/                 une classe par table : modèles Eloquent (relations, conversions de types)
│   ├── validation/             les règles des formulaires (Symfony Validator)
│   ├── config/                 réglages du jeu en PHP : règles et équilibrage, caractère, souvenirs
│   ├── console/                les commandes  php leaf db:migrate | db:status | db:rollback | db:seed
│   └── views/                  Blade
│       ├── layouts/              jeu, lieux, entrée
│       ├── pages/                une vue par page
│       └── components/           entry/ (accueil), house/ (les cinq pièces), pet/ (le compagnon), shop/ (objets), ui/
├── resources/                L'AFFICHAGE (navigateur)
│   ├── css/app.css             thème et mise en page
│   ├── svg/                    les dessins du jeu, un fichier par dessin
│   └── js/                     un dossier par responsabilité (voir plus bas)
├── database/                 migrations/ (Illuminate), seeders/, backups/ (sauvegardes SQL)
├── tests/                    Unit/ (Pest), js/ (Vitest), server/ (intégration), browser/ (parcours, pièces, appareils, animal, captures, perf)
├── docker/ + compose.yaml    les trois conteneurs
└── docs/                     documentation : rendu-graphique.md (moteur), manette.md (contrôles), conception/ (méthode et décisions)
```

**Le chemin d'une action.** Le joueur touche la gamelle :
1. le navigateur envoie `POST /game/action {action: "feed", item: "apple"}` avec le jeton CSRF ;
2. `GameController@act` vérifie la session et le jeton ;
3. `GameEngine::play` rattrape le temps écoulé, applique les règles et enregistre le tour dans une transaction :
   - il refuse si le compagnon n'a pas faim (`refusalOf`) ;
   - il applique les effets de la pomme (`applyEffects`) ;
   - il retire la pomme du sac et donne les pièces méritées ;
4. le serveur renvoie le nouvel état, et `resources/js/pages/game.js` l'affiche et l'anime.

**Le JavaScript** est organisé en modules ES, chacun avec une responsabilité :

| Dossier | Responsabilité |
|---|---|
| `pages/` | Un fichier d'entrée par page (Vite) : `app.js` (toutes les pages), `game.js` (l'écran de jeu : crée les modules, leur donne leurs dépendances, affiche l'état reçu du serveur), `entry.js` (l'entrée), `pet-create.js` (l'adoption), `place.js` (boutique, sac, album), `inventory.js` (la décoration) |
| `shared/` | Les outils de toutes les pages : messages et requêtes JSON (`ui.js`), « Moins d'animations » (`motion.js`), icônes, dessins SVG (`svg-file.js`) |
| `scene/` | **Le moteur graphique (PixiJS)** : la scène de la pièce en deux calques autour du compagnon, un nœud par objet, la vie ambiante, la nuit, la lueur des objets ; `scene/objects.js` est le seul point par lequel le jeu anime un objet (voir `docs/rendu-graphique.md`) |
| `pet/` | Le compagnon : `view.js` (le seul fichier que le jeu appelle), `body/` (son dessin, sa respiration, ses déplacements), `behaviour/` (vie autonome, réactions, gestes du joueur, actions), `care/` (saleté, brossage, maladie et bain), `ball/` (le jeu de balle), `bubbles/` (rêves et envies), `species/` (une description par espèce) |
| `house/` | Les pièces et le passage de l'une à l'autre, le directeur des activités (ce qui peut se faire maintenant), la caméra sur téléphone |
| `room/` | Les objets touchables, le sol (où le compagnon peut se tenir), les activités du jardin et de la salle de jeux, la lumière du jour |
| `kitchen/`, `bathroom/`, `minigames/` | Les activités : frigo, recettes, gamelle ; étagère, bain, pharmacie ; jeu de mémoire |
| `pad/`, `input/`, `ui/` | Manette (lecture par Gamepads.js dans `pad/input.js`, puis la patte, la navigation, les symboles), clavier, sélection, clavier virtuel, infobulles, réglages, écran de rotation |
| `game/` | Les morceaux de l'écran de jeu que `pages/game.js` assemble : `session.js` (l'état reçu du serveur et tous les appels à PHP), `needs-view.js` (anneaux des besoins, carte du nom, pièces d'or), `cares.js` (les soins : repas, balle, brossage, bain), `room-objects.js` (ce que fait chaque objet touché), `room-navigation.js` (aller d'une pièce à l'autre), `pet-caress.js` (toucher et caresser), `picker.js` (la liste de choix), `farewell.js` (l'écran d'adieu), `texts.js` (les phrases qui expliquent l'état, testées) |

## Installation et lancement

Prérequis : **Git**, **Docker** et **Docker Compose**. Rien d'autre à installer : PHP, Composer, Node et MariaDB tournent dans
les conteneurs.

```bash
git clone git@github.com:Exauce-krmr/tamalife.git && cd tamalife
cp .env.example .env          # créer sa configuration, puis changer DB_PASSWORD et DB_ROOT_PASSWORD
docker compose up --build -d  # tout démarrer (le premier lancement prend quelques minutes)
```

Au premier démarrage, les conteneurs installent les dépendances (Composer, npm), créent les tables et remplissent le catalogue
du jeu : il n'y a rien d'autre à lancer. C'est prêt quand ces deux commandes affichent leur dernière ligne :

```bash
docker compose logs app | grep "resuming normal operations"   # le site PHP et la base sont prêts
docker compose logs node | grep "ready in"                    # Vite est prêt (sans lui, la page s'affiche sans style)
```

Ouvrir ensuite **http://localhost:8080** : créer un compte, puis adopter un compagnon. Pour essayer tout de suite avec un compte
déjà prêt (pseudo `demo`, mot de passe `demo1234`, un chaton nommé Mochi) :

```bash
docker compose exec app php leaf db:seed DemoSeeder
```

- **Linux** : dans `.env`, mettre `HOST_UID` et `HOST_GID` aux valeurs de `id -u` et `id -g`.
- **Port déjà utilisé** : changer `APP_PORT`, `VITE_PORT` (et le port de `VITE_DEV_URL`) ou `DB_EXPOSED_PORT` dans `.env`.
- **Arrêter** : `docker compose down` (les données restent). Ne pas ajouter `-v` : cela efface la base.

### Configuration (`.env`)

| Variable | Rôle |
|---|---|
| `APP_ENV`, `APP_DEBUG` | `local` et `true` en développement. **Hors développement : `APP_DEBUG=false`**, sinon une erreur affiche des détails techniques. |
| `APP_PORT`, `VITE_PORT`, `VITE_DEV_URL` | Ports du site et du serveur Vite. Sans `VITE_DEV_URL`, le site utilise les fichiers compilés (production). |
| `DB_*` | Base, utilisateur et mots de passe. Lus par MariaDB **seulement à la création de la base** : à choisir avant le premier lancement. |
| `HOST_UID`, `HOST_GID` | Propriétaire des fichiers créés par les conteneurs (Linux). |

`.env` n'est pas versionné : aucun mot de passe n'est écrit dans le code.

### Production

```bash
docker compose run --rm node npm run build   # compile le CSS et le JavaScript dans public/build
```

Retirer ensuite `VITE_DEV_URL` de `.env`, mettre `APP_DEBUG=false`, puis relancer avec `docker compose up -d --force-recreate app`.

## Base de données et migrations

- MariaDB, via **Eloquent** (Illuminate Database, utilisé seul, sans Laravel) : une seule connexion, `App\Services\Database`.
  Choix de l'ORM, règles de persistance, ajout d'un modèle ou d'une relation : [docs/architecture.md](docs/architecture.md).
- Le schéma est décrit par les **migrations Illuminate** de `database/migrations/` (une par table), appliquées au démarrage du
  conteneur `app` et à la main :

```bash
docker compose exec app php leaf db:migrate              # appliquer les migrations manquantes (fait aussi au démarrage)
docker compose exec app php leaf db:status               # voir lesquelles sont appliquées
docker compose exec app php leaf db:seed                 # remplir le catalogue du jeu (DatabaseSeeder, relancé sans danger)
docker compose exec app php leaf db:seed DemoSeeder      # un compte de démonstration : demo / demo1234, avec son chaton
```

- Les données sont dans le volume Docker `db_data` : elles survivent à `docker compose down`.
  - **`docker compose down -v` efface la base.**
  - Des sauvegardes SQL, avec leur empreinte sha256, sont rangées dans `database/backups/`.

| Table | Contenu |
|---|---|
| `users` | Joueurs : pseudo, mot de passe haché, pièces d'or |
| `pets` | Compagnons : espèce, prénom, besoins, sommeil, maladie, affection, caractère |
| `inventory`, `room_decor` | Objets possédés, décorations installées |
| `action_logs` | Chaque soin accepté (action et besoins après) : la source du « fil des jours » |
| `affection_log`, `pet_memories`, `pet_habits` | Affection gagnée, souvenirs, habitudes découvertes |
| `minigame_sessions` | Parties de mini-jeux (vérifiées par le serveur) |
| `migrations` | Migrations appliquées |

## Tests

| Commande | Ce qui est testé |
|---|---|
| `docker compose exec -T app vendor/bin/pest` | **Tests unitaires PHP** (Pest, `tests/Unit/`) des règles : humeur, temps réel, soins, affection, maladie |
| `docker compose exec -T node npm test` | **Tests unitaires JavaScript** (Vitest, `tests/js/`) : explications de l'état, place du compagnon, manette, jeu de balle, animations bloquées |
| `bash tests/run-all.sh` | **Tout à la suite** : Pest, Vitest, puis les tests d'intégration |
| `bash tests/server/run.sh` | **Tests d'intégration** sur une base isolée `tamalife_test` (jamais la vraie base) : comptes, actions, boutique, temps, maladies, rêves, mini-jeux, sécurité |
| `node tests/browser/<dossier>/<test>.mjs …` | **Parcours dans un navigateur piloté** (Chromium) : parcours complet, compte, pièces, cuisine, bain, adoption, souris, toucher, clavier, manette… Guide : [tests/browser/README.md](tests/browser/README.md) |

Les tests unitaires suivent une même convention, inspirée de xUnit :
- un nom `Methode_Cas_ResultatAttendu` ;
- un commentaire Given / When / Then ;
- une structure Arrange / Act / Assert ;
- une seule vérification, l'attendu en premier.

```php
/**
 * Given : Un compagnon à 40 de faim et une pomme.
 * When  : On applique les effets de la pomme.
 * Then  : Sa faim monte exactement de l'effet de la pomme.
 */
test('ApplyEffects_WhenApple_RaisesHungerByItsEffect', function () {
    // Arrange
    $apple = GameEngine::items()['apple']['effects'];
    $pet = aPet(['hunger' => 40.0]);
    // Act
    $after = GameEngine::applyEffects($pet, $apple);
    // Assert
    assertNear(40 + $apple['hunger'], $after['hunger']);
});
```

## Sécurité

- **Mots de passe** : hachés avec `password_hash`, vérifiés avec `password_verify`.
- **Sessions** : le cookie est `httponly` et `samesite=Lax`, et la session est renouvelée à la connexion (pas de fixation de session).
- **Requêtes** : toutes les modifications exigent un jeton CSRF, comparé avec `hash_equals`.
- **Base de données** : toutes les requêtes sont préparées (Eloquent et ses requêtes à paramètres liés ; jamais de valeur collée dans du SQL).
- **Données envoyées** : leur type et leur valeur sont validés par le serveur.
- **Données privées** : chaque joueur ne voit que son compagnon.
- **Affichage** : les vues échappent tout ce qu'elles affichent (Blade `{{ }}`).
- **Navigateur** : il n'envoie que des intentions, et PHP refuse ce qui n'est pas permis (prix, plafond de pièces, actions impossibles).

## Maintenance

- **Changer l'équilibrage** (vitesse des besoins, récompenses) : `app/config/game.php`. Les prix et les effets des objets sont dans la
  base : les changer dans `database/seeders/CatalogSeeder.php`, puis `docker compose exec app php leaf db:seed`.
- **Ajouter un objet à la boutique** : une entrée dans `database/seeders/CatalogSeeder.php`, puis `php leaf db:seed` ; un jouet
  ou une décoration a aussi besoin de son dessin dans `resources/svg/items/art.svg` (voir docs/architecture.md, « Données »).
- **Ajouter une règle de validation** : une fonction ou une brique dans `app/validation/Rules.php`, appelée par le contrôleur.
- **Faire évoluer la base** : ajouter une migration dans `database/migrations/` (voir [docs/architecture.md](docs/architecture.md)), ne jamais modifier une migration déjà appliquée.
- **Conception** (méthode, décisions, règles des pièces) : [`docs/conception/`](docs/conception/historique-des-decisions.md).
- **Modifier un objet d'une pièce** : son dessin dans `resources/svg/house/` (un fichier .svg par pièce et par calque) ; la scène PixiJS le
  reconstruit. Pour l'animer, passer par `resources/js/scene/objects.js` (voir `docs/rendu-graphique.md`).
- Autres documents :
  - [`docs/architecture.md`](docs/architecture.md) : l'architecture, les données, l'ORM, les migrations ;
  - [`docs/PRESENTATION.md`](docs/PRESENTATION.md) : support de présentation ;
  - [`docs/manette.md`](docs/manette.md) : les commandes ;
  - [`docs/rendu-graphique.md`](docs/rendu-graphique.md) : le moteur graphique (PixiJS) et comment revenir au SVG pour une pièce.
