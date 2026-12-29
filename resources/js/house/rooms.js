// Les cinq pièces de la maison et ce qu'on peut toucher dans chacune.
//
// Reçoit : rien (données fixes).
// Modifie : rien.
// Renvoie : ROOMS (la liste des pièces), DOOR_X et doorX() (la position des portes), ROOM_ZONES (les objets touchables).
// Dépend de : rien, mais doit rester cohérent avec les dessins de app/views/components/house/*.blade.php (et
// room.blade.php pour la chambre) : une image de 800 x 600 par pièce, toutes avec le MÊME sol, pour que l'animal marche
// de la même façon partout (resources/js/pet/body/motion.js) et que ses emplacements (SPOTS) conviennent à chaque pièce.
//
//   id      le nom utilisé dans la page (data-room) et dans le code
//   zones   les objets touchables : name, selector (dans le dessin de la pièce), verb (le mot à côté de la patte),
//           label (lu par les lecteurs d'écran et affiché au survol), fx (le petit mouvement de l'objet : squash, wobble,
//           door, swing, bob, roll, lid, flutter), spot (où l'animal va regarder : un nom de SPOTS de motion.js).
//           Les objets qui font quelque chose de réel sont gérés dans game.js (useObject).
//   hosts   les actions du dock dont cette pièce est le lieu (le dock y envoie le joueur quand il est ailleurs)

export const ROOMS = [
  { id: 'bedroom',  label: 'Chambre',        icon: 'bed-double', hosts: ['sleep', 'play'] },
  { id: 'kitchen',  label: 'Cuisine',        icon: 'chef-hat',   hosts: ['feed'] },
  { id: 'bathroom', label: 'Salle de bain',  icon: 'bath',       hosts: ['clean'] },
  { id: 'playroom', label: 'Salle de jeux',  icon: 'puzzle',     hosts: [] },
  { id: 'garden',   label: 'Jardin',         icon: 'flower-2',   hosts: [] },
];

/**
 * Le milieu de la porte de chaque pièce (en unités de la pièce). Celle de la cuisine est décalée à droite, loin du four
 * (voir $dx dans door.blade.php).
 */
export const DOOR_X = { kitchen: 710, bathroom: 710 };
export const doorX = (room) => DOOR_X[room] ?? 690;

/** La porte dessinée dans une pièce : elle ramène toujours à la chambre. */
function doorZoneOf(room) {
  return { name: 'door', selector: `#door-${room}`, verb: 'Sortir', label: 'Porte : retour à la chambre', fx: 'none' };
}

/**
 * Les zones des pièces autres que la chambre (la chambre garde sa propre liste dans game.js : ses objets font des choses réelles).
 * RÈGLE (phase K) : seul ce qui FAIT quelque chose est touchable. Une décoration (placards, miroir, étagères, jouets sur
 * une étagère, fleurs...) est seulement dessinée : pas d'anneau, pas de curseur en main, pas de clic, pour que rien n'ait
 * l'air utilisable sans l'être. Sa vie ambiante (vapeur, feuilles, bulles, robinet qui goutte) n'est pas un clic non plus.
 *   cuisine        gamelle et frigo -> le repas, planche et sac de croquettes -> ses recettes, porte -> retour à la chambre
 *   salle de bain  baignoire -> le bain, étagère -> brosses, pharmacie -> les soins, brosse au sol -> brossage, porte
 *   salle de jeux  table -> le jeu de mémoire, cheval / train / lettres -> un jeu avec le jouet, coussin -> repos, porte
 *   jardin         papillon (poursuite), fleurs, mare, arbre, balançoire (l'animal s'assoit et se balance), arrosoir,
 *                  champignons (resources/js/room/activities.js), porte
 */
export const ROOM_ZONES = {
  kitchen: [
    { name: 'bowl', selector: '#kitchen-bowl', verb: 'Nourrir', label: 'Gamelle : nourrir ton animal', fx: 'none' },
    { name: 'fridge', selector: '#kitchen-fridge', verb: 'Ouvrir', label: 'Frigo : ouvrir', fx: 'none' },
    { name: 'board', selector: '#kitchen-board', verb: 'Préparer', label: 'Planche à découper : préparer un aliment', fx: 'none' },
    { name: 'kibble', selector: '#kitchen-kibble', verb: 'Prendre', label: 'Croquettes : prendre le sac', fx: 'none' },
    doorZoneOf('kitchen'),
  ],
  bathroom: [
    { name: 'tub', selector: '#bath-tub', verb: 'Baigner', label: 'Baignoire : donner un bain', fx: 'none' },
    { name: 'shelf', selector: '#bath-shelf', verb: 'Ouvrir', label: 'Étagère de soins : brosses et savons', fx: 'none' },
    { name: 'cabinet', selector: '#bath-cabinet', verb: 'Ouvrir', label: 'Pharmacie : ouvrir', fx: 'none' },
    { name: 'brush', selector: '#bath-brush', verb: 'Brosser', label: 'Brosse : brosser ton animal', fx: 'none' },
    doorZoneOf('bathroom'),
  ],
  playroom: [
    { name: 'table', selector: '#play-table', verb: 'Jouer', label: 'Table de jeu : jeu de mémoire', fx: 'none' },
    { name: 'horse', selector: '#play-horse', verb: 'Jouer', label: 'Cheval à bascule : jouer', fx: 'none' },
    { name: 'train', selector: '#play-train', verb: 'Faire rouler', label: 'Petit train : le faire rouler', fx: 'none' },
    { name: 'letters', selector: '#play-letters', verb: 'Jouer', label: 'Lettres : jouer', fx: 'none' },
    { name: 'cushion', selector: '#play-cushion', verb: 'Se reposer', label: 'Coussin : se reposer', fx: 'none' },
    doorZoneOf('playroom'),
  ],
  garden: [
    // Le papillon est petit et bouge : une marge plus large le rend facile à toucher au doigt.
    { name: 'butterfly', selector: '#gar-butterfly', verb: 'Suivre', label: 'Papillon : le suivre', fx: 'none', pad: 26 },
    { name: 'flowers', selector: '#gar-flowers', verb: 'Sentir', label: 'Fleurs : les sentir', fx: 'none' },
    { name: 'pond', selector: '#gar-pond', verb: 'Regarder', label: 'Mare : regarder les poissons', fx: 'none' },
    { name: 'tree', selector: '#gar-tree', verb: 'Se reposer', label: 'Arbre : se reposer à l\'ombre', fx: 'none' },
    { name: 'swing', selector: '#gar-swing', verb: 'Se balancer', label: 'Balançoire : il monte dessus', fx: 'none' },
    { name: 'can', selector: '#gar-can', verb: 'Arroser', label: 'Arrosoir : arroser les fleurs', fx: 'none' },
    { name: 'mushrooms', selector: '#gar-mushrooms', verb: 'Observer', label: 'Champignons : les observer', fx: 'none' },
    doorZoneOf('garden'),
  ],
};
