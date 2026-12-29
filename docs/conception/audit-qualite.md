# Audit de qualité et propositions (phase « cohérence et immersion »)

Ce document est l'étape 1 de la phase demandée : un audit du jeu tel qu'il tourne, ce qui a déjà été corrigé (étape 2 ciblée), et les
propositions à valider avant toute refonte large. Les captures sont dans `docs/conception/captures/audit/`. Les pistes d'interface ont été
testées sur une page d'aperçu (`/apercu/interface`), **retirée** depuis que la version 5b est devenue l'écran de jeu (5c) ; ses captures
restent dans `docs/conception/captures/audit/interface/`.

## 1. Méthode

- Jeu lancé en développement, pièces parcourues dans Chromium piloté (1920x1080, 1280x800, 390x844, 812x375, 360x740), l'animal
  éveillé, affamé, fatigué, endormi ; films image par image des portes (`tests/browser/door-film.mjs`) et de l'étang
  (`tests/browser/rooms/pond.mjs`) ; lecture du code des pièces (`app/views/components/house/`), de la navigation (`resources/js/house/`),
  des activités (`resources/js/room/`), de la cuisine (`resources/js/kitchen/`) et des styles (`resources/css/app.css`, environ 1 200 lignes).

## 2. Problèmes identifiés

Gravité : **haute** = casse l'immersion ou trompe le joueur ; **moyenne** = gêne ou impression d'inachevé ; **basse** = finition.

| # | Problème | Gravité | Impact | Statut |
|---|---|---|---|---|
| 1 | Le poisson de l'étang sortait de l'eau (animation CSS qui translatait le poisson sans tenir compte des bords, puis se retournait autour d'un mauvais point) | haute | casse le décor, fait « bug » | **corrigé** |
| 2 | Les portes : un battant étroit (84 unités) collé contre le mur droit, une ouverture sombre derrière, un panneau minuscule ; l'animal ne passait pas « dedans », il disparaissait dans un fondu | haute | la maison ne paraît pas habitable | **corrigé** |
| 3 | La balançoire : touchable, elle oscillait seule, l'animal n'y montait pas ; une interaction vide | moyenne | promesse non tenue | retirée comme interaction (décor), puis **rendue utilisable** : l'animal monte sur le siège et se balance (§8) |
| 4 | L'horloge de la cuisine, posée sur le bord supérieur de l'image, coupée sur la plupart des écrans | basse | élément « collé » | **retirée** |
| 5 | L'interface entoure la pièce de trois couches de contrôles : barre du site, barre des cinq jauges chiffrées + plan, quatre gros boutons à droite (ou en bas sur téléphone, où ils occupent un tiers d'écran vide) | haute | effet tableau de bord, l'animal n'est pas au centre | **proposition A / B** |
| 6 | Quand l'animal dort, trois boutons sur quatre sont grisés, le quatrième devient « Réveiller », et un long bandeau « Réveil complet vers… » s'ajoute en haut de la pièce (coupé sur téléphone) | moyenne | beaucoup de surface pour une information | **proposition** (étiquette près du lit) |
| 7 | Nom, humeur, cœurs et nom de la pièce : quatre pastilles dans les coins de la pièce, en plus du plan de la maison qui dit déjà la pièce | moyenne | redondance | **proposition** |
| 8 | Sur téléphone, la pièce ne fait qu'un tiers de l'écran ; le reste est vide sous les boutons | haute | l'animal est petit | **proposition A** (pièce plein écran qu'on fait glisser) |
| 9 | Les jauges affichent des nombres (80, 100) : utile pour déboguer, pas pour un compagnon | moyenne | ton « tableur » | **proposition** (anneaux ou points, détail dans l'infobulle) |
| 10 | Le dock est la troisième façon de faire la même chose (dock, objets de la pièce, portes) ; « Nourrir » depuis la chambre emmène à la cuisine | moyenne | double chemin | **proposition** : un seul bouton de soins, les objets restent la voie principale |
| 11 | Cuisine : l'étal, la bouilloire, le placard, la planche décorative, la casserole et le four sont dessinés avec soin mais seuls le frigo, la planche, les croquettes et la gamelle servent | basse | normal pour un décor, à garder pour la future cuisine | conservé |
| 12 | Salle de jeux : le coffre violet et l'étagère ne font rien, mais ils sont lus comme du décor ; le cheval, le train et les lettres sont de vrais jouets (jeu = action « jouer » du serveur) | basse | correct | conservé |
| 13 | La chambre n'a pas de porte visible : on y revient par le plan ; l'animal arrive en marchant depuis le bord droit | basse | acceptable (la chambre est le « centre » de la maison) | conservé, à revoir avec la proposition choisie |
| 14 | Trop de styles empilés dans `app.css` (règles des phases F à L, `:has()` pour cacher les pastilles selon les panneaux) | moyenne (technique) | chaque nouvel élément demande des exceptions | à traiter **avec** la refonte, pas avant |

## 3. Corrections déjà faites (étape 2, ciblées)

### Étang et poisson
- L'étang est redessiné : bordure d'herbe, margelle de cailloux, eau plus grande, quenouilles, nénuphar, rides.
- L'eau est un **clip-path** : même un mouvement coupé à mi-course ne peut plus montrer le poisson sur l'herbe.
- Le poisson est piloté par `resources/js/room/pond.js` : il choisit un point **à l'intérieur d'un ovale plus petit que l'eau** (sa
  taille comprise), se retourne d'abord sur lui-même, nage en ralentissant, frétille de la queue, marque une pause, fait parfois une
  ride. Il ne nage que lorsque le jardin est affiché et l'onglet visible ; immobile au centre avec « réduire les animations ».
- Cause du défaut : l'ancienne animation CSS (`translateX` + `scaleX(-1)`) et une première version GSAP avec `svgOrigin` dérivaient
  à chaque retournement. Une seule transformation calculée (`translate rotate scale`) est désormais écrite à chaque image.
- Test : `tests/browser/rooms/pond.mjs` (32 s d'échantillons : le corps entier du poisson reste dans l'eau) à 1280x800, 390x844, 812x375, et
  immobile en « reduced motion ».

### Portes
- Une vraie ouverture : **porte double vitrée en arc**, encadrement mouluré, seuil, petit paillasson, panneau ovale de destination ;
  ouverture intérieure de 136 x 254 unités (avant : 84 x 264, étroite et plate).
- Derrière les battants : le couloir éclairé (mur du fond, lumière de la chambre, sol), plus un trou sombre.
- Les deux battants tournent chacun sur leurs gonds (`doors.js` gère désormais plusieurs battants par porte).
- **Passage** : l'animal va sur le paillasson, les battants s'ouvrent, il **entre dans l'encadrement en rapetissant avec la distance**
  (il tient dans l'ouverture), s'efface dans la lumière, puis la chambre apparaît. Dans l'autre sens, il **sort de l'encadrement** de la
  pièce (petit puis à taille normale) et les battants se referment derrière lui.
- Le mur du jardin est élargi (la petite fenêtre est remplacée par une applique), la table de la salle de jeux est déplacée pour ne plus
  toucher la porte.
- Tests : `doors.mjs` 37/37 ; `door-film.mjs` (l'animal plus étroit que l'ouverture au passage, retour dans la chambre, battants
  refermés) dans les quatre pièces, sur ordinateur, téléphone et téléphone couché. Film : `docs/conception/captures/audit/porte_film_jardin.png`.

### Objets
- **Balançoire** : retirée des objets touchables (elle reste dessinée et se balance doucement dans le vent). La rendre utile demande
  que l'animal s'y assoie (pose dédiée pour cinq morphologies) : à décider avec la direction générale, pas à improviser.
- **Horloge de la cuisine** : retirée (coupée par le bord de l'image).

## 4. Audit des objets

| Pièce | Objet | Décision | Pourquoi |
|---|---|---|---|
| Chambre | lit | **garder** (interaction) | dormir, réveiller |
| | gamelle | **garder** | mène à la cuisine (un seul chemin pour nourrir) |
| | balle | **garder** | jeu de la balle |
| | cubes, peluche | **garder** | réaction de l'animal, affection |
| | lampe, cadre, étagère, plante | décor | composition de la pièce |
| Cuisine | frigo, planche, croquettes, gamelle | **garder** | cœur de la cuisine, base de la future préparation |
| | casserole, four, bouilloire | décor **réservé** | deviendront les postes de cuisson du mini-jeu (voir §6) |
| | horloge | **retirée** | coupée par le bord |
| | corbeille de fruits | décor | à relier au cahier de recettes plus tard (ingrédients) |
| Salle de bain | baignoire, étagère, brosse, pharmacie | **garder** | toilette, soins |
| | miroir, lavabo, panier, tapis | décor | |
| Salle de jeux | table (jeu de mémoire) | **garder** | mini-jeu |
| | cheval, train, lettres | **garder** | vrais jouets (action « jouer ») |
| | coussin | **garder** | repos (visage serein) |
| | étagère, coffre, guirlande | décor | |
| Jardin | papillon | **garder** | poursuite (action « jouer ») |
| | fleurs, étang, arbre | **garder** | renifler, regarder les poissons, se reposer à l'ombre |
| | arrosoir | **simplifier** (à valider) | il arrose seul, l'animal regarde : agréable mais faible ; à relier aux fleurs (elles se redressent) ou à retirer |
| | champignons | **simplifier** (à valider) | un tassement sans conséquence : candidat au simple décor |
| | balançoire | **utilisable** (fait) | voir §3 et §8 |

## 5. Propositions d'interface (page d'aperçu, retirée depuis)

Première série : A « La maison vivante » et B « Le carnet ». Retour : **partir sur la maison vivante, sans boutons d'actions**, et
laisser les besoins mener à l'action. B est abandonné. Nouvelle série : trois variantes de la maison vivante, **sans aucun bouton de
soin**. Dans les trois :

- la pièce remplit l'écran ; sur téléphone elle garde sa largeur et l'écran glisse dessus, centré sur l'animal ;
- en haut : le **nom** (avec l'icône de l'humeur ; le toucher ouvre une carte avec les cœurs et les besoins en mots), les pièces d'or et
  un menu (boutique, sac, journal…) qui remplace la barre du site ;
- **un besoin mène à l'endroit qui y répond** : faim → la cuisine, le frigo s'éclaire ; énergie → le lit ; propreté → la baignoire ;
  bonheur → la table de la salle de jeux ; santé → la pharmacie. L'animal marche jusqu'à la pièce, l'objet luit, et dans le jeu cet
  objet s'ouvrirait comme aujourd'hui (le frigo, le bain…). On garde ainsi un seul chemin : besoin → pièce → objet ;
- endormi : une petite étiquette près du lit (« Dort · réveil 17:06 · Réveiller ») à la place du bandeau et des boutons grisés.

| Variante | Ce qu'on voit | Toucher un besoin | Pour | Contre |
|---|---|---|---|---|
| **A1 · Anneaux** | cinq anneaux discrets sur le côté (une ligne en haut sur téléphone) ; un besoin bas grossit et respire | toucher l'anneau | lisible d'un coup d'œil, proche de l'actuel | reste une rangée d'indicateurs |
| **A2 · Portes** | la maison en bas : chaque porte se remplit de la couleur de son besoin (cuisine = faim, chambre = énergie, salle de bain = propreté, salle de jeux = bonheur) ; la santé est une petite croix sur le nom quand elle baisse | toucher la porte : si son besoin est bas, l'animal va droit à l'objet | **navigation et besoins ne font qu'un**, le moins d'éléments à l'écran, très « maison » | il faut apprendre que la porte = le besoin ; le jardin n'a pas de besoin |
| **A3 · Discret** | presque rien : le nom, le menu, un bouton maison qui déplie les pièces ; un besoin apparaît **comme une petite image près de la tête** seulement quand il compte | toucher l'image (ou le besoin dans la carte du nom) | le plus immersif, l'animal « demande » lui-même | on ne voit pas l'état général sans ouvrir la carte |

**Retour : A1 plaît, A3 aussi (sa maison qui se replie, et la petite image près de la tête).** D'où une quatrième variante :

| **A4 · Anneaux + maison** | les anneaux de A1, la maison repliée dans un bouton (elle s'ouvre à côté de lui, dans la bande hors de la pièce) et l'image près de la tête quand un besoin compte | toucher l'anneau ou l'image | l'état d'un coup d'œil, presque rien d'autre à l'écran, l'animal « demande » | un geste de plus pour changer de pièce |

**Mise en page revue (toutes les variantes)** : la pièce prend le plus grand 4:3 qui tient *dans l'espace laissé par l'interface*
(anneaux à gauche, maison en dessous ou repliée à droite ; sur téléphone, bande du haut pour le nom et les anneaux, bande du bas pour la
maison ; téléphone couché : anneaux en colonne à gauche, maison en colonne à droite). Aucun bouton ne recouvre l'animal ni le sol de la
pièce, les portes restent dans leur cadre (plus de soulèvement ni de halo qui déborde), rien ne sort de l'écran : vérifié par
`tests/browser/preview.mjs` sur 7 tailles (1920x1080, 1280x800, 1024x768, 768x1024, 390x844, 360x740, 812x375), 85/85.
Recommandation actuelle : **A4**.

### 5b. Version retenue : « maison vivante » revue avec des principes UX/UI

Retour sur A4 : la mise en page « posée sur l'écran » ne tenait pas (pièce collée en haut, besoins pas centrés, menu et pièces sur la
zone de vie, maison repliée qui débordait). L'aperçu (`/apercu/interface`) ne garde donc qu'**une** proposition, reconstruite :

**Principes appliqués**
1. **Une seule grille construite autour de la pièce** (« board ») : chaque élément d'interface a sa case *à côté* de la pièce ; aucun
   ne recouvre l'animal ni le sol. La pièce prend le plus grand 4:3 qui tient, et la grille est **centrée** (marges égales).
2. **Hiérarchie** : l'animal d'abord ; puis les besoins (couleur ; seul celui qui compte appelle, en rouge et en pulsation) ; puis où
   je suis / pièces d'or / menu, discrets, en haut à droite.
3. **Proximité et alignement** : barre du haut exactement de la largeur de la pièce (qui je suis à gauche, où je suis à droite) ;
   besoins centrés sur la hauteur de la pièce (ordinateur) ou sur sa largeur (téléphone).
4. **Divulgation progressive** : les pièces sont **un seul bouton** « Chambre ⌄ » en haut à droite, qui ouvre une courte liste (la pièce
   qui répond au besoin urgent y est marquée) ; le nom ouvre une carte (humeur, affection, besoins en mots). Une seule à la fois,
   fermeture au toucher extérieur ou Échap. Les portes dessinées dans les pièces restent l'autre façon de se déplacer.
5. **Loi de Fitts / pouce** : cibles de 44 px ; sur téléphone les besoins sont en bas, dans la zone du pouce.
6. **Cohérence** : un rythme de 8 px, une famille d'arrondis, une surface crème, une ombre ; mêmes couleurs de besoins partout.
7. **Pas d'action en double** : aucun bouton de soin ; un besoin mène à l'objet qui y répond (faim → frigo, énergie → lit, propreté →
   baignoire, bonheur → salle de jeux, santé → pharmacie), comme la petite image près de la tête quand un besoin compte.
8. **Accessibilité** : rôles `menu` / `menuitemradio`, `aria-expanded`, focus visible, le premier élément reçoit le focus seulement à
   l'ouverture au clavier, « réduire les animations » coupe les pulsations.

**Disposition par écran** : ordinateur et tablette : [besoins | pièce | marge égale] sous [barre du haut] ; téléphone : [barre] [pièce
qu'on fait glisser, la vue suit l'animal] [besoins avec leur nom] ; téléphone couché : [nom + besoins | pièce | pièce actuelle, pièces
d'or, menu], la liste des pièces devient une colonne d'icônes à côté de son bouton.

**Vérifié** par `tests/browser/preview.mjs` (81/81) sur 10 tailles (1920x1080, 1366x768, 1280x800, 1024x768, 900x600, 768x1024,
600x800, 390x844, 360x740, 812x375) : aucun bouton sur la pièce ni sur l'animal, rien hors écran, pièce centrée, besoins centrés sur
la pièce, cibles d'au moins 40 px, liste des pièces dans l'écran avec tous ses éléments dedans, choix d'une pièce, faim → frigo.
Captures : `docs/conception/captures/audit/interface/`.

### 5c. Intégration dans le jeu

La version 5b est maintenant **l'écran de jeu** (`app/views/pages/game.blade.php`, CSS « Game screen: la maison vivante » d'`app.css`).
Ce que l'intégration a demandé en plus du prototype :
- les anneaux des besoins reprennent les accroches de l'ancien dock : toute la logique existante (disponibilité, raison dans l'infobulle,
  sommeil → « Réveiller ») continue de fonctionner ; la santé mène à la pharmacie ; les pastilles rouges qui comptaient les objets
  possédés ont été retirées à la demande (elles ressemblaient à des notifications) ;
- la barre du site est remplacée par le menu (Boutique, Sac, Journal, Historique, À propos, Déconnexion) ; les autres pages gardent leur barre ;
- la bulle d'envie (assiette, oreiller) se touche ; l'étiquette de sommeil près du lit remplace le bandeau ;
- téléphone : la pièce glisse et la vue suit l'animal **seulement quand il bouge** (jamais pendant qu'on touche la pièce, ni dans les 4 s
  après que le joueur a fait glisser la vue ; un suivi en cours s'arrête au toucher). Défauts trouvés en testant : la vue revenait sur
  l'animal pendant que le joueur regardait ailleurs, et un toucher pendant un suivi atterrissait à côté de l'objet ;
- téléphone : pendant une activité qui utilise toute la pièce (frigo → gamelle, bain, balle, jeu), la pièce s'affiche entière **avant**
  que l'activité ne mesure quoi que ce soit ; le brossage, lui, garde la pièce agrandie (la couche de brossage suit l'animal si la taille change) ;
- tablette debout : pièce sur toute la largeur, besoins dessous ; panneaux de soins : leurs objets rétrécissent avec le panneau.

## 6. Cuisine : préparer le futur système de recettes

Ce qui existe : `kitchen.js` gère déjà un **état** (`closed | fridge | prep`), un objet porté (`carry`), des zones de dépôt (gamelle,
planche, frigo) et **trois préparations** codées en dur (`PREP = { apple: 'cut', burger: 'stack', cake: 'decorate' }`), avec des gestes
(trois coupes, quatre touches, trois touches). Le serveur ne connaît qu'une action `feed` avec un objet de l'inventaire.

Direction proposée (sans rien construire maintenant) :
1. **Données** : sortir les recettes dans `app/data/recipes.php` (clé, ingrédients de l'inventaire, étapes nommées `cut | stir | bake |
   stack | decorate`, plat obtenu = un objet existant de `items.php`). Le cahier les lit ; rien ne change pour `feed`.
2. **Étapes réutilisables** : transformer les trois préparations actuelles en **étapes génériques** (une fonction par geste, qui reçoit
   la zone et l'image), enchaînées par la recette : la planche (couper), la casserole (remuer), le four (cuire), l'assiette (dresser).
   Les postes existent déjà dans le dessin (§4 : décor réservé).
3. **Cahier de recettes** : un objet de la cuisine (sur l'étagère), qui s'ouvre comme le frigo ; une recette découverte s'y ajoute
   (souvenir côté serveur, comme les souvenirs du journal : table `memories` existante, pas de migration).
4. **Serveur** : une seule nouvelle action `cook` le jour venu (consomme les ingrédients, ajoute le plat), validée comme `feed` ; aucune
   règle d'équilibrage changée sans décision.
Ce découpage évite de reconstruire la pièce : le frigo, le portage, les zones de dépôt et la gamelle restent tels quels.

## 7. Direction générale de cohérence visuelle

- **Une seule lumière** : toutes les pièces partagent déjà le même sol et la même vignette ; garder la même teinte d'ombre au sol
  (`#000` à 7-13 %), la même épaisseur de contour (3 unités pour le mobilier, 6 pour l'animal), la même palette (bois `#c89464`,
  crème `#fff6e8`, encre `#4a3426`).
- **Des ouvertures réelles** : chaque pièce a une porte en arc identique (fait) ; la chambre aurait la sienne si la proposition A est
  choisie (la maison se lit alors comme un tout).
- **Moins d'objets, mieux animés** : chaque objet touchable a une conséquence visible (§4) ; les autres sont du décor assumé, immobile
  ou animé par le vent seulement.
- **Profondeur** : trois plans par pièce (mur et fenêtre, meubles du fond, objets du premier plan devant l'animal) ; rien de collé au
  bord supérieur de l'image (l'horloge a été retirée pour cela).
- **Interface en retrait** : surfaces crème translucides, coins très arrondis, pas de chiffres dans le jeu, couleurs des pièces
  reprises dans leurs portes ; un seul style de bouton rond pour les soins.
- **Animations** : courtes, douces, porteuses de sens (voir le skill `tamalife-character-design`) ; pas d'effet sans raison.

## 8. Ce qui attend ta validation

1. ~~Le choix de l'interface~~ : **fait**, la « maison vivante » (5b) est l'écran de jeu (5c).
2. L'arrosoir et les champignons (simplifier ou retirer) : **en attente**.
3. ~~La balançoire~~ : **faite**, elle est utilisable (l'animal marche jusqu'à elle, monte sur le siège, se balance de plus en plus haut
   avec le visage de la joie, ralentit et redescend ; c'est un « jouer » validé par le serveur ; avec « réduire les animations » il ne
   monte pas dessus).
4. Le plan de la cuisine (§6), pour une phase dédiée : **en attente**.

Faits depuis, à la demande : la porte de la cuisine décalée vers la droite (elle touchait le four), les croisillons des vitres coupés
au bord du verre, un couloir sombre en perspective derrière les battants (au fond, la porte éclairée de la chambre) ; les anneaux et la
barre du haut plus grands sur grand écran ; le CSS de l'ancienne interface (barre des besoins, dock, pastilles dans la pièce), trois
composants inutilisés (`stat-bar`, `action-button`, `house-plan`) et la page d'aperçu retirés.
