// Le parcours complet d'un joueur, joué comme un joueur : compte, adoption, caresse, les pièces de la maison (par le plan et
// par une porte), le repas au frigo, le brossage, la balle, le jeu de mémoire, le sommeil (portes fermées), la boutique,
// la décoration, le journal, l'historique, puis la déconnexion et la reconnexion. À la fin : aucune erreur JavaScript ni HTTP.
// Un compte de test neuf est créé pour ce scénario (aucun autre compte n'est touché).
// Usage : node tests/browser/journeys/journey.mjs [largeur hauteur espèce tactile(0|1) [rm]]
//   souris : node tests/browser/journeys/journey.mjs 1280 800 rabbit
//   tactile : node tests/browser/journeys/journey.mjs 844 390 kitty 1
//   mouvement réduit : node tests/browser/journeys/journey.mjs 1280 800 flame 0 rm
import { open, sleep, sql } from '../lib/browser.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const touch = process.argv[5] === '1';
const reducedMotion = process.argv[6] === 'rm';

// Durées connues des animations du jeu (attendre moins ferait mesurer ou toucher une scène qui bouge encore).
const GAME_PAGE_LOAD_MS = 3000;      // la page du jeu, la scène PixiJS et l'arrivée de l'animal
const ROOM_SETTLE_MS = 2500;         // le fondu, l'animal qui entre par la porte, la vue qui le suit sur téléphone
const CARESS_REACTION_MS = 800;      // la réaction de l'animal à la caresse, avant l'envoi au serveur
const FRIDGE_OPEN_MS = 900;          // le battant du frigo, puis le panneau des aliments
const MEAL_MS = 12500;               // l'animal va au bol et mange : la scène reste occupée jusque-là
const CLEAN_ROUTE_MS = 3800;         // l'animal va à la salle de bain, l'étagère s'ouvre, il se met à côté du panneau
const WAKE_UP_MS = 7000;             // le réveil : l'animal se lève et sort du lit
const DOOR_RESIST_WINDOW_MS = 900;   // le temps laissé à une porte pour (ne pas) s'ouvrir pendant le sommeil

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
const username = 'j_' + Date.now().toString().slice(-6);
const userId = `(select id from users where username='${username}')`;
const petValue = (column) => +sql(`select ${column} from pets where user_id=${userId};`);
const coins = () => +sql(`select coins from users where id=${userId}`);

const currentRoom = () => browser.ev(`document.querySelector('.room-frame').dataset.room`);
const playButtonDisabled = () => browser.ev(`document.querySelector('[data-action=play]').disabled`);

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
    await sleep(60);
    await browser.touch('touchEnd');
  } else {
    await browser.click(selector);
  }
}

/** Le doigt ou la souris : appuyer en `from`, glisser en ligne droite jusqu'à `to` (10 pas), lâcher. */
async function drag(from, to) {
  const steps = 10;
  const pointAt = (step) => ({
    x: from.x + (to.x - from.x) * step / steps,
    y: from.y + (to.y - from.y) * step / steps,
  });
  if (touch) {
    await browser.touch('touchStart', from.x, from.y);
    for (let step = 1; step <= steps; step++) {
      await browser.touch('touchMove', pointAt(step).x, pointAt(step).y);
      await sleep(25);
    }
    await browser.touch('touchEnd');
  } else {
    await browser.mouse('mouseMoved', from.x, from.y);
    await browser.mouse('mousePressed', from.x, from.y);
    for (let step = 1; step <= steps; step++) {
      await browser.mouse('mouseMoved', pointAt(step).x, pointAt(step).y, { down: 1 });
      await sleep(25);
    }
    await browser.mouse('mouseReleased', to.x, to.y);
  }
}

/** Change de pièce par le plan (la liste de la pastille de lieu), attend la nouvelle pièce, puis que la scène soit posée. */
async function goToRoomByPlan(room) {
  await press(`[data-room-go=${room}]`);
  await waitFor(async () => (await currentRoom()) === room, ROOM_SETTLE_MS);
  await sleep(ROOM_SETTLE_MS);
}

/** Touche un objet d'une pièce par son nom accessible (comme un lecteur d'écran le nomme). */
function clickZoneByLabel(room, labelStart) {
  return browser.inPage((roomName, label) => {
    document.querySelector(`.room-zones[data-room-layer=${roomName}] [aria-label^="${label}"]`).click();
  }, room, labelStart);
}

/** Les centres des taches de saleté dessinées sur l'animal. */
function dirtSpots() {
  return browser.inPage(() => {
    return [...document.querySelectorAll('.pet-svg .dirt circle')].map((circle) => {
      const box = circle.getBoundingClientRect();
      return [box.x + box.width / 2, box.y + box.height / 2];
    });
  });
}

/**
 * Frotte une tache de saleté avec la brosse tenue : 26 petits allers-retours.
 * Au doigt, la brosse est dessinée 52 px au-dessus du doigt (resources/js/pet/care/groom.js) : on touche plus bas pour qu'elle
 * passe sur la tache.
 */
async function scrubSpot(spotX, spotY) {
  if (touch) {
    const fingerY = spotY + 52;
    await browser.touch('touchStart', spotX, fingerY);
    for (let stroke = 0; stroke < 26; stroke++) {
      await browser.touch('touchMove', spotX + (stroke % 2 ? 14 : -14), fingerY + (stroke % 3) * 3);
      await sleep(50);
    }
    await browser.touch('touchEnd');
    await sleep(300);
  } else {
    await browser.mouse('mouseMoved', spotX, spotY);
    await browser.mouse('mousePressed', spotX, spotY);
    for (let stroke = 0; stroke < 26; stroke++) {
      await browser.mouse('mouseMoved', spotX + (stroke % 2 ? 14 : -14), spotY + (stroke % 3) * 3, { down: 1 });
      await sleep(45);
    }
    await browser.mouse('mouseReleased', spotX, spotY);
  }
}

/** Une caresse : appui tenu sur la tête, puis huit va-et-vient de 25 px. */
async function caress(headX, headY) {
  const strokeX = (stroke) => headX + (stroke % 2 ? 25 : -25);
  if (touch) {
    await browser.touch('touchStart', headX, headY);
    await sleep(250);
    for (let stroke = 0; stroke < 8; stroke++) {
      await browser.touch('touchMove', strokeX(stroke), headY);
      await sleep(90);
    }
    await browser.touch('touchEnd');
  } else {
    await browser.mouse('mouseMoved', headX, headY);
    await browser.mouse('mousePressed', headX, headY);
    await sleep(250);
    for (let stroke = 0; stroke < 8; stroke++) {
      await browser.mouse('mouseMoved', strokeX(stroke), headY, { down: 1 });
      await sleep(90);
    }
    await browser.mouse('mouseReleased', headX, headY);
  }
}

/** Clique un élément de la page s'il existe (sans déplacer la souris : un bouton d'une page du site). */
function clickIfPresent(selector) {
  return browser.inPage((target) => {
    document.querySelector(target)?.click();
  }, selector);
}

/** Achète des objets par la vraie route de la boutique (la fonction attend la fin des requêtes). */
function buyItems(items) {
  return browser.inPage(async (itemKeys) => {
    for (const item of itemKeys) {
      const token = document.querySelector('meta[name=csrf-token]').content;
      await fetch('/shop/buy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token, 'Accept': 'application/json' },
        body: JSON.stringify({ item }),
      });
    }
  }, items);
}

// ---- Préparation : un compte, l'adoption, un compagnon qui a besoin de soins et un peu d'argent ----
await browser.size(width, height, touch);
await browser.register(username);
await browser.nav('/pet/create', 0);
check("la scène d'adoption s'affiche", await waitFor(() => browser.rect('.creature'), 2500));
await browser.createPet('Gigi', species);
sql(`update pets set hunger=45, cleanliness=45, happiness=45, energy=80 where user_id=${userId};`);
sql(`update users set coins=300 where id=${userId};`);
await browser.nav('/game', GAME_PAGE_LOAD_MS);
const fitsTheScreen = await browser.inPage(() => {
  const page = document.documentElement;
  return page.scrollHeight <= innerHeight + 1 && page.scrollWidth <= innerWidth;
});
check("à l'arrivée, la page ne défile pas", fitsTheScreen);

// ---- La caresse : un va-et-vient sur la tête, qui doit arriver au serveur ----
const petBox = await browser.rect('#pet');
// on écoute les envois de la page vers /game/interact pour savoir ce que le jeu a transmis
await browser.inPage(() => {
  window.__interactBodies = [];
  const realFetch = window.fetch;
  window.fetch = (url, options) => {
    if (String(url).includes('/game/interact')) {
      window.__interactBodies.push(options && options.body);
    }
    return realFetch(url, options);
  };
});
await caress(petBox.x, petBox.y - petBox.h * 0.1);
await sleep(CARESS_REACTION_MS);
const interactBodies = JSON.stringify(await browser.ev('window.__interactBodies'));
check('la caresse arrive au serveur', interactBodies.includes('caress'));

// ---- La maison : chaque pièce par le plan, puis la porte dessinée dans le jardin ----
for (const room of ['kitchen', 'bathroom', 'playroom', 'garden', 'bedroom']) {
  await goToRoomByPlan(room);
  check(`le plan mène à la pièce ${room}`, (await currentRoom()) === room);
}
await press('[data-room-go=garden]');
await sleep(2400);
await clickZoneByLabel('garden', 'Porte');
// l'animal marche jusqu'à la porte, elle s'ouvre, puis le passage (jusqu'à 12,5 s) ; 600 ms pour que la chambre soit posée
await waitFor(async () => (await currentRoom()) === 'bedroom', 12500, 250);
await sleep(600);
check(
  "la porte du jardin mène à la chambre (l'animal y marche, elle s'ouvre, puis le passage)",
  (await currentRoom()) === 'bedroom',
);

// ---- La cuisine : Nourrir ouvre le frigo, on sert une pomme dans la gamelle ----
const hungerBefore = petValue('hunger');
await press('[data-action=feed]');
const fridgeInKitchen = async () => (await currentRoom()) === 'kitchen' && (await isVisible('.fridge-panel'));
check('Nourrir ouvre le frigo dans la cuisine', await waitFor(fridgeInKitchen, 3500));
await browser.key('Escape');
check('Échap ferme le frigo', await waitFor(async () => !(await isVisible('.fridge-panel')), 400));
await press('[data-action=feed]');
await sleep(FRIDGE_OPEN_MS);
await drag(await browser.rect('.food-chip[data-food=apple]'), await browser.rect('#kitchen-bowl'));
await sleep(MEAL_MS);
check(
  'une pomme servie depuis le frigo : la faim est comblée (serveur)',
  petValue('hunger') > hungerBefore,
  `${hungerBefore}->${petValue('hunger')}`,
);

// ---- La salle de bain : Nettoyer ouvre l'étagère, la brosse sur l'animal lance le brossage ----
const cleanlinessBefore = petValue('cleanliness');
await press('[data-action=clean]');
await sleep(CLEAN_ROUTE_MS);
check(
  "Nettoyer mène à la salle de bain et ouvre l'étagère (pas l'ancienne liste)",
  (await currentRoom()) === 'bathroom' && (await isVisible('.shelf-panel')) && !(await isVisible('#picker')),
);
await drag(await browser.rect('.tool-chip[data-tool=brush]'), await browser.rect('#pet'));
await waitFor(() => isVisible('.groom-layer'), 10000, 250);
await sleep(500);   // les taches de saleté apparaissent sur l'animal
const spots = await dirtSpots();
check(
  'le brossage commence (calque de brossage, taches visibles)',
  spots.length > 0 && (await browser.rect('.groom-layer')),
  'spots=' + spots.length,
);
for (const [spotX, spotY] of spots) {
  await scrubSpot(spotX, spotY);
}
check(
  'le brossage rend la propreté (serveur)',
  await waitFor(() => petValue('cleanliness') > cleanlinessBefore, 3000, 300),
  `${cleanlinessBefore}->${petValue('cleanliness')}`,
);

// ---- La chambre : Jouer lance la balle ----
await waitFor(async () => !(await playButtonDisabled()), 15000, 250);
await sleep(600);
await press('[data-action=play]');
await waitFor(() => isVisible('.fetch-layer'), 14000, 250);
check(
  'Jouer mène à la chambre et lance la balle',
  (await currentRoom()) === 'bedroom' && (await isVisible('.fetch-layer')),
);
if (await browser.rect('.groom-exit')) {
  await press('.groom-exit');
}
check('le jeu de balle se quitte', await waitFor(async () => !(await isVisible('.fetch-layer')), 1800));

// ---- La salle de jeux : le jeu de mémoire à la table ----
await waitFor(async () => !(await playButtonDisabled()), 15000, 250);
await goToRoomByPlan('playroom');
await clickZoneByLabel('playroom', 'Table de jeu');
check('la table ouvre le jeu de mémoire', await waitFor(() => browser.rect('.arena-level'), 1500));
await press('#arena-close');
const backInPlayroom = async () => !(await browser.rect('#arena')) && (await currentRoom()) === 'playroom';
check('on revient du jeu de mémoire dans la salle de jeux', await waitFor(backInPlayroom, 900));

// ---- Le sommeil : les portes résistent, le plan est verrouillé ----
await press('[data-action=sleep]');
const sleepLabel = () => browser.inPage(() => document.querySelector('[data-action=sleep] [data-label]')?.textContent);
const asleepInBedroom = async () => (await currentRoom()) === 'bedroom' && (await sleepLabel()).includes('Réveil');
check('Dormir depuis la salle de jeux : il dort dans la chambre', await waitFor(asleepInBedroom, 4800));
await press('[data-room-go=kitchen]');
await sleep(DOOR_RESIST_WINDOW_MS);
const planLockedWithoutMessage = await browser.inPage(() => {
  return document.querySelector('.house-plan').hasAttribute('data-locked')
    && !document.body.innerText.includes('occupé');
});
check(
  'pendant le sommeil les portes restent fermées, sans message',
  (await currentRoom()) === 'bedroom' && planLockedWithoutMessage,
);
await press('[data-action=sleep]');
await sleep(WAKE_UP_MS);

// ---- La boutique et la décoration ----
await browser.nav('/shop', 1800);
const coinsBefore = coins();
await clickIfPresent('[data-buy]');
check('un achat à la boutique coûte des pièces', await waitFor(() => coins() < coinsBefore, 1200, 300));
await buyItems(['rug_sun', 'lantern']);
await browser.nav('/inventory', 2000);
await clickIfPresent('[data-decor-card=rug_sun] [data-place]');
await sleep(1000);   // la requête qui installe le tapis
await browser.nav('/game', 2500);
const decorShown = await browser.inPage(() => {
  return [...document.querySelectorAll('.room-frame .room-decor-item')]
    .some((item) => getComputedStyle(item).display !== 'none');
});
check('la décoration se voit dans la chambre', decorShown);
await browser.nav('/journal', 1800);
check('la page du journal a du contenu', (await browser.ev('document.body.innerText.length')) > 200);
await browser.nav('/history', 1800);
check("la page de l'historique a du contenu", (await browser.ev('document.body.innerText.length')) > 100);

// ---- Déconnexion, reconnexion : le compagnon est toujours là ----
await browser.inPage(async () => {
  const token = document.querySelector('meta[name=csrf-token]').content;
  await fetch('/logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ _token: token }),
  });
});
await browser.nav('/login', 900);
await browser.inPage(async (name) => {
  const token = document.querySelector('input[name=_token]')?.value;
  if (token) {
    await fetch('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ _token: token, username: name, password: 'secret12' }),
      redirect: 'manual',
    });
  }
}, username);
await browser.nav('/game', 2500);
check('après la reconnexion, le compagnon est là', await browser.rect('#pet'));

// les erreurs du serveur de développement de Vite (node_modules/.vite) ne viennent pas du jeu
const errors = [...new Set(browser.errors)].filter((error) => !/node_modules\/\.vite/.test(error));
check('aucune erreur JavaScript ni HTTP', errors.length === 0, JSON.stringify(errors));

// ---- Bilan (le détail des échecs garde la forme { n, ok, d } que d'autres scripts lisent) ----
const failed = results
  .filter((result) => !result.passed)
  .map((result) => ({ n: result.name, ok: false, d: result.detail }));
const mode = `${touch ? 'touch' : 'mouse'} ${species}${reducedMotion ? ' RM' : ''}`;
console.log(`${width}x${height} ${mode}: ${results.length - failed.length}/${results.length}`, JSON.stringify(failed));
browser.close();
