// Se déplacer dans la maison : aller dans une pièce quand l'animal est libre, la demande du joueur (liste des pièces, touches),
// passer une porte avec l'animal, revenir à la pièce précédente avec « retour », et la pastille qui dit où l'on est.
//
// Entrées : getHouse() (la maison, house/house.js, créée plus tard par game.js), la session (état de l'animal), la vue de
//           l'animal et le directeur des activités (house/director.js), seul juge de ce qui peut se faire maintenant.
// Ce qu'il change : la pièce affichée (house.go), les battants des portes (house/doors.js), la classe is-refused d'un bouton
//           de pièce refusé, la pastille .hud-room (icône, couleur, libellé) ; registerBackLayer() inscrit la couche
//           « pièce » dans la pile du « retour » (ui/back.js).
// Sorties : createRoomNavigation() renvoie goWhenFree, refuseGesture, leadTo, requestRoom, walkThroughDoor, recordVisit,
//           registerBackLayer et showPlace.
// Dépendances : house/rooms.js (doorX), house/doors.js (openLeaf), icons.js, ui/back.js.
import { refreshIcons } from '../shared/icons.js';
import * as backStack from '../ui/back.js';
import { doorX } from '../house/rooms.js';
import { openLeaf } from '../house/doors.js';

const WAIT_STEP_MS = 150;
const MAX_WAIT_STEPS = 54;             // 54 × 150 ms : on attend au plus 8 secondes que l'animal ait fini son geste
const DOOR_MAT_Y = 532;                // l'animal s'arrête devant la porte, sur son paillasson
const MAX_TRAIL_LENGTH = 12;           // les pièces visitées dont « retour » se souvient

// L'apparence de la pastille de chaque pièce : icône Lucide et couleur
const ROOM_LOOK = {
  bedroom: ['bed-double', '#b7a4ea'],
  kitchen: ['chef-hat', '#f2a65a'],
  bathroom: ['bath', '#7ec3e6'],
  playroom: ['puzzle', '#f6c445'],
  garden: ['flower-2', '#8fd09a'],
};

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export function createRoomNavigation({ getHouse, session, petView, director }) {
  const roomChip = document.querySelector('.hud-room');
  const roomTrail = [];                // les pièces d'où l'on vient, pour « retour »
  let goingBack = false;               // « retour » est en cours : la pièce quittée n'entre pas dans la trace

  const petIsAwake = () => session.isAlive() && !session.isSleeping();

  // ---- Aller dans une pièce ----

  function mustWaitBeforeLeaving() {
    return petIsAwake() && (!petView.canLeave() || getHouse().moving);
  }

  /**
   * Va dans une pièce dès que l'animal a fini ce qu'il fait (un repas, une entrée dans la pièce). Le directeur a déjà dit oui :
   * on attend seulement la fin du geste de l'animal.
   */
  async function goWhenFree(room) {
    for (let step = 0; step < MAX_WAIT_STEPS && mustWaitBeforeLeaving(); step += 1) {
      await wait(WAIT_STEP_MS);
    }
    if (!petIsAwake()) return false;
    return getHouse().go(room, { force: true });
  }

  /** Une demande refusée par le directeur se voit par un geste : l'animal regarde le joueur, l'objet frissonne. */
  function refuseGesture(activityName) {
    return director.run(activityName, 'engaged', async () => {});
  }

  /**
   * Un soin du dock (ou la santé) mène à sa pièce : ce qui se passe cède (une visite, une promenade de l'animal) ou se ferme
   * (un panneau ouvert : rien n'est utilisé) ; une activité engagée (le bain, la brosse, la balle, le memory, une porte)
   * refuse, par un geste. Vrai une fois arrivé.
   */
  async function leadTo(room) {
    if (getHouse().current === room) return true;
    if (!director.leaveRoom()) {
      refuseGesture(`to-${room}`);
      return false;
    }
    return goWhenFree(room);
  }

  /**
   * Le joueur demande une pièce (liste des pièces, touche). Un animal endormi n'est pas dérangé : le bouton résiste un peu et
   * l'animal remue. Un animal occupé (il mange, il entre) finit d'abord, puis on se déplace, sans message.
   */
  async function requestRoom(roomId, roomButton) {
    if (!session.isAlive() || roomId === getHouse().current) return;
    if (session.isSleeping()) {
      shakeButton(roomButton);
      petView.react('asleep');
      return;
    }
    // le directeur : une visite ou une promenade est annulée (l'animal descend proprement), un panneau ouvert est fermé (rien
    // n'est utilisé) ; une activité engagée (une porte, le bain, la brosse, la balle, le memory, un repas servi) refuse
    if (!director.leaveRoom()) {
      shakeButton(roomButton);
      petView.glance(0);
      return;
    }
    await goWhenFree(roomId);
  }

  /** Le bouton de la pièce refusée frissonne (la classe est retirée puis remise pour relancer l'animation CSS). */
  function shakeButton(roomButton) {
    if (!roomButton) return;
    roomButton.classList.remove('is-refused');
    void roomButton.offsetWidth;       // force le navigateur à recalculer : sans cela l'animation ne repartirait pas
    roomButton.classList.add('is-refused');
  }

  // ---- Les portes ----

  /**
   * La porte d'une pièce : l'animal y va, la porte tourne sur ses gonds, puis le retour à la chambre (un fondu doux) et
   * l'animal entre de l'autre côté. Rien ne se passe si l'animal est occupé ou endormi (les portes du plan sont estompées).
   */
  async function walkThroughDoor(room) {
    if (!session.isAlive()) return;
    if (session.isSleeping()) return petView.react('asleep');
    // passer une porte est « engagé » : rien d'autre ne commence pendant ce temps (une balançoire touchée en chemin est refusée),
    // et ce qui se passait (une visite, une promenade) est remplacé. La pièce ne change que si l'animal est vraiment passé.
    await director.run('door', 'engaged', (activity) => goThroughDoor(room, activity));
  }

  async function goThroughDoor(room, activity) {
    const arrived = await petView.walkTo({ x: doorX(room), y: DOOR_MAT_Y });
    if (arrived === false || !activity.alive()) return;
    await openLeaf(`#door-${room}`);                    // les deux battants
    await petView.exitThrough();                        // il entre dans l'embrasure et s'efface dans le couloir
    // la porte est terminée dès que la chambre est affichée : la fin du fondu et l'entrée de l'animal ne retiennent plus le
    // directeur (la liste des pièces les attend alors, goWhenFree, au lieu de refuser)
    const move = getHouse().go('bedroom', { force: true });
    await waitUntilRoomLeft(room, move);
  }

  /** Se résout dès que la pièce affichée n'est plus `room`, ou quand le déplacement est fini. */
  function waitUntilRoomLeft(room, move) {
    return new Promise((resolve) => {
      const finish = () => {
        clearInterval(watcher);
        resolve();
      };
      const watcher = setInterval(() => {
        if (getHouse().current !== room) finish();
      }, 40);
      move.then(finish);
    });
  }

  // ---- « Retour » sans rien d'ouvert, ailleurs que dans la chambre : la pièce d'où l'on vient (la trace), sinon la chambre ----

  /** Appelée à chaque changement de pièce : la pièce quittée entre dans la trace (sauf pendant un « retour »). */
  function recordVisit(fromRoom, toRoom) {
    if (goingBack || !fromRoom || fromRoom === toRoom) return;
    roomTrail.push(fromRoom);
    if (roomTrail.length > MAX_TRAIL_LENGTH) roomTrail.shift();
  }

  async function goBackToPreviousRoom() {
    const house = getHouse();
    while (roomTrail.length && roomTrail.at(-1) === house.current) roomTrail.pop();
    const destination = roomTrail.at(-1) ?? 'bedroom';
    goingBack = true;
    try {
      await requestRoom(destination);
    } finally {
      goingBack = false;
    }
    if (house.current === destination && roomTrail.at(-1) === destination) roomTrail.pop();
  }

  function canGoBack() {
    const house = getHouse();
    return !!house && house.current !== 'bedroom' && session.isAlive() && !house.moving;
  }

  function registerBackLayer() {
    backStack.layer({
      name: 'pièce',
      rank: backStack.RANK.ROOM,
      isOpen: canGoBack,
      closing: () => goingBack,          // pendant que l'animal va à la porte, un deuxième appui est absorbé
      close: goBackToPreviousRoom,
    });
  }

  // ---- La pastille qui dit où l'on est : icône, couleur et nom de la pièce ----

  function showPlace(roomId) {
    if (!roomChip) return;
    const [icon, color] = ROOM_LOOK[roomId] ?? ROOM_LOOK.bedroom;
    roomChip.style.setProperty('--room-c', color);
    roomChip.querySelector('.hud-room-icon').innerHTML = `<i data-lucide="${icon}"></i>`;
    roomChip.setAttribute('aria-label', `Pièce : ${document.getElementById('room-label').textContent}. Changer de pièce`);
    refreshIcons();
  }

  return {
    goWhenFree,
    refuseGesture,
    leadTo,
    requestRoom,
    walkThroughDoor,
    recordVisit,
    registerBackLayer,
    showPlace,
  };
}
