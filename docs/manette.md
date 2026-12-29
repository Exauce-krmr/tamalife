# Jouer à TamaLife à la manette et au clavier

Depuis l'étape 1 de la refonte (`docs/conception/historique-des-decisions.md`), il n'y a plus qu'**une seule manière d'agir sur la maison**, quel que soit
l'appareil. La souris, le doigt et la patte (manette ou flèches du clavier) font la même chose : pointer un objet, appuyer, maintenir.
On passe de l'un à l'autre à tout moment.

## 1. Deux situations

| Situation | Où | Comment on agit |
|---|---|---|
| **Scène** | les cinq pièces et leurs activités : frigo, planche, étagère, pharmacie, bain, brossage, balle, caresse | on **pointe** le monde. Un seul pointeur à la fois : la souris, le doigt, ou la **patte** (manette ou flèches). L'objet pointé s'allume, son verbe s'affiche près de la patte |
| **Panneau** | liste des pièces, menu, carte du nom, choix du lit, jeu de mémoire, fenêtre des commandes ; les pages du site | on **choisit** dans une structure : la croix ou le joystick déplacent la sélection, A valide, B ferme. Le mémoire se parcourt par lignes et colonnes |

La patte envoie les **mêmes événements qu'une souris** (`pointerdown`, `pointermove`, `pointerup`, `click`). Le jeu n'a donc pas de
seconde implémentation : caresser, porter un aliment, couper, brosser, les six gestes du bain, lancer la balle se font comme à la souris.

Il n'y a plus de mode « main » (touche Y), plus de sélection qui saute d'objet en objet dans les pièces, plus de commandes propres au jeu
de balle, plus d'interrupteur `?patte=0`.

## 2. Architecture (`resources/js/pad/`)

| Fichier | Rôle |
|---|---|
| `input.js` | **Lecture, par la bibliothèque Gamepads.js** (`gamepads`, npm) : elle interroge la Gamepad API, suit les branchements et débranchements, donne les appuis et relâchements des boutons et les mouvements des joysticks. `input.js` y ajoute une seule boucle (seulement quand une manette est là et la page visible) et le choix de la manette active (la dernière utilisée) |
| `map.js` | **Mapping** : boutons par leur place (disposition standard), repli pour les manettes non standard, familles et symboles |
| `stick.js` | Zone morte ronde du pointeur, pas et répétitions des directions dans les panneaux (les fronts des boutons viennent de Gamepads.js) |
| `devices.js` | **Détection** : comment le joueur pointe (souris, doigt, patte par la manette, patte par les flèches, Tab) ; un changement attend la fin d'un geste |
| `paw.js` | La **patte** : le pointeur de la scène, aide à la visée discrète, mot d'aide près d'elle, jamais hors de l'écran |
| `hand.js` | Le moteur du pointeur dessiné (événements de souris) sous la patte |
| `keys.js` | **Le clavier pilote la patte** : flèches, Entrée / Espace, Échap |
| `spatial.js` | Navigation par direction dans les panneaux et les pages |
| `focus.js` | **Panneaux** : couche ouverte, sélection, Valider = Entrée, Retour = Échap, grilles par lignes et colonnes |
| `hints.js` | Symboles, note « Manette prête », fenêtre des commandes (sur demande) |
| `index.js` | **Présence** et situations : relie tout, décide scène / panneau / page |

Les objets des pièces sont déclarés une fois (`house/rooms.js`, et la chambre dans `game.js`) : nom, dessin, **verbe**, libellé.
`room/zones.js` en fait des cibles invisibles. L'objet répond par **sa propre lueur** au survol de la souris, à la patte et au focus
de Tab, dans les cinq pièces. Aucun rectangle n'est jamais dessiné.

**La boucle.** Une seule boucle `requestAnimationFrame` pour la manette. Elle ne tourne que si une manette est connectée **et** que
l'onglet est visible. Le clavier a sa propre petite boucle, seulement quand il pilote la patte.

**Plusieurs manettes.** La manette active est la dernière utilisée. Une manette qui revient est une nouvelle manette : un bouton déjà
enfoncé à ce moment ne compte pas comme un appui.

**Mapping.** Les boutons sont pris par leur **place** (disposition standard W3C) : **bas = toucher / valider, droite = lâcher / retour**,
pour toutes les manettes. Une manette sans disposition standard reçoit une estimation (quatre premiers boutons de façade, deux premiers
axes pour le joystick gauche, croix sur un « hat », axe 9, ou sur les axes 6/7).

**Symboles.** Xbox (A B X Y en couleur), PlayStation (Croix, Rond, Carré, Triangle dessinés), Nintendo (B A Y X à leur place), sinon un
symbole neutre. Un joueur PlayStation ne voit jamais « A ».

## 3. Commandes

| Commande | Manette (Xbox / PlayStation) | Clavier | Dans la scène | Dans un panneau |
|---|---|---|---|---|
| Déplacer | joystick gauche | flèches, ou WASD (Z Q S D sur un clavier français : les touches sont prises par leur place) | la patte (vitesse selon l'inclinaison ; au clavier un petit appui vise, une touche tenue atteint la pleine vitesse en 0,5 s) | la sélection |
| Petits pas | croix | — | la patte, pas réguliers | la sélection |
| Toucher | A / Croix | Entrée, Espace | appui = clic ; maintenu = tenir (caresser en bougeant, porter, frotter, tirer le bouton du bain, tenir la balle) | valider |
| Lâcher, fermer | B / Rond | Échap | lâche ce qui est tenu (sans clic), sinon ferme ou arrête | fermer |
| Pièces | LB / RB, L1 / R1 | 1 à 5 | pièce précédente / suivante | — (sections sur les pages) |
| Défiler | joystick droit | — | la pièce sur un petit écran | la liste, la page |
| Menu | Menu / Options | — | menu du jeu | menu du site (pages) |
| Commandes | Affichage / Create | — | fenêtre des commandes | |
| Prénom | X / Carré | — | | à l'adoption : proposer un prénom |
| Accessibilité | — | Tab, puis Entrée | la patte part, l'objet atteint s'allume (aucun contour) | navigation habituelle |

**Garanties** (vérifiées par `tests/browser/devices/pad.mjs`, à la manette et au clavier) :
- **Un maintien = un seul geste.** Une touche ou un bouton maintenu envoie un seul appui au début et un seul relâchement à la fin ;
  les répétitions du clavier sont ignorées. Si la fenêtre perd le focus pendant un maintien, le geste est lâché.
- **Changement de pièce sans accident.** Dès qu'un changement de pièce est demandé, ce qui est tenu est lâché **sans clic**. La touche
  ou le bouton encore enfoncé doit être relâché avant de compter de nouveau, et aucun appui n'est pris avant que la nouvelle pièce
  soit affichée. La patte retrouve **la même place relative** dans la nouvelle pièce, dans la partie visible.
- **Un seul pointeur.** La souris qui bouge vraiment, un doigt ou Tab font partir la patte en 0,3 s. Le joystick ou une flèche la font
  revenir là où elle était. Le doigt n'est jamais gêné : la patte ne reçoit aucun toucher.
- **Une seule action quand deux appareils se croisent** : un clic réel et un appui manette sur la même chose à moins de 250 ms ne
  font qu'une action.

**Ergonomie de la patte.**
- Taille : 5,7 % de la largeur de la pièce (54 px en 1280), entre 42 et 72 px ; son dessin ne sort jamais de l'écran.
- Au-dessus d'un objet, elle ralentit de moitié. Poussée doucement près d'un objet, dans la direction choisie (cône de 60°), elle
  est légèrement attirée vers son bord, jamais à plus de la moitié de la vitesse du joueur, jamais quand le joueur ne pousse pas, jamais
  pendant un maintien.
- Sur téléphone, la patte qui pousse contre le bord fait défiler la pièce.

## 4. Ce qui se joue avec la patte (manette ou clavier)

- **Les cinq pièces** : chaque objet, l'animal, les besoins, la barre du haut. La porte dessinée est un objet comme les autres
  (« Sortir » fait passer l'animal par la porte).
- **Changer de pièce** : LB / RB (manette), 1 à 5 (clavier), la liste des pièces, ou les portes.
- **Nourrir** : un besoin mène au frigo ; un aliment porté à la gamelle ; le sac de croquettes porté à la gamelle ; un aliment porté à
  la planche, coupé, puis l'assiette portée à la gamelle.
- **Soins** : l'étagère (une brosse portée à l'animal, puis frotter), la pharmacie (le bon soin porté à l'animal), **le bain complet**
  (bain moussant, bouchon, bouton de température tiré, l'animal porté dans la baignoire, laver, rincer, sécher).
- **L'animal** : le toucher ; maintenir et bouger pour le caresser ; le coucher, le réveiller (étiquette « Réveiller »).
- **Jeux** : la balle (prendre et lancer d'un geste, ou toucher le sol pour lancer là), le cheval à bascule, la balançoire, le
  papillon et les autres objets du jardin ; le **mémoire** (un panneau : la grille se parcourt par lignes et colonnes).
- **Panneaux** : liste des pièces, menu, carte du nom, choix du lit, fenêtre des commandes.
- **Pages** (pas encore refaites, étapes 2 à 5) : adoption, boutique, sac, journal, historique, À propos, à la sélection.

## 5. Limites

- **Le premier appui.** Pour des raisons de vie privée, les navigateurs ne montrent une manette à la page qu'après un premier appui sur
  un de ses boutons. Un appui sur une page déjà ouverte suffit.
- **Contexte sécurisé.** Chrome exige un contexte sécurisé. `http://localhost` en est un, mais pas un serveur atteint en HTTP par une
  autre adresse. Une politique de permissions qui interdit `gamepad` désactive le module proprement (le jeu reste jouable à la souris).
- **Disposition standard.** Elle dépend du navigateur, du système et du pilote :
  - les manettes Xbox et PlayStation récentes l'ont sous Chrome et Edge ;
  - Firefox sous Linux donne parfois une disposition non standard (croix sur un hat), lue par l'estimation ;
  - une manette exotique peut avoir ses boutons dans un autre ordre (valider sur un autre bouton) : cela ne se règle pas depuis le jeu.
- **Manettes Nintendo.** La disposition standard est **par place** : sur une manette Nintendo, valider est le bouton du bas, imprimé
  **B**. Le jeu affiche bien « B », mais c'est l'inverse de l'habitude Nintendo.
- **Le texte.** Pas encore de clavier à l'écran pour la manette : il viendra à l'étape 3 (connexion et clavier virtuel). D'ici là, le
  prénom de l'adoption peut être proposé avec le bouton de gauche ; le pseudo et le mot de passe restent à taper au clavier.
- **Accessibilité au clavier.** Tab atteint chaque objet (il s'allume) et Entrée l'utilise. Mais les gestes tenus (caresser, porter,
  frotter, régler l'eau du bain) demandent la patte : les flèches. Le bouton de température du bain ne se règle plus aux seules flèches
  quand il a le focus, puisque les flèches pilotent toujours la patte (décision de conception).
- **Steam.** Steam Input peut transformer la manette en clavier et souris : le jeu reçoit alors des touches et des clics, et la manette
  n'est plus vue comme une manette. La protection contre les doubles actions couvre le cas où les deux arrivent en même temps.
- **Vibrations.** Elles ne sont pas utilisées (pas de standard commun entre les navigateurs).

## 6. Tests

**Automatiques, réellement exécutés** (détail et résultats : `docs/conception/historique-des-decisions.md` §4) :
- `docker compose exec -T node npx vitest run tests/js/pad.test.mjs tests/js/pad-input.test.mjs` : modules sans DOM (mapping standard et
  non standard, familles, symboles, zones mortes, répétitions, choix spatial) et la lecture par Gamepads.js avec une fausse Gamepad API
  (connexion Xbox, un appui par pression, bouton déjà tenu au branchement, relâchement, deuxième manette active, débranchement).
- `tests/browser/devices/pad.mjs W H espèce pad|keys` : toute la scène avec la patte, **à la manette simulée ou au clavier** (détection, les
  cinq pièces, panneaux, pièces et place gardée, garanties du maintien et du changement de pièce, frigo, caresse, balle, mémoire,
  brossage, bain, préparation, sommeil, changement d'appareil, Tab, débranchement, familles).
- `tests/browser/devices/activities-paw.mjs W H espèce pad|keys` : les activités jouées jusqu'au bout à la patte (bain en six étapes,
  croquettes, pharmacie, cheval, balançoire, papillon), chronométrées.
- `tests/browser/devices/paw.mjs`, `paw-qa.mjs` : la patte, ses mouvements, le relais entre appareils image par image.
- `tests/browser/devices/pad-pages.mjs` : les pages du site à la sélection.

La manette simulée (`tests/browser/lib/fake-pad.mjs`) remplace `navigator.getGamepads()` avant les scripts de la page ; les vraies manettes
sont cachées aux tests, sauf `pad-real.mjs`.

**À vérifier avec une vraie manette** (non simulable) : voir `docs/conception/historique-des-decisions.md` §6. En particulier le ressenti (vitesse de la
patte, zone morte d'un joystick usé, tirer le bouton du bain, frotter), une manette PlayStation et une générique, Steam Input, deux
manettes à la fois, la lisibilité sur une télévision.
