// Ce que le joueur voit selon l'état de son animal : les soins disponibles, ou estompés avec leur raison ; malade
// (« patraque ») ; endormi (seul Réveiller reste, les portes résistent) ; occupé par un bain (la pastille de lieu et les
// besoins estompés). Comment : l'état est posé dans la base (compte de test), la page rechargée, puis on lit les boutons des
// soins (data-action).
// Un compte de test neuf est créé pour ce scénario (aucun autre compte n'est touché).
// Usage : node tests/browser/journeys/states.mjs [espèce]
import { open, sleep, sql } from '../lib/browser.mjs';

const species = process.argv[2] || 'kitty';

const GAME_PAGE_LOAD_MS = 2800;
const FALL_ASLEEP_MS = 4800;     // l'animal va au lit et s'endort
const WAKE_UP_MS = 7000;         // le réveil : l'animal se lève et sort du lit
const REFUSAL_WINDOW_MS = 700;   // le temps laissé à un panneau pour (ne pas) s'ouvrir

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
const username = 's_' + Date.now().toString().slice(-6);
const userId = `(select id from users where username='${username}')`;
const setPet = (values) => sql(`update pets set ${values} where user_id=${userId};`);
const reloadGame = () => browser.nav('/game', GAME_PAGE_LOAD_MS);

/** Les soins du bas de l'écran : { feed: { unavailable, disabled, reason }, play: …, clean: …, sleep: … }. */
function readCares() {
  return browser.inPage(() => {
    const cares = {};
    for (const button of document.querySelectorAll('[data-action]')) {
      cares[button.dataset.action] = {
        unavailable: button.classList.contains('is-unavailable'),
        disabled: button.disabled,
        reason: button.dataset.why || '',
      };
    }
    return cares;
  });
}

/** L'opacité calculée d'un élément (une transition CSS l'estompe). */
function opacityOf(selector) {
  return browser.inPage((target) => +getComputedStyle(document.querySelector(target)).opacity, selector);
}

// ---- Préparation ----
await browser.size(1280, 800);
await browser.register(username);
await browser.createPet('Gigi', species);

// ---- Un animal qui a besoin de soins : rien n'est estompé ----
setPet('hunger=50, happiness=50, cleanliness=50, energy=60, health=100');
await reloadGame();
let cares = await readCares();
check(
  "besoin de soins : rien n'est estompé",
  !cares.feed.unavailable && !cares.play.unavailable && !cares.clean.unavailable && !cares.sleep.unavailable,
  JSON.stringify(cares),
);

// ---- Rassasié, propre, heureux, reposé : les quatre soins estompés, chacun avec sa raison ----
setPet('hunger=96, cleanliness=96, happiness=97, energy=95');
await reloadGame();
cares = await readCares();
check(
  'rassasié, propre, heureux, reposé : les quatre soins sont estompés avec leur raison',
  cares.feed.unavailable && cares.clean.unavailable && cares.play.unavailable && cares.sleep.unavailable
    && /plus faim/.test(cares.feed.reason) && /propre/.test(cares.clean.reason) && /fatigué/.test(cares.sleep.reason),
  JSON.stringify(cares),
);
await browser.click('[data-action=feed]');
await sleep(REFUSAL_WINDOW_MS);
const refusalShown = await browser.ev(`document.body.innerText.includes("n'a plus faim")`);
const fridgeOpened = await browser.ev(`!!document.querySelector('.fridge-panel:not([hidden])')`);
check("appuyer sur un soin estompé dit pourquoi (message), rien ne s'ouvre", refusalShown && !fridgeOpened);

// ---- Malade : Jouer est estompé (« patraque »), les autres soins non ----
const now = Math.floor(Date.now() / 1000);
const illness = `illness_kind='chill', illness_started_at=${now}, illness_ends_at=${now + 9000}`;
setPet(`hunger=60, cleanliness=60, happiness=50, energy=70, ${illness}`);
await reloadGame();
cares = await readCares();
check(
  'malade : Jouer est estompé (« patraque »), les autres soins non',
  cares.play.unavailable && /patraque/.test(cares.play.reason) && !cares.feed.unavailable && !cares.clean.unavailable,
  JSON.stringify(cares.play),
);

// ---- Endormi : seul Réveiller reste, les portes du plan sont estompées et résistent ----
setPet('illness_kind=null, illness_ends_at=null, energy=30');
await reloadGame();
await browser.click('[data-action=sleep]');
const onlyWakeUpLeft = () => {
  return cares.sleep.disabled === false && cares.feed.disabled && cares.play.disabled && cares.clean.disabled;
};
await waitFor(async () => {
  cares = await readCares();
  return onlyWakeUpLeft();
}, FALL_ASLEEP_MS, 300);
check('endormi : seul « Réveiller » peut être pressé', onlyWakeUpLeft(), JSON.stringify(cares));
const planLocked = await browser.inPage(() => document.querySelector('.house-plan').hasAttribute('data-locked'));
check(
  'endormi : les portes du plan sont estompées et verrouillées',
  planLocked && (await opacityOf('[data-room-go=kitchen]')) < 1,
);
await browser.click('[data-room-go=kitchen]');
await sleep(900);   // le temps laissé à la porte pour (ne pas) s'ouvrir
const room = await browser.ev(`document.querySelector('.room-frame').dataset.room`);
check('endormi : la porte résiste (toujours dans la chambre, pas de message)', room === 'bedroom');
await browser.click('[data-action=sleep]');
await sleep(WAKE_UP_MS);

// ---- Occupé par un bain : la pastille de lieu et les besoins sont estompés, puis reviennent ----
setPet('cleanliness=30, energy=70');
await reloadGame();
await browser.click('[data-room-go=bathroom]');
await sleep(2800);   // le changement de pièce et l'entrée de l'animal
await browser.inPage(() => {
  document.querySelector('.room-zones[data-room-layer=bathroom] .room-zone[data-zone=tub]').click();
});
const dimmedWhileBathing = async () => (await opacityOf('.hud-room')) < 0.6 && (await opacityOf('[data-action=feed]')) < 0.7;
check('occupé (bain) : la pastille de lieu et les besoins sont estompés', await waitFor(dimmedWhileBathing, 3800));
await browser.key('Escape');
check(
  'une fois le bain arrêté : tout redevient normal',
  await waitFor(async () => (await opacityOf('.house-plan')) === 1, 1800),
);

// les erreurs du serveur de développement de Vite (node_modules/.vite) ne viennent pas du jeu
const errors = [...new Set(browser.errors)].filter((error) => !/node_modules\/\.vite/.test(error));
check('aucune erreur JavaScript', errors.length === 0, JSON.stringify(errors));

const failedCount = results.filter((result) => !result.passed).length;
console.log(`states ${species}: ${results.length - failedCount}/${results.length}`);
browser.close();
