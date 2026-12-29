// Les portes tournent sur leurs gonds (elles ne glissent jamais), l'animal marche jusqu'à elles, le passage se comprend ; les
// battants du frigo et de la pharmacie aussi. Pour chaque pièce : on touche la porte dessinée et on mesure son battant pendant
// l'ouverture (il rétrécit vers son gond, le bord du gond ne bouge pas, la hauteur reste), puis on vérifie l'arrivée dans la
// chambre. Ensuite : la porte est refermée à la visite suivante, le frigo et la pharmacie s'ouvrent sur leur gond gauche et se
// referment, et un battant laissé ouvert en quittant la pièce est refermé au retour.
// Un compte de test neuf est créé pour ce scénario (aucun autre compte n'est touché).
// Usage : node tests/browser/rooms/doors.mjs [largeur hauteur espèce tactile(0|1) [rm]]
import { open, sleep } from '../lib/browser.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const touch = process.argv[5] === '1';
const reducedMotion = process.argv[6] === 'rm';

const ROOM_SETTLE_MS = 2800;   // le fondu, l'animal qui entre (sa porte s'ouvre puis se referme derrière lui à 1,5 s)
const LEAF_OPEN_MS = 1500;     // un battant de meuble (frigo, pharmacie) a fini de s'ouvrir
const LEAF_CLOSE_MS = 900;     // il a fini de se refermer

const results = [];

function check(name, passed, detail = '') {
  results.push({ name, passed: !!passed, detail });
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

/** Attend qu'une condition (éventuellement asynchrone) soit vraie, au plus timeoutMs. Rend true si elle l'est devenue. */
async function waitFor(condition, timeoutMs, intervalMs = 150) {
  const end = Date.now() + timeoutMs;
  while (true) {
    if (await condition()) {
      return true;
    }
    if (Date.now() >= end) {
      return false;
    }
    await sleep(intervalMs);
  }
}

const browser = await open({ rm: reducedMotion });
const username = 'o_' + Date.now().toString().slice(-6);

const currentRoom = () => browser.ev(`document.querySelector('.room-frame').dataset.room`);

function clickZone(room, zone) {
  return browser.inPage((roomName, zoneName) => {
    document.querySelector(`.room-zones[data-room-layer=${roomName}] .room-zone[data-zone=${zoneName}]`).click();
  }, room, zone);
}

/** Un appui bref : un clic à la souris, ou un toucher du doigt. */
async function tap(selector) {
  const target = await browser.rect(selector);
  if (touch) {
    await browser.touch('touchStart', target.x, target.y);
    await sleep(60);
    await browser.touch('touchEnd');
  } else {
    await browser.click(selector);
  }
}

async function goToRoomByPlan(room) {
  await tap(`[data-room-go=${room}]`);
  await sleep(ROOM_SETTLE_MS);
}

/**
 * La boîte d'un élément de la pièce { l, r, t, b, w }, là où PixiJS le dessine (window.__tamaScene).
 * - Un élément qui n'est plus rendu donne null, pas un rectangle de zéros : la pièce peut changer entre la lecture de la pièce
 *   et la mesure (deux appels séparés), le battant est alors caché, et un rectangle nul serait lu comme un glissement de
 *   925 px (vu une fois).
 * - Mesurée dans le repère de la pièce, pas de l'écran : sur un téléphone la pièce se déplace pour suivre l'animal et se
 *   montre en entier pendant une activité (le frigo), une position à l'écran bouge alors que la porte, elle, ne bouge pas.
 *   Ramenée à la largeur qu'avait la pièce à la première mesure.
 */
function roomBox(selector) {
  return browser.inPage((target) => {
    const element = document.querySelector(target);
    if (!element || !element.getClientRects().length) {
      return null;
    }
    const box = window.__tamaScene?.rect(target) ?? element.getBoundingClientRect();
    const frame = document.querySelector('.room-frame').getBoundingClientRect();
    window.__refW ||= frame.width;
    const scale = window.__refW / frame.width;
    return {
      l: (box.left - frame.left) * scale,
      r: (box.right - frame.left) * scale,
      t: (box.top - frame.top) * scale,
      b: (box.bottom - frame.top) * scale,
      w: box.width * scale,
    };
  }, selector);
}

/** Ouvre un meuble (par sa zone) et mesure son battant avant et après l'ouverture. */
async function openFurniture(room, zone, leafSelector) {
  const closed = await roomBox(leafSelector);
  await clickZone(room, zone);
  await sleep(LEAF_OPEN_MS);
  const opened = await roomBox(leafSelector);
  return { closed, opened };
}

// ---- Préparation ----
await browser.size(width, height, touch);
await browser.register(username);
await browser.createPet('Gigi', species);
await browser.nav('/game', 3000);

// ---- Les portes des pièces (la cuisine deux fois : la seconde visite part d'une porte déjà utilisée) ----
const closedWidth = {};
for (const room of ['kitchen', 'bathroom', 'playroom', 'garden', 'kitchen']) {
  await goToRoomByPlan(room);
  const leaf = `#door-${room} .door-leaf`;
  const closed = await roomBox(leaf);
  check(`${room} : la porte a un battant sur gonds`, !!closed && closed.w > 25);
  closedWidth[room] = closed.w;
  const petAtStart = await browser.rect('#pet');

  // on touche la porte, puis on mesure le battant et l'animal toutes les 100 ms tant qu'on est dans la pièce (au plus 6 s)
  await clickZone(room, 'door');
  const leafSamples = [];
  const petXs = [];
  for (let sample = 0; sample < 60; sample++) {
    await sleep(100);
    if ((await currentRoom()) !== room) {
      break;
    }
    const box = await roomBox(leaf);
    if (box) {
      leafSamples.push(box);
    }
    const pet = await browser.rect('#pet');
    if (pet) {
      petXs.push(pet.x);
    }
  }
  const measured = leafSamples.length > 0;
  const narrowestWidth = measured ? Math.min(...leafSamples.map((box) => box.w)) : closed.w;
  const hingeDrift = measured ? Math.max(...leafSamples.map((box) => Math.abs(box.l - closed.l))) : 0;
  const verticalDrift = (box) => Math.max(Math.abs(box.t - closed.t), Math.abs(box.b - closed.b));
  const heightDrift = measured ? Math.max(...leafSamples.map(verticalDrift)) : 0;
  if (!reducedMotion) {
    check(
      `${room} : le battant rétrécit vers son gond (il s'ouvre)`,
      narrowestWidth < closed.w * 0.4,
      `${Math.round(closed.w)} -> ${Math.round(narrowestWidth)}`,
    );
    check(`${room} : le bord du gond ne bouge pas (pas de glissement)`, hingeDrift < 3, `drift ${hingeDrift.toFixed(1)}px`);
    check(
      `${room} : le battant garde sa hauteur (à peine penché)`,
      heightDrift < closed.w * 0.2,
      `drift ${heightDrift.toFixed(1)}px`,
    );
    // il a marché de plus de 20 px vers la droite, ou il était déjà à moins de 140 px de la porte
    const walkedRight = petXs.length > 3 && Math.max(...petXs) - petAtStart.x > 20;
    const alreadyNearDoor = petAtStart.x > closed.l - 140;
    check(
      `${room} : l'animal a d'abord marché vers la porte`,
      walkedRight || alreadyNearDoor,
      `from ${Math.round(petAtStart.x)} to ${Math.round(Math.max(...petXs, 0))}`,
    );
  }
  await waitFor(async () => (await currentRoom()) !== room, 4500, 150);
  check(`${room} : le passage finit dans la chambre`, (await currentRoom()) === 'bedroom');
}
await browser.shot(`door_after_${width}x${height}_${species}`);

// ---- La porte est refermée à la visite suivante ----
await goToRoomByPlan('garden');
const gardenLeaf = await roomBox('#door-garden .door-leaf');
check(
  'jardin : la porte est refermée à la visite suivante',
  gardenLeaf && Math.abs(gardenLeaf.w - closedWidth.garden) < 2,
  JSON.stringify(gardenLeaf),
);

// ---- Les battants du frigo et de la pharmacie ----
await goToRoomByPlan('kitchen');
const fridge = await openFurniture('kitchen', 'fridge', '#kitchen-fridge-leaf');
if (!reducedMotion) {
  check(
    'frigo : sa porte tourne sur son gond gauche',
    fridge.opened.w < fridge.closed.w * 0.4 && Math.abs(fridge.opened.l - fridge.closed.l) < 3,
    `${Math.round(fridge.closed.w)} -> ${Math.round(fridge.opened.w)}, `
      + `left ${Math.round(fridge.closed.l)}->${Math.round(fridge.opened.l)}`,
  );
}
await browser.shot(`door_fridge_${width}x${height}_${species}`);
await browser.key('Escape');
await sleep(LEAF_CLOSE_MS);
const fridgeAfter = await roomBox('#kitchen-fridge-leaf');
check('frigo : la porte se referme', Math.abs(fridgeAfter.w - fridge.closed.w) < 2, String(fridgeAfter.w));

await goToRoomByPlan('bathroom');
const cabinet = await openFurniture('bathroom', 'cabinet', '#bath-cabinet-leaf');
if (!reducedMotion) {
  check(
    'pharmacie : sa porte tourne sur son gond gauche',
    cabinet.opened.w < cabinet.closed.w * 0.4 && Math.abs(cabinet.opened.l - cabinet.closed.l) < 3,
    `${Math.round(cabinet.closed.w)} -> ${Math.round(cabinet.opened.w)}`,
  );
}
await browser.shot(`door_cabinet_${width}x${height}_${species}`);
await browser.key('Escape');
await sleep(LEAF_CLOSE_MS);
const cabinetAfter = await roomBox('#bath-cabinet-leaf');
check('pharmacie : la porte se referme', Math.abs(cabinetAfter.w - cabinet.closed.w) < 2, String(cabinetAfter.w));

// ---- Quitter la pièce avec un battant ouvert : rien ne reste entrouvert ----
await clickZone('bathroom', 'cabinet');
await sleep(900);   // la pharmacie s'ouvre
await goToRoomByPlan('bedroom');
await goToRoomByPlan('bathroom');
const cabinetOnReturn = await roomBox('#bath-cabinet-leaf');
check(
  'partir avec la pharmacie ouverte : elle est fermée au retour',
  Math.abs(cabinetOnReturn.w - cabinet.closed.w) < 2,
  String(cabinetOnReturn.w),
);

const errors = [...new Set(browser.errors)];
check('aucune erreur JavaScript', errors.length === 0, JSON.stringify(errors));

const failedCount = results.filter((result) => !result.passed).length;
const mode = `${touch ? 'touch' : 'mouse'} ${species}${reducedMotion ? ' RM' : ''}`;
console.log(`${width}x${height} ${mode}: ${results.length - failedCount}/${results.length}`);
browser.close();
