// Chaque aliment servi par la cuisine (glissé dans la gamelle) : l'inventaire, les besoins et les pièces changent exactement
// comme avant l'existence de la cuisine. Puis : des demandes simultanées (une seule acceptée), des requêtes forgées (refusées),
// et les états malade / fatigué / endormi / mort.
// Un compte de test neuf est créé pour ce scénario (aucun autre compte n'est touché).
// Usage : node tests/browser/rooms/foods.mjs [espèce]
import { open, sleep, sql } from '../lib/browser.mjs';

const species = process.argv[2] || 'blob';

const GAME_PAGE_LOAD_MS = 2500;
const ROOM_SETTLE_MS = 2600;   // le fondu et l'animal qui entre par la porte
const FRIDGE_OPEN_MS = 900;    // le battant du frigo, puis le panneau des aliments
const MEAL_MS = 12500;         // l'animal va au bol et mange ; la réponse du serveur arrive pendant ce temps

// Effet de chaque aliment, en plus de l'action « nourrir » de base (faim +15, propreté -3) : voir app/config/game.php et le
// catalogue en base (tables items et item_effects, lu par app/services/Catalog.php).
const EXPECTED_EFFECTS = {
  apple: { hunger: 25, happiness: 0, cleanliness: -3 },
  treat: { hunger: 20, happiness: 6, cleanliness: -3 },
  burger: { hunger: 40, happiness: 5, cleanliness: -8 },
  cake: { hunger: 30, happiness: 15, cleanliness: -3 },
  kibble: { hunger: 15, happiness: 0, cleanliness: -3 },
};

const results = [];

function check(name, passed, detail = '') {
  results.push({ name, passed: !!passed, detail });
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();
const username = 'f_' + Date.now().toString().slice(-6);
const userId = `(select id from users where username='${username}')`;
const petValue = (column) => +sql(`select ${column} from pets where user_id=${userId};`);
const coins = () => +sql(`select coins from users where id=${userId}`);
const fridgeIsOpen = () => browser.inPage(() => !!document.querySelector('.fridge-panel:not([hidden])'));

function stock(item) {
  const quantity = sql(`select coalesce(sum(quantity),0) from inventory where item_key='${item}' and user_id=${userId};`);
  return +(quantity || 0);
}

/** Remet l'animal dans un état connu, avec la faim choisie. */
function resetPet(hunger = 20) {
  sql(`update pets set hunger=${hunger}, happiness=50, cleanliness=70, energy=80, health=100 where user_id=${userId};`);
}

async function centerOf(selector) {
  const box = await browser.rect(selector);
  return { x: box.x, y: box.y };
}

/** À la souris : appuyer sur `selector`, glisser en 10 pas jusqu'à `to`, lâcher. */
async function drag(selector, to) {
  const from = await browser.rect(selector);
  await browser.mouse('mouseMoved', from.x, from.y);
  await browser.mouse('mousePressed', from.x, from.y);
  for (let step = 1; step <= 10; step++) {
    const pointX = from.x + (to.x - from.x) * step / 10;
    const pointY = from.y + (to.y - from.y) * step / 10;
    await browser.mouse('mouseMoved', pointX, pointY, { down: 1 });
    await sleep(25);
  }
  await browser.mouse('mouseReleased', to.x, to.y);
}

async function goToRoomByPlan(room, settleMs = ROOM_SETTLE_MS) {
  await browser.click(`[data-room-go=${room}]`);
  await sleep(settleMs);
}

/** Recharge le jeu, va à la cuisine et ouvre le frigo par Nourrir. */
async function openFridgeInKitchen() {
  await browser.nav('/game', GAME_PAGE_LOAD_MS);
  await goToRoomByPlan('kitchen');
  await browser.click('[data-action=feed]');
  await sleep(FRIDGE_OPEN_MS);
}

/** Envoie la requête « nourrir » une fois par aliment, ensemble ou l'une après l'autre, et rend les codes HTTP. */
function postFeed(items, { together }) {
  return browser.inPage(async (itemKeys, simultaneous) => {
    const token = document.querySelector('meta[name=csrf-token]').content;
    const feed = (item) => fetch('/game/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token, 'Accept': 'application/json' },
      body: JSON.stringify({ action: 'feed', item }),
    }).then((response) => response.status);
    if (simultaneous) {
      return Promise.all(itemKeys.map(feed));
    }
    const statuses = [];
    for (const item of itemKeys) {
      statuses.push(await feed(item));
    }
    return statuses;
  }, items, together);
}

// ---- Préparation : trois burgers, trois gâteaux et trois friandises en plus ----
await browser.size(1280, 800);
await browser.register(username);
await browser.createPet('Gigi', species);
const extraFoods = `(${userId},'burger',3),(${userId},'cake',3),(${userId},'treat',3)`;
sql(`insert into inventory (user_id,item_key,quantity) values ${extraFoods} on duplicate key update quantity=quantity+3;`);

// ---- Chaque aliment, servi dans la gamelle ----
for (const food of ['apple', 'treat', 'burger', 'cake', 'kibble']) {
  resetPet();
  await openFridgeInKitchen();
  const before = {
    hunger: petValue('hunger'),
    happiness: petValue('happiness'),
    cleanliness: petValue('cleanliness'),
    stock: food === 'kibble' ? 0 : stock(food),
    coins: coins(),
  };
  if (food === 'kibble') {
    // les croquettes viennent du sac sur le comptoir, pas du frigo : on sort et on revient pour que le frigo soit refermé
    await goToRoomByPlan('bedroom', 2400);
    await goToRoomByPlan('kitchen', 2400);
    await drag('.room-zone[data-zone=kibble]', await centerOf('#kitchen-bowl'));
  } else {
    await drag(`.food-chip[data-food=${food}]`, await centerOf('#kitchen-bowl'));
  }
  await sleep(MEAL_MS);
  const change = {
    h: petValue('hunger') - before.hunger,
    p: petValue('happiness') - before.happiness,
    c: petValue('cleanliness') - before.cleanliness,
  };
  const expected = EXPECTED_EFFECTS[food];
  const effectsText = `faim ${expected.hunger}, bonheur ${expected.happiness}, propreté ${expected.cleanliness}`;
  check(
    `${food} : les besoins changent comme avant la cuisine (${effectsText})`,
    Math.abs(change.h - expected.hunger) < 1
      && Math.abs(change.p - expected.happiness) < 1.5
      && Math.abs(change.c - expected.cleanliness) < 1.5,
    JSON.stringify(change),
  );
  if (food !== 'kibble') {
    check(`${food} : une unité consommée`, stock(food) === before.stock - 1, `${before.stock}->${stock(food)}`);
  }
  check(`${food} : les pièces comme avant (+2 quand il a faim)`, coins() - before.coins === 2);
}

// ---- Demandes simultanées : il reste une pomme, trois repas en même temps -> un seul passe ----
resetPet();
sql(`update inventory set quantity=1 where item_key='apple' and user_id=${userId};`);
await browser.nav('/game', GAME_PAGE_LOAD_MS);
const simultaneous = await postFeed(['apple', 'apple', 'apple'], { together: true });
check(
  'trois repas simultanés avec une seule pomme : un seul est accepté',
  simultaneous.filter((status) => status === 200).length === 1 && stock('apple') === 0,
  JSON.stringify(simultaneous),
);

// ---- Requêtes forgées : un aliment que le joueur n'a plus, un aliment inconnu, un objet qui n'est pas un aliment ----
const forged = await postFeed(['apple', 'nope', 'soap'], { together: false });
check(
  "plus de pomme / aliment inconnu / mauvais type d'objet : tous refusés",
  forged.every((status) => status >= 400),
  JSON.stringify(forged),
);

// ---- Les états : malade et fatigué il mange encore ; endormi la cuisine lui est fermée ; mort rien ne s'ouvre ----
resetPet();
sql(`update pets set health=20, energy=15 where user_id=${userId};`);
await openFridgeInKitchen();
check("malade et fatigué : le frigo s'ouvre et une friandise peut être servie", await fridgeIsOpen());
await drag('.food-chip[data-food=treat]', await centerOf('#kitchen-bowl'));
await sleep(MEAL_MS);
check('malade et fatigué : il est nourri', petValue('hunger') > 30);

resetPet();
await browser.nav('/game', GAME_PAGE_LOAD_MS);
await browser.click('[data-action=sleep]');
await sleep(4500);   // il va se coucher
await browser.click('[data-room-go=kitchen]');
await sleep(900);    // le temps laissé à la porte pour (ne pas) s'ouvrir
const room = await browser.ev(`document.querySelector('.room-frame').dataset.room`);
check(
  "endormi : l'animal reste dans la chambre, pas de cuisine",
  room === 'bedroom' && !(await browser.rect('.fridge-panel:not([hidden])')),
);

sql(`update pets set is_alive=0, health=0 where user_id=${userId};`);
await browser.nav('/game', 2800);
const adoptionScreenAndLockedDoors = await browser.inPage(() => {
  return !document.getElementById('dead-overlay').classList.contains('hidden')
    && document.querySelector('.house-plan').hasAttribute('data-locked');
});
check("mort : l'écran d'adoption est affiché, les portes verrouillées, le frigo fermé", adoptionScreenAndLockedDoors);

// les refus 422 des requêtes forgées sont attendus
const errors = [...new Set(browser.errors)].filter((error) => !error.startsWith('HTTP 422'));
check('aucune erreur JavaScript (les 422 des requêtes forgées sont attendus)', errors.length === 0, JSON.stringify(errors));

// ---- Bilan (le détail des échecs garde la forme { n, ok, d } que d'autres scripts lisent) ----
const failed = results
  .filter((result) => !result.passed)
  .map((result) => ({ n: result.name, ok: false, d: result.detail }));
console.log(`${species}: ${results.length - failed.length}/${results.length}`, JSON.stringify(failed));
browser.close();
