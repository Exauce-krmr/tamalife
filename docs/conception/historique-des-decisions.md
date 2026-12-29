# Historique des décisions de conception

Résumé des notes de travail des phases de développement (supprimées lors du nettoyage du 22 décembre, sauf les quatre documents de
ce dossier). Le code y renvoie encore parfois par leur ancien nom : la décision correspondante est résumée ici.

| Ancienne note | Décision retenue |
|---|---|
| `etape-1-maison`, `etape-1-resultats` | Cinq pièces dans le même cadre, un seul sol ; Tab garde l'accessibilité : l'objet atteint montre la même lueur que le survol, Entrée ou Espace l'utilise. |
| `bloc-B-activites` | Un **directeur d'activités** unique (`house/director.js`) : une activité en remplace une autre proprement ; la place du compagnon devant un objet est **calculée** (`room/floor.js`), jamais écrite à la main. |
| `bloc-C-panneaux` | Les panneaux (listes, menu, carte du nom, choix) partagent **un seul sélecteur** (`ui/selection.js`) quel que soit le périphérique. |
| `bloc-D-entree` | Accueil, connexion, inscription et adoption en scène ; clavier virtuel du jeu (`ui/vkeyboard.js`) pour la manette et le toucher. |
| `prototype-patte`, `diagnostic-patte`, `verification-patte` | La manette et le clavier déplacent une **patte** (pointeur) dans la scène ; un seul pointeur à l'écran ; changement de périphérique sans perte d'état (`pad/devices.js`). |
| `audit-conception`, `audit-artistique`, `audit-finalisation`, `finalisation` | Pas de bouton de soin : un besoin mène au lieu qui y répond ; un objet touchable fait quelque chose de visible, sinon c'est du décor ; les portes ramènent à la chambre, qui est le centre de la maison (la liste des pièces reste le raccourci). |
| `pipeline-rive`, `pixijs-et-rive` | Rive n'est pas utilisé. PixiJS est le moteur des pièces (voir `docs/rendu-graphique.md`). |
| `suivi`, `historique-du-readme`, `bilan-nuit-modernisation` | Suivi de projet et comptes rendus : remplacés par `docs/AI_USAGE.md` (journal) et le README. |
