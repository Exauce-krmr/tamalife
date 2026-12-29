// Les places de l'animal (resources/js/room/floor.js, docs/conception/historique-des-decisions.md §4), pour une espèce et un écran :
//   1. les calques de chaque pièce suivent la bande du sol (les objets du fond plus loin, ceux du premier plan plus près) ;
//   2. pour chaque objet des cinq pièces, la place calculée : sur le sol, hors de l'eau, l'objet visible, l'animal visible ;
//   3. les objets de la salle de jeux et du jardin vraiment utilisés : là où l'animal s'arrête, mesuré à l'écran (pas calculé),
//      les pieds sur le sol, hors de la mare, l'objet visible ;
//   4. le chemin vers l'autre côté de la mare en fait le tour.
// Captures : out/placements-<espèce>-<L>-<objet>.png.
// Usage : node tests/browser/rooms/placements.mjs [largeur] [hauteur] [espèce] [touch]
import { open, sleep, sql } from '../lib/browser.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const touch = process.argv.includes('touch');

// la bande du sol où l'animal se tient, en unités de la pièce (800 x 600)
const FLOOR_BAND = { top: 500, bottom: 560 };
// les dessins à plat ou au loin : ils ne se tiennent pas sur le sol, la règle des calques ne les concerne pas
const FLAT_DRAWINGS = /walls|tint|light|sky|stars|rug|path|mat|bunting|hills|ground|grass|floor|pond|shadow/;
const DRAWING_OF = {
  pond: '#gar-pond',
  flowers: '#gar-flowers',
  mushrooms: '#gar-mushrooms',
  can: '#gar-can',
  tree: '#gar-tree',
  horse: '#play-horse',
  train: '#play-train',
  letters: '#play-letters',
  cushion: '#play-cushion',
  bowl: '#kitchen-bowl',
  fridge: '#kitchen-fridge',
  tub: '#bath-tub',
  brush: '#bath-brush',
};
const OBJECTS_BY_ROOM = {
  kitchen: ['bowl', 'fridge'],
  bathroom: ['tub', 'brush'],
  playroom: ['horse', 'train', 'letters', 'cushion'],
  garden: ['pond', 'tree', 'flowers', 'mushrooms', 'can'],
};
const OBJECTS_USED = {
  playroom: ['horse', 'train', 'letters', 'cushion'],
  garden: ['pond', 'tree', 'flowers', 'mushrooms', 'can'],
};
const HINTS_ALREADY_SEEN = ['plan', 'needs', 'room:kitchen', 'room:garden', 'room:bathroom', 'room:playroom'];

/** La part de l'objet que l'animal peut cacher : l'arbre et le coussin sont grands ou faits pour s'y coucher. */
const coverLimit = (object) => ({ tree: 0.6, cushion: 1 }[object] ?? 0.3);

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();
await browser.size(width, height, touch);
const username = 'plc_' + Date.now().toString().slice(-6);
await browser.register(username);
await browser.createPet('Pia', species);

const currentRoom = () => browser.ev(`document.querySelector('.room-frame').dataset.room`);

async function goTo(room) {
  if ((await currentRoom()) !== room) {
    await browser.inPage((name) => document.querySelector(`[data-room-go=${name}]`).click(), room);
    await sleep(3200);
  }
}

/** Un animal en forme et un peu triste (il a envie de jouer), la page rechargée, les astuces déjà vues. */
async function enterGame() {
  sql(`update pets set hunger=80, energy=85, happiness=40, cleanliness=80, health=100, illness_kind=null `
    + `where user_id=(select id from users where username='${username}');`);
  await browser.nav('/game', 3000);
  await browser.inPage((hints) => localStorage.setItem('tamalife:hints', JSON.stringify(hints)), HINTS_ALREADY_SEEN);
}

async function waitFor(condition, timeoutMs) {
  for (let waited = 0; waited < timeoutMs; waited += 150) {
    if (await condition()) {
      return true;
    }
    await sleep(150);
  }
  return false;
}

await enterGame();

// ---- 1. Les calques suivent la bande du sol ----

/** Les dessins dont le pied n'est pas du bon côté de la bande : le fond doit finir avant, le premier plan après. */
function misplacedDrawings(room) {
  return browser.inPage((roomName, band, flatPattern) => {
    const flat = new RegExp(flatPattern);
    const misplaced = [];
    for (const svg of document.querySelectorAll(`svg[data-room-layer=${roomName}]`)) {
      const isFront = svg.classList.contains('room-front');
      for (const drawing of svg.children) {
        if (!drawing.id || flat.test(drawing.id)) {
          continue;
        }
        let box;
        try {
          box = drawing.getBBox();
        } catch {
          continue;
        }
        // un dessin vide, ou qui couvre toute la hauteur de la pièce (un mur), n'a pas de pied
        if (!box.width || box.height > 560) {
          continue;
        }
        const base = box.y + box.height;
        if (!isFront && base > band.top + 10) {
          misplaced.push(`${drawing.id} (arrière, base ${Math.round(base)})`);
        }
        if (isFront && base < band.bottom + 6) {
          misplaced.push(`${drawing.id} (avant, base ${Math.round(base)})`);
        }
      }
    }
    return misplaced;
  }, room, FLOOR_BAND, FLAT_DRAWINGS.source);
}

for (const room of ['bedroom', ...Object.keys(OBJECTS_BY_ROOM)]) {
  await goTo(room);
  const misplaced = await misplacedDrawings(room);
  check(`${room} : les calques suivent la bande du sol (fond derrière, premier plan devant)`, misplaced.length === 0, misplaced.join(', '));
}

// ---- 2. La place calculée devant chaque objet ----

/** La place que le jeu calcule pour cet objet (window.__tamaActivities) et ce qu'elle cache. */
function computedSpot(object, drawingSelector) {
  return browser.inPage((name, selector) => {
    const activities = window.__tamaActivities;
    const spot = activities.spotFor(name);
    const floor = activities.floor;
    const body = floor.bodyAt(spot.x, spot.y);
    const drawing = document.querySelector(selector).getBBox();
    const objectBox = { x1: drawing.x, y1: drawing.y, x2: drawing.x + drawing.width, y2: drawing.y + drawing.height };
    const coveredWidth = Math.max(0, Math.min(body.x2, objectBox.x2) - Math.max(body.x1, objectBox.x1));
    const coveredHeight = Math.max(0, Math.min(body.y2, objectBox.y2) - Math.max(body.y1, objectBox.y1));
    const objectArea = (objectBox.x2 - objectBox.x1) * (objectBox.y2 - objectBox.y1);
    return {
      ...spot,
      cover: (coveredWidth * coveredHeight) / objectArea,
      hidden: floor.hidden(spot.x, spot.y),
      water: floor.inObstacle(spot.x, spot.y),
      body,
    };
  }, object, drawingSelector);
}

const spots = {};
for (const [room, objects] of Object.entries(OBJECTS_BY_ROOM)) {
  await goTo(room);
  for (const object of objects) {
    const spot = await computedSpot(object, DRAWING_OF[object]);
    spots[object] = spot;
    const limit = coverLimit(object);
    const onFloor = spot.y >= FLOOR_BAND.top && spot.y <= FLOOR_BAND.bottom;
    const inRoom = spot.body.x1 >= 0 && spot.body.x2 <= 800;
    check(`${room} ${object} : place calculée sur le sol, hors de l'eau, objet visible (≤ ${Math.round(limit * 100)} %), animal visible`,
      onFloor && !spot.water && spot.cover <= limit && spot.hidden <= 0.35 && inRoom,
      `x ${spot.x} y ${spot.y} objet couvert ${Math.round(spot.cover * 100)} % animal caché ${Math.round(spot.hidden * 100)} %`);
  }
}
const spotSummary = Object.fromEntries(Object.entries(spots).map(([object, spot]) => [object, [spot.x, spot.y, spot.face]]));
console.log('places', species, width, JSON.stringify(spotSummary));

// ---- 3. Les objets vraiment utilisés : là où l'animal s'arrête, mesuré à l'écran ----

/**
 * Les pieds de l'animal en unités de la pièce : la scène 800 x 600 est agrandie pour couvrir le cadre, calée en bas
 * et centrée en largeur. Rend aussi si ce point est dans la mare.
 */
function petFeet() {
  return browser.inPage(() => {
    const frame = document.querySelector('.room-frame').getBoundingClientRect();
    const scale = Math.max(frame.width / 800, frame.height / 600);
    const pet = document.querySelector('#pet .pet-rig').getBoundingClientRect();
    const x = (pet.left + pet.width / 2 - frame.left - (frame.width - 800 * scale) / 2) / scale;
    const y = (pet.bottom - frame.top - (frame.height - 600 * scale)) / scale;
    return { x, y, inWater: y > 490 && window.__tamaActivities.floor.inObstacle(x, y) };
  });
}

/** Où l'animal s'est arrêté, et la part de l'objet qu'il cache. */
function measureStop(drawingSelector) {
  return browser.inPage((selector) => {
    const frame = document.querySelector('.room-frame').getBoundingClientRect();
    const scale = Math.max(frame.width / 800, frame.height / 600);
    const top = frame.height - 600 * scale;
    const left = (frame.width - 800 * scale) / 2;
    const pet = document.querySelector('#pet .pet-rig').getBoundingClientRect();
    const object = document.querySelector(selector).getBoundingClientRect();
    const coveredWidth = Math.max(0, Math.min(pet.right, object.right) - Math.max(pet.left, object.left));
    const coveredHeight = Math.max(0, Math.min(pet.bottom, object.bottom) - Math.max(pet.top, object.top));
    const objectArea = object.width * object.height;
    const feetX = (pet.left + pet.width / 2 - frame.left - left) / scale;
    const feetY = (pet.bottom - frame.top - top) / scale;
    return {
      feetX: Math.round(feetX),
      feetY: Math.round(feetY),
      cover: objectArea ? (coveredWidth * coveredHeight) / objectArea : 0,
      water: window.__tamaActivities.floor.inObstacle(feetX, Math.min(560, feetY)),
      objectX: Math.round((object.left + object.width / 2 - frame.left - left) / scale),
    };
  }, drawingSelector);
}

for (const [room, objects] of Object.entries(OBJECTS_USED)) {
  for (const object of objects) {
    await enterGame();
    await goTo(room);
    await browser.inPage((roomName, name) => {
      document.querySelector(`.room-zones[data-room-layer=${roomName}] [data-zone=${name}]`).click();
    }, room, object);
    await waitFor(() => browser.inPage((name) => window.__tamaDirector.current?.name === name, object), 3000);

    // en chemin, toutes les 150 ms tant que l'activité dure (12 s au plus) : jamais dans l'eau
    let momentsInWater = 0;
    for (let waited = 0; waited < 12000; waited += 150) {
      if (room === 'garden' && (await petFeet()).inWater) {
        momentsInWater++;
      }
      if (!(await browser.ev('!!window.__tamaDirector.current'))) {
        break;
      }
      await sleep(150);
    }
    check(`${room} ${object} : en chemin, jamais dans l'eau`, momentsInWater === 0, `${momentsInWater} instants`);

    const stop = await measureStop(DRAWING_OF[object]);
    check(`${room} ${object} (utilisé) : l'animal s'arrête sur le sol, hors de l'eau, l'objet visible`,
      stop.feetY >= 480 && stop.feetY <= 600 && !stop.water && stop.cover <= coverLimit(object), JSON.stringify(stop));
    await browser.shot(`placements-${species}-${width}-${object}`);
  }
}

// ---- 4. Le jardin : le chemin vers l'autre côté de la mare en fait le tour ----
await enterGame();
await goTo('garden');
const crossing = await browser.inPage(() => {
  const floor = window.__tamaActivities.floor;
  const pond = floor.obstacles()[0];
  const route = floor.route({ x: pond.x2 + 60, y: 504 }, { x: pond.x1 + 30, y: 520 });
  return { route, wet: route.some((point) => floor.inObstacle(point.x, point.y)) };
});
check('jardin : un trajet qui traverserait la mare la contourne par devant (aucun point dans l\'eau)',
  crossing.route.length > 1 && !crossing.wet, JSON.stringify(crossing));
// une place prévue pour la chambre (le bord du lit) tombe dans la mare du jardin : elle doit être déplacée sur la berge
const moved = await browser.inPage(() => {
  const floor = window.__tamaActivities.floor;
  const spot = floor.fix({ x: 215, y: 508 });
  return { ...spot, wet: floor.inObstacle(spot.x, spot.y) };
});
check('jardin : une place qui tombe dans la mare est déplacée sur la berge',
  !moved.wet && (moved.x !== 215 || moved.y !== 508), JSON.stringify(moved));

const errors = browser.errors.filter((error) => !/HTTP 4/.test(error));
check('aucune erreur JavaScript', errors.length === 0, errors.join(' | '));
console.log(`placements ${width}x${height} ${species}${touch ? ' touch' : ''}: ${results.filter(Boolean).length}/${results.length}`);
browser.close();
process.exit(0);
