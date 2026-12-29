// Ce que font les objets des pièces quand le joueur les touche, et lesquels méritent d'être signalés maintenant.
// Dans la chambre, chaque objet équivaut à son bouton (la gamelle nourrit, la balle fait jouer, le lit couche). Dans les autres
// pièces, quelques objets font quelque chose de réel (gamelle, frigo, baignoire, table, porte) ; les autres font venir l'animal.
//
// Entrées : le cadre de la pièce, l'élément de l'animal, le catalogue des objets, la session, la vue de l'animal, le directeur
//           des activités (il dit ce qui peut se faire maintenant), les soins (game/cares.js), la navigation (les portes),
//           focusRoom() (caméra du téléphone) et `rooms`, des fonctions vers les modules créés plus tard par game.js
//           (activités de la salle de jeux et du jardin, cuisine, salle de bain, memory).
// Ce qu'il change : rien directement ; il déclenche les soins, les panneaux et les activités, et envoie au serveur les objets
//           regardés (interact 'object').
// Sorties : createRoomObjects() renvoie bedroomZoneDefinitions, useBedroomObject, useRoomObject, glanceAt, updateHints.
// Dépendances : aucune importation : tout arrive par les paramètres.

/** Ce que lance chaque objet, pour le directeur : un panneau (il s'ouvre), une activité engagée, ou une visite (par défaut). */
const OBJECT_KIND = {
  fridge: 'panel', bowl: 'panel', board: 'panel', shelf: 'panel', cabinet: 'panel', bed: 'panel', kibble: 'panel',
  tub: 'engaged', brush: 'engaged', table: 'engaged', ball: 'engaged',
};

// Dans ces pièces, les objets sont des activités (room/activities.js), sauf la table du memory
const ACTIVITY_ROOMS = ['playroom', 'garden'];

export function createRoomObjects({ roomFrame, petElement, items, session, petView, director, cares, navigation, focusRoom, rooms }) {
  const petIsAwake = () => session.isAlive() && !session.isSleeping();

  /** Les objets touchables de la chambre, avec les jouets achetés (dessinés dans la pièce). */
  function bedroomZoneDefinitions() {
    const ownedToyKeys = Object.keys(session.getState().inventory).filter((itemKey) => items[itemKey]?.category === 'toy');
    return [
      { name: 'bowl', selector: '#room-bowl', verb: 'Nourrir', label: 'Gamelle : nourrir ton animal' },
      { name: 'ball', selector: '#room-ball', verb: 'Jouer', label: 'Balle : jouer avec ton animal' },
      { name: 'blocks', selector: '#room-blocks', verb: 'Jouer', label: 'Cubes' },
      { name: 'plush', selector: '#room-plush', verb: 'Câliner', label: 'Peluche' },
      { name: 'bed', selector: '#room-bed', label: 'Lit : coucher ton animal' },
      ...ownedToyKeys.map((itemKey) => ({
        name: `toy:${itemKey}`,
        selector: `#room-toy-${itemKey}`,
        label: `${items[itemKey].name} : jouer avec ton animal`,
      })),
    ];
  }

  /** Les objets de la chambre : chacun fait la même chose que son bouton. */
  function useBedroomObject(name) {
    focusRoom();                       // (téléphone : toute la pièce est montrée pendant une activité)
    if (!session.isAlive()) return;
    const isToy = name.startsWith('toy:');
    const kind = isToy ? 'visit' : OBJECT_KIND[name] ?? 'visit';
    if (!session.isSleeping() && !director.allows(kind)) return navigation.refuseGesture(name);
    director.yieldNow();
    if (name === 'bed') return useBed();
    if (session.isSleeping()) return petView.react('asleep');
    if (isToy) return cares.send('play', name.slice(4));    // un jouet de la boutique : jouer avec (il n'est pas consommé)
    if (name === 'bowl') return cares.goFeed();             // la gamelle de la chambre mène aussi à la cuisine
    if (name === 'ball') return cares.startFetch();         // la balle : le jeu du rapport, tout de suite, sans question
    petView.visit('toys');                                  // cubes, peluche : l'animal va voir
    session.interact('object', { object: name });
  }

  /** Le lit : coucher l'animal ; endormi, le réveiller est un choix délibéré (il perd la fin de son sommeil). */
  function useBed() {
    if (!session.isSleeping()) return cares.openCarePicker('sleep', 'bed');
    return cares.askWake();
  }

  /** Renvoie la fonction appelée quand un objet de `room` est touché (cuisine, salle de bain, salle de jeux, jardin). */
  function useRoomObject(room) {
    return (name) => useObjectOfRoom(room, name);
  }

  function useObjectOfRoom(room, name) {
    if (name !== 'door') focusRoom();
    if (!session.isAlive()) return;
    if (name === 'door') return navigation.walkThroughDoor(room);
    if (session.isSleeping()) return;
    const isActivity = ACTIVITY_ROOMS.includes(room) && name !== 'table';
    if (isActivity) return rooms.useActivity(name);
    if (!director.allows(OBJECT_KIND[name] ?? 'visit')) return navigation.refuseGesture(name);
    director.yieldNow();                                    // une visite ou une promenade de l'animal cède la place
    switch (name) {
      case 'bowl':
      case 'fridge':
        return rooms.openFridge();                          // nourrir est l'activité de la cuisine
      case 'board':
        return rooms.hintBoard();
      case 'tub':
        return cares.startBath();
      case 'shelf':
        return rooms.openShelf();
      case 'cabinet':
        return rooms.openCabinet();
      case 'brush':
        return cares.brushWith('brush');
      case 'table':
        return rooms.openMemoryGame();                      // le memory se joue à la table de la salle de jeux
    }
  }

  /** Le pointeur est sur un objet : l'animal y jette un coup d'œil (-1 tout à gauche, 1 tout à droite). */
  function glanceAt(name, isHovered, zoneElement) {
    if (!isHovered || !petIsAwake()) return;
    const frameRect = roomFrame.getBoundingClientRect();
    const zoneRect = zoneElement.getBoundingClientRect();
    const petRect = petElement.getBoundingClientRect();
    const horizontalGap = (zoneRect.left + zoneRect.width / 2) - (petRect.left + petRect.width / 2);
    petView.glance(Math.max(-1, Math.min(1, horizontalGap / (frameRect.width / 3))));
  }

  /**
   * Les objets qui valent la peine d'être touchés maintenant (une douce pulsation, rien n'est obligatoire) : la gamelle quand
   * il a faim, la balle quand il s'ennuie, le lit quand il est fatigué, la pharmacie quand il est malade...
   */
  function updateHints(zonesByRoom) {
    const { pet, illness } = session.getState();
    const isHungry = pet.hunger < 45;
    const isBored = pet.happiness < 50 && pet.energy >= 30;
    const isTired = pet.energy < 35;
    const isDirty = pet.cleanliness < 40;
    const usefulObjects = {
      bedroom: [isHungry && 'bowl', isBored && 'ball', isTired && 'bed'],
      kitchen: [isHungry && 'bowl'],
      bathroom: [illness?.active && 'cabinet', isDirty && 'tub'],
      playroom: [isBored && 'table'],
    };
    Object.entries(zonesByRoom).forEach(([room, zones]) => {
      const hintedNames = petIsAwake() ? (usefulObjects[room] || []).filter(Boolean) : [];
      zones.setHints(hintedNames);
    });
  }

  return { bedroomZoneDefinitions, useBedroomObject, useRoomObject, glanceAt, updateHints };
}
