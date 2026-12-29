// Une seule façon de nourrir : la gamelle de la chambre, le bouton Nourrir et la gamelle de la cuisine mènent tous au frigo ;
// jamais l'ancienne liste d'aliments ; jamais deux repas pour des demandes simultanées ; le même refus partout quand l'animal
// n'a plus faim. Les repas sont comptés dans la base (inventaire et journal des actions du compte de test).
// Un compte de test neuf est créé pour ce scénario (aucun autre compte n'est touché).
// Usage : node tests/browser/rooms/feeding.mjs [largeur hauteur espèce tactile(0|1)]
import { open, sleep, sql } from '../lib/browser.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const touch = process.argv[5] === '1';

const GAME_PAGE_LOAD_MS = 2800;
const ROOM_SETTLE_MS = 2800;        // le fondu, l'animal qui entre par la porte, la vue qui le suit sur téléphone
const BEDROOM_BOWL_ROUTE_MS = 4200; // depuis la gamelle de la chambre : l'animal va à la cuisine, le frigo s'ouvre
const MEAL_MS = 13000;              // il va au bol et mange ; on observe tout le repas : un second repas part-il ?
const REFUSAL_WINDOW_MS = 900;      // le temps laissé à l'animal pour (ne pas) partir vers la cuisine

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

const browser = await open();
const username = 'd_' + Date.now().toString().slice(-6);
const userId = `(select id from users where username='${username}')`;
const setHunger = (value) => sql(`update pets set hunger=${value} where user_id=${userId};`);

function stock(item) {
  const quantity = sql(`select coalesce(sum(quantity),0) from inventory where item_key='${item}' and user_id=${userId};`);
  return +(quantity || 0);
}

function feedingsLogged() {
  return +sql(`select count(*) from action_logs where action='feed' and pet_id=(select id from pets where user_id=${userId});`);
}

const bedroomBowl = '.room-zones[data-room-layer=bedroom] .room-zone[data-zone=bowl]';
const kitchenBowl = '.room-zones[data-room-layer=kitchen] .room-zone[data-zone=bowl]';
const currentRoom = () => browser.ev(`document.querySelector('.room-frame').dataset.room`);
const openFridgeCount = () => browser.inPage(() => document.querySelectorAll('.fridge-panel:not([hidden])').length);
const refusalShown = () => browser.ev(`document.body.innerText.includes("n'a plus faim")`);

/** Un élément présent et affiché (ni hidden, ni classe hidden, ni display none). */
function isVisible(selector) {
  return browser.inPage((target) => {
    const element = document.querySelector(target);
    return !!element
      && !element.hidden
      && !element.classList.contains('hidden')
      && getComputedStyle(element).display !== 'none';
  }, selector);
}

/** Un appui bref : un clic à la souris, ou un toucher du doigt. */
async function press(selector) {
  const target = await browser.rect(selector);
  if (touch) {
    await browser.touch('touchStart', target.x, target.y);
    await sleep(50);
    await browser.touch('touchEnd');
  } else {
    await browser.click(selector);
  }
}

async function goToRoomByPlan(room) {
  await press(`[data-room-go=${room}]`);
  await sleep(ROOM_SETTLE_MS);
}

// ---- Préparation : un animal qui a faim ----
await browser.size(width, height, touch);
await browser.register(username);
await browser.createPet('Gigi', species);
setHunger(30);
await browser.nav('/game', GAME_PAGE_LOAD_MS);

// ---- 1. La gamelle de la chambre : la cuisine et le frigo, jamais une liste ----
await press(bedroomBowl);
await sleep(BEDROOM_BOWL_ROUTE_MS);
check(
  'la gamelle de la chambre mène à la cuisine et au frigo',
  (await currentRoom()) === 'kitchen' && (await isVisible('.fridge-panel')),
);
check("aucune liste d'aliments nulle part", !(await isVisible('#picker')));
await browser.key('Escape');
await sleep(400);   // le frigo se referme

// ---- 2. Trois demandes à la fois depuis la chambre : un seul changement de pièce, un seul frigo ----
await goToRoomByPlan('bedroom');
await browser.inPage((bowl) => {
  document.querySelector('[data-action=feed]').click();
  document.querySelector('[data-action=feed]').click();
  document.querySelector(bowl).click();
}, bedroomBowl);
await sleep(4500);   // le trajet jusqu'à la cuisine, puis l'ouverture du frigo
check(
  'trois demandes : un seul frigo, dans la cuisine',
  (await currentRoom()) === 'kitchen' && (await openFridgeCount()) === 1,
);
check("toujours pas de liste d'aliments", !(await isVisible('#picker')));

// ---- 3. Deux repas en même temps (Entrée deux fois + le bouton Nourrir) : une pomme consommée, un repas noté ----
const applesBefore = stock('apple');
const feedingsBefore = feedingsLogged();
await browser.inPage(() => {
  const chip = document.querySelector('.food-chip[data-food=apple]');
  chip.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  chip.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  document.querySelector('[data-action=feed]').click();
});
await sleep(MEAL_MS);
check(
  'repas simultanés : une pomme consommée, un repas noté',
  stock('apple') === applesBefore - 1 && feedingsLogged() === feedingsBefore + 1,
  `apple ${applesBefore}->${stock('apple')} logs ${feedingsBefore}->${feedingsLogged()}`,
);

// ---- 4. La gamelle de la cuisine fait la même chose ; Nourrir, frigo déjà ouvert, n'ouvre rien de plus ----
setHunger(30);
await browser.nav('/game', GAME_PAGE_LOAD_MS);
await press('[data-room-go=kitchen]');
await sleep(2600);   // le changement de pièce et l'entrée de l'animal
await press(kitchenBowl);
check('la gamelle de la cuisine ouvre le frigo', await waitFor(() => isVisible('.fridge-panel'), 1000));
await browser.ev(`document.querySelector('[data-action=feed]').click()`);
await sleep(500);   // le temps laissé à un second frigo pour (ne pas) s'ouvrir
check('Nourrir, frigo ouvert : toujours un seul frigo', (await openFridgeCount()) === 1);

// ---- 5. Plus faim : le même refus, ici depuis la gamelle de la chambre ----
setHunger(96);
await browser.nav('/game', GAME_PAGE_LOAD_MS);
await goToRoomByPlan('bedroom');
await press(bedroomBowl);
await sleep(REFUSAL_WINDOW_MS);
check(
  'plus faim : la gamelle de la chambre refuse et on reste dans la chambre',
  (await currentRoom()) === 'bedroom' && (await refusalShown()),
);

const errors = [...new Set(browser.errors)];
check('aucune erreur JavaScript ni HTTP', errors.length === 0, JSON.stringify(errors));

const failedCount = results.filter((result) => !result.passed).length;
console.log(`${width}x${height} ${touch ? 'touch' : 'mouse'} ${species}: ${results.length - failedCount}/${results.length}`);
browser.close();
