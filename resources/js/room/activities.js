// Ce qu'on peut faire dans la salle de jeux et au jardin, et le compagnon qui explore les pièces de lui-même.
//
// Règle : seuls les objets qui réagissent sont touchables. Utiliser un objet est un geste, pas un menu : le compagnon y va, l'objet
// bouge, le compagnon réagit à la manière de son espèce. Ce qui compte pour le jeu n'est pas nouveau :
//   - jouer avec un jouet ou poursuivre le papillon est l'action « jouer » habituelle du serveur, limitée de la même façon
//     (sans énergie ou sans envie de jouer, le jouet bouge quand même et le compagnon s'amuse, mais rien n'est gagné) ;
//   - renifler les fleurs, se reposer sous l'arbre, regarder la mare sont les petits événements d'« autonomie » que le serveur
//     connaît déjà (discover, rest, window), eux aussi limités à quelques-uns par heure.
// Rien ici ne donne de pièces, n'ajoute de jauge ni ne demande quoi que ce soit au joueur.
import gsap from 'gsap';
import { SPOTS, depthScale } from '../pet/body/motion.js';
import { createFloor } from './floor.js';
import { reducedMotion } from '../shared/motion.js';
import { createObjectMotions } from './object-motions.js';
import * as scene from '../scene/objects.js';

const randomBetween = gsap.utils.random;
const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));

/** Le dessin de chaque objet (la place du compagnon devant lui est calculée par room/floor.js d'après son rectangle). */
const OBJECT_DRAWINGS = {
  pond: '#gar-pond', tree: '#gar-tree', flowers: '#gar-flowers', mushrooms: '#gar-mushrooms', can: '#gar-can', butterfly: '#gar-butterfly',
  horse: '#play-horse', train: '#play-train', letters: '#play-letters', cushion: '#play-cushion', table: '#play-table',
  bowl: '#kitchen-bowl', fridge: '#kitchen-fridge', tub: '#bath-tub', brush: '#bath-brush',
};

/** Les objets que le compagnon va voir de lui-même, par pièce. */
const OBJECTS_TO_EXPLORE = {
  playroom: ['horse', 'train', 'letters', 'cushion'],
  garden: ['flowers', 'pond', 'tree', 'mushrooms', 'butterfly', 'can'],
  kitchen: ['bowl', 'fridge'],
  bathroom: ['tub', 'brush'],
};

/** Ce que chaque espèce aime explorer : un poids par objet (1 par défaut). */
const EXPLORING_PREFERENCES = {
  kitty: { butterfly: 3, horse: 1.5, cushion: 2 },
  sprout: { flowers: 3, tree: 2, can: 2 },
  flame: { train: 2, mushrooms: 1.5, pond: 0.3 },
  blob: { pond: 3, can: 2, cushion: 1.5 },
  rabbit: { flowers: 2.5, letters: 1.5, mushrooms: 2 },
};

/** L'événement d'autonomie que le serveur enregistre quand le compagnon va voir un objet de lui-même. */
const AUTONOMY_EVENT_OF_OBJECT = {
  horse: 'toy', train: 'toy', letters: 'toy',
  flowers: 'discover', mushrooms: 'discover', butterfly: 'discover', fridge: 'discover', tub: 'discover',
  tree: 'rest', cushion: 'rest',
  pond: 'window',
};

/** La balançoire du jardin : le point où les cordes sont attachées, leur longueur, l'échelle du compagnon assis, d'où il monte. */
const SWING = { pivot: { x: 221, y: 223 }, ropeLength: 205, petScale: 0.56, approach: { x: 330, y: 506 } };

const EXPLORING_DELAY_SECONDS = { minimum: 16, maximum: 36 };

/**
 * @param roomFrame      le cadre de la pièce
 * @param addSceneSpeck  (options) => une goutte de la scène PixiJS (null pour une pièce en SVG)
 * @param petView        le compagnon (pet/view.js) : marcher, regarder, réagir, se reposer, la balançoire
 * @param director       le directeur d'activités (house/director.js) : une activité à la fois
 * @param getState       () => l'état reçu du serveur
 * @param isSleeping     () => le compagnon dort
 * @param canPlay        () => le serveur accepterait un « jouer » maintenant
 * @param play           () => envoie l'action « jouer » au serveur
 * @param recordAutonomy (eventName) => enregistre un petit événement d'autonomie auprès du serveur
 * @param currentRoomId  () => la pièce affichée
 * @returns { use(objectName), start(), destroy(), explore(), spotFor(objectName), floor }
 */
export function createActivities({ roomFrame, addSceneSpeck, petView, director, getState, isSleeping, canPlay, play, recordAutonomy, currentRoomId }) {
  const motions = createObjectMotions({ roomFrame, currentRoomId, addSceneSpeck });
  const drawingOf = (objectName) => roomFrame.querySelector(OBJECT_DRAWINGS[objectName]);

  let exploringCall = null;
  // L'activité en cours, donnée par le directeur : `isStillRunning()` devient faux quand elle est remplacée ou annulée.
  let runningActivity = null;
  const activityStillRunning = () => !runningActivity || runningActivity.isStillRunning();

  // ---- Où se trouvent les objets, où le compagnon se place ----

  /**
   * Le rectangle d'un dessin dans la pièce, en unités de pièce (null s'il n'est pas affiché).
   * getBBox() ignore les transformations du dessin et de ses groupes : la table de mémoire est déplacée par translate(-74 0),
   * son rectangle était trop à droite (corrigé le 21 décembre). Chaque transformation jusqu'à la pièce est donc appliquée.
   */
  function roomBoxOf(objectNameOrSelector) {
    const drawingElement = roomFrame.querySelector(OBJECT_DRAWINGS[objectNameOrSelector] ?? objectNameOrSelector);
    if (!drawingElement) return null;
    let localBox;
    try {
      localBox = drawingElement.getBBox();
    } catch {
      return null;
    }
    if (!localBox.width) return null;

    let corners = [
      [localBox.x, localBox.y],
      [localBox.x + localBox.width, localBox.y],
      [localBox.x, localBox.y + localBox.height],
      [localBox.x + localBox.width, localBox.y + localBox.height],
    ];
    for (let element = drawingElement; element && element.tagName.toLowerCase() !== 'svg'; element = element.parentElement) {
      const matrix = element.transform?.baseVal?.consolidate?.()?.matrix;
      if (matrix) corners = corners.map(([x, y]) => [matrix.a * x + matrix.c * y + matrix.e, matrix.b * x + matrix.d * y + matrix.f]);
    }
    const xs = corners.map((corner) => corner[0]);
    const ys = corners.map((corner) => corner[1]);
    return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
  }

  function centerOf(drawingElement) {
    const drawingBox = drawingElement.getBBox();
    return { x: drawingBox.x + drawingBox.width / 2, y: drawingBox.y + drawingBox.height / 2 };
  }

  /** Les dessins devant le compagnon dans cette pièce : ils peuvent le cacher (room/floor.js en tient compte). */
  function foregroundObjects() {
    const frontDrawing = roomFrame.querySelector(`svg[data-room-layer="${currentRoomId()}"].room-front`);
    if (!frontDrawing) return [];
    return [...frontDrawing.children]
      .filter((childElement) => childElement.id)
      .map((childElement) => {
        const roomBox = roomBoxOf('#' + childElement.id);
        return roomBox ? { ...roomBox, layer: 'front' } : null;
      })
      .filter(Boolean);
  }

  const floor = createFloor({
    room: currentRoomId,
    boxOf: roomBoxOf,
    body: () => petView.bodySize(),
    scaleAt: depthScale,
    species: () => getState().pet.species,
    objects: foregroundObjects,
  });
  petView.setFloor(floor);

  /** La place du compagnon pour un objet : à côté, à sa profondeur, l'objet et le compagnon visibles (room/floor.js). */
  function spotFor(objectName) {
    return floor.placeFor(objectName, roomBoxOf(objectName)) ?? { x: 400, y: 540, face: 0 };
  }

  /** Le compagnon marche jusqu'à une place puis regarde l'objet. Faux si la marche a été interrompue. */
  async function walkTo(spot, walkOptions) {
    SPOTS.poi = spot;
    // la marche contourne la mare (room/floor.js, pour toutes les marches)
    const arrived = await petView.walkTo(spot, walkOptions);
    if (arrived === false || !activityStillRunning()) return false;
    if (spot.face) petView.glance(spot.face);
    return true;
  }

  /** Un vrai jeu : l'action « jouer » du serveur s'il l'accepte, sinon le plaisir du jeu sans effet. Rien une fois annulé. */
  async function enjoyTheGame() {
    if (!activityStillRunning()) return;
    if (canPlay()) {
      await play();
      return;
    }
    petView.react('welcome');
  }

  // ---- Ce que fait chaque objet quand on le touche ----
  // (le jouet répond une fois le compagnon arrivé et tourné vers lui, pas avant)

  const OBJECT_ACTIVITIES = {
    async horse() {
      if (!(await walkTo(spotFor('horse')))) return;
      await motions.moveOnItsBase(drawingOf('horse'), { rotation: 11 }, { duration: 0.45, repeat: 3 });
      await enjoyTheGame();
    },

    async train() {
      if (!(await walkTo(spotFor('train')))) return;
      await motions.moveOnItsBase(drawingOf('train'), { x: 70 }, { duration: 0.9, repeat: 1, ease: 'power1.inOut', pivot: 'center' });
      await enjoyTheGame();
    },

    async letters() {
      if (!(await walkTo(spotFor('letters')))) return;
      await motions.moveOnItsBase(drawingOf('letters'), { y: -14 }, { duration: 0.22, repeat: 3, ease: 'power2.out' });
      await enjoyTheGame();
    },

    async cushion() {
      if (!(await walkTo(spotFor('cushion')))) return;
      petView.relax(2800);
      await motions.moveOnItsBase(drawingOf('cushion'), { scaleY: 0.82, scaleX: 1.06 }, { duration: 0.3, repeat: 2 });
      if (activityStillRunning()) recordAutonomy('rest');
    },

    /** Le papillon s'envole d'un point à l'autre ; le compagnon le poursuit, puis il revient à sa place. */
    async butterfly() {
      const fluttering = drawingOf('butterfly').querySelector('.gar-flit');
      const heldInScene = scene.holdDrawing(fluttering);
      if (!heldInScene) fluttering?.style.setProperty('animation', 'none');
      if (reducedMotion()) {
        await enjoyTheGame();
        return;
      }

      const homePoint = centerOf(fluttering);
      for (let flight = 0; flight < 3; flight++) {
        const landing = { x: randomBetween(240, 600), y: randomBetween(260, 400) };
        scene.to(fluttering, { x: landing.x - homePoint.x, y: landing.y - homePoint.y, duration: 0.8, ease: 'sine.inOut' });
        const caughtUp = await walkTo({ x: clamp(landing.x, 150, 660), y: 556 });
        if (!caughtUp) break;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }

      const returnToFluttering = () => {
        if (scene.releaseDrawing(fluttering)) return;
        gsap.set(fluttering, { clearProps: 'transform' });
        fluttering.style.removeProperty('animation');
      };
      scene.to(fluttering, { x: 0, y: 0, duration: 1.2, ease: 'sine.inOut', onComplete: returnToFluttering });
      if (activityStillRunning()) await enjoyTheGame();
    },

    async flowers() {
      const flowerBed = drawingOf('flowers');
      if (!(await walkTo(spotFor('flowers')))) return;
      motions.nudgePlants(flowerBed.querySelectorAll('.room-leaf'));
      petView.react('welcome');
      motions.sprinkle(centerOf(flowerBed), ['#f4a6b8', '#ffe27a', '#fff'], 7);
      recordAutonomy('discover');
    },

    /** Il regarde l'eau depuis la rive (jamais de marche dans la mare). */
    async pond() {
      const pondDrawing = drawingOf('pond');
      if (!(await walkTo(spotFor('pond')))) return;
      const pondCenter = centerOf(pondDrawing);
      motions.sprinkle({ x: pondCenter.x, y: pondCenter.y - 6 }, ['#bfe6f5', '#fff'], 8, 20);
      recordAutonomy('window');
    },

    /** Un vrai jeu : il monte sur la balançoire et se balance (pet/view.js), puis l'action « jouer » si le serveur l'accepte. */
    async swing() {
      const swingDrawing = roomFrame.querySelector('#gar-swing .gar-swing-in');
      const rode = await petView.swing({ el: swingDrawing, pivot: SWING.pivot, length: SWING.ropeLength, s: SWING.petScale, approach: SWING.approach });
      if (rode && activityStillRunning()) await enjoyTheGame();
    },

    async tree() {
      if (!(await walkTo(spotFor('tree')))) return;
      petView.relax(3000);
      recordAutonomy('rest');
    },

    /** Il renifle les champignons : les chapeaux s'écrasent un peu et lâchent une petite bouffée de spores pâles. */
    async mushrooms() {
      if (!(await walkTo(spotFor('mushrooms')))) return;
      const squash = motions.moveOnItsBase(drawingOf('mushrooms'), { scaleY: 0.88 }, { duration: 0.18, repeat: 2 });
      const mushroomsBox = roomBoxOf('mushrooms');
      if (mushroomsBox) {
        const capsPoint = { x: (mushroomsBox.x1 + mushroomsBox.x2) / 2, y: mushroomsBox.y1 + 4 };
        motions.sprinkle(capsPoint, ['#fff6e8', '#f8dbe2', '#fffaf1'], 7, 16);
      }
      await squash;
      if (activityStillRunning()) petView.react('welcome');
    },

    /**
     * L'arrosoir bascule et verse sur l'herbe, puis les fleurs du jardin se balancent, rafraîchies (chacune sur son pied :
     * déplacer tout le parterre le décollerait du sol).
     */
    async can() {
      if (!(await walkTo(spotFor('can')))) return;
      await motions.tipWateringCan(drawingOf('can'));
      if (!activityStillRunning()) return;
      motions.nudgePlants(roomFrame.querySelectorAll('svg[data-room-layer="garden"] .room-leaf'));
      const flowersBox = roomBoxOf('flowers');
      if (flowersBox) {
        const aboveTheFlowers = { x: (flowersBox.x1 + flowersBox.x2) / 2, y: flowersBox.y1 + 6 };
        motions.sprinkle(aboveTheFlowers, ['#8fd3f4', '#bfe6f5', '#fff'], 6, 40);
      }
      if (activityStillRunning()) petView.react('welcome');
    },
  };

  /** Le joueur touche un objet de la salle de jeux ou du jardin : une « visite » pour le directeur (une autre demande la remplace). */
  async function use(objectName) {
    const runActivity = OBJECT_ACTIVITIES[objectName];
    if (!runActivity || isSleeping()) return false;
    return director.run(objectName, 'visit', async (activity) => {
      runningActivity = withStillRunning(activity);
      // la marche, le repos ou la balançoire s'arrêtent tout de suite, proprement
      activity.onCancel(() => petView.cancelActivity());
      try {
        await runActivity();
      } finally {
        if (runningActivity?.source === activity) runningActivity = null;
      }
      return true;
    });
  }

  // ---- Le compagnon explore la pièce de lui-même, de temps en temps ----

  function isFreeToExplore() {
    return !director.busy() && !isSleeping() && getState().pet.alive && petView.canLeave() && !document.hidden;
  }

  /** Choisit un objet de la pièce au hasard, en tenant compte de ce que l'espèce préfère. */
  function chooseObjectToExplore(roomId) {
    const objectNames = OBJECTS_TO_EXPLORE[roomId] ?? [];
    if (objectNames.length === 0) return null;
    const preferences = EXPLORING_PREFERENCES[getState().pet.species] ?? {};
    const weights = objectNames.map((objectName) => preferences[objectName] ?? 1);
    let remainingWeight = randomBetween(0, weights.reduce((total, weight) => total + weight, 0));
    for (let index = 0; index < objectNames.length; index++) {
      remainingWeight -= weights[index];
      if (remainingWeight <= 0) return objectNames[index];
    }
    return objectNames[0];
  }

  /** Arrivé devant l'objet, il le regarde et l'objet répond un peu (jamais l'activité entière : rien n'est gagné seul). */
  function reactToExploredObject(objectName, objectElement) {
    if (objectName === 'horse') motions.moveOnItsBase(objectElement, { rotation: 7 }, { duration: 0.5, repeat: 2 });
    if (objectName === 'train') motions.moveOnItsBase(objectElement, { x: 40 }, { duration: 0.7, repeat: 1, pivot: 'center' });
    if (objectName === 'flowers') motions.nudgePlants(objectElement.querySelectorAll('.room-leaf'));
    if (objectName === 'pond') {
      const pondCenter = centerOf(objectElement);
      motions.sprinkle({ x: pondCenter.x, y: pondCenter.y - 6 }, ['#bfe6f5', '#fff'], 5, 16);
    }
    const autonomyEvent = AUTONOMY_EVENT_OF_OBJECT[objectName];
    if (autonomyEvent) recordAutonomy(autonomyEvent);
  }

  function explore() {
    scheduleNextExploring();
    if (!isFreeToExplore()) return;
    const objectName = chooseObjectToExplore(currentRoomId());
    const objectElement = objectName ? drawingOf(objectName) : null;
    if (!objectElement) return;

    // L'idée vient du compagnon (« autonomie ») : toute demande du joueur, un toucher ou un changement de pièce la remplace.
    director.run(objectName, 'autonomy', async (activity) => {
      runningActivity = withStillRunning(activity);
      activity.onCancel(() => petView.stopWalk());
      try {
        const arrived = await walkTo(spotFor(objectName), { interruptible: true });
        if (arrived && activity.alive()) reactToExploredObject(objectName, objectElement);
      } finally {
        if (runningActivity?.source === activity) runningActivity = null;
      }
    }, { quiet: true });
  }

  function scheduleNextExploring() {
    exploringCall?.kill();
    exploringCall = gsap.delayedCall(randomBetween(EXPLORING_DELAY_SECONDS.minimum, EXPLORING_DELAY_SECONDS.maximum), explore);
  }

  return {
    use,
    start: scheduleNextExploring,
    destroy: () => exploringCall?.kill(),
    explore,
    spotFor,
    floor,
  };
}

/** L'activité du directeur, avec un nom qui dit ce que sa méthode `alive()` signifie ici. */
function withStillRunning(activity) {
  return { source: activity, isStillRunning: () => activity.alive() };
}
