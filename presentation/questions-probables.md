# Questions probables du professeur

Réponds court, avec tes mots ; montre le fichier si on te le demande.

## Sur la consigne

**Comment une action est-elle traitée ?** (l'exemple de la pomme)
Le navigateur envoie `POST /game/action` avec « nourrir, pomme ». Le contrôleur vérifie la connexion, le jeton et la forme de la
demande ; `GameEngine::play` rattrape le temps, vérifie qu'il a faim et que j'ai la pomme, applique l'effet, retire la pomme,
enregistre le repas dans `action_logs`, le tout dans une transaction, et renvoie le nouvel état.

**Quelles sont tes pages PHP ?**
Accueil, connexion, inscription, adoption, jeu, boutique, sac, album, à propos (et la page 404). Ce sont des vues Blade rendues par
des contrôleurs PHP.

**Où sont stockées les données ?**
Tout est dans MariaDB : le contenu du jeu (objets, prix, effets, jouets, décorations, recettes, emplacements de la chambre) et ce
qui appartient au joueur. Seules les **règles** restent dans le code PHP : formules, équilibrage, récompenses (`app/config/game.php`).

**Pourquoi séparer le contenu et les règles ?**
Le contenu, ce sont des données : on en ajoute sans toucher au code (un aliment = une entrée dans le seeder). Les règles, ce sont des
calculs : elles restent du code PHP, testé par Pest. Le sac d'un joueur garde la **clé** d'un objet (`apple`), et une clé étrangère
garantit que cet objet existe dans le catalogue.

**C'est quoi un seeder ?**
Un fichier PHP qui remplit les tables du catalogue au départ (`database/seeders/CatalogSeeder.php`). On peut le relancer sans créer
de doublons : chaque objet est inséré ou mis à jour d'après sa clé.

**Tu as passé beaucoup de temps sur le JavaScript, non ?**
Oui, et c'est une limite que je reconnais : le projet a grandi côté affichage. Mais toutes les règles sont restées en PHP : le
JavaScript n'invente aucun chiffre, il montre ce que le serveur répond. Si on désactivait toutes les animations, le jeu
resterait juste.

## Sur l'architecture

**Pourquoi Leaf et pas Slim ?**
Leaf est un micro-framework comme Slim (routeur, réponses), avec en plus les dossiers MVC et Blade. Les routes s'écrivent presque
pareil : `app()->get('/game', 'GameController@show')`.

**Pourquoi les règles côté serveur ?**
Le JavaScript peut être modifié par n'importe qui dans le navigateur. Si les règles y étaient, on pourrait se donner des pièces.

**C'est quoi Eloquent ? Pourquoi pas PDO directement ?**
L'ORM de Laravel, utilisé seul. Un modèle par table, les relations (un joueur a des compagnons), des requêtes préparées.
J'ai gardé du SQL écrit à la main pour trois insertions qui doivent rester une seule instruction atomique
(`INSERT … ON DUPLICATE KEY UPDATE`, par exemple ajouter un objet au sac).

**C'est quoi une migration ?**
Un fichier qui décrit un changement du schéma (créer une table, ajouter une colonne), avec `up()` pour l'appliquer et `down()` pour
l'annuler. On ne modifie jamais une migration déjà appliquée : on en écrit une nouvelle.

**Comment vérifies-tu ce que le navigateur envoie ?**
Avec Symfony Validator, utilisé seul. Toutes les règles de format sont dans `app/validation/Rules.php` : champ présent, du texte et pas
un tableau, bonne longueur, valeur connue. Trois niveaux, dans l'ordre : autorisation (connecté, jeton CSRF), format (le validateur),
puis règles du jeu (assez de pièces, animal réveillé…). Une erreur de format répond 422 avec un message en français.

**Pourquoi une transaction ?**
Pour qu'un achat (retirer les pièces, ajouter l'objet) ou un tour (besoins, historique) soit tout ou rien.

**Comment ajouter un objet à la boutique ?**
Une entrée dans le seeder (nom, prix, effets), puis `php leaf db:seed`. Un aliment est prêt tout de suite ; un nouveau jouet ou
une nouvelle décoration a aussi besoin de son dessin dans `resources/svg/items/art.svg`.

**Pourquoi Docker ?**
Trois conteneurs (PHP, MariaDB, Vite) qui démarrent avec une commande : le même environnement sur toutes les machines.

**C'est quoi PixiJS ?**
Une bibliothèque de dessin 2D. Elle dessine quatre des cinq pièces dans un canvas, à partir des dessins SVG du projet. La salle de bain
et le compagnon sont encore en SVG. Ce n'est pas indispensable au projet PHP : c'est une amélioration de l'affichage.

## Sur les difficultés et les décisions

**Quelle a été la plus grande difficulté ?**
Le temps réel. Le compagnon doit vivre page fermée, mais le serveur ne calcule que lorsqu'on lui envoie une demande. À chaque visite,
`GameEngine::advance` rejoue l'absence par pas de dix minutes, puis le jeu reprend.

**Pourquoi des pas de dix minutes et pas un seul calcul ?**
Pour que le sommeil, le réveil et les seuils arrivent au bon moment : un compagnon fatigué s'endort, dort, se réveille, et sa faim
baisse moins vite pendant le sommeil. Un seul calcul global ne saurait pas dans quel ordre c'est arrivé. Le rattrapage est limité à
trente jours.

**Pourquoi ne pas punir l'absence ?**
C'est un choix de jeu : revenir après deux jours doit donner envie de s'occuper du compagnon, pas trouver un animal mourant. Pendant
une absence, les besoins s'arrêtent à un plancher et la santé ne baisse pas (`absence_floor` dans `app/config/game.php`).

**Pourquoi dis-tu que la manette était une erreur ?**
La première version réutilisait le clavier : on sautait d'un élément à l'autre, comme dans un formulaire. Ses tests passaient tous,
mais à l'essai ce n'était pas un jeu. Je l'ai refaite avec une patte que le joystick déplace comme une souris. Ça m'a appris qu'un
test prouve que le code marche, pas que l'expérience est bonne.

**Pourquoi être passé de PDO à Eloquent ?**
Les premiers modèles écrivaient leurs requêtes à la main avec PDO. Eloquent donne un modèle par table, les relations et des requêtes
préparées, et ses migrations décrivent le schéma table par table, avec un retour en arrière possible.

**Que ferais-tu autrement ?**
Décider plus tôt où vivent les règles et les données, et garder le JavaScript plus petit : c'est la partie qui a le plus grandi.

**Qu'est-ce qui n'est pas terminé ?**
La salle de bain est encore dessinée en SVG (les autres pièces passent par PixiJS). Et je n'ai jamais essayé le jeu avec une vraie
manette ni sur un vrai téléphone : les tests les simulent.

## Sur la sécurité

**C'est quoi le CSRF ?**
Un autre site pourrait faire envoyer un formulaire à mon site en utilisant ma session. Le jeton aléatoire, gardé en session et renvoyé
avec chaque formulaire, prouve que la requête vient de mes pages.

**C'est quoi une requête préparée ?**
La requête SQL et les valeurs sont envoyées séparément : une valeur ne peut pas être lue comme du SQL. C'est ce qui empêche l'injection.

**Comment sont gardés les mots de passe ?**
Hachés avec `password_hash`, vérifiés avec `password_verify`. Le mot de passe n'est jamais stocké ni affiché.

**Que se passe-t-il si on essaie beaucoup de mots de passe ?**
Après cinq échecs en quinze minutes, le pseudo est bloqué un moment (table `login_attempts`).

**Et si on supprime son compte ?**
Il faut le mot de passe, puis recopier son pseudo. La suppression se fait en transaction, et les clés étrangères `ON DELETE CASCADE`
effacent les compagnons, le sac et les souvenirs. On ne peut supprimer que son propre compte.

## Sur les tests

**Comment sais-tu que ça marche ?**
Quatre niveaux : 88 tests Pest sur les règles et la validation, 57 tests Vitest, 259 vérifications d'intégration par vraies requêtes HTTP sur une base
de test séparée, et des parcours joués automatiquement dans un navigateur. Commande : `bash tests/run-all.sh`.

**Pourquoi une base de test séparée ?**
Pour ne jamais modifier les vraies données pendant les tests. La base `tamalife_test` est recréée à chaque lancement par les migrations.

**Qu'est-ce qui n'a pas été testé ?**
Une vraie manette et un vrai téléphone : seulement simulés dans Chromium.

## Sur l'IA

**Quelle part du projet vient de l'IA ?**
Une grande partie du code et de la documentation. Je l'ai déclaré dans `docs/AI_USAGE.md`, avec mes demandes et ce qui a été vérifié.

**Qu'as-tu fait toi-même ?**
*(Réponds avec tes propres exemples : les décisions que tu as prises, ce que tu as refusé, ce que tu as testé et fait corriger.
Ne réponds pas « tout » ni « rien ».)*

**Peux-tu expliquer ce morceau de code ?**
Les plus probables : `GameController::act`, `GameEngine::play`, `AuthController::login`, `User::addItem`. Relis-les avec
`docs/PRESENTATION.md`, qui les explique partie par partie.
