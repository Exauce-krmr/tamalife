# Tests serveur de TamaLife (étape A)

Les règles du serveur sont vérifiées par de **vraies requêtes HTTP** sur une **base isolée**, `tamalife_test`. Elles ne passent
jamais par la base du site.

## Lancer

Il faut que les conteneurs soient démarrés (`docker compose up -d`). Rien d'autre n'est nécessaire : aucune dépendance n'a été
ajoutée.

Tout lancer :

```bash
bash tests/server/run.sh
```

Lancer une seule famille de tests (`tests/server/t_actions.php`) :

```bash
bash tests/server/run.sh actions
```

Plusieurs familles à la fois :

```bash
bash tests/server/run.sh temps maladie
```

Les tests sans serveur ni base se lancent aussi seuls :

```bash
docker compose exec -T app vendor/bin/pest
```

Durée : environ 25 secondes pour tout.

## Ce que fait `run.sh`

1. Il **supprime et recrée la base `tamalife_test`**, et elle seule. Le nom est vérifié : il doit finir par `_test` et différer de
   la base du site. Il y crée les tables par les migrations (`database/migrations/`), les défait puis les refait (chaque migration est réversible),
   comme une vraie installation.
2. Il lance un second serveur web **dans le conteneur `app`**, sur `127.0.0.1:8099`, par `tests/server/router.php`. Ce routeur
   ouvre la connexion de l'application sur `tamalife_test` **avant** que l'application démarre. Le site de `http://localhost:8080`
   garde sa base et n'est pas touché.
3. Il lance les règles sans serveur (`tests/php/*.php`), puis les tests (`tests/server/all.php`).
4. Il arrête le second serveur.

### Les sécurités

- **`run.sh`** refuse toute base dont le nom ne finit pas par `_test`, ou qui porte le nom de la base du site.
- **`router.php`** refuse de servir si sa connexion ne vise pas `tamalife_test`.
- **`all.php`**, avant le moindre test, fait deux vérifications **en lecture seule** :
  - le serveur annonce la base qu'il utilise (`/__test/database`) ;
  - un compte qui n'existe **que** dans la base de test doit pouvoir s'y connecter.

  Si l'une échoue, aucun test ne tourne.
- **`lib.php`** refuse de se connecter à une base autre que `*_test`.

### Pourquoi un routeur, et pas une simple variable d'environnement

Hors production, Leaf (`Core::loadApplicationEnv`) efface les variables de `$_ENV` et relit `.env`. La variable de test était
donc remplacée par la base du site. C'est ce qui a causé l'**incident** de la mise au point :

- un compte de test, `teeff0ac357`, sans animal, a été créé dans la base du site ;
- la vérification de `all.php` a aussitôt tout arrêté : c'est la seule écriture ;
- la sauvegarde `database/backups/tamalife-20261215-101644-avant-etape-A.sql`, prise juste avant, ne le contient pas ;
- **clos le 15 décembre, avec l'accord du propriétaire** : nouvelle sauvegarde (`…-103838-avant-suppression-compte-accidentel.sql`),
  suppression de ce seul compte dans une transaction contrôlée (1 compte, ses 2 lignes d'inventaire, aucun animal, aucune
  décoration). Les empreintes des 10 tables sont redevenues **identiques** à celles d'avant l'incident, et les 9 sauvegardes sont
  intactes.

## Ce que dit le compte rendu

Chaque vérification indique **d'où vient le comportement attendu** :

| Source | Sens |
|---|---|
| **règle du code** | la règle telle qu'elle est écrite aujourd'hui (`app/config/*.php`, les services) ; le test prouve que le serveur l'applique |
| **décrit dans l'historique** | un comportement décrit dans `docs/AI_USAGE.md` ou le `README.md`, vérifié autrefois par des scripts HTTP qui ne sont plus dans le projet ; le test prouve qu'il est **toujours vrai** |
| **sécurité attendue** | ce que doit faire une application web : refuser sans session, sans jeton CSRF, avec des valeurs de mauvais type, ne pas servir les fichiers sensibles… |

- Une vérification qui **passe** est **prouvée aujourd'hui**.
- Une vérification qui **échoue** est listée « À vérifier » et **n'est pas corrigée** ici : l'étape A ne change aucune règle.
- Ce qui ne peut pas être vérifié ici est listé à part, « Non vérifiable ici », avec la raison.

Le temps est simulé comme dans les anciens tests : les moments enregistrés de l'animal sont reculés dans la base de test
(`Player::rewind`). Le serveur voit alors autant de temps passé.

## Fichiers

| Fichier | Contenu | Vérifications |
|---|---|---|
| `t_comptes.php` | pages (visiteur, joueur), inscription et ses refus, mot de passe haché, objets et pièces de départ, adoption des cinq espèces et ses refus, six adoptions simultanées, connexion, déconnexion, CSRF, isolement entre joueurs, fichiers sensibles | 56 |
| `t_temps.php` | baisse des besoins par heure, planchers d'absence, santé (seulement en présence), 45 jours d'absence, mort et nouvelle adoption, coucher (refus, durée), réveil anticipé, sommeil complet (bonus, pièces, affection, souvenir), sommeil automatique | 34 |
| `t_actions.php` | nourrir, jouer, nettoyer : effets, pièces seulement quand c'était utile, refus quand c'est inutile, fatigue, maladie, chaque aliment et savon (effets, une unité consommée), jouet gardé, objets refusés, plafond de 40 pièces par 24 h, repas simultanés | 39 |
| `t_affection.php` | gains de caresse 3, 3, 2, 2, 1, 1 puis 0, écart minimal, plafond de 40 points par 24 h, besoins en mauvais état, objets de la pièce, refus, paliers et décorations débloquées (une fois), absence sans baisse, une seule retrouvaille, caresses simultanées | 21 |
| `t_boutique.php` | consommable, jouet acheté une fois, pièces insuffisantes, refus, sans jeton, sans session, décorations (installer, mauvais emplacement, non possédée, remplacer, retirer), achats simultanés, catalogue de la boutique | 25 |
| `t_minijeux.php` | démarrage et refus (énergie, maladie, sommeil), une seule partie ouverte, mémoire jugé et payé, partie terminée deux fois, résultats impossibles, trop courts, trop anciens, jeton d'un autre joueur, balle « rapporte », récompenses dégressives, plafond du jour, fins simultanées | 25 |
| `t_reves.php` | calendrier calculé et stable, au plus un cauchemar, rêves espacés, rareté des cauchemars, rêves dans l'état, rêve ordinaire sans effet, cauchemar dissipé une seule fois (8 touches simultanées), bonus à la fin d'un sommeil complet, valeurs invalides | 15 |
| `t_maladie.php` | aucun soin en bonne santé, bon soin (la fin se rapproche), santé, soins trop rapprochés, historique, soins simultanés, soins invalides, sommeil, fin naturelle navigateur fermé | 11 |
| `t_caractere.php` | caractère de départ des cinq espèces, habitudes (écart, souvenir unique), geste signature de l'espèce seulement, décoration remarquée seulement si installée, sommeil, gains de traits limités, trait découvert, journal (vrais souvenirs, carte « Son caractère ») | 18 |
| `../php/illness.php` | règles de la maladie sans serveur (existait déjà) | 18 |
| `../php/bond.php` | tirage « pas envie » selon le caractère (20 000 tirages), paliers | 5 |

## Limites connues

- **Les tests navigateur** (`tests/browser/*/*.mjs`) **utilisent encore la base du site**, comme avant l'étape A. Ils y créent des
  comptes de test et ne touchent jamais aux autres comptes. Les isoler demanderait d'exposer le serveur de test au navigateur de
  l'ordinateur, donc une modification de `compose.yaml`. C'est laissé à une étape suivante, avec ton accord.
- **Le hasard** : la caresse peut être refusée (« pas envie »). Les tests donnent un caractère très câlin et ne comptent que les
  touchers acceptés. Le taux lui-même est vérifié sans serveur.
- **Les anciens mini-jeux** (attrape les friandises, petit toilettage) : le serveur les accepte encore, mais ils ne sont plus
  dans l'interface (abandon décidé aux phases D et E). Ils ne sont pas testés en détail.
- **Non couverts** : plusieurs joueurs réels en même temps sur la durée, la charge, les autres bases que MariaDB 11.
