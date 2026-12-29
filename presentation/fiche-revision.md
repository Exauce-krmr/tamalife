# Fiche de révision de TamaLife

À relire avant l'oral. Elle suit le même fil que la présentation. Les termes en **gras** sont ceux qu'on peut te demander
d'expliquer.

## 1. Le projet en trois phrases
- Un Tamagotchi en ligne : on adopte un compagnon (cinq espèces), il a cinq besoins, et le temps passe en vrai, même page fermée.
- Chaque soin est une demande au serveur : **le navigateur demande, PHP décide, MariaDB enregistre**.
- Cinq pièces, une boutique, un sac, un album ; jouable à la souris, au toucher, au clavier et à la manette.

## 2. Ce qui rend le compagnon vivant
- **Besoins** : faim, énergie, propreté, bonheur, santé (0 à 100). Ils baissent avec le temps (faim : 3 points par heure).
- **Il ne parle jamais** : visages (générés en PHP, `PetFaces`), gestes propres à chaque espèce, bulles en image (un aliment, une lune).
- **Affection** : cinq paliers (Apprivoisé, Confiant, Attaché, Complice, Inséparable). Elle ne baisse jamais ; 40 points au plus par jour.
- **Caractère** : cinq traits (joueur, curieux, câlin, calme, indépendant), découverts peu à peu selon ce qu'on fait avec lui.
- **Album** : les souvenirs de vraies premières fois.

## 3. Le trajet d'une pomme (l'exemple à savoir raconter)
1. Le navigateur envoie `POST /game/action` avec `{action: "feed", item: "apple"}` et le **jeton CSRF**.
2. La **route** (`app/routes/_app.php`) appelle `GameController@act`.
3. Le **contrôleur** vérifie la connexion, le jeton, puis la forme de la demande (`Rules::gameAction`, Symfony Validator).
4. `GameEngine::play` ouvre une **transaction**, verrouille la ligne du compagnon (`FOR UPDATE`), **rattrape le temps**, vérifie
   (endormi ? assez faim ? une pomme dans le sac ?), applique l'effet du repas et le bonus de la pomme, retire la pomme du sac,
   donne quelques pièces si le repas était utile, écrit la ligne dans `action_logs`, valide la transaction.
5. Le serveur renvoie l'état ; le JavaScript l'affiche et anime. **Il n'invente aucun chiffre.**

**MVC** : route (adresse → contrôleur), contrôleur (requête, vérifications, réponse), modèle (une table), vue (Blade). Les règles du
jeu sont à part, dans `app/services/` (`GameEngine`, `Bond`, `Illness`, `MiniGames`).

## 4. Les problèmes rencontrés et les décisions
| Problème | Décision | Où |
|---|---|---|
| Le compagnon doit vivre page fermée, mais le serveur ne travaille que quand on lui parle | À chaque visite, l'absence est recalculée par **pas de 10 minutes** (sommeil et réveil au bon moment) | `GameEngine::advance`, `app/config/game.php` |
| Ne pas punir l'absence | Pendant une absence, **planchers** (faim 15, bonheur 25, propreté 20) ; la santé ne baisse jamais pendant une absence | `absence_floor` |
| Deux clics ou deux onglets en même temps | **Transaction** + verrou `FOR UPDATE` : une action à la fois ; une seule adoption à la fois | `GameEngine`, `PetController` |
| Les pièces en SVG animé par CSS | **PixiJS** dessine quatre pièces à partir des mêmes dessins SVG ; Canvas 2D sans carte graphique | `resources/js/scene/` |
| La manette « faisait formulaire » (sauts d'un bouton à l'autre), alors que ses tests passaient | Refaite : une **patte** déplacée par le joystick, qui fait ce que fait la souris ; un seul pointeur | `resources/js/pad/`, `docs/manette.md` |
| Le catalogue écrit dans des tableaux PHP | Déplacé dans **MariaDB** (6 tables, seeder, clés étrangères) ; les règles restent en PHP | `database/seeders/`, `app/services/Catalog.php` |
| Des vérifications dispersées dans les contrôleurs | **Symfony Validator** : toutes les règles de format dans `app/validation/Rules.php` | `app/validation/` |
| Les modèles écrits d'abord en PDO | Passés à **Eloquent** (sans Laravel) et aux **migrations** Illuminate | `app/models/`, `database/migrations/` |

## 5. Les données
- **MariaDB, 16 tables** : 6 de contenu du jeu (`items`, `item_effects`, `toys`, `decorations`, `recipes`, `room_slots`) et 10 des
  joueurs (`users`, `pets`, `inventory`, `room_decor`, `action_logs`, `pet_memories`, `affection_log`, `pet_habits`,
  `minigame_sessions`, `login_attempts`).
- **Seeder** : `database/seeders/CatalogSeeder.php` remplit le contenu ; relancé, il met à jour sans doublon.
- **Clés étrangères** : un sac ne peut garder qu'un objet qui existe ; supprimer un joueur supprime ses données (`ON DELETE CASCADE`).
- **Règles** : formules et équilibrage dans `app/config/game.php` et `app/services/`.

## 6. Ne jamais croire le navigateur
| Filtre | Question | Où | Refus |
|---|---|---|---|
| Autorisation | Connecté ? jeton CSRF valable ? | `Controller::requireLogin`, `checkCsrf` | 401 / 403 |
| Format | Présent ? du texte ? bonne longueur ? valeur connue ? | Symfony Validator, `Rules.php` | 422 |
| Métier | Le jeu le permet-il ? | `GameEngine` (`GameException`) | 422 |

Et aussi : mots de passe **hachés** (`password_hash`), **requêtes préparées** (pas d'injection SQL), `session_regenerate_id` à la
connexion, **cinq échecs en quinze minutes** bloquent un pseudo un moment.

## 7. Le rendu
- **PixiJS 8** dessine la chambre, la cuisine, la salle de jeux et le jardin (WebGL, ou Canvas 2D sans carte graphique). La salle de
  bain est encore en SVG.
- **GSAP** anime le compagnon (SVG) : respiration, gestes, visages.
- « Moins d'animations » : réglage du système ou du jeu, respecté partout.

## 8. Les tests (résultats du 22 décembre)
- **Pest** : 88 tests des règles (humeur, temps, soins, affection, maladie) et de la validation.
- **Vitest** : 57 tests JavaScript.
- **Intégration** : 259 vérifications par de vraies requêtes HTTP sur une base de test séparée (`tamalife_test`).
- **Parcours navigateur** : Chromium piloté joue le jeu à la souris, au toucher, au clavier et avec une **manette simulée**.
- **Jamais fait** : un essai avec une vraie manette ou un vrai téléphone. Ne dis pas le contraire.

## 9. L'IA
- Assistant **Claude** (Claude Code). Une grande partie du code et de la documentation vient de l'IA, à partir de mes demandes.
- Mon rôle : définir ce que je voulais, décider, tester le jeu, refuser ce qui ne convenait pas.
- Tout est déclaré dans `docs/AI_USAGE.md`.
- **À faire avant l'oral** : compléter la section « À compléter par moi » de `docs/AI_USAGE.md` (tes demandes marquantes, ce que tu
  as corrigé toi-même, ce qui reste flou pour toi). Le professeur peut te le demander : réponds avec tes mots.

## 10. Quelques chiffres sûrs
5 espèces · 5 pièces · 5 besoins · 16 tables · 30 objets dans le catalogue · environ 7 700 lignes de PHP et 19 700 de JavaScript.
