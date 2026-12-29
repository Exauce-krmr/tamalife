# PixiJS dans TamaLife — conventions du projet

Lire d'abord `SKILL.md` (la Skill officielle). Ce fichier ne répète pas la documentation : il fixe ce qui est propre à TamaLife.
Architecture complète : `docs/rendu-graphique.md`.

## L'architecture en place
- `resources/js/scene/` est **le moteur des pièces** : `stage.js` (deux applications, une horloge partagée à 30 i/s, changement de
  pièce), `room-scene.js` (classe `RoomScene` : construction d'une pièce en nœuds), `highlight.js` (lueur), `rasterize.js` (dessin SVG → texture), `objects.js` (seul point
  d'entrée pour animer un objet), `ambient.js` (vie ambiante en un tableau).
- Les dessins Blade (`app/views/components/house/*.blade.php`, `room*.blade.php`) sont les **assets** : on modifie un objet en
  modifiant son dessin, la scène le reconstruit. Ils restent dans la page, invisibles, pour les zones touchables et le sol.
- **Un seul chemin pour animer** : jamais `gsap.to(élémentDeLaPièce)` directement ; utiliser `scene.to / fromTo / set / timeline /
  placeDrawing / holdDrawing / releaseDrawing / nudgePlant` avec les mots habituels (x, y, rotation en degrés, scaleX, svgOrigin dans le repère du dessin).
- Un dessin ajouté ou changé par le code (le tas de la gamelle) passe par `scene.adoptDrawing(element)`.
- Une ombre au sol (ellipse noire, enfant direct d'un objet) reste à plat : `room/shadow.js` (`movingParts`).

## Règles
- Le serveur PHP décide des états ; la scène n'invente aucun nombre du jeu.
- Contrôles : les objets restent atteignables à la souris, au toucher, au clavier et à la manette par les zones HTML
  (`room/zones.js`) ; ne jamais rendre un objet seulement cliquable dans le canvas.
- Les cinq espèces : le compagnon est encore en SVG + GSAP (pivots `ORIGINS` de `pet/body/parts.js`). Sa migration doit en faire des
  nœuds de la même scène (un seul canvas), sans deuxième système d'animation.
- Ressources : textures à la taille affichée × `devicePixelRatio` (au plus 2) ; `destroy({ children: true })` et destruction des
  textures créées en quittant une pièce (`room-scene.js` `destroy`).
- Appareils modestes : horloge à 30 i/s ; aucune vie ambiante en mouvement réduit (`resources/js/shared/motion.js`) ; mesurer aussi sans
  carte graphique (Chromium des tests = SwiftShader).
- `import * as PIXI` est interdit (tout PixiJS dans le paquet) : importer les classes utilisées.
- Dépendances par npm uniquement, build Vite vérifié (`docker compose exec -T node npm run build`).
