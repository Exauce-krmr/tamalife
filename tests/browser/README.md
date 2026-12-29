# Tests et outils dans le navigateur

Chromium (celui du cache de Playwright, sans interface) est piloté par le protocole DevTools, **sans dépendance** :
`lib/browser.mjs` ouvre le navigateur, crée des comptes de test, clique, touche, appuie sur des touches, prend des captures.
Les captures et films vont dans `tests/browser/out/` (ignoré, régénéré à chaque lancement).

Prérequis : le jeu tourne (`docker compose up -d`, http://localhost:8080). Chaque script crée **ses propres comptes de test**.
Sans carte graphique, PixiJS dessine en Canvas 2D (choix automatique, `resources/js/scene/stage.js`) ; avec
`TAMA_CHROME_FLAGS="--enable-gpu --ignore-gpu-blocklist --use-angle=vulkan --enable-features=Vulkan"`, Chromium utilise la vraie
carte graphique.

## Les dossiers

```
tests/browser/
├── lib/        les outils communs : browser.mjs (Chromium), fake-pad.mjs (la fausse manette), film.mjs (les films)
├── journeys/   les parcours du joueur : compte, entrée, adoption, enchaînements, interruptions, états, maladie
├── rooms/      les pièces et leurs objets : cuisine, aliments, salle de bain, activités, portes, décor, places de l'animal
├── devices/    les appareils : manette simulée ou réelle, clavier, patte, prendre et déposer, téléphone couché
├── pet/        l'animal : visages, expressions, dents du lapin, bulles
├── captures/   les outils pour regarder : captures des pièces, des tailles d'écran, des zones, de la documentation
├── perf/       la performance : images par seconde, animations bloquées
└── out/        ce que les scripts produisent (captures, bandes, films)
```

## Scénarios (ils vérifient et affichent `ok` / `FAIL`, puis `nom: réussis/total`)

| Script | Ce qu'il vérifie | Lancement |
|---|---|---|
| `journeys/journey.mjs` | Le parcours complet d'un joueur : compte, adoption, caresse, cuisine, brossage, balle, mémoire, sommeil, boutique, décoration, album, déconnexion | `node tests/browser/journeys/journey.mjs 1280 800 rabbit` ; tactile : `… 844 390 kitty 1` ; mouvement réduit : `… 1280 800 flame 0 rm` |
| `journeys/account.mjs` | Réglages ▸ Compte : mot de passe (refus, changement), suppression en deux étapes | sans argument |
| `journeys/adopt.mjs`, `journeys/entry.mjs` | L'adoption en scène et l'entrée (accueil, connexion, inscription) avec un seul appareil à la fois | sans argument |
| `journeys/director.mjs`, `journeys/interruptions.mjs`, `journeys/enchainements.mjs` | Une activité à la fois, interruptions propres, enchaînements réels | sans argument |
| `journeys/states.mjs`, `journeys/illness.mjs`, `journeys/illness-api.mjs`, `journeys/finish.mjs`, `journeys/first-arrival.mjs` | Ce que le joueur voit selon l'état (endormi, malade, occupé), la maladie, la passe de finition, la première arrivée | sans argument |
| `rooms/kitchen.mjs`, `rooms/foods.mjs`, `rooms/feeding.mjs` | Le frigo, les recettes, chaque aliment (le sac et les besoins changent exactement comme prévu) | sans argument ou `L H espèce` |
| `rooms/bathroom.mjs` | Étagère, brossage, bain en six gestes, pharmacie | `L H espèce` |
| `rooms/activities.mjs` | Les activités de la salle de jeux et du jardin, à la souris | `node tests/browser/rooms/activities.mjs 1280 800 kitty` |
| `rooms/doors.mjs`, `rooms/swing-attach.mjs`, `rooms/pond.mjs`, `rooms/table-clear.mjs`, `rooms/decor.mjs` | Ce qui bouge reste attaché : battants sur leurs gonds, cordes à leur nœud, poisson dans l'eau, table de jeu dégagée ; un tapis acheté apparaît dans la chambre | sans argument |
| `rooms/placements.mjs` | La place de l'animal devant chaque objet | `L H espèce` |
| `devices/pad.mjs`, `devices/pad-pages.mjs` | Tout le jeu à la manette simulée (Xbox, PlayStation, sans disposition standard) ou au clavier ; les pages du site | `node tests/browser/devices/pad.mjs 1280 800 kitty pad` (ou `keys`) |
| `devices/activities-paw.mjs`, `devices/bath-pad.mjs` | Les activités et le bain à la patte de la manette | `L H espèce` |
| `devices/drag.mjs`, `devices/paw.mjs`, `devices/paw-qa.mjs`, `devices/selector.mjs`, `devices/orientation.mjs` | Prendre et déposer, la patte, le changement d'appareil, la sélection des panneaux, le téléphone couché ou debout | sans argument |
| `devices/pad-real.mjs` | Une **vraie** manette branchée (non simulable ici) | branchez une manette, puis `node tests/browser/devices/pad-real.mjs` |
| `pet/teeth.mjs`, `pet/bubbles.mjs`, `pet/expressions.mjs` | Les dents du lapin dans chaque visage ; les bulles près de la tête ; les expressions de la faim, de la fatigue et du sommeil | `pet/expressions.mjs L H espèce` |

Pour une revue complète avant une livraison : `journeys/journey.mjs` (les trois variantes), `journeys/account.mjs`, `devices/pad.mjs`,
`rooms/activities.mjs`, `rooms/kitchen.mjs`, `rooms/feeding.mjs`, `rooms/bathroom.mjs`, `rooms/doors.mjs`, `journeys/adopt.mjs`,
`journeys/entry.mjs`, `journeys/states.mjs`, `journeys/illness.mjs`.

## Outils pour regarder (ils produisent des images, sans verdict)

| Script | Ce qu'il produit |
|---|---|
| `captures/doc-captures.mjs` | Les captures de la documentation (`docs/captures/`, montrées dans le README) |
| `captures/shots.mjs`, `captures/matrix.mjs`, `captures/phone.mjs` | Les cinq pièces à une taille donnée ; huit tailles d'écran (avec la liste des problèmes de mise en page) ; le frigo sur un petit téléphone |
| `captures/zones.mjs`, `captures/geometry.mjs` | Les zones touchables entourées ; la géométrie des objets de chaque pièce |
| `captures/filmstrip.mjs` | Une bande d'images d'un objet qui répond à un clic |
| `pet/faces.mjs`, `pet/strips.mjs` | Les visages des cinq espèces ; les bandes filmées par `pet/expressions.mjs`, assemblées en images |
| `perf/stuck-tweens.mjs` | Les animations bloquées et les lectures de style, espèce par espèce, pièce par pièce |

## Outils communs (`lib/`)

- `browser.mjs` : ouvrir Chromium, comptes de test (`register`, `createPet`), souris, toucher, clavier, captures (`shot`, `capture`,
  `saveGallery`), `sql()` (base du site, comptes de test seulement).
- `fake-pad.mjs` : la fausse manette (remplace `navigator.getGamepads()` avant les scripts de la page).
- `film.mjs` : un film de la page (MP4 et planche d'images, avec ffmpeg).
- Les tests mesurent les objets des pièces **là où PixiJS les dessine** (`window.__tamaScene`, `resources/js/scene/objects.js`).
