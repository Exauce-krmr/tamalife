# Le moteur graphique de TamaLife

## En une phrase

Les pièces sont dessinées par **PixiJS 8** (WebGL) à partir des dessins SVG rangés dans `resources/svg/`, qui servent d'**assets**. Le jeu anime
les objets par **un seul module** (`resources/js/scene/objects.js`). Le compagnon est encore un SVG animé par GSAP, placé entre les
deux calques de la scène.

## Les dessins sont des fichiers SVG (`resources/svg/`)

Chaque dessin du jeu est un vrai fichier `.svg`, ouvrable seul : `house/` (les cinq pièces, leurs premiers plans, la porte),
`pets/` (les cinq espèces et leurs effets), `items/` (les jouets et décorations, les rideaux), `food/`, `care/`, `dreams/`
(les dessins utilisés par le JavaScript) et `ui/` (la pièce d'or, les pattes, l'écran « tourne ton téléphone », le décor de
l'accueil).

- **Côté PHP**, la vue garde la balise `<svg>` (ses classes dépendent de la page) et insère le dessin avec `svg('house/kitchen-back')`
  (`app/index.php`). Les parties qui dépendent du joueur sont des repères `<!--slot:nom-->` remplis par la vue : la décoration
  installée, la porte de la pièce, les visages (générés en PHP par `PetFaces`), les jouets possédés. Un champ `%nom%` reçoit une
  valeur échappée (l'id de la pièce d'une porte, la couleur des rideaux).
- **Côté JavaScript**, un module importe le fichier avec `?raw` (Vite donne son texte) et `drawingOf()` (`resources/js/shared/svg-file.js`)
  retire la balise racine.
- Les ids, classes et formes sont ceux des fichiers : la scène PixiJS, les zones touchables et les animations les retrouvent tels
  quels. Le passage en fichiers a été vérifié en comparant le HTML des pages et le résultat des modules avant et après : identiques.
- Restent écrits dans le code, parce qu'ils sont calculés : les visages (`PetFaces.php`, des formes calculées par espèce), les
  anneaux des besoins, les symboles des boutons de manette (`pad/hints.js`) et quelques traits de la préparation en cuisine.

## Ce qui dessine quoi

| Élément | Moteur | Où |
|---|---|---|
| Chambre, cuisine, salle de jeux, jardin | PixiJS : un canvas **derrière** le compagnon (`stage-back`) et un **devant** (`stage-front`) | `resources/js/scene/` |
| Salle de bain | SVG (pas encore migrée : le bain change le dessin par des classes CSS) | `resources/svg/house/bathroom-*.svg` |
| Le compagnon (cinq espèces) | SVG + GSAP (parties nommées, pivots, visages générés en PHP) | `resources/svg/pets/`, `resources/js/pet/` |
| Panneaux, menus, frigo, armoire, jeux | HTML + CSS | `app/views/`, `resources/css/app.css` |

## Les modules de la scène (`resources/js/scene/`)

| Fichier | Responsabilité |
|---|---|
| `stage.js` | Les deux applications PixiJS, leur place dans le cadre, l'échelle (le dessin de 800 × 600 remplit le cadre, calé en bas), le choix WebGL ou Canvas 2D (sans carte graphique), le changement de pièce (`showRoom` : une seule pièce construite à la fois). `SCENE_ROOMS` : les pièces dessinées par la scène. |
| `room-scene.js` | La classe `RoomScene` : construit une pièce (un **nœud** par dessin qui bouge, le reste d'un seul tenant), suit la lumière de l'heure (`refreshDaylight`), ajoute gouttes et étincelles (`addSpeck`) et les dessins ajoutés par le code (`adoptDrawing`), libère tout (`destroy`). |
| `highlight.js` | La lueur d'un objet qui appelle (halo flou, ou simple éclaircissement en Canvas 2D). |
| `rasterize.js` | Transforme un dessin SVG en texture, à la taille affichée (couleurs CSS et variables `--room-*` résolues). |
| `objects.js` | **Le seul point d'entrée du jeu** : `fromTo`, `to`, `set`, `kill`, `timeline` (mêmes mots que GSAP sur SVG : x, y, rotation, scaleX, svgOrigin…), `placeDrawing` (pose calculée à chaque image : poisson, balançoire), `holdDrawing` / `releaseDrawing`, `nudgePlant`, `hideDrawing`, `adoptDrawing` ; et pour les tests, `screenRectOf` et `roomPointOf`. Pour une pièce encore en SVG, ces fonctions animent le SVG. |
| `ambient.js` | La vie ambiante en **un tableau** : feuilles, arbre, rideaux, nuages, papillon, balançoire au repos, nénuphar, vapeur, cheval. |

Le jeu continue de nommer les objets par leur dessin (`#play-horse`, `#gar-can`…). Les dessins restent dans la page, invisibles
(`is-scene-source`) : leurs positions servent aux zones touchables (`room/zones.js`) et au sol (`room/floor.js`). Les contrôles
(souris, toucher, clavier, manette) n'ont donc pas changé.

## Lumière du jour

`room/daylight.js` calcule les variables `--room-*` d'après l'heure. La scène relit le voile (`.room-tint`) et l'assombrissement du
premier plan toutes les 20 s, et redessine ce qui suit l'heure (ciel, soleil, lune, étoiles, collines).

## Moins d'animations

Le réglage du système (`prefers-reduced-motion`) ou le choix du joueur (menu ▸ « Moins d'animations ») passe par
`resources/js/shared/motion.js`. La scène ne lance alors aucune vie ambiante.

## Revenir au SVG pour une pièce

Retirer la pièce de `SCENE_ROOMS` dans `resources/js/scene/stage.js` : elle est de nouveau dessinée par ses fichiers Blade, avec les
animations CSS d'origine. Les dessins n'ont pas été supprimés : ce sont les assets de la scène.

## Ce qui reste à migrer

1. La salle de bain : le bain et la mousse changent le dessin par des classes, qu'il faut exprimer en nœuds.
2. Le compagnon : ses parties deviendraient des nœuds de la même scène (un seul canvas), et ses animations passeraient par
   `scene/objects.js`. Les cinq fichiers `pet/species/*.js` et `pet/behaviour/actions.js` sont les plus concernés.
