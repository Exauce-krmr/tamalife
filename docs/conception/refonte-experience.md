# Refonte de l'expérience : périphériques, sélection, retour, saisie

Demande du 16 décembre : le bloc E est en pause. Avant toute nouvelle fonctionnalité, rendre agréable ce qui existe. Ce document est
l'**audit** et la **proposition**. Aucun code du jeu n'a été modifié pour l'écrire. Les maquettes sont dessinées dans les vraies pages
avec du style injecté (`tests/browser/audit/mockups-experience.mjs`). Les constats sont rejouables avec
`tests/browser/audit/repro-experience.mjs`. Captures : `docs/conception/captures/refonte-experience/`.

## 0. Fiche produit (direction produit)

```
Besoin réel       : le joueur veut faire ce qu'il est venu faire (entrer, adopter, s'occuper de son compagnon) sans jamais penser à
                    l'outil qu'il tient. Aujourd'hui, l'outil se rappelle à lui : ce qui est choisi n'est pas clair, deux choses
                    semblent choisies, la page saute, un retour ferme deux choses, un frémissement de souris lui vole la manette.
Moment de jeu     : 2 à 15 minutes ; à la souris sur un bureau, au doigt sur un téléphone, à la manette sur un canapé ; on passe
                    parfois de l'un à l'autre au milieu d'une action.
Valeur            : confort, confiance, calme. Classe : INDISPENSABLE (sans cela, chaque fonctionnalité paraît « bricolée »).
Existant concerné : resources/js/pad/ (devices, focus, keys, paw, hand, index), ui/vkeyboard.js, ui/tips.js, room/zones.js,
                    les 13 gestionnaires d'Échap, la section « Le sélecteur » d'app.css, les vues de l'entrée et de l'adoption.
Proposition       : un SOCLE D'INTERACTION unique (quatre pièces, §3) et un seul langage visuel de sélection, puis la reprise des
                    écrans existants dessus. Aucune nouvelle fonctionnalité.
Hors périmètre    : bloc E (maison, cuisine…), refonte des pages du site (boutique, sac, journal : bloc F), profondeur des pièces.
Risques           : le socle touche tout ce que le joueur fait ; régressions possibles sur la manette, le toucher et les activités.
                    D'où des étapes courtes, chacune testée avec les quatre appareils avant la suivante.
Questions ouvertes: §7.
```

## 1. Ce que j'ai fait pour auditer

1. Relu les quatre compétences et `docs/conception/methode-conception.md`.
2. Relu le code qui décide « qui a la main » et « ce qui est choisi » : `pad/devices.js`, `pad/index.js`, `pad/focus.js`, `pad/keys.js`,
   `pad/paw.js`, `ui/vkeyboard.js`, `ui/tips.js`, `room/zones.js`, la section « Le sélecteur » d'`app.css`.
3. Rejoué les parcours dans Chromium avec la souris, le clavier, le toucher et une manette simulée, y compris des enchaînements
   rapides et des changements d'appareil (`repro-experience.mjs`, résultats ci-dessous, mesurés le 16 décembre).

Ce qui reste invérifiable ici : une vraie manette dans la main (le rythme, la sensation), un vrai téléphone (iOS surtout).

## 2. Constats (audit d'expérience)

Format de la compétence d'audit. Les niveaux : 1 fonctionne, 2 utilisable, 3 agréable, 4 fini.

### Saisie de texte

**R1 — À la manette, le clavier ne vient pas tout seul, fait sauter la page et enferme le joueur.**
Mesures :
- choisir le champ Pseudo n'ouvre rien : il faut appuyer sur A ;
- à l'ouverture, le panneau saute de **208 px** vers le haut (de y 220 à y 12) ;
- clavier ouvert, haut et bas restent dans les touches : impossible d'aller au champ Mot de passe ou au bouton Entrer autrement que
  par « Valider » ;
- B efface une lettre, mais ferme le clavier sur un champ vide : un bouton, deux sens.

Capture : `constat-R1-clavier-manette-1280.png`.
- Pourquoi : le joueur ne sait pas où il est, la page bouge sous ses yeux, il se sent coincé.
- Niveau : 1.
- Gravité : **bloquant** (c'est le seul moyen d'écrire à la manette).
- Cause : le clavier est un objet à part qui capte toutes les directions. Il se positionne en poussant la page au lieu de faire partie
  de la composition du formulaire. Son ouverture dépend d'un appui, pas du contexte « un champ est choisi à la manette ». À chaque
  touche, il est **reconstruit entièrement** (`innerHTML`), ce qui peut faire clignoter les touches et perdre leur état.

**R2 — À la souris, au clavier et au doigt, chaque champ porte une icône de clavier.**
Capture : `constat-R2-icones-souris-1280.png`.
- Pourquoi : une aide conçue pour la manette s'affiche chez tout le monde, et un contrôle inutile s'ajoute dans chaque champ.
- Niveau : 2.
- Gravité : important.
- Cause : l'option du clavier du jeu a été posée sur chaque champ au lieu d'être un choix volontaire, unique et propre au toucher.

### Changement d'appareil

**R3 — Une souris effleurée vole la main à la manette.**
Mesure : avec la manette en main, la souris bougée d'**1 px toutes les 150 ms** reprend le contrôle au **13ᵉ** mouvement, en 2 s.
- Pourquoi : sur un bureau, une table qui vibre ou un bras qui frôle la souris fait disparaître la patte.
- Niveau : 2.
- Gravité : important.
- Cause : le « budget de tremblement » de `devices.js` s'additionne **sans jamais redescendre**. Il n'y a pas de notion de
  mouvement volontaire, c'est-à-dire d'une distance parcourue en peu de temps.

**R4 — Deux éléments paraissent choisis en même temps.**
Mesure : dans la liste des pièces, la manette choisit « Salle de jeux », puis la souris passe sur « Jardin » : les deux ont la patte et
la teinte.
Capture : `constat-R4-deux-selections-1280.png`.
- Pourquoi : le joueur ne sait plus ce que A ou Entrée va faire.
- Niveau : 2.
- Gravité : important.
- Cause : la sélection a **trois sources** indépendantes : le focus réel du navigateur (`:focus-visible`), la marque de la manette
  (`data-pad-focus`) et le survol (`:hover`). Chacune est stylée par une règle CSS différente. Rien ne garantit qu'il n'y en a qu'une.

**R8 — Les indicateurs apparaissent et disparaissent d'un coup.**
- Dans la scène, la patte s'efface en 300 ms. Mais elle disparaît instantanément quand un panneau s'ouvre, et la sélection apparaît
  sans transition.
- Le curseur système revient d'un coup.
- Niveau : 2.
- Gravité : gênant.
- Cause : chaque consommateur (patte, curseur, sélection, lueur, infobulle) réagit à sa manière, dans son fichier, au changement
  d'appareil.

### Sélection

**R9 — Le premier appui de la manette ne fait rien.**
Mesure : à l'adoption, le premier « droite » ne choisit rien et ne fait avancer aucun compagnon. Il faut un deuxième appui.
- Pourquoi : on croit que la manette ne marche pas.
- Niveau : 2.
- Gravité : gênant.
- Cause : le premier appui sert à « réveiller » la manette (devenir l'appareil actif) et il est perdu.

**S1 — La sélection se voit mal.**
La teinte crème `#fff1d6`, posée sur un panneau crème `#fffaf1`, a un contraste presque nul. Seule une patte de 24 px la distingue.
Capture : `constat-R4-deux-selections-1280.png`.
- Niveau : 2.
- Gravité : important.
- Cause : le style du bloc C repeint le fond de l'élément au lieu de poser un **signe** propre à la sélection.

**S2 — La sélection repeint les boutons (défaut que j'ai introduit au bloc C).**
Le bouton foncé « Retour » du mémoire devient crème avec un texte blanc : il est illisible. Il apparaît en plus comme choisi en même
temps qu'une carte. Capture : `maquette-M3-memoire-1280.png`, en haut à gauche.
- Niveau : 1.
- Gravité : important.
- Cause : la même que S1.

**S3 — Les déplacements sautent parfois.**
Hors de la grille du mémoire, le choix suivant est le plus proche dans la direction donnée, sans règle d'alignement. Sur des éléments
de tailles différentes, « bas » peut aller en diagonale.
- Niveau : 2.
- Gravité : gênant.

### Retour en arrière

**R5 — Un seul Échap ferme deux choses.**
Mesure : avec le frigo ouvert et la liste des pièces ouverte, **un** Échap ferme les **deux**.
- Pourquoi : le joueur perd ce qu'il faisait sans l'avoir demandé.
- Niveau : 2.
- Gravité : important.
- Cause : **13 fichiers** écoutent Échap chacun de leur côté, et le B de la manette envoie un faux Échap à l'élément qui a le focus.
  Il n'existe aucune hiérarchie, donc chaque gestionnaire qui reçoit la touche ferme ce qu'il possède.

**R6 — B, dans une pièce sans rien d'ouvert, ne fait rien.**
Le joueur attend qu'il le ramène à la pièce d'où il vient.
- Niveau : 2.
- Gravité : gênant.

### Calme et finition (direction artistique)

**C1 — Les bulles d'aide se posent sur ce qui est ouvert.**
Elles s'affichent sur la liste des pièces (« Les pièces de la maison sont ici. » couvre « Chambre ») et sur le mémoire (« Touche un
besoin… »). Captures `maquette-M2` et `maquette-M3`.
- Gravité : gênant.

**C2 — « Manette prête » se pose sur le logo de l'accueil** (`maquette-M1`).
- Gravité : finition.

**C3 — Le joueur garde un pied dans une application web.**
Les pages Boutique, Sac, Journal et Historique gardent la barre de navigation d'un site. C'est le bloc F : je le note sans le
traiter ici.

### Résumé honnête

| Domaine | Niveau atteint aujourd'hui | Pourquoi pas plus |
|---|---|---|
| Souris seule | 3 dans la maison, 2 dans l'entrée (icônes) | R2 |
| Toucher seul | 2 à 3 | R2 ; option du clavier du jeu mal placée |
| Clavier seul | 2 | R4, R5, S1 |
| Manette seule | 1 à 2 | R1, R9, S1, S2, R5 |
| Passer de l'un à l'autre | 1 à 2 | R3, R4, R8 |

C'est ce que j'ai livré aux blocs C et D. Les tests passaient, et l'expérience n'est pas agréable. La cause n'est pas un détail : chaque
fonctionnalité a ajouté sa propre façon de gérer l'appareil, la sélection et le retour.

## 3. Les causes, et l'architecture proposée (UX et technique)

Les symptômes viennent de quatre manques. Il manque à chaque fois **un état unique**, que tout ce qui se voit lit, au lieu
d'événements traités dans chaque fichier.

| Manque | Aujourd'hui | Proposition |
|---|---|---|
| **Qui a la main** | détection dans `devices.js`, effets répartis dans 6 fichiers et dans des règles CSS ; contexte recalculé toutes les 120 ms par sondage | `input/mode.js` : **un état** `souris / toucher / clavier / manette`, publié sur `<html data-input="…">`. La patte, le curseur, la sélection, la lueur, les infobulles et le clavier du jeu **dérivent** de cet état |
| **Ce qui est choisi** | focus réel + marque manette + survol, trois styles | `ui/selection.js` : **une seule pastille** de sélection, un élément unique qui glisse d'une cible à l'autre. Le survol de la souris et la sélection du clavier ou de la manette déplacent **la même** pastille. Le focus réel suit pour les lecteurs d'écran, mais n'a plus de style |
| **Où l'on revient** | 13 gestionnaires d'Échap + faux Échap de la manette | `ui/back.js` : **une pile de couches**. Ce qui s'ouvre s'y inscrit, avec sa façon de se fermer. Échap et B ferment **la couche du dessus, et elle seule** |
| **Où l'on écrit** | le clavier du jeu suit chaque `focus` / `blur` | `ui/text-entry.js` : un **contexte de saisie**, ouvert tant qu'un formulaire est la couche active et que la manette a la main. Le clavier est monté une fois et change de champ sans se reconstruire |

### 3.1 Qui a la main (`input/mode.js`)

| Passer à | Ce qui déclenche | Ce qui ne déclenche PAS |
|---|---|---|
| manette | un bouton, la croix, un joystick au-delà de sa zone morte | — |
| souris | un clic, ou un **mouvement volontaire** : au moins 24 px parcourus en **moins de 250 ms** (le compteur se vide avec le temps) | un frémissement, une souris posée sur une table qui vibre |
| clavier | une touche de navigation (flèches, Tab, Entrée hors champ) | une lettre tapée dans un champ (on reste à la souris : pas de clavier du jeu, pas de sélection affichée) |
| toucher | un doigt posé | — |

- **Un changement ne coupe jamais un geste en cours** (règle déjà en place, gardée) : le nouvel appareil prend la main au relâchement.
- **Le premier appui compte** : quand la manette reprend la main, son premier appui choisit déjà l'élément par défaut de l'écran
  (corrige R9).
- **Les apparitions sont des fondus** de 150 ms, décidés par l'état et jamais par un délai :
  - la patte et le curseur se croisent ;
  - la pastille de sélection s'efface quand la souris reprend la main dans une scène, et devient le survol dans un panneau.

### 3.2 Ce qui est choisi (`ui/selection.js`)

- **Une pastille**, et une seule, existe dans la page.
  - Elle se place sous la cible, avec la forme de la cible : galet pour un bouton, carte arrondie pour une tuile, touche pour le
    clavier.
  - Elle **glisse** d'une cible à la suivante en 160 ms (`power2.out`).
  - Elle ne repeint jamais la cible (corrige S1 et S2).
- **Dans un panneau**, la souris déplace la pastille au survol, et le clavier et la manette la déplacent par les directions. Il n'y en
  a jamais deux (corrige R4). Le toucher n'en montre pas.
- **Dans la scène** (les pièces et leurs activités), rien ne change : la patte pointe et l'objet s'allume.
- **Déplacements prévisibles** : un panneau déclare sa structure (`data-nav="liste | rangée | grille"`).
  - Liste : haut et bas.
  - Rangée : gauche et droite.
  - Grille : la colonne est gardée.
  - La recherche par direction ne sert plus qu'en dernier recours, et elle préfère les éléments alignés (corrige S3).
- **Toujours un choix visible** quand le clavier ou la manette ont la main dans un panneau : jamais de « rien n'est choisi ».

### 3.3 Où l'on revient (`ui/back.js`)

La pile, du dessus vers le dessous. Échap ou B ferme la couche du dessus :

| Couche | Ce que fait Échap / B |
|---|---|
| 1. un geste tenu (caresse, aliment porté, brosse) | le lâche, sans effet |
| 2. le clavier du jeu | le ferme ; le champ garde son texte (B n'efface plus : l'effacement est ⌫ ou X) |
| 3. une bulle, une liste (pièces, menu, carte du nom, choix du lit) | la ferme |
| 4. un panneau de la scène (frigo, étagère, pharmacie, mémoire avant la partie) | le ferme, rien n'est utilisé |
| 5. une activité engagée (bain, brossage, balle, partie de mémoire) | l'arrête proprement, comme « Arrêter » |
| 6. une pièce autre que la chambre | ramène à la pièce d'où l'on vient |
| 7. un écran (connexion, inscription, adoption au prénom) | revient à l'écran précédent (le prénom revient au choix du compagnon) |

**Une touche, une couche** (corrige R5 et R6). Les autres touches, pour qu'elles gardent le même sens partout :

| Touche | Sens |
|---|---|
| A / Entrée | valider ce qui est choisi |
| B / Échap | retour (la pile) |
| X | effacer (clavier du jeu), sans autre usage ailleurs |
| Y | montrer ou cacher le mot de passe, sur son champ |
| LB / RB | pièce précédente ou suivante (maison) ; majuscules, ou chiffres et signes (clavier du jeu) |
| Menu | le menu du jeu ; « Valider » quand le clavier du jeu est ouvert |
| Vue | la fenêtre des commandes |

Une touche maintenue ne répète jamais une validation : seules les directions se répètent.

### 3.4 Où l'on écrit (`ui/text-entry.js`)

| Appareil | Comportement |
|---|---|
| Manette | choisir un champ **ouvre** le clavier du jeu. Il reste ouvert en passant d'un champ à l'autre. Haut, depuis la première rangée de touches, remonte aux champs ; bas, depuis un champ, redescend au clavier. B le ferme ; quitter le formulaire le ferme |
| Clavier physique | on tape. Aucun clavier du jeu, aucune icône |
| Souris | on tape au clavier physique. Aucun clavier du jeu, aucune icône |
| Téléphone | le clavier du système. **Une seule** proposition volontaire sous le formulaire, « Écrire avec le clavier de TamaLife », visible seulement au toucher. Le choix est gardé pour la visite |

**Composition** (maquette M1) : quand le clavier est ouvert, le formulaire et le clavier forment **un seul bloc centré**. Le formulaire
se resserre (le titre se réduit, le lien du bas se cache) et le clavier se colle dessous. Le bloc entier se recentre en glissant, et
rien ne saute en haut de l'écran. Sur un petit écran, le formulaire reste au-dessus du clavier, à sa hauteur exacte.

**Sans clignotement** : le clavier est monté une fois. Changer de champ ne le referme pas. Une frappe ne reconstruit que l'état des
touches (majuscules, plan), jamais toute la grille. Les appuis gardent le focus dans le champ.

### 3.5 Transitions = états

- Les quatre états (mode, sélection, pile de retour, saisie) sont les seules sources de vérité. Ce qui se voit les **lit** ; aucun
  fichier ne décide seul de cacher la patte ou de fermer un panneau.
- Un changement d'état annule proprement l'animation en cours : GSAP `overwrite`, et l'animation vérifie l'état à la fin, sans
  `setTimeout`.
- Les 42 `setTimeout` du jeu seront relus. Ceux qui masquent un ordre d'événements (par exemple la fin d'un glissement, le passage de
  la souris à la manette) seront remplacés par l'état. Ceux qui ne servent qu'au rythme (une bulle qui reste 4 s) restent.

## 4. Direction artistique

**La pastille** (maquettes M1, M2, M3) :
- Teinte soleil adoucie `#ffe7b3` sous la cible, un liseré de lumière intérieur `#fff6df` et une ombre chaude
  `0 10px 18px -10px rgb(168 96 26 / .75)`.
- La cible se soulève de 2 px.
- La patte du jeu, **30 px**, dessinée comme la patte de la manette, est posée à gauche. Sur une touche du clavier, elle est en bas à
  droite.
- Elle a la forme de la cible : galet, carte (rayon 22 px) ou touche.
- Elle n'a jamais de contour et ne repeint jamais la cible.
- Elle reste lisible sur un panneau crème (contraste net avec `#fffaf1`) comme sur un fond foncé.

**Les champs** :
- Galet sable, étiquette au-dessus, aucune icône (sauf l'œil du mot de passe).
- Le champ où l'on écrit prend la teinte de la pastille et son liseré.

**Le mouvement** :
- La pastille glisse en 160 ms.
- La patte et le curseur se croisent en fondu de 150 ms.
- Le bloc formulaire et clavier glisse en 250 ms.
- Avec « réduire les animations », tout est immédiat et rien ne disparaît sans état.

**Le calme** :
- Une bulle d'aide ne s'affiche jamais quand une liste, un panneau ou une activité est ouvert.
- Il n'y en a jamais plus d'une à la fois.
- « Manette prête » se place au-dessus de tout ce qui a un titre.

## 5. Ce qu'il manque aux compétences (et ce que je propose d'y ajouter)

Les quatre compétences disent **quoi** viser, mais rien sur **ce qui a causé** les problèmes ci-dessus. Propositions ciblées, à
écrire après ta validation :

| Compétence | Ce qui manque | Ajout proposé |
|---|---|---|
| UX designer | aucune règle sur **qui a la main**, sur la **hiérarchie du retour**, sur la **saisie de texte** par appareil | une section « Modalité, retour, saisie » : les tableaux 3.1, 3.3 et 3.4, et la règle « une aide propre à un appareil n'apparaît jamais pour un autre » |
| Directeur artistique | la règle de sélection (« anneau crème et halo brun ») est périmée et contredit le bloc C ; rien sur le contraste d'une sélection posée sur un fond crème | la spécification de la pastille (§4), avec la règle « une sélection ne repeint jamais sa cible » et « une seule sélection visible » |
| Auditeur | il teste des parcours, pas des **enchaînements** (changer d'appareil pendant une animation, appuis maintenus, double validation, focus et blur dans le désordre) | une matrice d'enchaînements obligatoire (§6) et la règle « un `setTimeout` qui masque un ordre d'événements est un défaut » |
| Directeur produit | rien ne dit qu'une fonction d'appareil peut gêner les autres (l'icône de clavier partout) | une question de plus : « qui voit cette fonction, et qui n'aurait jamais dû la voir ? » |
| `methode-conception.md` | aucune étape « architecture d'interaction » | une étape : avant d'ajouter une interaction, dire quel état unique elle lit (mode, sélection, pile, saisie) |

## 6. Plan par étapes, risques et critères de validation

Chaque étape :
- passe par les quatre rôles ;
- a ses captures avant et après ;
- est vérifiée avec les quatre appareils, en 390, 812x375, 1024, 1280 et 1920 ;
- rejoue la régression ;
- a ses défauts visuels corrigés avant d'être déclarée finie.

| Étape | Contenu | Critères mesurables (tests ajoutés) |
|---|---|---|
| **1. Socle** | `input/mode.js`, `ui/back.js` ; les 13 Échap deviennent des couches ; B suit la pile ; retrait d'À propos de la navigation | R3 : 40 frémissements d'1 px ne prennent pas la main ; R5 : un Échap ferme une seule couche, dans l'ordre du tableau ; R6 : B ramène à la pièce d'avant ; aucune validation répétée par une touche maintenue ; `/about` répond toujours, mais aucun lien n'y mène |
| **2. Sélection** | `ui/selection.js` (la pastille), structure déclarée des panneaux, premier appui utile | R4 : jamais plus d'une sélection visible, sur 50 changements souris, clavier et manette ; S2 : la cible garde ses couleurs ; R9 : le premier appui choisit ; S3 : « bas » ne sort jamais de la colonne d'une liste |
| **3. Saisie** | `ui/text-entry.js`, composition formulaire + clavier, option unique au toucher, icônes retirées | R1 : le panneau bouge de 0 px vers le haut de l'écran (il se recentre) ; le clavier s'ouvre au choix du champ ; passer 20 fois d'un champ à l'autre ne le referme ni ne le recrée (zéro reconstruction mesurée) ; B le ferme ; quitter le formulaire le ferme ; passer à la souris le ferme en fondu |
| **4. Calme et finition** | bulles d'aide, « Manette prête », fondus de la patte et du curseur, revue des `setTimeout` | C1 : aucune bulle sur une couche ouverte ; R8 : chaque apparition passe par un fondu ; aucun `setTimeout` ajouté |
| **5. Audit global** | les parcours de l'entrée, de l'adoption et de la maison, avec chaque appareil, en enchaînements rapides | les scénarios de §2 rejoués deviennent des tests de non-régression (`tests/browser/journeys/enchainements.mjs`) |

**Matrice d'enchaînements** (rejouée à chaque étape) :
- passer vite d'un champ à l'autre ;
- ouvrir puis fermer le clavier dix fois ;
- changer d'appareil pendant une animation (la pastille qui glisse, un panneau qui s'ouvre, une porte) ;
- maintenir A ou Entrée sur un bouton ;
- double clic, et souris plus manette au même instant ;
- Échap ou B au milieu d'une transition ;
- quitter une pièce pendant une activité ;
- perdre le focus pendant une saisie.

**Risques** :
- Le socle remplace des chemins utilisés partout. Les tests existants (manette 72, patte 50, parcours, matrice) servent de filet,
  et chaque couche migre seule.
- Le rendu de la pastille dans les grilles qui défilent (mémoire, téléphone) doit suivre le défilement.
- Le retour vers la pièce d'avant pourrait surprendre s'il quitte une activité : il ne s'applique qu'avec **rien** d'ouvert.
- Les tests navigateur créent encore des comptes de test dans la base du site (problème déjà connu).

Aucune donnée, aucune migration, aucune règle de jeu ne change.

## 7. Ce que je te demande de trancher

1. **B et l'effacement dans le clavier du jeu** : je propose B = fermer (la règle unique du retour) et X = effacer. C'est différent de
   la maquette validée en décembre, où B effaçait.
2. **B dans une pièce sans rien d'ouvert** : retour à la pièce d'où l'on vient (proposé), ou rien.
3. **Au toucher**, l'option « Écrire avec le clavier de TamaLife » : un lien discret sous le formulaire (proposé), ou pas d'option du
   tout.
4. La pastille de sélection (M2, M3) et la composition du formulaire avec le clavier (M1) : à valider sur les maquettes.
5. Les ajouts aux compétences (§5) : à écrire avant l'étape 1 (proposé).

## 8. Décisions de l'utilisateur (16 décembre)

Validé :
- la direction générale ;
- les recommandations du §7 ;
- B ferme le clavier du jeu et X efface ;
- la manette ouvre le clavier dès qu'un champ est choisi ; les directions vont entre les touches, les champs et les boutons ; le clavier
  ne se ferme jamais en changeant de champ ;
- la pastille couleur soleil avec la patte de 30 px, animée en douceur, qui ne repeint jamais un bouton (attention aux boutons
  foncés) ;
- la pile de retour : une seule action par appui, même quand les événements arrivent en rafale ;
- au téléphone, le clavier natif d'abord, et un lien discret vers celui du jeu, jamais deux claviers ;
- les compétences améliorées avant le code.

Exigences ajoutées :
- les maquettes et les écrans sont jugés **en mouvement** et avec chaque appareil ;
- les animations suivent les règles du §9 de la demande, reprises dans `tamalife-art-director` (« Motion rules ») ;
- chaque étape attend la validation de la précédente.

## 9. Étape 1 — le socle : qui a la main, la pile du retour, « À propos » (16 décembre)

**Compétences** : les quatre ont été complétées avant le code.
- UX designer : §3b, « The interaction core », et §3c, « Design the transitions and the chains ».
- Direction artistique : la spécification de la pastille et les règles de mouvement.
- Auditeur : §2b, la matrice des enchaînements obligatoire et l'évaluation en mouvement.
- Directeur produit : questions 8 et 9.
- `methode-conception.md` : étapes 4b et 9.

**Ce qui a changé** :
- `resources/js/input/mode.js` : **le seul** état « qui a la main », publié sur `<html data-input>`.
  - La souris ne reprend la main que sur un clic ou un mouvement volontaire (24 px en moins de 250 ms ; ce qui est plus ancien est
    oublié).
  - Une touche Entrée ou Espace maintenue sur un bouton n'agit qu'une fois.
  - `pad/devices.js` ne fait plus que renvoyer vers ce module.
- `resources/js/ui/back.js` : **la** pile du retour.
  - C'est le seul écouteur d'Échap du jeu ; il en restait 13, chacun dans son fichier.
  - B de la manette appelle la même pile au lieu d'envoyer un faux Échap.
  - Une touche maintenue, ou deux appareils dans la même image, ne comptent qu'une fois.
  - Les couches inscrites :
    - le geste de la patte et l'aliment ou le soin porté ;
    - le clavier du jeu ;
    - la liste des pièces, le menu, la carte du nom, le choix du lit et la fenêtre des commandes ;
    - le frigo et la préparation, l'étagère, la pharmacie et le mémoire ;
    - le bain, le brossage et la balle ;
    - la pièce : retour à celle d'où l'on vient, en remontant la visite ;
    - l'écran : l'entrée depuis la connexion ou l'inscription, le choix du compagnon depuis le prénom, la page précédente sur les pages
      du site.
- **Clavier du jeu** : B le ferme (le texte reste) et X efface.
- **Liste fermée par Échap** : le focus ne revient sur son bouton que pour Tab. Avant, il y affichait l'infobulle et la patte de
  sélection.
- **« À propos »** : il est retiré de la barre du site (ordinateur et téléphone), du menu du jeu et de l'entrée. La page `/about` et sa
  route restent et répondent 200.

**Vérifié** :
- `tests/browser/journeys/enchainements.mjs` (nouveau) : 9/20 avant, **20/20** après, en 1280, 1920 et 1024. Il couvre :
  - les frémissements de souris ;
  - le vrai mouvement et le clic ;
  - un Échap ou un B par couche, dans l'ordre ;
  - Échap maintenu ;
  - le retour à la pièce précédente sur deux pièces ;
  - Entrée maintenue ;
  - X et B dans le clavier du jeu ;
  - « À propos ».
- **Films** avant et après (`docs/conception/captures/refonte-experience/etape1/*.mp4`, avec leurs planches) :
  - Échap avec le frigo et la liste ouverts : avant, les deux se ferment dans la même image ; après, la liste, puis le frigo ;
  - la souris qui frémit pendant une partie à la manette : avant, la patte disparaît au bout de 2 s ; après, elle reste ;
  - B dans une pièce : avant, rien ; après, retour à la chambre, la patte reste à sa place.
- **Régression** :
  - manette : `pad` 72/72 et 56/56 (53/56 une fois : la patte du clavier n'atteignait pas la table du mémoire, réussi à la relance),
    `pad-pages` 23/23 (Xbox et PlayStation), `paw` 50/50, `paw-qa` 24/24, `activities-paw` 15/15 et 15/15, `pad-unit` 25/25 ;
  - activités : `interruptions` 26/26 et 20/20, `director` 26/26 et 18/18, `kitchen` 18/18, `feeding` 9/9, `bathroom` 22/22,
    `drag` 42/42, `finish` 17/17, `activities` 14/14 ;
  - parcours : `journey` 27/27 et 27/27, `doors` 37/37 ;
  - interface : `selector` 18/18 et 6/6, `entry` (les quatre appareils), `adopt` (trois appareils), `p0` 11/11, `states` 10/10,
    `matrix` 72 cas sans défaut.

**Niveau atteint** : 3 (agréable) pour le retour et pour la tenue de la manette face à une souris parasite, vus en mouvement. L'étape
ne change encore ni la sélection ni le clavier du jeu (étapes 2 et 3).

**Ce qui reste visible et n'appartient pas à cette étape** :
- les deux sélections (R4), la pastille, le premier appui perdu (R9) : étape 2 ;
- la composition du clavier, et l'ouverture du clavier dès qu'un champ est choisi : étape 3 ;
- la bulle « Les pièces de la maison sont ici » posée sur le menu ouvert (C1) : étape 4.

**Nouveau comportement à essayer pour de vrai** : Échap sur une page du site (boutique, sac…) ramène maintenant à la page
précédente, comme B.

## 10. Fondations : les trois vérifications demandées (16 décembre)

**1. L'échec intermittent du mémoire (`pad.mjs`, clavier).**
- **Cause exacte** (`tests/browser/audit/repro-memoire.mjs`) :
  - En entrant dans la salle de jeux, l'animal marche de la porte à sa place et **passe devant la table**. Sur six visites, il l'a
    couverte entièrement à 2,25 s une fois, puis d'un quart pendant une seconde.
  - Il revient parfois la couvrir d'un quart vers 7,5 s, en se promenant.
  - La patte du clavier, plus lente que la manette, arrivait parfois à ce moment. Son appui tombait sur l'animal, ce qui est une
    caresse, et le mémoire ne s'ouvrait pas.
- **Le jeu se comporte comme prévu** : l'animal est devant, l'appui le caresse, une seule action. Le défaut était dans le test, qui
  appuyait sans regarder ce qu'il y avait sous la patte.
- **Correction** : le test vise comme un joueur. Il n'appuie qu'une fois la patte vraiment sur l'objet, et attend sinon que l'animal
  soit passé (`over()` dans `tests/browser/devices/pad.mjs`).

**2. Échap sur les pages secondaires** (`tests/browser/audit/repro-pages.mjs`).
- Un Échap recule d'une page.
- Une page ouverte directement, sans page avant, mène au jeu.
- Aucune page n'a de panneau à elle qui pourrait entrer en conflit. La fenêtre des commandes passe avant la page dans la pile.
- **Défaut réel trouvé et corrigé : deux Échap en rafale reculaient de deux pages.**
  - Première cause : la page ne part qu'au bout de quelques images. Elle est donc maintenant « en train de partir » et absorbe la
    rafale.
  - Seconde cause : le navigateur réaffiche la page précédente depuis son cache presque instantanément, et le deuxième appui y
    arrive.
  - L'état « un retour est en cours » passe donc à la page suivante (stockage de la session) : elle absorbe la rafale le temps du
    passage, 400 ms au plus.
  - Le retour à la pièce précédente a reçu le même état : deux B en rafale ne reculent que d'une pièce.
- Régressions ajoutées dans `enchainements.mjs`.

**3. Reprise de la souris** (`tests/browser/audit/repro-souris.mjs`).
- Mesures avec l'ancienne règle (24 px parcourus en 250 ms) :
  - un geste lent (60 px/s) ne reprenait **jamais** la main ;
  - un geste normal mettait 200 ms.
- Nouvelle règle : la souris reprend la main dès qu'elle est à **12 px en ligne droite** d'une de ses positions des 600 dernières ms.
  Un frémissement tourne autour d'un point et n'y arrive jamais, même s'il dure longtemps.
- Mesures avec la nouvelle règle (le pilote de test lit l'état entre chaque mouvement, ce qui allonge les temps) :
  - frémissement : la manette garde la main ;
  - geste lent : la main est reprise après 12 px ;
  - geste normal : après 16 px ;
  - geste rapide : immédiatement ;
  - clic sans bouger : immédiatement.
- Un glissement de 20 px/s reste ignoré : c'est une dérive, pas un geste.
- Régression ajoutée : le geste lent reprend la main.

## 11. Étape 2 — la sélection : une pastille, une patte, une glisse (16 décembre)

**Ce qui a changé** :
- `resources/js/ui/selection.js` : **une seule** pastille dans toute la page.
  - **Placement** : elle se pose sous l'élément choisi, dans le conteneur qui réunit les choix (une liste, une rangée de cartes),
    juste avant le premier choix. Elle passe ainsi au-dessus des décors et sous les éléments.
  - **Mouvement** : elle glisse en 160 ms d'un élément au suivant ; c'est le même élément, jamais recréé. Elle suit son élément si le
    panneau bouge ou défile.
  - **Patte** : la patte de 30 px se pose à gauche, ou à droite quand le bord de la pièce manque de place.
  - **Les grandes cartes** ont un halo un peu plus large.
- **Qui la déplace** :
  - la manette et le clavier (`pad/focus.js`) ;
  - Tab ;
  - la souris dans un panneau, par le survol : la même pastille, retenue jusqu'à ce que l'état dise que la souris a la main ;
  - le doigt ne l'affiche pas.
  - Elle disparaît quand la souris ou le doigt prennent la main, et revient sur le dernier choix quand la manette la reprend.
- `app.css` : le sélecteur du bloc C (teinte crème, patte en pseudo-élément) est retiré. Les survols propres aux panneaux sont
  supprimés : liste des pièces, menu, carte du nom, choix du lit, niveaux du mémoire, éclaircissement des boutons. Le survol, c'est
  désormais la pastille.
- **Navigation** : quand rien n'est dans le cône d'une direction, la recherche prend le plus proche dans cette direction. Avant,
  « Retour » du mémoire était **impossible à atteindre** à la manette (`pad/spatial.js`, test unitaire ajouté).
- **Défauts réels trouvés en filmant et en mesurant** :
  - Les cartes du mémoire recevaient la lueur des objets de la scène, car elles sont dessinées dans la pièce : la règle les excluait
    pas. Elles devenaient blanches avec un halo orange.
  - Leur fond translucide laissait transparaître la pastille. Il est maintenant plein, de la même couleur.
  - La pastille de « Retour » était cachée sous le décor du mémoire.
  - La patte de « Retour » était coupée par le bord de la pièce.
  - La pastille n'apparaissait pas au survol de la souris : le navigateur signale l'entrée sur un élément avant le mouvement.
  - Les compagnons du casting ne reçoivent pas de pastille : c'est une scène, ils s'allument.
- **Premier appui** : il choisit maintenant l'élément par défaut, avec la pastille visible. À l'adoption, il choisit le compagnon placé
  devant, et le deuxième appui passe au suivant.

**Vérifié** :
- `selector.mjs` (réécrit pour la pastille) : **35/35** en 1280, 1024, 1920 et 812x375 ; 6/6 au toucher (390). Il couvre cinq panneaux
  avec trois appareils :
  - une seule pastille ;
  - sous l'élément ;
  - les couleurs d'origine ;
  - aucun contour ;
  - la patte ;
  - la même pastille qui glisse ;
  - six bascules rapides entre la manette et la souris, jamais deux pastilles ;
  - « Retour » atteint et resté foncé ;
  - Tab dans le frigo, qui allume l'aliment sans pastille.
- **Films avant et après** (`docs/conception/captures/refonte-experience/etape2/`) : la liste des pièces à la manette puis à la souris, le menu
  parcouru vite, le mémoire et son bouton foncé, en 1280 et en 812x375.
- **Gros plans** : la carte du nom, le menu, la carte du mémoire, « Retour ».

**Régression trouvée par la régression complète, et corrigée** :
- Insérée en tête d'une liste, la pastille décalait le rang des éléments : `:nth-child`, les délais `[data-anim]`, et le test de la
  partie de mémoire, qui retournait les mauvaises cartes (`pad.mjs`).
- Elle est maintenant le **dernier** enfant de son conteneur, ce qui ne change le rang de rien, sans changer l'empilement.
- Régression complète après correction :
  - **manette et sélection** : `pad` 72/72 et 56/56, `pad-pages` 23/23, `paw` 50/50, `paw-qa` 24/24, `activities-paw` 15/15 et
    15/15, `selector` 35/35, `enchainements` 24/24 (1280 et 1920), `pad-unit` 26/26 ;
  - **activités** : `interruptions` 26/26 et 20/20, `director` 26/26, `kitchen` 18/18, `feeding` 9/9, `bathroom` 22/22, `drag`
    42/42, `finish` 17/17, `activities` 14/14 ;
  - **parcours** : `journey` 27/27 et 27/27, `doors` 37/37 ;
  - **entrée et adoption** : `entry` (clavier, souris, toucher), `adopt` (quatre appareils) ;
  - **interface** : `p0` 11/11, `states` 10/10, `matrix` 72 cas sans défaut.

**Niveau atteint** : 3 (agréable) pour les listes et le mémoire, vus en mouvement.

**Pas encore vérifié** :
- une vraie manette (la vitesse de la glisse à la main) ;
- un vrai téléphone ;
- les touches du clavier du jeu, qui gardent pour l'instant leur ancien signe : l'étape 3 les branche sur la pastille.

## 12. Proposition : l'accueil, la connexion et l'inscription (à valider, rien n'est modifié)

**Le problème** (direction produit et UX) :
- « Entrer » et « Adopter » ne disent pas ce qu'ils font.
- « Adopter » crée **un compte**, puis mène au choix du compagnon. Rien ne l'annonce : le joueur ne sait pas qu'il s'inscrit.
- « Entrer » ressemble à une porte, pas à une connexion.
- Un joueur qui revient doit deviner lequel des deux est « le sien ».

**Proposition** (maquettes `maquette-M4-accueil-*.png` et `maquette-M4-inscription-*.png`) :
- Deux chemins qui se décrivent eux-mêmes, en une ligne chacun :
  - **« Adopter mon compagnon »**, en corail, le chemin du nouveau joueur : « Nouveau ici : je crée mon compte, puis je choisis mon
    compagnon. »
  - **« Retrouver mon compagnon »**, en crème, le joueur qui revient : « J'ai déjà un compte : je me connecte. »
  - Connecté : un seul chemin, « Retrouver Mochi », avec le nom et l'espèce de son compagnon.
- L'adoption montre son chemin dès le début : trois étapes, « Mon compte », « Mon compagnon », « Son prénom ».
  - Le bouton du compte dit ce qui suit : « Continuer : choisir mon compagnon ».
  - Le casting et le prénom reprennent les étapes 2 et 3.
- Connexion : « Retrouver mon compagnon », avec en bas « Pas encore de compagnon ? L'adopter ».
- **Transition** : passer de la connexion à l'inscription transforme le panneau en place, sans recharger un nouveau décor. Le
  compagnon de l'entrée reste, et suit le joueur jusqu'au casting.
- **À corriger dans la réalisation** :
  - les icônes de la maquette sont des émojis provisoires : ce seront les dessins du jeu ;
  - sur téléphone, les étapes passent sur une seule ligne avec des mots courts ;
  - les deux chemins ne doivent pas couvrir le compagnon (en 1280, la maquette le recouvre).
- **Place dans le plan** : étape 3 (la saisie, qui touche les mêmes écrans).

## 13. Proposition : la baignoire (à valider, rien n'est modifié)

**Constat** (ta capture, et `constat-bain-kitty|flame|rabbit-1280.png` pour trois espèces) :
- **« Deux baignoires »** : le rebord arrière est dessiné comme une barre pleine de 26 unités, du même style que le rebord avant, et
  10 unités au-dessus. On lit deux rebords empilés, donc deux baignoires.
- **Le compagnon coupé** : toute la baignoire est dans le calque du fond, derrière le compagnon. Pour le faire « entrer », on le coupe
  par un rectangle CSS (`clip-path: inset(...)`, `bath.js`) au niveau du rebord avant. D'où une ligne droite qui ne suit pas la
  courbe de la baignoire.
- **Une eau invisible et grise** :
  - l'eau est un rectangle de 16 unités de haut, derrière le compagnon, donc presque entièrement cachée par lui ;
  - chez la flamme, la baignoire contient par conception de la « cendre » (`#d9c5a6`, mousse `rgb(205 191 168)`), qui se lit comme
    de l'eau sale ;
  - l'éclairage du soir bleuit encore l'ensemble.
- **Les bulles de mousse** sont posées dans la pièce, pas sur le compagnon ni sur l'eau : certaines flottent sur le mur ou sur la
  paroi avant.

**Proposition, à la source** (maquette `maquette-M5-bain-*.png`, dessinée dans le vrai bain) :
- **Une baignoire, deux calques**, comme le reste de la maison :
  - dans le fond : l'intérieur de la baignoire vu un peu d'en haut (une ouverture ovale, un bassin) et la surface de l'eau ;
  - au premier plan, dessinés **par-dessus** le compagnon : l'eau devant lui (translucide, on voit la ligne d'eau sur son corps), puis
    la paroi avant, dont le rebord suit la courbe de l'ouverture.
  - Il n'y a plus de découpe du compagnon : c'est la paroi qui le cache.
- **L'eau** : une eau claire, bleu turquoise, avec un reflet et une ligne d'eau douce sur le compagnon.
- **La flamme** n'entre pas dans l'eau (règle gardée), mais son bain devient un **sable doré et chaud qui scintille**, au lieu de la
  cendre grise. C'est une décision d'univers à valider.
- **La mousse** reste sur l'eau et sur le compagnon, jamais sur le mur ni sur la paroi.
- **La hauteur** : le compagnon est posé pour que l'eau arrive à la poitrine. Dans la maquette, le chat est trop bas (eau à la bouche)
  : c'est à régler par espèce, les oreilles du lapin et la flamme comptent.
- **À vérifier en mouvement** : l'entrée dans la baignoire (porté), la sortie, la douche, l'eau qui monte, la vidange, avec les cinq
  espèces, de jour et de nuit.
- **Place dans le plan** : une étape à part (« le bain »), après l'étape 3. Elle touche le dessin de la salle de bain
  (`bathroom-back` et `bathroom-front`), `bath.js` et le placement du compagnon. Elle ne touche ni aux règles ni au serveur.

**Décisions demandées** : le sable doré de la flamme ; l'ordre (le bain avant ou après l'étape 4).

## 14. Décisions de l'utilisateur (16 décembre, suite)

Validé :
- l'étape 2 ;
- la proposition pour l'accueil : « Adopter mon compagnon », « Retrouver mon compagnon », et l'inscription en trois étapes (mon
  compte, mon compagnon, son prénom), avec des transitions soignées, sans saut ni flash, les icônes provisoires et les chevauchements
  corrigés ;
- la baignoire en deux calques, l'eau claire turquoise, plus de découpe du compagnon, et le **sable doré scintillant** pour la flamme.
  Elle sera traitée **après l'étape 4**, dans une étape graphique à part, en vérifiant les cinq compagnons, leurs expressions et leurs
  animations.

## 15. Étape 3 — la saisie et l'entrée (16 au 20 décembre)

**Avant** (films `docs/conception/captures/refonte-experience/etape3/avant-*`) :
- le formulaire sautait de 208 px vers le haut à l'ouverture du clavier, et revenait d'un coup à la fermeture ;
- à la manette, il fallait appuyer sur A pour avoir le clavier, et une fois dedans on ne remontait plus vers les autres champs ;
- chaque champ avait une icône de clavier, même à la souris ;
- de l'accueil à l'inscription, la page entière se rechargeait avec un flash blanc ;
- « Entrer » et « Adopter » ne disaient pas ce qu'ils faisaient.

**Ce qui a changé** :
- **Le clavier du jeu** (`ui/vkeyboard.js`, réécrit) :
  - il est construit **une seule fois** : ses trois plans ont la même forme et seules les étiquettes changent, il n'est jamais
    reconstruit ni en tapant, ni en changeant de champ ;
  - il apparaît et disparaît en glissant ; sa fin de glissement le cache (un état, jamais un délai) ;
  - la touche choisie porte la pastille, d'un soleil un peu plus franc sur les touches ;
  - un appui de touche est une petite pression animée.
- **Le contexte de saisie** (`ui/text-entry.js`, nouveau), qui décide seul :
  - à la manette, choisir un champ fait venir le clavier, et la manette est aussitôt sur ses touches ;
  - « haut » depuis la première rangée remonte au formulaire, le clavier reste ouvert et écrit dans le champ choisi ;
  - « bas » depuis le bas du formulaire redescend sur les touches ;
  - A sur un champ y retourne écrire ;
  - X efface, LB met les majuscules, RB les chiffres et signes, Menu valide, Y montre le mot de passe ;
  - B ferme le clavier : le champ garde la sélection et le clavier ne revient pas tout seul sur ce champ ; un autre champ, ou A, le
    rouvre ;
  - quitter le formulaire, ou passer à la souris, au clavier physique ou au doigt, ferme le clavier ;
  - au téléphone, le clavier du système d'abord, et **un seul** lien discret sous le formulaire, « Écrire avec le clavier de
    TamaLife », retenu pour la visite et réversible (« Revenir au clavier du téléphone ») : jamais deux claviers ;
  - plus aucune icône dans les champs.
- **La composition** : le formulaire et le clavier forment un seul bloc centré.
  - Le formulaire glisse par une transformation : la page ne se réorganise jamais.
  - Sur un écran bas, le clavier se met en bas et le champ où l'on écrit reste juste au-dessus.
  - À l'adoption, la plaque monte au-dessus du clavier et le compagnon se recule vers le haut pour regarder.
- **L'accueil** :
  - deux chemins qui disent ce qu'ils font : « Adopter mon compagnon — Nouveau ici : je crée mon compte, puis je choisis mon
    compagnon », et « Retrouver mon compagnon — J'ai déjà un compte : je me connecte » ;
  - les icônes sont la patte du jeu et la maison ;
  - les chemins ne couvrent plus le compagnon ;
  - connecté : un seul chemin, « Retrouver Mochi — Le chat t'attend à la maison ».
- **Les deux cartes** (inscription et connexion) sont dans la même page et s'ouvrent **sur place** :
  - le voile se pose et la carte monte, sans charger de page ;
  - de l'une à l'autre, la carte change de hauteur en glissant pendant que les contenus se croisent ;
  - l'adresse suit, et le retour du navigateur, Échap et B referment ou rebasculent de la même façon ;
  - une carte ouverte est **modale** : les chemins derrière le voile sont inertes.
- **Les trois étapes** sont visibles dès le compte (« Mon compte » en cours), puis au choix du compagnon (2) et au prénom (3).
  Le bouton du compte dit ce qui suit : « Continuer : choisir mon compagnon ».
- **Le passage du compte au compagnon** : un fondu court du navigateur (220 ms, transition entre deux documents), au lieu de l'écran
  blanc. Il est sauté quand on reste sur le même écran (une erreur), car il retiendrait les clics sans rien apporter, et quand la page
  d'arrivée n'en a pas (le jeu).
- **Serveur** : l'accueil lit, sans rien écrire, le compagnon du joueur connecté pour « Retrouver Mochi ». Rien d'autre.

**Défauts réels trouvés en filmant et en testant, et corrigés** :
- le champ déjà ouvert par la page, choisi par la manette, ne faisait pas venir le clavier (aucun `focusin`) ; la sélection de la
  manette émet maintenant son propre événement ;
- en remontant du clavier, la sélection partait vers les chemins cachés sous le voile, et fermait le clavier ;
- le décalage du formulaire était calculé sur sa position pendant qu'il glissait, et s'emballait (−1 224 px) ;
- la pastille revenait sur le champ alors que la manette était sur les touches ;
- le lien du téléphone ouvrait le clavier sur le champ caché de l'autre carte, qui se refermait aussitôt ;
- B fermait le clavier, et la sélection rendue au champ le rouvrait dans la même image ;
- une barre de défilement passait pendant le changement de hauteur de la carte ;
- en paysage (812x375), la carte d'inscription débordait de l'écran sans défiler ;
- le titre touchait la flèche de retour.

Après une coupure de la machine (le 20 décembre), le conteneur de Vite était arrêté. Il a été relancé seul (`docker compose up -d
node`) ; la base a gardé ses comptes et ses animaux.

**Défauts réels trouvés pendant la régression et les films (20 décembre), corrigés** :
- **Ouverture** : pendant l'ouverture, le clavier changeait de champ et prévenait « fermé ». Le contexte défaisait alors la composition
  au milieu de l'ouverture, et la plaque de l'adoption ne montait plus. Le clavier ne prévient maintenant qu'une fois vraiment ouvert.
- **B** : B fermait le clavier, puis la sélection rendue au champ le rouvrait dans la même image. Le contexte retient maintenant le
  champ sur lequel on a fermé le clavier exprès : seul A, ou un autre champ, le rouvre.
- **Paysage (812x375)** : le clavier recouvrait les autres champs, et toucher « Mot de passe » touchait le clavier. Sur un écran bas,
  la carte tient maintenant dans l'espace au-dessus du clavier et y défile : chaque champ reste atteignable.
- **Passage connexion / inscription** : les deux contenus se superposaient un instant (deux titres lus l'un sur l'autre).
  L'ancien s'efface maintenant (120 ms) avant que le nouveau n'apparaisse, pendant que la hauteur glisse.

**Vérifié** :
- `entry.mjs` (réécrit) :
  - manette 23/23 (1280, 1920) ;
  - clavier 20/20 (1280, 1024) ;
  - souris 20/20 (1280, 768x1024) ;
  - toucher 23/23 (390x844, 812x375).
  Il couvre les deux chemins, l'absence de chevauchement avec le compagnon, l'ouverture sur place, les trois étapes, l'absence
  d'icônes, le passage mesuré image par image (aucun saut de plus de 40 px), le clavier qui vient seul à la manette, le changement de
  champ sans fermeture ni reconstruction (comptés), le champ au-dessus du clavier, le lien unique au toucher, les erreurs, le pseudo
  gardé, l'œil, et Échap.
- `adopt.mjs` : les cinq espèces, quatre appareils, de 390 à 1920 (manette 15/15) ; les étapes 2 puis 3 ; au prénom, la plaque
  au-dessus du clavier.
- `enchainements.mjs` 24/24 (1280, 1920) ; `selector.mjs` 35/35 (1280, 812x375) et 6/6 au toucher.
- Régression : `pad` 72/72 (71/72 une fois, l'animal resté devant la table, réussi à la relance) et 56/56, `pad-pages` 24/24 (Xbox,
  PlayStation), `paw` 50/50, `activities-paw` 15/15, `interruptions` 26/26, `director` 26/26, `kitchen` 18/18, `bathroom` 22/22,
  `journey` 27/27 et 27/27, `doors` 37/37, `finish` 17/17, `p0` 11/11, `states` 10/10, `matrix` 72 cas sans défaut, `pad-unit` 26/26 ;
  tests serveur 244/244 ; build de production réussi.
- **Films avant et après** (`docs/conception/captures/refonte-experience/etape3/`) : l'accueil, « Adopter » et le passage vers la connexion ; la
  saisie à la manette ; l'inscription puis le compagnon puis le prénom ; en 1280, 390 et 812x375.

**Niveau atteint** : 3 (agréable) pour l'entrée et la saisie, vues en mouvement avec les quatre appareils.

**Pas encore vérifié** :
- une vraie manette (le rythme de la grille et de la glisse) ;
- un vrai téléphone (iOS : le clavier du système doit rester caché quand celui du jeu est choisi) ;
- un gestionnaire de mots de passe sur les deux formulaires de la même page.

## 16. Étape 4 — l'adoption du compagnon (20 décembre)

Décisions de l'utilisateur à la validation de l'étape 3 :
- ne pas remanier l'accueil, la connexion, l'inscription ni le clavier ;
- une vraie expérience de choix, pas cinq cartes ;
- les cinq espèces faciles à distinguer et mises en valeur ;
- des transitions soignées, sans rendre le parcours lent ;
- **la table de la salle de jeux reste un point à vérifier**, même quand le test passe à la relance (voir le suivi).

### Audit de l'avant

Films `docs/conception/captures/refonte-experience/etape4/avant-*` : souris, manette et clavier en 1280 ; toucher en 390 et 812x375.

| Constat | Effet sur le joueur | Gravité |
|---|---|---|
| Le compagnon de devant fait un petit saut et la plaque change de texte : c'est toute la « présentation » | on ne découvre pas ce qui rend chaque espèce unique ; les cinq se ressemblent en mouvement | important |
| Les voisins sont grisés et pâlis | ils ont l'air désactivés, pas « en attente » | gênant |
| Au choix, les autres disparaissent d'un coup | une coupure au lieu d'un moment | gênant |
| Au prénom, le compagnon ne réagit à rien | on nomme une image | gênant |
| Adopter mène tout droit à la chambre, sans accueil ; en paysage, un écran blanc passe entre les deux | le moment le plus attendu n'est pas marqué | important |
| Paysage 812x375 : au prénom, le compagnon sort de l'écran par le haut ; le titre et les étapes se chevauchent | le joueur ne voit plus celui qu'il nomme | important |
| Téléphone 390 : le titre « Comment l'appelles-tu ? » est coupé | finition | gênant |

### Conception (quatre rôles)

- **Produit** : le besoin, c'est de choisir en sachant à quoi s'attendre, et de s'attacher dès les premières secondes.
  - Les caractères par espèce (joueur, calme…) existent dans le serveur, mais ils font partie de la **personnalité que le joueur
    découvre** au fil du jeu (journal). Les afficher au choix gâcherait cette découverte : on ne les montre pas.
  - Ce qui distingue les espèces au casting, c'est leur **façon de bouger**, qui existe déjà dans chaque fichier d'espèce.
  - Hors périmètre : toute règle, toute statistique, l'accueil et la saisie.
- **UX, le parcours** :
  1. **Arrivée** : les cinq entrent l'un après l'autre (un petit bond, 0,6 s en tout). On peut choisir dès la première image.
  2. **Découverte** : celui qui s'avance fait **son geste à lui** (au plus 1,2 s, interrompu dès qu'on passe au suivant).
     - le chat fouette la queue et dresse les oreilles ;
     - la pousse agite ses feuilles et se tourne vers la lumière ;
     - la flamme s'embrase ;
     - le blob ondule de tout son corps ;
     - le lapin dresse les oreilles et renifle.
     Les voisins gardent leurs couleurs, un peu plus petits, et tournent la tête vers celui qui s'avance.
  3. **Choix** : les autres s'écartent vers les bords en s'effaçant, le choisi glisse au centre et montre sa joie, l'étape 3 s'allume.
  4. **Prénom** : le compagnon réagit pendant qu'on écrit (sans répéter le geste à chaque lettre), et « Au hasard » le fait sursauter
     de joie. La plaque montre le prénom en grand pendant qu'on l'écrit, avec l'espèce dessous.
  5. **Adoption** : un saut de joie, un fondu vers la maison, sans écran blanc. Dans la chambre, il accueille son joueur, et un
     message dit « Bienvenue à la maison, Biscuit ! » une seule fois.
- **Direction artistique** :
  - rien de nouveau à dessiner : les gestes des espèces et les couleurs de chaque espèce (déjà sur la plaque) ;
  - les voisins ne sont plus grisés ;
  - une seule chose bouge fort à la fois ;
  - durées : bonds 0,3 à 0,4 s, gestes 0,8 à 1,2 s, transitions 0,4 à 0,5 s ;
  - avec « réduire les animations », les états sans le mouvement.
- **Audit, ce qui sera vérifié** :
  - les cinq espèces, en mouvement ;
  - les quatre appareils ;
  - 390, 812x375, 1024, 1280 et 1920 ;
  - l'interruption d'un geste par le suivant ;
  - l'absence de blocage pendant les animations ;
  - l'arrivée dans la maison.

### Ce qui a été fait

- **L'arrivée** : les cinq entrent l'un après l'autre (un petit bond, 0,08 s d'écart), puis celui de devant se présente. On peut changer
  ou choisir dès la première image : l'entrée est simplement dépassée.
- **La présentation de chaque espèce** (`PRESENT` dans `pet-create.js`), avec les gestes qui existaient déjà dans les fichiers des
  espèces et rien de nouveau à dessiner :
  - le chat dresse les oreilles et fouette la queue ;
  - la pousse agite ses feuilles et se tourne vers la lumière ;
  - la flamme s'embrase ;
  - le blob ondule et rebondit ;
  - le lapin dresse les oreilles, renifle et fait un petit bond.
  Un geste nouveau arrête le précédent là où il est : jamais d'attente, jamais d'empilement.
- **Les voisins** gardent leurs couleurs (ni grisés ni effacés), un peu plus petits, et tournent la tête vers celui qui s'avance.
- **Le choix** : les autres s'écartent vers les bords en s'effaçant, le choisi glisse au centre et montre sa joie.
- **Le prénom** :
  - il s'écrit en grand sur la plaque, l'espèce dessous ;
  - le compagnon réagit pendant qu'on écrit, au plus une fois toutes les 0,6 s ;
  - « Au hasard » le fait sursauter de joie.
- **L'adoption** : une grande joie, puis un fondu vers la maison (le jeu accepte le fondu seulement en arrivant de l'adoption ; en
  partant, il ne le lance que vers un écran de l'entrée). Dans la chambre, il salue son joueur et un message dit « Bienvenue à la
  maison, Myrtille ! », une seule fois (stockage de la session).
- **Petits écrans** :
  - au téléphone, le titre « Comment l'appelles-tu ? » tient ;
  - en paysage, le titre est petit, les étapes sont dessous, et le compagnon reste à l'écran au moment du prénom ;
  - au téléphone, les voisins qui dépassent des bords sont vivants (90 %).
- **Rien n'a changé** dans l'accueil, la connexion, l'inscription et le clavier, ni dans aucune règle.

### Défaut réel trouvé par la régression, corrigé

Le jeu acceptant le fondu à l'arrivée, en partir vers une page sans fondu le faisait abandonner (une erreur dans la console). Le jeu
ne le lance plus que vers un écran de l'entrée.

### Vérifié

- **`adopt.mjs`** (complété) : les cinq espèces ; souris, manette, clavier et toucher ; 390, 768x1024, 812x375, 1024, 1280, 1366 et
  1920 ; et « réduire les animations ». Aucun échec. Il couvre :
  - les voisins colorés ;
  - la présentation (visage joyeux) ;
  - le choix ;
  - les étapes 2 puis 3 ;
  - le prénom sur la plaque ;
  - le clavier du jeu à la manette ;
  - l'arrivée dans la maison avec son accueil, une seule fois.
- **Régression** :
  - entrée et sélection : `entry` (quatre appareils), `enchainements` 24/24, `selector` 35/35, `pad-pages` 24/24 ;
  - manette : `pad` 72/72 et 56/56 ;
  - parcours : `journey` 27/27 et 27/27 ;
  - le reste : `finish` 17/17 (16/17 une fois, la caresse, intermittent ancien), `states` 10/10, `p0` 11/11, `matrix` 72 cas sans
    défaut ;
  - build de production réussi.
- **Films avant et après** (`docs/conception/captures/refonte-experience/etape4/`) : souris, manette et clavier en 1280 ; toucher en 390 et
  812x375. Ils vont de l'arrivée sur le casting aux premières secondes dans la maison.

**Niveau atteint** : 3 (agréable) pour le choix et le prénom, vus en mouvement avec les quatre appareils et les cinq espèces.

**Restent à vérifier** :
- **la table de la salle de jeux** (suivi, point 11) : non résolue ;
- **la caresse de `finish.mjs`** (suivi, point 13) ;
- la bulle d'aide qui s'affiche en même temps que l'accueil (suivi, point 12) ;
- une vraie manette ;
- un vrai téléphone.

## 17. Étape graphique — le bain (20 et 21 décembre)

**Ce que montraient les films « avant »** (`docs/conception/captures/refonte-experience/bain/avant-*`, les cinq espèces, souris en 1280 et
téléphone en 390) :
- on lisait deux rebords horizontaux empilés ;
- le compagnon était coupé net par une ligne droite ;
- l'eau était presque invisible ;
- la mousse se posait sur son visage (au téléphone, le lapin n'avait plus de visage) et sur la paroi ;
- le bain de la flamme était gris ;
- le halo de la baignoire et son étiquette restaient affichés pendant le bain.

### Ce qui a changé (dessin et mise en scène, aucune règle)

- **Une baignoire en deux couches**, vue un peu d'en haut (`bathroom-back.blade.php`) :
  - un seul rebord ovale, l'ouverture dedans, le bassin et la surface de l'eau ;
  - tant que le compagnon est dans la baignoire, l'avant de la baignoire est redessiné **par-dessus** lui
    (`bathroom-front.blade.php`, calque `.room-tub-front`) : l'eau devant lui, le rebord avant et la paroi ;
  - c'est le même dessin au même endroit, donc rien ne saute, et il n'y a plus aucune découpe du compagnon ;
  - le soir, cet avant porte sa propre teinte, découpée sur la baignoire, pour rester raccord avec le fond.
- **L'eau** :
  - turquoise lumineuse, en dégradé, avec deux reflets qui glissent lentement ;
  - une ligne d'eau sur le corps du compagnon et deux cercles qui s'élargissent doucement ;
  - l'eau devant lui est un peu transparente : on devine son corps sous l'eau ;
  - elle monte quand on règle le robinet (le filet d'eau descend jusqu'à la surface) et se vide quand il sort.
- **La flamme** : un sable doré et chaud, en grains, avec de petites étincelles qui scintillent. Sa « mousse » devient des grains
  dorés qui brillent. Les textes disent « sable » (plus de « cendres »).
- **La place de chaque espèce** : chacune est posée pour que l'eau arrive à sa poitrine et que tout son visage reste au-dessus, en
  tenant compte des oreilles du lapin, de la pointe de la flamme et du corps bas du blob (`TUB_SPOT` dans `bath.js`).
- **L'entrée et la sortie** : le compagnon saute par-dessus le rebord avec un arc plus haut. L'avant de la baignoire apparaît (ou
  disparaît) au moment où tout son corps est au-dessus du rebord, donc rien n'est coupé et rien ne surgit. « Arrêter » ou « retour »
  pendant qu'il est dedans : il ressort de la même façon.
- **La mousse** : elle se place sur l'eau devant le compagnon, sur le haut de sa tête (ou ses oreilles) et sur ses épaules au bord
  de l'eau. Jamais sur son visage, jamais sur la paroi ni dans la pièce. Sa taille suit l'écran.
- **Pendant le bain** : plus de halo ni d'étiquette sur la baignoire, du premier geste jusqu'au séchage.
- **Mode réduit** : l'eau, le sable et la mousse sont là, sans mouvement (pas de reflets mobiles, ni de cercles, ni de scintillement).

### Défaut réel trouvé en préparant les films, corrigé

Le premier toucher de la baignoire, en entrant dans la salle de bain, ne faisait rien pendant 3,5 s : le petit salut du compagnon
après la porte gardait la main. Le bain passe maintenant devant ce salut, comme la brosse le faisait déjà (`pet/view.js`). Il ne
reste que la fin du passage de la porte (0,9 s au pire, mesuré).

### Vérifié

- **Souris et toucher** : `bathroom.mjs`, complété de deux contrôles (l'avant de la baignoire sur le compagnon sans découpe ; la
  mousse jamais hors de la baignoire). Il passe pour les cinq espèces en 1280, en 390 (toucher), 812x375 (toucher), 1920, et en mode
  réduit.
- **Manette et clavier** : `bath-pad.mjs` (nouveau), le bain complet à la patte. Il vérifie à chaque étape :
  - l'avant de la baignoire seulement quand le compagnon est dedans, sans découpe ;
  - l'eau à sa poitrine ;
  - la mousse dans la baignoire ;
  - l'eau turquoise, ou le sable et ses étincelles pour la flamme ;
  - aucun halo pendant le séchage ;
  - le serveur qui nettoie à la fin ;
  - « retour » pendant qu'il est dedans : il ressort sans rien nettoyer.

  Il passe à la manette et au clavier, sur cinq espèces, en 1024, 1280 et 1920, et en mode réduit.
- **Films avant et après** (`bain/`) : les cinq espèces en 1280, le soir (chat et flamme), au téléphone (390), en paysage (812x375),
  en mode réduit, et le bain complet à la manette. La planche `comparatif-avant-apres-mousse.png` montre les cinq espèces avant et
  après.
- **Régression** :

  | Test | Résultat |
  |---|---|
  | `pad` (manette) | 72/72 |
  | `pad` (clavier) | 56/56 |
  | `interruptions` | 26/26 |
  | `drag` (souris) | 42/42 |
  | `drag` (toucher en 390) | 42/42 |
  | `placements` | 39/39 |
  | `director` | 26/26 |
  | `doors` | 37/37 |
  | `illness` | 10/10 |
  | `activities` | 14/14 |
  | `feeding` | 9/9 |
  | `journey` (1280) | 27/27 |
  | `journey` (390) | 27/27 |
  | `states` | 10/10 |
  | `enchainements` | 24/24 |
  | tests serveur | 244/244 |
  | build de production | réussi |
  | `finish` | 16/17 : la caresse, l'intermittent ancien du suivi (point 13), étranger au bain, **non réglé** et pas relancé pour le faire passer |

**Niveau atteint** : 3 (agréable) pour le bain, vu en mouvement avec les cinq espèces, les quatre moyens de contrôle, le jour et le
soir.

**Restent à vérifier ou ouverts** :
- pas de film « avant » du soir : le constat du 16 décembre (`constat-bain-kitty-1280.png`) en tient lieu ;
- les taches de saleté restent visibles un instant après « tout propre » (comportement ancien, inchangé) ;
- le passage de la porte (moins d'une seconde) pendant lequel un toucher attend (suivi, point 14) ;
- la table de la salle de jeux (point 11) et la caresse (point 13) : toujours ouvertes ;
- une vraie manette et un vrai téléphone.
