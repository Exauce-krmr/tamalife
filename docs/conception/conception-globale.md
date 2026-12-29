# TamaLife — conception globale (diagnostic, direction, maquettes, plan)

Travail des quatre rôles (`docs/conception/methode-conception.md`) :
- direction produit ;
- design UX ;
- direction artistique ;
- audit d'expérience.

**Rien n'a été modifié dans le jeu.** Les maquettes (supprimées lors du nettoyage du 22 décembre) sont le **vrai jeu**, avec ses vrais dessins (les
compagnons, les pièces, les aliments du frigo, les jouets et les décorations de la boutique). L'interface proposée y est injectée
seulement dans un navigateur de test (script supprimé).

Les niveaux utilisés partout dans ce document :

| Niveau | Sens |
|---|---|
| implémenté | le code existe |
| utilisable | on y arrive sans aide |
| intuitif | on comprend sans réfléchir |
| agréable | on a envie de le refaire |
| fini | aucun défaut visible, sur aucun écran |

Aujourd'hui, la plupart des parcours sont *implémentés et utilisables à la souris*. Peu sont intuitifs avec tous les périphériques, et
aucun n'est fini.

---

## 1. Diagnostic honnête

### 1.1 Le problème de fond : quatre expériences construites séparément

| Périphérique | Comment il fonctionne aujourd'hui | Où |
|---|---|---|
| Souris | Zones invisibles posées sur le dessin, avec un **rectangle** au survol (sauf dans la chambre, où l'objet s'allume) ; le glisser se fait module par module | `room/zones.js`, `kitchen/`, `bathroom/`, `pet/behaviour/touch.js` |
| Tactile | Les mêmes zones et les mêmes gestes, plus la vue qui suit l'animal | idem et `game.js` |
| Clavier | Tabulation de formulaire, et une touche Entrée codée **dans chaque module** (frigo, étagère, préparation, animal, zones) | tous les modules |
| Manette | Une couche posée par-dessus, avec cinq mécanismes : sélection par sauts (`focus.js`), « main » avec Y (`hand.js`), patte de la chambre (`paw.js`), jeu de balle par flèches, et une table de contextes qui choisit entre eux | `resources/js/pad/` |

**Mon propre travail fait partie du problème.**
- La manette a été conçue pour **réutiliser le clavier** (A = Entrée, B = Échap). Techniquement, c'était économe. Mais cela a
  importé dans la maison une logique de **formulaire** : on parcourt une liste d'éléments au lieu de pointer le monde.
- La patte a ensuite été ajoutée comme **exception** pour la chambre. Résultat :
  - dès qu'on change de pièce, on retombe dans la sélection par sauts : la patte « disparaît » ;
  - deux systèmes coexistent selon la pièce ;
  - la table de contextes de `pad/index.js` grandit à chaque cas particulier.
- Ce n'est pas un défaut de réglage. **L'architecture est mauvaise** : elle empile des modes au lieu de définir une seule manière
  d'interagir.

### 1.2 Ce qui fait « formulaire » ou « site web »

- **Le focus** : le contour bleu du navigateur (`:focus-visible` global en bleu ciel) s'ajoute à l'anneau crème de la manette. On le
  voit en double autour du compagnon à l'adoption.
- **Les zones** : des boîtes rectangulaires autour d'objets ronds dans quatre pièces sur cinq, au survol et pendant la révélation.
- **Les listes** : liste des pièces, menu, carte du nom, choix du lit. Ce sont des listes de boutons avec un contour quand on les
  sélectionne.
- **Les pages** : la boutique, le sac, le journal, l'historique, À propos, la connexion et l'inscription utilisent une barre de
  navigation de site, des cartes, des icônes au trait, des formulaires. On sort du jeu à chaque clic.
- **Le texte** : il est impossible d'écrire son pseudo ou son mot de passe à la manette. Le prénom de l'adoption est proposé par un
  détournement (le bouton X).

### 1.3 Ce qui est solide, et qu'on garde

- Les **animaux** : dessins, visages, gestes d'espèce, sommeil, rêves (`tamalife-character-design`).
- Les **pièces** illustrées, la lumière du jour, les portes.
- Le **serveur** qui décide de tout ; l'économie douce.
- La **lecture des manettes** (`input.js`, `map.js`, `stick.js`), la **détection d'appareil** (`devices.js`), la **patte** comme dessin
  et comme mécanique de pointeur (`paw.js`, `hand.js`), et la **lueur** des objets (`zones.js`, option `lit`).
- Le **principe de la maison vivante** : les besoins mènent aux lieux, on agit sur les objets.

---

## 2. Les douze parcours

Pour chaque parcours : ce qui ne va pas (problèmes, incohérences, interactions artificielles, défauts visuels, manette), puis la
direction recommandée.

**1. Arriver sur le jeu.**
- Ce qui ne va pas :
  - un accueil de site (un « hero » et quatre cartes « Nourrir, Jouer… »), sans lien visuel avec la maison ;
  - à la manette, on parcourt des liens.
- Direction : l'accueil est **la maison, vue de l'entrée**. Un compagnon y vit, avec deux choix posés dans la scène : « Entrer »
  (connexion) et « Adopter » (inscription).

**2. Se connecter, créer un compte.**
- Ce qui ne va pas :
  - un formulaire web centré sur une page vide ;
  - **impossible à la manette** (aucune saisie) ;
  - la note « Manette prête » chevauche la barre du site.
- Direction : un **panneau posé sur la maison floutée** (« Bon retour ! »), avec deux champs et le **clavier virtuel** du jeu. Les
  erreurs s'affichent dans le panneau, en mots simples.

**3. Choisir un compagnon.**
- Ce qui ne va pas :
  - les cinq dessins sont beaux, mais la sélection est un **double rectangle** (contour bleu et anneau) ;
  - aucune information sur ce qui distingue les espèces (les descriptions existent dans `app/data/game.php` mais ne sont pas
    affichées) ;
  - le titre dit « Tamagotchi » (une marque) ;
  - sur téléphone, le titre chevauche la phrase d'accueil, avec des flèches et une rangée de vignettes.
- Direction : **une scène de casting**.
  - Le compagnon choisi s'avance, dans une lumière douce ; les autres reculent un peu et pâlissent.
  - Une **plaque** donne son nom (dans la couleur de l'espèce), sa description, sa place dans la rangée (cinq points) et une seule
    action.
  - Sur téléphone : le choisi en grand, ses voisins qui dépassent des bords, et on fait glisser.

**4. Créer son animal (le nommer).**
- Ce qui ne va pas :
  - un champ de formulaire ;
  - à la manette, le prénom est proposé par un bouton caché (X).
- Direction : le champ fait partie de la plaque, et le **clavier virtuel** s'ouvre à la manette. Un bouton « Au hasard » propose un
  prénom, pour tous les appareils, sans touche cachée.

**5. Explorer la maison.**
- Ce qui ne va pas :
  - la patte n'existe que dans la chambre ; ailleurs, la sélection saute d'objet en objet ;
  - les rectangles de survol dans quatre pièces ;
  - les bulles de première visite en texte.
- Direction : **la même maison partout**.
  - La patte et la lueur dans les cinq pièces.
  - La découverte passe par le monde (l'animal regarde l'objet, l'objet respire de sa lueur), le texte en dernier recours.

**6. Interagir avec l'animal.**
- Ce qui ne va pas :
  - la caresse est riche, mais rien ne la montre ;
  - au clavier, Entrée ne fait qu'un « toucher » ;
  - à la manette, il faut la patte (chambre seulement) ou la main (Y, ailleurs).
- Direction : partout, **maintenir sur l'animal et bouger = caresser**, avec la souris, le doigt, la patte, et le clavier (Espace
  maintenu avec les flèches). La première fois, l'animal tend la tête vers le pointeur.

**7. Utiliser les objets.**
- Ce qui ne va pas :
  - les objets et activités (frigo, préparation, étagère, bain, brossage, balle) ont chacun leur code d'entrée clavier et manette ;
  - la préparation est invisible au clavier.
- Direction : **un registre commun d'objets**, qui décrit chaque objet : sa nature, son verbe, sa réaction, ce qu'on peut y glisser.
  Tous les appareils passent par lui : survol = lueur et verbe, appui = action, maintien = geste.

**8. Naviguer entre les pièces.**
- Ce qui ne va pas :
  - la liste déroulante (« Chambre ⌄ »), des portes qui mènent toutes à la chambre, et LB / RB ;
  - la patte disparaît en changeant de pièce.
- Direction :
  - LB / RB, la liste et les portes restent les trois chemins, avec le même ordre ;
  - **la patte garde sa place relative** dans la pièce (elle était aux trois quarts à droite, elle y reste) ;
  - en passant par une porte, elle apparaît près de la porte d'arrivée ;
  - le plan de la maison (portes cohérentes) reste un chantier séparé (`audit-conception` §2.3).

**9. Boutique et inventaire.**
- Ce qui ne va pas :
  - des pages de site ;
  - les objets en icônes au trait ;
  - les effets en chiffres (« +10 Faim ») ;
  - l'aperçu du sac (corrigé en P0), avec des listes de boutons « Installer ».
- Direction : **des lieux du jeu ouverts en panneau** au-dessus de la maison, sans quitter la page.
  - L'échoppe, et le coffre de l'animal.
  - Les vrais dessins des objets ; les effets en points de besoin ; le détail à droite avec un grand dessin et une seule action.

**10. Journal, historique, À propos.**
- Ce qui ne va pas :
  - des pages de site ;
  - l'historique montre des **courbes de statistiques**, à l'opposé du « pas de chiffres ».
- Direction :
  - le journal devient un **album** (panneau aux pages tournées) ;
  - l'historique devient « sa semaine » dans l'album (des images de moments), ou disparaît ;
  - À propos va dans le menu, et les commandes de la manette y figurent.

**11. Changer de périphérique.**
- Aujourd'hui : c'est la partie la plus aboutie (un seul pointeur, jamais d'interruption).
- Ce qui ne va pas :
  - hors de la chambre, l'ancienne sélection revient ;
  - un anneau peut rester sur un objet après le retour à la souris.
- Direction : la même règle partout ; le sélecteur des panneaux disparaît dès que la souris pointe.

**12. Saisir du texte sans clavier.**
- Aujourd'hui : impossible.
- Direction : le **clavier virtuel du jeu** (§4.5).

---

## 3. Architecture proposée : une seule manière d'interagir

Ce n'est pas « un système par appareil ». C'est **deux situations** du jeu, que chaque appareil vit à sa manière naturelle.

### 3.1 La scène (les cinq pièces, les activités, la scène d'adoption)

On **pointe le monde**. Il y a un seul pointeur visible à la fois.

| Appareil | Le pointeur | Appuyer | Maintenir / glisser |
|---|---|---|---|
| Souris | le curseur du jeu | clic | bouton maintenu |
| Tactile | le doigt (rien à l'écran) | toucher | doigt posé |
| Manette | la **patte** | A | A maintenu |
| Clavier | la **patte** aussi, pilotée par les flèches (accélération douce) | Entrée ou Espace | Espace maintenu |

- **Un registre commun d'objets**, qui remplace les zones dispersées. Chaque objet déclare :
  - son dessin ;
  - sa **nature** (nourriture, jouet, meuble, soin, passage, animal) ;
  - son **verbe** (« Nourrir », « Jouer », « Coucher »…) ;
  - ce qu'on peut y déposer (la gamelle accepte un aliment, la planche un aliment à préparer) ;
  - sa réaction.

  Les zones invisibles restent seulement comme cibles de clic, calculées à partir de lui.
- **Un pointeur unique** (`hand.js` en est déjà la base). Il produit les mêmes événements pour la souris, la patte et le doigt. Le
  survol, l'appui, le maintien et le dépôt passent tous par le registre :
  - survol = la lueur de l'objet et son verbe près du pointeur, mais seulement pour la patte : la souris a déjà son curseur et son
    infobulle ;
  - appui = l'action ;
  - maintien = le geste.
- Les **activités** (frigo, préparation, bain, brossage, balle) sont des scènes : pas de mode « main » ni de touche Y. Le frigo est un
  meuble ouvert dans la scène, pas une liste de boutons : on y prend un aliment comme ailleurs.
- **Accessibilité** : la tabulation reste possible pour les lecteurs d'écran. Le focus d'un objet montre la **même lueur**, jamais un
  contour.

### 3.2 Le panneau (menus, cartes, choix, échoppe, coffre, album, connexion, clavier virtuel)

On **choisit dans une structure**.

| Appareil | Comment on choisit |
|---|---|
| Souris | Survol = le sélecteur suit la souris ; clic = valider |
| Tactile | Toucher = valider (pas de sélecteur) |
| Manette | Croix ou joystick = le sélecteur se déplace (en grille ou en liste, pas en « distance la plus proche » au hasard) ; A = valider ; B = fermer ; LB / RB = onglets |
| Clavier | Flèches = le sélecteur ; Entrée = valider ; Échap = fermer ; Tab reste possible |

- **Le sélecteur**, un seul style pour tout le jeu : l'élément choisi se soulève de 2 px, prend une teinte crème chaude
  (`#fff1d6`), et **une petite patte** apparaît à côté.
  - Jamais de contour.
  - Le `:focus-visible` du navigateur est remplacé par ce style partout.
- **La navigation suit la structure**. Un panneau déclare ses lignes, ses grilles et ses onglets, et les flèches s'y déplacent comme
  le joueur s'y attend. Cela remplace la navigation spatiale générique (`spatial.js`), qui reste un repli.
- **Les indications de touches** :
  - seulement **dans** le panneau, seulement pour une action particulière (par exemple B pour fermer, en bas) ;
  - sur une touche du clavier virtuel quand elle a un raccourci ;
  - **jamais en barre**, jamais répétées.

### 3.3 La présence

`devices.js` (déjà en place) reste la seule détection.
- **Dans une scène**, la présence affiche le pointeur de l'appareil qui pointe.
- **Dans un panneau**, elle affiche le sélecteur si la manette ou le clavier naviguent, et rien de plus si c'est la souris ou le
  doigt.
- **Les notifications** : une seule, « Manette prête ».

### 3.4 Ce qui disparaît ou change

| Aujourd'hui | Devient |
|---|---|
| Sélection par sauts dans les pièces (`focus.js` en scène) | Supprimée en scène ; gardée pour les panneaux, avec le nouveau style |
| La « main » et la touche Y (`hand.js` en mode manuel) | Remplacée par la patte partout (la mécanique de `hand.js` reste, sous la patte) |
| La table de contextes de `pad/index.js` | Deux situations, scène ou panneau, déclarées par l'interface elle-même |
| Les entrées clavier codées dans chaque module | Le registre d'objets et l'appui du pointeur ; les modules gardent leur logique de jeu |
| Les rectangles des zones | La lueur partout |
| La barre du site et les pages séparées | Des panneaux de lieux au-dessus de la maison ; la page « site » ne garde qu'un rôle technique (redirections) |
| Le bouton X qui propose un prénom | Un bouton « Au hasard » visible pour tous |

---

## 4. Direction artistique

### 4.1 Hiérarchie visuelle

1. **L'animal**, toujours le plus visible.
2. **Ce que le joueur pointe** : la lueur de l'objet, la patte.
3. **Ce qui appelle** : un seul besoin à la fois.
4. **L'interface calme** : la barre du haut, les besoins, en crème translucide.

Dans un panneau, la hiérarchie est la suivante : un titre (Fredoka), le contenu dessiné, puis **une** action principale en corail.
Il n'y a jamais deux boutons principaux.

### 4.2 Proportions

- La patte fait 5,7 % de la largeur de la scène (54 px en 1280) et pend sous son point.
- Les cibles mesurent au moins 44 px.
- Les panneaux couvrent au plus 85 % de la pièce : la maison reste visible autour.
- Les tuiles d'objets ont un dessin de 80 à 90 px, en grille de 3 ou 4 colonnes.
- Sur téléphone, les panneaux prennent toute la largeur, en bas (sous le pouce).
- L'échelle animal / mobilier reste à revoir (`audit-conception` §2.2) ; c'est un chantier séparé.

### 4.3 Formes des contrôles

| Contrôle | Forme |
|---|---|
| Bouton principal | Galet corail, bas plus foncé (relief de 3 px), texte Fredoka blanc, avec le symbole de la manette **sur le bouton** quand elle pointe |
| Bouton secondaire | Galet crème au relief beige |
| Onglets | Rubans arrondis en haut ; l'onglet actif est crème chaud et en relief |
| Tuiles | Coins de 20 px, fond sable clair ; quantité dans une petite pastille ; prix en pièce dessinée |
| Champs | Fonds sable arrondis, étiquette au-dessus ; le champ actif est crème chaud avec un halo crème. Aucun contour |
| Touches du clavier virtuel | Galets crème ; touches spéciales sable ; Valider en corail |

### 4.4 États

| État | Rendu |
|---|---|
| Repos | Plat |
| Survol / sélection | Soulevé de 2 px, teinte crème chaude, petite patte (panneau) ; lueur (scène) |
| Appui | Abaissé de 1 px, relief réduit |
| Désactivé | 50 % d'opacité, et la raison dite dans le panneau |
| Refus | Petite secousse et un mot ; jamais un silence |

### 4.5 Le clavier virtuel

- Une **disposition AZERTY**, car le jeu est en français. Trois plans :
  - minuscules ;
  - majuscules (⇧, ou LB) ;
  - chiffres et signes (123, ou RB) : chiffres et `_ - . @ ! ? #`.
- Les touches spéciales : ⌫ (aussi B), Espace, Valider (aussi Menu / Start).
- **Ouverture** : quand un champ est activé à la manette ou au clavier virtuel. Sur téléphone tactile, le clavier natif du système reste
  le premier choix, avec une petite touche pour ouvrir celui du jeu.
- **Fermeture** : Valider (passe au champ suivant, puis envoie), ou B / Échap (annule la saisie en cours).
- **Mot de passe** : masqué par défaut. Un œil dans le champ l'affiche, à la souris, au doigt, ou avec Y sur le champ.
- **Navigation** : en grille, avec boucle sur les bords de ligne et mémoire de la colonne en changeant de ligne. La souris et le
  doigt tapent directement.
- **Aucune ligne d'aide** : les raccourcis sont de petites pastilles **sur les touches** concernées.

### 4.6 Animations et transitions

| Mouvement | Durée et effet |
|---|---|
| Le sélecteur glisse d'un élément à l'autre | 120 ms, `power2.out` |
| Un panneau s'ouvre | 220 ms (s'élève et apparaît), la maison se floute derrière |
| Un panneau se ferme | 160 ms |
| Changement de pièce | le fondu actuel (≤ 600 ms), la patte reste à sa place relative |
| La patte apparaît | petit saut de 0,3 s |
| La patte s'efface | 0,18 s |
| Adoption | le choisi s'avance en 300 ms, les autres reculent ; la plaque change de nom en fondu croisé |
| Réduction des animations | changements d'état instantanés, aucune information perdue |

### 4.7 Règles d'affichage selon le périphérique

| | Souris | Tactile | Clavier | Manette |
|---|---|---|---|---|
| Pointeur en scène | curseur du jeu | aucun | patte | patte |
| Verbe près du pointeur | non (infobulle au survol) | non (appui long) | oui | oui |
| Sélecteur en panneau | suit le survol | non | oui | oui |
| Symboles de touches | non | non | touches du clavier, si utile | ceux de la manette branchée |
| Clavier virtuel | sur demande | natif d'abord | non | oui, à l'activation d'un champ |

---

## 5. Maquettes (images supprimées le 22 décembre)

| Maquette | Fichier | Ce qu'elle montre |
|---|---|---|
| Sélection du compagnon | `1_selection_1280.png`, `1_selection_390.png` | La vraie scène d'adoption : la pousse s'avance dans une lumière douce, les autres reculent, plaque avec nom, description, place et une action. Sur téléphone : la pousse en grand, la flamme et le chat qui dépassent |
| Connexion avec clavier virtuel | `2_connexion_clavier_1280.png`, `2_connexion_clavier_390.png` | Panneau « Bon retour ! » sur la maison floutée, mot de passe masqué avec son œil, clavier AZERTY du jeu, touche choisie (h) soulevée avec la patte, raccourcis en pastilles sur ⇧, 123 et ⌫ |
| La chambre avec patte | `3_chambre_patte_1280.png` | Le rendu **réel actuel** : la gamelle s'allume, le mot « Nourrir », pas de barre |
| Les cinq pièces | `4_piece_kitchen/bathroom/playroom/garden_1280.png` | La patte présente partout. En cuisine, elle est à la même place relative que dans la chambre ; ailleurs, sur un objet de la pièce. Lueur sur l'objet, plus aucun rectangle |
| Fenêtre à la manette | `5_fenetre_pieces_1280.png` | La liste des pièces : la ligne choisie se soulève, teinte crème, petite patte à gauche, sans contour ; une seule indication (B fermer) dans la fenêtre |
| Échoppe et coffre | `6_boutique_1280.png`, `7_sac_1280.png` | Des panneaux sur la maison, avec les **vrais dessins** (aliments du frigo, balle, toupie, tapis, pouf, caisse), des onglets en rubans, le détail à droite avec un grand dessin et une seule action. La patte de la maison attend : un panneau se navigue au sélecteur. *Les jouets sont montrés dans l'onglet « À manger » pour l'exemple : dans le vrai panneau, ils seraient dans « Jouets ».* |

**Comment chaque maquette se vit avec chaque appareil**

- **Sélection**
  - Souris : survol = le compagnon s'avance ; clic = choisir.
  - Tactile : glisser pour changer, toucher le grand pour choisir.
  - Clavier et manette : gauche / droite = changer, A ou Entrée = choisir.
- **Connexion**
  - Souris et clavier physique : on tape directement, le clavier du jeu se garde en réserve (petite touche).
  - Tactile : le clavier natif s'ouvre (il est meilleur), avec une petite touche pour celui du jeu.
  - Manette : le clavier du jeu s'ouvre sur le premier champ.
- **Maison**
  - Souris : le curseur et la même lueur.
  - Tactile : on touche directement.
  - Clavier et manette : la patte.
- **Fenêtres, échoppe, coffre**
  - Souris : survol et clic.
  - Tactile : toucher.
  - Clavier et manette : le sélecteur ; LB / RB pour les onglets.

---

## 6. Plan d'implémentation (chaque étape donne une expérience complète, sans deux systèmes en parallèle)

**Étape 1 — Le socle commun et la maison entière.**
- Ce qui est fait :
  - le registre d'objets pour les cinq pièces et les activités ;
  - le pointeur unique (souris, doigt, patte, et la patte au clavier) ;
  - la patte et la lueur partout, avec position conservée entre les pièces ;
  - la suppression de la sélection par sauts et de la touche Y en scène ;
  - les activités (frigo, préparation, étagère, pharmacie, bain, brossage, balle) jouées au pointeur.
- Résultat : la maison est **la même** avec les quatre appareils.
- Vérification : parcours 5, 6, 7, 8 et 11 sur cinq tailles et cinq espèces, films du relais entre appareils, régression complète.

**Étape 2 — Les panneaux.**
- Ce qui est fait :
  - le style unique du sélecteur ;
  - la navigation déclarée (lignes, grilles, onglets) pour la liste des pièces, le menu, la carte du nom, les choix (lit, objets), le
    mémoire et la fenêtre des commandes refaite ;
  - le `:focus-visible` du navigateur remplacé partout.
- Résultat : plus aucun contour ni rectangle dans le jeu.

**Étape 3 — L'entrée : accueil, connexion, inscription, clavier virtuel.**
- Ce qui est fait :
  - l'accueil en scène ;
  - la connexion et l'inscription en panneaux sur la maison ;
  - le clavier virtuel (trois plans, mot de passe, validation, erreurs dans le panneau).
- Résultat : on peut **entrer dans le jeu à la manette**.
- Vérification : parcours 1, 2 et 12, y compris les erreurs (mauvais mot de passe, pseudo pris).

**Étape 4 — L'adoption.**
- Ce qui est fait :
  - la scène de casting (ordinateur et téléphone) ;
  - le nom avec le clavier virtuel et « Au hasard » ;
  - le vocabulaire « compagnon ».
- Vérification : parcours 3 et 4.

**Étape 5 — L'échoppe, le coffre, l'album.**
- Ce qui est fait :
  - la boutique, le sac et le journal deviennent des panneaux de lieux ;
  - l'historique est intégré à l'album ou retiré (**à décider**) ;
  - À propos va dans le menu ;
  - les anciennes pages restent des redirections le temps de la transition.
- Vérification : parcours 9 et 10 ; aucun changement de prix ni d'économie.

**Étape 6 — Audit d'expérience complet et essai physique.**
- Ce qui est fait : les douze parcours, avec films, par l'auditeur, puis un essai sur canapé avec une vraie manette Xbox et une
  PlayStation, et sur un vrai téléphone.
- Résultat : c'est seulement ici qu'on peut parler d'« agréable ».

Chaque étape :
- commence par une maquette validée quand l'écran change ;
- ne touche ni aux règles ni à l'économie, et ne fait aucune migration ;
- garde la sauvegarde SQL et ne lance jamais `down -v` ;
- se termine par la régression complète et une revue des captures à cinq tailles.

---

## 7. Décisions de l'utilisateur (validées)

La direction générale et le principe des deux situations (la scène, le panneau) sont validés.

1. **Clavier et patte** : oui. Dans les pièces, les flèches déplacent la patte librement ; la touche d'interaction clique, prend,
   maintient ou interagit selon le contexte ; Échap annule ou revient en arrière. Les panneaux gardent une navigation adaptée à leur
   structure. Une logique commune, pas quatre systèmes.
2. **Clavier virtuel sur téléphone** : le clavier natif reste le comportement par défaut. Le clavier TamaLife sert à la manette, et
   éventuellement d'alternative sur téléphone. Jamais deux claviers à l'écran en même temps.
3. **Historique** : il est gardé, mais devient un **album vivant** : souvenirs importants, premières fois, habitudes découvertes,
   événements marquants, évolution de la relation. Plus de courbes ni de tableau de bord.
4. **Ordre** : maison entière → panneaux → connexion et clavier virtuel → adoption → échoppe, coffre et album → audit et vraie
   manette.

Conditions : chaque étape est terminée et cohérente avant la suivante ; jamais deux systèmes d'interaction concurrents, même
temporairement ; rien n'est généralisé sans être vérifié dans les cinq pièces et à plusieurs tailles ; les quatre rôles
interviennent avant et après chaque réalisation ; captures réelles avant / après, tests fonctionnels et revue visuelle honnête à
chaque étape ; arrêt à la fin de chaque étape pour essai par l'utilisateur.
