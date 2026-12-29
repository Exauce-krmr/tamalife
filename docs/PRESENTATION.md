# Guide pour la présentation orale

Chaque partie : **quoi dire** (en une phrase) et **où regarder dans le code**.

## 1. Architecture du projet (MVC)

> « Le site suit le modèle MVC : les **routes** choisissent un **contrôleur**, qui utilise des **modèles** pour parler à la base et affiche une **vue**. Les règles du jeu sont dans une classe à part, `GameEngine`. »

- Routes : `app/routes/_app.php` · Contrôleurs : `app/controllers/` · Modèles : `app/models/` · Vues : `app/views/` · Règles : `app/services/GameEngine.php` · Données : `app/config/`

## 2. Leaf PHP (et la différence avec Slim)

> « Leaf est un micro-framework comme Slim : il fournit un routeur, des réponses et Blade pour les vues. Leaf MVC ajoute les dossiers controllers/models/views. »

- Point d'entrée : `public/index.php` (tout passe par lui grâce à `.htaccess`).
- Deux automatismes à connaître : Leaf charge tout seul les fichiers `app/routes/_*.php` et `app/index.php`.
- Comparaison utile : Slim `$app->get('/x', fn...)` ↔ Leaf `app()->get('/x', 'Controller@method')`.

## 3. Les routes

> « Une route associe une URL et une méthode HTTP à une méthode de contrôleur. »

- `app()->get('/game', 'GameController@show');` affiche la page.
- `app()->post('/game/action', 'GameController@act');` reçoit une action (en JSON).
- Pourquoi POST pour les actions : elles **modifient** des données.

## 4. Les contrôleurs

> « Un contrôleur est mince : il vérifie la connexion, lit la requête, appelle le modèle ou le moteur, puis rend une vue ou du JSON. »

- Exemple à expliquer en entier : `GameController::act()` (login → CSRF → `GameEngine::play()` → JSON).
- Outils partagés : `app/controllers/Controller.php` (`requireLogin`, `checkCsrf`, `json`).

## 5. Les modèles et la base de données

> « Chaque table a un modèle Eloquent (l'ORM de Laravel, utilisé seul, sans Laravel). Les valeurs ne sont jamais collées dans
> la requête : elles sont liées comme paramètres (requêtes préparées), ce qui empêche l'injection SQL. »

- Exemple : `$user->pet`, `$pet->memories()`, `$user->addItem('apple', 1)` dans `app/models/` ; les règles du jeu reçoivent le modèle
  `Pet` et l'enregistrent avec `$pet->save()`.
- `$user->addItem()` : la ligne du sac est créée par `createOrFirst`, puis la quantité monte par un seul `UPDATE` (`increment`).
- Connexion : `app/services/Database.php` (une seule connexion, identifiants lus dans `.env`).
- Schéma : `database/migrations/` (10 migrations Illuminate, une par table, clés étrangères avec `ON DELETE CASCADE`) ;
  une évolution = une nouvelle migration (`php leaf db:migrate`) ; le contenu = des seeders (`php leaf db:seed`). Détails : `docs/architecture.md`.

## 6. Le système de tours

> « Chaque action est un tour. Le serveur rattrape d'abord le temps écoulé depuis le dernier tour, puis vérifie l'action, applique
> ses effets et l'enregistre. Le navigateur ne décide jamais. »

Lire `GameEngine::play()` dans l'ordre :
1. le temps réel : `catchUp()` simule le temps passé (`advance()` : baisse des besoins par heure, sommeil, planchers pendant une absence) ;
2. les vérifications : `refusalOf()` dit pourquoi l'action est refusée (endormi, malade, trop fatigué, n'en a pas besoin) ;
3. l'objet possédé est vérifié, puis consommé (`$pet->user->useItem()`) ;
4. les effets : `applyEffects()` ajoute l'effet de l'action et celui de l'objet, chaque besoin restant entre 0 et 100 ;
5. les pièces (seulement si le soin était utile, avec un plafond par jour), l'affection, la ligne dans l'historique.

- Tout est dans une **transaction** (`beginTransaction` / `commit` / `rollBack` sur la connexion) : si une étape échoue, rien n'est enregistré.
- `FOR UPDATE` verrouille la ligne de l'animal (pas deux actions en même temps).
- Les nombres des règles sont dans `app/config/game.php` ; les prix et les effets des objets sont dans la base (tables `items` et `item_effects`).
- Ces règles sont prouvées par les tests unitaires Pest de `tests/Unit/` (`TimeTest.php`, `CareTest.php`, `MoodTest.php`, `IllnessTest.php`).

## 7. La gestion des sessions

> « À la connexion, je stocke l'id du joueur dans `$_SESSION`. À chaque page, `current_user()` relit le joueur en base. »

- `app/index.php` : `session_start()` avec cookie `HttpOnly` et `SameSite`.
- `AuthController::login()` : `password_verify`, puis `session_regenerate_id(true)` (évite la fixation de session).
- Inscription : `password_hash` (mot de passe jamais stocké en clair).
- CSRF : un jeton aléatoire est gardé en session et comparé (`hash_equals`) à celui envoyé par le formulaire ou l'en-tête `X-CSRF-Token`.

## 8. La boutique et l'inventaire

> « Le catalogue est un tableau PHP. La base ne garde que la clé de l'objet et la quantité du joueur. »

- Achat : `GameEngine::buy()` → vérifie le prix **côté serveur**, retire les pièces, ajoute l'objet, le tout en transaction.
- Utilisation : dans `play()`, `$user->useItem()` retire 1 exemplaire (`quantity - 1` seulement si `quantity > 0`).
- Un objet donne un **bonus** qui s'ajoute à l'effet de base de l'action.

## Questions possibles du professeur

- *Pourquoi les règles sont-elles côté PHP ?* Le JavaScript est modifiable par l'utilisateur : il pourrait tricher.
- *Qu'est-ce qu'une requête préparée ?* La requête et les valeurs sont envoyées séparément, donc une valeur ne peut pas être interprétée comme du SQL.
- *Pourquoi une transaction ?* Pour que l'achat (pièces + objet) ou le tour (stats + historique) soit tout ou rien.
- *Pourquoi un jeton CSRF ?* Pour qu'un autre site ne puisse pas faire envoyer un formulaire à ton insu.
- *Comment ajouter un objet ?* Une entrée dans le seeder `database/seeders/CatalogSeeder.php`, puis `php leaf db:seed` : il est dans la base.
- *Comment vérifiez-vous les données envoyées ?* Avec Symfony Validator : les règles de format sont dans `app/validation/Rules.php`, avant les règles du jeu.
- *Comment ajouter une action ?* Une entrée dans `app/config/game.php`, l'action dans l'`ENUM` de `action_logs` (par une migration), et l'objet de la maison qui la déclenche.
- *Comment savez-vous que ça marche ?* Des tests unitaires des règles (PHP et JavaScript), des tests d'intégration sur une base isolée, et des parcours joués dans un navigateur piloté (voir le README, « Tests »).
- *Avez-vous utilisé l'IA ?* Oui, l'assistant Claude ; le détail est dans `docs/AI_USAGE.md`.
- *Pourquoi Docker ?* Même environnement partout (PHP, MariaDB, Node) avec une seule commande.
