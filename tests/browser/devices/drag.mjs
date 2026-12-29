// Prendre et déposer : l'objet porté suit exactement le pointeur, revient proprement à sa place quand il est lâché nulle part
// ou quand le geste est annulé (Échap), et rien ne reste accroché à l'écran (fantôme, objet soulevé, curseur, anneaux de dépôt).
// Comment : un compte de test avec un compagnon affamé, sale, et quelques aliments ; chaque objet (aliments du frigo, sac de
// croquettes, outils de l'étagère, remèdes de la pharmacie, bouchon du bain) est traîné lentement puis vite vers un coin vide.
// Usage : node tests/browser/devices/drag.mjs [largeur] [hauteur] [espèce] [toucher 0|1] [rm]
import { open, sleep, sql } from '../lib/browser.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const touch = process.argv[5] === '1';
const reducedMotion = process.argv[6] === 'rm';

// les durées des animations du jeu : changement de pièce, ouverture d'un panneau, retour d'un objet, remplissage du bain
const ROOM_CHANGE_MS = 2800;
const PANEL_OPEN_MS = 1500;
const DROP_SETTLE_MS = 900;
const BATH_START_MS = 3800;

// un point de la pièce où rien n'accepte un dépôt (en haut, au milieu du mur)
const NOWHERE = { x: 640, y: 130 };
// au-delà de 6 px d'écart, le joueur voit l'objet « traîner » derrière son doigt ou sa souris
const MAX_GHOST_DISTANCE_PX = 6;
const THREE_HOURS_S = 10800;

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open({ rm: reducedMotion });

// ---- Préparation : un compagnon qui a faim et qui est sale, quelques aliments et un bain moussant dans le sac ----
const username = 'd_' + Date.now().toString().slice(-6);
const userId = `(select id from users where username='${username}')`;
const petId = `(select id from pets where user_id=${userId})`;
await browser.size(width, height, touch);
await browser.register(username);
await browser.createPet('Gigi', species);
sql(`update pets set hunger=40, cleanliness=35, health=100 where user_id=${userId};`);
sql(`insert into inventory (user_id,item_key,quantity) values (${userId},'burger',2),(${userId},'cake',2),`
  + `(${userId},'treat',2),(${userId},'bubble_bath',1) on duplicate key update quantity=quantity+2;`);
await browser.nav('/game', 2800);

// ---- Les gestes du joueur, à la souris ou au doigt selon l'argument « toucher » ----
async function tap(selector) {
  const box = await browser.rect(selector);
  if (touch) {
    await browser.touch('touchStart', box.x, box.y);
    await sleep(60);
    await browser.touch('touchEnd');
  } else {
    await browser.click(selector);
  }
}

async function centerOf(selector) {
  const box = await browser.rect(selector);
  return { x: box.x, y: box.y };
}

async function pressAt(point) {
  if (touch) {
    return browser.touch('touchStart', point.x, point.y);
  }
  await browser.mouse('mouseMoved', point.x, point.y);
  return browser.mouse('mousePressed', point.x, point.y);
}

function moveTo(point) {
  if (touch) {
    return browser.touch('touchMove', point.x, point.y);
  }
  return browser.mouse('mouseMoved', point.x, point.y, { down: 1 });
}

function releaseAt(point) {
  return touch ? browser.touch('touchEnd') : browser.mouse('mouseReleased', point.x, point.y);
}

/** Un point de la ligne droite entre `from` et `to`, à la fraction `fraction` (0 = départ, 1 = arrivée). */
function pointBetween(from, to, fraction) {
  return { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction };
}

/** Ce qui pourrait rester accroché après un dépôt : le fantôme, un objet soulevé, le curseur « porte », des anneaux. */
function readLeftovers() {
  return browser.inPage(() => ({
    ghost: document.querySelectorAll('.food-ghost').length,
    lifted: document.querySelectorAll('.is-lifted').length,
    carryingCursor: document.documentElement.classList.contains('is-carrying-food'),
    rings: document.querySelectorAll('.drop-ring.is-on, .drop-ring.is-hot').length,
  }));
}

function nothingLeft(leftovers) {
  return leftovers.ghost === 0 && leftovers.lifted === 0 && !leftovers.carryingCursor && leftovers.rings === 0;
}

/** Le centre du fantôme (l'objet porté) à l'écran, ou null s'il n'y en a pas. */
function ghostCenter() {
  return browser.inPage(() => {
    const ghost = document.querySelector('.food-ghost');
    if (!ghost) {
      return null;
    }
    const box = ghost.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
}

const isFridgeOpen = () => browser.ev(`!!document.querySelector('.fridge-panel:not([hidden])')`);

/**
 * Traîne `source` jusqu'à `end` en `steps` pas (lentement ou vite), en mesurant à chaque pas l'écart entre le fantôme et le
 * pointeur, puis lâche. Deux vérifications : rien ne reste accroché, et l'objet est resté sous le pointeur.
 */
async function dragAndDrop(source, end, { steps, pause, label }) {
  const from = await centerOf(source);
  await pressAt(from);
  let worstDistance = 0;
  for (let step = 1; step <= steps; step++) {
    const pointer = pointBetween(from, end, step / steps);
    await moveTo(pointer);
    await sleep(pause);
    const ghost = await ghostCenter();
    // au premier pas, l'objet vient seulement d'être pris : on ne mesure qu'à partir du deuxième
    if (ghost && step > 1) {
      worstDistance = Math.max(worstDistance, Math.hypot(ghost.x - pointer.x, ghost.y - pointer.y));
    }
  }
  await releaseAt(end);
  await sleep(DROP_SETTLE_MS);

  const leftovers = await readLeftovers();
  check(
    `${label} : rien ne reste accroché après le dépôt (fantôme, objet soulevé, curseur, anneaux)`,
    nothingLeft(leftovers),
    JSON.stringify(leftovers),
  );
  check(
    `${label} : l'objet est resté sous le pointeur (au pire ${worstDistance.toFixed(1)} px)`,
    worstDistance < MAX_GHOST_DISTANCE_PX,
    worstDistance.toFixed(1),
  );
}

/** Ouvre une zone de la salle de bain (étagère, pharmacie, baignoire) comme le ferait un clic sur elle. */
async function openBathroomZone(zone, waitMs) {
  await browser.inPage((zoneName) => {
    document.querySelector(`.room-zones[data-room-layer=bathroom] .room-zone[data-zone=${zoneName}]`).click();
  }, zone);
  await sleep(waitMs);
}

async function goToBathroomAfterReload() {
  await browser.nav('/game', 2800);
  await tap('[data-room-go=bathroom]');
  await sleep(ROOM_CHANGE_MS);
}

// ---- Cuisine : chaque aliment du frigo, lentement puis vite, lâché nulle part ----
await tap('[data-room-go=kitchen]');
await sleep(ROOM_CHANGE_MS);
await tap('[data-action=feed]');
await sleep(1200);
for (const food of ['apple', 'treat', 'burger', 'cake']) {
  const chip = `.food-chip[data-food=${food}]`;
  await dragAndDrop(chip, NOWHERE, { steps: 12, pause: 30, label: `frigo ${food} lentement` });
  await dragAndDrop(chip, NOWHERE, { steps: 2, pause: 40, label: `frigo ${food} vite` });
}
await dragAndDrop('.food-chip[data-food=apple]', { x: 5, y: 5 }, {
  steps: 6,
  pause: 20,
  label: 'frigo pomme lâchée hors de la pièce',
});
check('le frigo est toujours ouvert après les dépôts annulés', await isFridgeOpen());

// ---- Échap pendant qu'on porte (mode clic) : l'aliment retourne au frigo, le frigo reste ouvert ----
const cake = await centerOf('.food-chip[data-food=cake]');
await pressAt(cake);
await releaseAt(cake);
await sleep(300);
check('un clic prend l\'aliment en main (mode clic)', !!(await ghostCenter()));
await browser.key('Escape');
await sleep(500);
const leftoversAfterEscape = await readLeftovers();
const nothingHeld = leftoversAfterEscape.ghost === 0 && leftoversAfterEscape.lifted === 0 && !leftoversAfterEscape.carryingCursor;
check(
  'Échap le repose : rien d\'accroché, le frigo toujours ouvert',
  nothingHeld && (await isFridgeOpen()),
  JSON.stringify(leftoversAfterEscape),
);

// ---- La planche : y déposer un aliment ouvre une recette ; Échap rend l'aliment au frigo ----
const board = await centerOf('#kitchen-board');
const apple = await centerOf('.food-chip[data-food=apple]');
await pressAt(apple);
for (let step = 1; step <= 10; step++) {
  await moveTo(pointBetween(apple, board, step / 10));
}
await releaseAt(board);
await sleep(800);
check('la planche s\'ouvre (une recette)', await browser.ev(`!!document.querySelector('.prep-panel:not([hidden])')`));
await browser.key('Escape');
await sleep(600);
const fridgeBackRecipeClosed = await browser.inPage(() => {
  return !!document.querySelector('.fridge-panel:not([hidden])') && document.querySelector('.prep-panel').hidden;
});
check('Échap dans une recette rend l\'aliment au frigo (frigo affiché, recette fermée)', fridgeBackRecipeClosed);
await browser.key('Escape');
await sleep(800);

// ---- Le sac de croquettes sur le comptoir ----
await dragAndDrop('.room-zones[data-room-layer=kitchen] .room-zone[data-zone=kibble]', NOWHERE, {
  steps: 10,
  pause: 30,
  label: 'sac de croquettes',
});

// ---- Salle de bain : les outils de l'étagère ----
await tap('[data-room-go=bathroom]');
await sleep(ROOM_CHANGE_MS);
await openBathroomZone('shelf', PANEL_OPEN_MS);
for (const tool of ['brush', 'comb', 'cloth']) {
  await dragAndDrop(`.tool-chip[data-tool=${tool}]`, NOWHERE, { steps: 10, pause: 30, label: `étagère ${tool}` });
}
await browser.key('Escape');
await sleep(500);

// ---- La pharmacie : il faut un compagnon malade (un rhume de trois heures, posé en base) ----
const now = Math.floor(Date.now() / 1000);
sql(`update pets set illness_kind='cold', illness_started_at=${now}, illness_ends_at=${now + THREE_HOURS_S}, `
  + `illness_cared_at=0 where user_id=${userId};`);
await goToBathroomAfterReload();
await openBathroomZone('cabinet', PANEL_OPEN_MS);
for (const cure of ['tisane', 'compress', 'syrup']) {
  await dragAndDrop(`.cure-chip[data-care=${cure}]`, NOWHERE, { steps: 10, pause: 30, label: `pharmacie ${cure}` });
}
const caresLogged = +sql(`select count(*) from action_logs where action='care' and pet_id=${petId}`);
check('aucun soin n\'a été consommé par les dépôts annulés', caresLogged === 0);
await browser.key('Escape');
await sleep(600);

// ---- Le bain : le bouchon lâché loin de la bonde retourne à sa place ----
sql(`update pets set illness_kind=null, illness_ends_at=null, cleanliness=30 where user_id=${userId};`);
await goToBathroomAfterReload();
await openBathroomZone('tub', BATH_START_MS);
const plugHome = await browser.rect('.bath-token[aria-label=Bouchon]');
const plugStart = { x: plugHome.x, y: plugHome.y };
await pressAt(plugStart);
for (let step = 1; step <= 8; step++) {
  await moveTo(pointBetween(plugStart, NOWHERE, step / 8));
}
await releaseAt(NOWHERE);
await sleep(DROP_SETTLE_MS);
const plugAfter = await browser.rect('.bath-token[aria-label=Bouchon]');
check(
  'le bouchon lâché loin de la bonde retourne à sa place',
  plugAfter && Math.hypot(plugAfter.x - plugHome.x, plugAfter.y - plugHome.y) < 2,
  plugAfter ? `${(plugAfter.x - plugHome.x).toFixed(1)},${(plugAfter.y - plugHome.y).toFixed(1)}` : 'disparu',
);
await browser.key('Escape');
await sleep(1800);   // la sortie du bain (le compagnon sort de la baignoire, l'eau s'en va)
const bathInterfaceShown = await browser.ev(`!!document.querySelector('.bath-ui:not([hidden])')`);
const stillBathing = await browser.inPage(() => document.querySelector('.room-frame').classList.contains('is-bathing'));
check('Échap dans le bain ne laisse rien : plus d\'interface de bain, baignoire vide', !bathInterfaceShown && !stillBathing);
check('le compagnon est de retour au sol de la pièce, visible', await browser.rect('#pet'));

// ---- Bilan ----
const errors = [...new Set(browser.errors)].filter((error) => !error.startsWith('HTTP 422'));
check('aucune erreur JavaScript', errors.length === 0, JSON.stringify(errors));

const label = `${width}x${height} ${touch ? 'touch' : 'mouse'} ${species}${reducedMotion ? ' RM' : ''}`;
console.log(`${label}: ${results.filter(Boolean).length}/${results.length}`);
browser.close();
