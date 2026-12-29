// La cuisine jouée comme un joueur : Nourrir ouvre le frigo, un aliment glissé dans la gamelle est servi (et consommé une seule
// fois, seulement quand le serveur accepte), un aliment lâché ailleurs n'est pas perdu, les recettes (la pomme coupée sur la
// planche, le burger monté, le gâteau décoré), les croquettes du sac, le refus quand l'animal n'a plus faim, et deux Entrée
// rapides qui ne servent qu'un repas. Chaque résultat est lu dans la base (inventaire et faim du compte de test).
// Un compte de test neuf est créé pour ce scénario (aucun autre compte n'est touché).
// Usage : node tests/browser/rooms/kitchen.mjs [largeur hauteur espèce tactile(0|1) [rm]]
import { open, sleep, sql } from '../lib/browser.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const touch = process.argv[5] === '1';
const reducedMotion = process.argv[6] === 'rm';

const GAME_PAGE_LOAD_MS = 2500;
const ROOM_SETTLE_MS = 2500;        // le fondu, l'animal qui entre par la porte, la vue qui le suit sur téléphone
const FEED_ROUTE_MS = 3500;         // depuis la chambre, l'animal va à la cuisine et le frigo s'ouvre
const FRIDGE_OPEN_MS = 900;         // le battant du frigo, puis le panneau des aliments
const MEAL_MS = 12000;              // il va au bol et mange ; on observe tout le repas : un aliment part-il deux fois ?
const PREP_STEP_MS = 650;           // une étape d'une recette (un étage du burger, une décoration du gâteau)
const REFUSAL_WINDOW_MS = 600;      // le temps laissé au frigo pour (ne pas) s'ouvrir

const results = [];

function check(name, passed, detail = '') {
  results.push({ name, passed: !!passed, detail });
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open({ rm: reducedMotion });
const username = 'k_' + Date.now().toString().slice(-6);
const userId = `(select id from users where username='${username}')`;
const hunger = () => +sql(`select hunger from pets where user_id=${userId};`);

function stock(item) {
  const quantity = sql(`select coalesce(sum(quantity),0) from inventory where item_key='${item}' and user_id=${userId};`);
  return +(quantity || 0);
}

/** Un animal qui a faim (et assez heureux et propre pour que rien d'autre ne passe avant le repas). */
function makeHungry(hungerValue = 40) {
  sql(`update pets set hunger=${hungerValue},happiness=60,cleanliness=70 where user_id=${userId};`);
}

const currentRoom = () => browser.ev(`document.querySelector('.room-frame').dataset.room`);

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

async function centerOf(selector) {
  const box = await browser.rect(selector);
  return { x: box.x, y: box.y };
}

/** Le contenu du frigo, lu sur ses boutons : « apple×5,treat×1,… ». */
function fridgeContents() {
  return browser.inPage(() => {
    return [...document.querySelectorAll('.food-chip')]
      .map((chip) => chip.dataset.food + chip.querySelector('[data-qty]').textContent)
      .join(',');
  });
}

/** Le centre d'un élément, mesuré sans le faire défiler (pendant une prise, la pièce ne doit pas bouger). */
function centerInPage(selector) {
  return browser.inPage((target) => {
    const box = document.querySelector(target).getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }, selector);
}

/** Un appui bref : un clic à la souris, ou un toucher du doigt. */
async function press(selector) {
  const target = await browser.rect(selector);
  if (touch) {
    await browser.touch('touchStart', target.x, target.y);
    await sleep(60);
    await browser.touch('touchEnd');
  } else {
    await browser.click(selector);
  }
}

/**
 * Prend ce qui est sous `selector` (appui tenu 350 ms, comme un joueur qui saisit), le glisse en 12 pas jusqu'à `destination`,
 * le lâche. `destination` peut être un sélecteur : il est alors mesuré une fois la prise commencée (sur un téléphone la pièce
 * peut changer de taille à ce moment-là).
 */
async function drag(selector, destination) {
  const from = await browser.rect(selector);
  if (!from) {
    check('élément introuvable : ' + selector, false);
    return;
  }
  const steps = 12;
  let to = destination;
  const measureDestination = async () => {
    if (typeof destination === 'string') {
      to = await centerInPage(destination);
    }
  };
  const pointAt = (step) => ({
    x: from.x + (to.x - from.x) * step / steps,
    y: from.y + (to.y - from.y) * step / steps,
  });
  if (touch) {
    await browser.touch('touchStart', from.x, from.y);
    await sleep(350);
    await measureDestination();
    for (let step = 1; step <= steps; step++) {
      await browser.touch('touchMove', pointAt(step).x, pointAt(step).y);
      await sleep(25);
    }
    await browser.touch('touchEnd');
  } else {
    await browser.mouse('mouseMoved', from.x, from.y);
    await browser.mouse('mousePressed', from.x, from.y);
    await sleep(350);
    await measureDestination();
    for (let step = 1; step <= steps; step++) {
      await browser.mouse('mouseMoved', pointAt(step).x, pointAt(step).y, { down: 1 });
      await sleep(25);
    }
    await browser.mouse('mouseReleased', to.x, to.y);
  }
}

/** Recharge le jeu et va à la cuisine par le plan. */
async function reloadInKitchen() {
  await browser.nav('/game', GAME_PAGE_LOAD_MS);
  await press('[data-room-go=kitchen]');
  await sleep(ROOM_SETTLE_MS);
}

/** Recharge le jeu, va à la cuisine et ouvre le frigo par Nourrir. */
async function reloadWithFridgeOpen() {
  await reloadInKitchen();
  await press('[data-action=feed]');
  await sleep(FRIDGE_OPEN_MS);
}

/** Coupe l'aliment posé sur la planche : un trait de gauche à droite, à 30 %, 50 % puis 70 % de la hauteur. */
async function cutThreeTimes() {
  const board = await browser.rect('[data-stage]');
  for (let cut = 0; cut < 3; cut++) {
    const cutY = board.t + board.h * (0.3 + 0.2 * cut);
    const xAt = (step) => board.l + board.w * (0.15 + 0.07 * step);
    if (touch) {
      await browser.touch('touchStart', xAt(0), cutY);
      for (let step = 1; step <= 8; step++) {
        await browser.touch('touchMove', xAt(step), cutY);
        await sleep(20);
      }
      await browser.touch('touchEnd');
    } else {
      await browser.mouse('mouseMoved', xAt(0), cutY);
      await browser.mouse('mousePressed', xAt(0), cutY);
      for (let step = 1; step <= 8; step++) {
        await browser.mouse('mouseMoved', xAt(step), cutY, { down: 1 });
        await sleep(20);
      }
      await browser.mouse('mouseReleased', board.l + board.w * 0.7, cutY);
    }
    await sleep(300);
  }
}

/** Touche la planche `times` fois : chaque appui ajoute une étape de la recette. */
async function tapBoard(times) {
  for (let tap = 0; tap < times; tap++) {
    await press('[data-stage]');
    await sleep(PREP_STEP_MS);
  }
}

/** Achète des aliments par la vraie route de la boutique (la fonction attend la fin des requêtes). */
function buyItems(items) {
  return browser.inPage(async (itemKeys) => {
    const token = document.querySelector('meta[name=csrf-token]').content;
    for (const item of itemKeys) {
      await fetch('/shop/buy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token, 'Accept': 'application/json' },
        body: JSON.stringify({ item }),
      });
    }
  }, items);
}

// ---- Préparation : un animal qui a faim, des aliments achetés par la vraie route de la boutique ----
await browser.size(width, height, touch);
await browser.register(username);
await browser.createPet('Gigi', species);
sql(`update users set coins=200 where username='${username}';`);
makeHungry();
await browser.nav('/game', GAME_PAGE_LOAD_MS);
await buyItems(['apple', 'apple', 'treat', 'burger', 'cake']);
await browser.nav('/game', GAME_PAGE_LOAD_MS);

// ---- 1. Nourrir, depuis la chambre : la cuisine et le frigo ----
await press('[data-action=feed]');
await sleep(FEED_ROUTE_MS);
check(
  'Nourrir mène à la cuisine et ouvre le frigo',
  (await currentRoom()) === 'kitchen' && (await isVisible('.fridge-panel')),
);
const contents = await fridgeContents();
check('le frigo montre les quantités', contents === 'apple×5,treat×1,burger×1,cake×1', contents);
await browser.shot(`k_fridge_${width}x${height}`);

// ---- 2. Une friandise glissée dans la gamelle : rien n'est consommé avant l'accord du serveur, puis elle l'est ----
const treatsBefore = stock('treat');
const hungerBeforeTreat = hunger();
await drag('.food-chip[data-food=treat]', await centerOf('#kitchen-bowl'));
await sleep(MEAL_MS);
check(
  "la friandise lâchée sur la gamelle : le serveur l'a consommée et a nourri l'animal",
  stock('treat') === treatsBefore - 1 && hunger() > hungerBeforeTreat,
  `treat ${treatsBefore}->${stock('treat')} hunger ${hungerBeforeTreat}->${hunger()}`,
);
check('le frigo est fermé après le repas', !(await isVisible('.fridge-panel')));

// ---- 3. Annuler : une pomme prise puis lâchée loin de tout ----
makeHungry();
await reloadWithFridgeOpen();
const applesBefore = stock('apple');
const hungerBeforeApple = hunger();
await browser.shot(`k_fridge2_${width}x${height}`);
await drag('.food-chip[data-food=apple]', { x: 640, y: 120 });
await sleep(800);   // la pomme revient dans le frigo
check(
  "un aliment lâché nulle part : rien n'est consommé",
  stock('apple') === applesBefore && hunger() === hungerBeforeApple,
);
check('le frigo reste ouvert après une annulation', await isVisible('.fridge-panel'));

// ---- 4. Une recette : la pomme coupée sur la planche, puis l'assiette servie ----
await drag('.food-chip[data-food=apple]', await centerOf('#kitchen-board'));
await sleep(700);   // le panneau de préparation s'ouvre
check(
  'la planche ouvre la recette de la pomme',
  (await isVisible('.prep-panel')) && (await isVisible('.prep-cut')),
);
await browser.shot(`k_prep_${width}x${height}`);
await cutThreeTimes();
check('trois coupes donnent une assiette', await isVisible('.prep-plate'));
check(
  "rien n'est consommé pendant la préparation",
  stock('apple') === applesBefore && hunger() === hungerBeforeApple,
);
await browser.shot(`k_plate_${width}x${height}`);
await drag('.prep-plate', await centerOf('#kitchen-bowl'));
await sleep(MEAL_MS);
check(
  'la pomme préparée est servie : consommée une fois, la faim est comblée',
  stock('apple') === applesBefore - 1 && hunger() > hungerBeforeApple,
  `apple ${applesBefore}->${stock('apple')} hunger ${hungerBeforeApple}->${hunger()}`,
);

// ---- 5. Les croquettes : le sac sur le comptoir, sans aliment du frigo ----
makeHungry();
await reloadInKitchen();
const hungerBeforeKibble = hunger();
await drag('.room-zone[data-zone=kibble]', '#kitchen-bowl');
await sleep(MEAL_MS);
check(
  "les croquettes versées : la faim est comblée, aucun aliment n'est utilisé",
  hunger() > hungerBeforeKibble && stock('apple') === applesBefore - 1,
  `hunger ${hungerBeforeKibble}->${hunger()}`,
);

// ---- 6. Plus faim : refusé avant tout ----
sql(`update pets set hunger=95 where user_id=${userId};`);
await reloadInKitchen();
await press('[data-action=feed]');
await sleep(REFUSAL_WINDOW_MS);
check(
  "plus faim : le frigo ne s'ouvre pas",
  !(await isVisible('.fridge-panel')) && (await browser.ev(`document.body.innerText.includes("n'a plus faim")`)),
);

// ---- 7. Les recettes du burger et du gâteau ----
makeHungry();
await reloadWithFridgeOpen();
await drag('.food-chip[data-food=burger]', await centerOf('#kitchen-board'));
await sleep(600);   // le panneau de préparation s'ouvre
await tapBoard(4);
check('le burger est monté en 4 appuis', await isVisible('.prep-plate'));
await browser.shot(`k_burger_${width}x${height}`);
await browser.key('Escape');
await sleep(500);
check(
  'Échap remet le burger au frigo (frigo affiché, rien de consommé)',
  (await isVisible('.fridge-panel')) && stock('burger') === 1,
);

await drag('.food-chip[data-food=cake]', await centerOf('#kitchen-board'));
await sleep(600);
await tapBoard(3);
check('le gâteau est décoré en 3 appuis', await isVisible('.prep-plate'));
await browser.shot(`k_cake_${width}x${height}`);
const cakesBefore = stock('cake');
await drag('.prep-plate', await centerOf('#kitchen-bowl'));
await sleep(MEAL_MS);
check('le gâteau décoré est servi', stock('cake') === cakesBefore - 1, `cake ${cakesBefore}->${stock('cake')}`);

// ---- 8. Deux Entrée très rapides sur un aliment : un seul repas ----
makeHungry(30);
await reloadWithFridgeOpen();
await browser.inPage(() => {
  const chip = document.querySelector('.food-chip[data-food=apple]');
  chip.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  chip.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
});
await sleep(MEAL_MS);
check('deux Entrée sur un aliment : consommé une seule fois', stock('apple') === applesBefore - 2, `apple ${stock('apple')}`);

check('aucune erreur JavaScript', browser.errors.length === 0, JSON.stringify([...new Set(browser.errors)]));

// ---- Bilan (le détail des échecs garde la forme { n, ok, d } que d'autres scripts lisent) ----
const failed = results
  .filter((result) => !result.passed)
  .map((result) => ({ n: result.name, ok: false, d: result.detail }));
const mode = `${touch ? 'touch' : 'mouse'} ${species}${reducedMotion ? ' RM' : ''}`;
console.log(`${width}x${height} ${mode}: ${results.length - failed.length}/${results.length}`, JSON.stringify(failed));
browser.close();
