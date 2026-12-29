// Toutes les façons d'interrompre une activité (Bloc B, docs/conception/historique-des-decisions.md), et l'allure de l'animal
// ensuite : une porte, un changement de pièce, un panneau fermé, un geste annulé (« Arrêter »), la fenêtre qui perd le focus,
// la manette débranchée, un soin du dock demandé au milieu d'une activité engagée.
// Après chacune : l'animal est debout sur le sol de la pièce affichée, sans pose, libre (plus rien ne tourne), le directeur
// est libre, et rien n'a été envoyé au serveur pour ce qui a été annulé.
// Comment : un compte de test ; chaque scénario recharge le jeu avec un compagnon sale (pour que le bain et la brosse soient
// possibles) et espionne les requêtes POST envoyées.
// Usage : node tests/browser/journeys/interruptions.mjs [largeur] [hauteur] [espèce] [touch]
import { open, sleep, sql } from '../lib/browser.mjs';
import { installPad, padOf, padState } from '../lib/fake-pad.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'rabbit';
const touch = process.argv.includes('touch');

const ROOM_CHANGE_MS = 3200;   // la caméra glisse, l'animal traverse la porte
// la scène est dessinée en 800 x 600 unités, posée en bas du cadre ; le sol va de y = 480 à 600
const FLOOR_TOP = 480;
const FLOOR_BOTTOM = 600;
const PAW_ARRIVED_PX = 6;

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();
await installPad(browser);
const pad = padOf(browser);
await browser.size(width, height, touch);

// ---- Préparation : un compte de test et son compagnon ----
const username = 'int_' + Date.now().toString().slice(-6);
await browser.register(username);
await browser.createPet('Ilo', species);

/** Attend qu'une condition, exécutée dans la page, devienne vraie, et rend true (ou false si le délai est écoulé). */
async function waitFor(pageCondition, timeoutMs = 6000, ...args) {
  for (let elapsed = 0; elapsed < timeoutMs; elapsed += 150) {
    if (await browser.inPage(pageCondition, ...args)) {
      return true;
    }
    await sleep(150);
  }
  return false;
}

const directorIsFree = () => !window.__tamaDirector.current;
const shown = (selector) => !!document.querySelector(selector);

function resetPetNeeds() {
  sql(`update pets set hunger=80, energy=85, happiness=40, cleanliness=30, health=100, illness_kind=null `
    + `where user_id=(select id from users where username='${username}');`);
}

const currentRoom = () => browser.ev(`document.querySelector('.room-frame').dataset.room`);
const zoneSelector = (room, zone) => `.room-zones[data-room-layer=${room}] [data-zone=${zone}]`;

function clickInPage(selector) {
  return browser.inPage((target) => {
    document.querySelector(target).click();
  }, selector);
}

function clickDock(action) {
  return browser.inPage((actionName) => {
    document.querySelector(`[data-action=${actionName}]`)?.click();
  }, action);
}

const isPanelOpen = (panelClass) => browser.inPage(shown, `.${panelClass}:not([hidden])`);
const isBathShown = () => browser.inPage(shown, '.bath-ui:not([hidden])');

async function goToRoom(room) {
  if ((await currentRoom()) === room) {
    return;
  }
  await clickInPage(`[data-room-go=${room}]`);
  await sleep(ROOM_CHANGE_MS);
}

/** S'exécute dans la page : note chaque POST envoyé (adresse raccourcie + début du corps) dans window.__posts. */
function spyOnPosts() {
  window.__posts = [];
  const originalFetch = window.fetch;
  window.fetch = (url, options) => {
    if (options?.method === 'POST') {
      const shortUrl = String(url).replace(/.*\/(game|minigame)\//, '');
      window.__posts.push(shortUrl + ' ' + String(options.body || '').slice(0, 60));
    }
    return originalFetch(url, options);
  };
}

/** Recharge le jeu pour un scénario neuf : besoins remis, astuces déjà vues, espion sur les POST. */
async function startScenario() {
  resetPetNeeds();
  await browser.nav('/game', 3000);
  await browser.inPage(() => {
    const seen = ['plan', 'needs', 'room:kitchen', 'room:garden', 'room:bathroom', 'room:playroom'];
    localStorage.setItem('tamalife:hints', JSON.stringify(seen));
  });
  await browser.inPage(spyOnPosts);
}

const clearPosts = () => browser.inPage(() => {
  window.__posts = [];
});

/** Les POST du joueur (les promenades autonomes et les simples contacts avec l'animal sont ignorés). */
const sentPosts = () => browser.inPage(() => window.__posts.filter((post) => !/autonomy|interact/.test(post)));

function isSwinging() {
  return browser.inPage(() => {
    const seat = document.querySelector('#gar-swing .gar-swing-in');
    return !!seat?.style.transform && seat.style.transform !== 'rotate(0deg)';
  });
}

/** S'exécute dans la page : les pieds de l'animal (unités de la pièce), sa pose, la pièce, le directeur, l'eau. */
function readPet() {
  const frame = document.querySelector('.room-frame').getBoundingClientRect();
  const scale = Math.max(frame.width / 800, frame.height / 600);
  const rig = document.querySelector('#pet .pet-rig').getBoundingClientRect();
  const feetY = (rig.bottom - frame.top - (frame.height - 600 * scale)) / scale;
  const feetX = (rig.left + rig.width / 2 - frame.left - (frame.width - 800 * scale) / 2) / scale;
  return {
    fx: Math.round(feetX),
    fy: Math.round(feetY),
    pose: document.getElementById('pet').dataset.pose || '',
    room: document.querySelector('.room-frame').dataset.room,
    director: window.__tamaDirector.current?.name || '',
    opacity: +getComputedStyle(document.querySelector('#pet')).opacity,
    wet: !!window.__tamaActivities.floor.inObstacle(feetX, feetY),
  };
}

/**
 * L'animal après une interruption : au sol de la pièce affichée, sans pose, libre, le directeur libre (ou occupé par l'activité
 * attendue `expectedActivity`, une expression régulière en texte), visible, hors de l'eau, et la balançoire arrêtée.
 */
async function checkPetIsCoherent(label, { room: expectedRoom = null, wait = 2500, expectedActivity = '' } = {}) {
  await waitFor(directorIsFree, wait);
  await sleep(700);   // l'animal finit de se poser
  const pet = await browser.inPage(readPet);
  const onFloor = pet.fy >= FLOOR_TOP && pet.fy <= FLOOR_BOTTOM;
  const directorFree = !pet.director || (!!expectedActivity && new RegExp(expectedActivity).test(pet.director));
  const inExpectedRoom = !expectedRoom || pet.room === expectedRoom;
  const visibleAndDry = pet.opacity > 0.5 && !pet.wet;
  const coherent = onFloor && !pet.pose && directorFree && visibleAndDry && inExpectedRoom && !(await isSwinging());
  check(
    `${label} → l'animal est cohérent (au sol, sans pose, libre${expectedRoom ? ', dans ' + expectedRoom : ''})`,
    coherent,
    JSON.stringify(pet),
  );
  return pet;
}

// ---- 1. La balançoire coupée par une porte, un changement de pièce, un autre objet, le dock ----
const swingInterruptions = [
  {
    label: 'balançoire coupée par la porte',
    interrupt: () => clickInPage(zoneSelector('garden', 'door')),
    room: 'bedroom',
  },
  {
    label: 'balançoire coupée par la liste des pièces',
    interrupt: () => clickInPage('[data-room-go=playroom]'),
    room: 'playroom',
  },
  {
    label: 'balançoire coupée par un autre objet (la mare)',
    interrupt: () => clickInPage(zoneSelector('garden', 'pond')),
    room: 'garden',
  },
  {
    // « Jouer » emmène l'animal dans la chambre, où la balle (ou un soin) peut encore être en cours
    label: 'balançoire coupée par le dock « Jouer » (la chambre)',
    interrupt: () => clickDock('play'),
    room: 'bedroom',
    expectedActivity: 'care|ball',
  },
];
for (const { label, interrupt, room, expectedActivity = '' } of swingInterruptions) {
  await startScenario();
  await goToRoom('garden');
  await clickInPage(zoneSelector('garden', 'swing'));
  await waitFor(() => !!document.querySelector('#gar-swing .gar-swing-in')?.style.transform, 9000);
  await sleep(1200);   // l'animal se balance un moment
  await clearPosts();
  await interrupt();
  await sleep(4500);   // le temps de la sortie et, selon le cas, du changement de pièce
  await checkPetIsCoherent(label, { expectedActivity, room });
  const posts = await sentPosts();
  check(`${label} : rien d'envoyé pour la balançoire`, !posts.some((post) => /action.*play/.test(post)), JSON.stringify(posts));
}

// ---- 2. Un repos sous l'arbre interrompu en chemin ----
await startScenario();
await goToRoom('garden');
await clickInPage(zoneSelector('garden', 'tree'));
await waitFor(() => window.__tamaDirector.current?.name === 'tree', 3000);
// on interrompt tout de suite : s'il est déjà arrivé sous l'arbre, il s'y repose normalement et ce n'est plus « en chemin »
await sleep(100);
await browser.inPage(() => {
  window.__tamaDirector.yieldNow();
});
await checkPetIsCoherent('repos sous l\'arbre interrompu en chemin');

// ---- 3. Un panneau fermé : le frigo (par son bouton), l'étagère (par Échap) ----
await startScenario();
await goToRoom('kitchen');
await clickInPage(zoneSelector('kitchen', 'fridge'));
await waitFor(shown, 6000, '.fridge-panel:not([hidden])');
await browser.inPage(() => {
  document.querySelector('.fridge-panel [data-exit]')?.click();
});
await sleep(800);
check(
  'frigo fermé par son bouton : plus de panneau, directeur libre, rien de servi',
  !(await isPanelOpen('fridge-panel')) && !(await sentPosts()).length,
  JSON.stringify(await sentPosts()),
);
await checkPetIsCoherent('frigo fermé', { room: 'kitchen' });

await startScenario();
await goToRoom('bathroom');
await clickInPage(zoneSelector('bathroom', 'shelf'));
await waitFor(shown, 6000, '.shelf-panel:not([hidden])');
await browser.key('Escape');
await sleep(900);
check('étagère fermée par Échap : plus de panneau', !(await isPanelOpen('shelf-panel')));
await checkPetIsCoherent('étagère fermée', { room: 'bathroom' });

// ---- 4. Un geste annulé : la brosse arrêtée (« Arrêter ») ; rien n'est nettoyé ----
await startScenario();
await goToRoom('bathroom');
await clickInPage(zoneSelector('bathroom', 'brush'));
const brushingStarted = await waitFor(shown, 9000, '.groom-exit');
if (brushingStarted) {
  await sleep(600);
  await clearPosts();
  await clickInPage('.groom-exit');
  await sleep(1200);
  const posts = await sentPosts();
  check('brosse arrêtée : rien n\'est nettoyé ni envoyé', !posts.some((post) => /clean/.test(post)), JSON.stringify(posts));
  await checkPetIsCoherent('brosse arrêtée', { room: 'bathroom' });
} else {
  check('la brosse démarre', false, 'pas de .groom-exit');
}

// ---- 5. Une activité engagée (le bain) refuse les soins du dock et la liste des pièces, avec un geste ----
await startScenario();
await goToRoom('bathroom');
await clickInPage(zoneSelector('bathroom', 'tub'));
await waitFor(shown, 8000, '.bath-ui:not([hidden])');
await sleep(500);
await clickDock('play');
await sleep(9500);   // l'ancienne version attendait 8 s puis quittait la pièce quand même : on attend plus longtemps
check(
  'pendant le bain, le dock « Jouer » ne fait pas quitter la salle de bain',
  (await currentRoom()) === 'bathroom' && await isBathShown(),
  await currentRoom(),
);
await clickDock('feed');
await sleep(1500);
check(
  'pendant le bain, le dock « Nourrir » est refusé (on reste au bain)',
  (await currentRoom()) === 'bathroom' && await isBathShown(),
  await currentRoom(),
);
await browser.key('Escape');
await sleep(1500);

// ---- 6. La fenêtre perd le focus / la manette est débranchée pendant un appui tenu (une caresse) ----
function petCaressPoint() {
  return browser.inPage(() => {
    const rig = document.querySelector('#pet .pet-rig').getBoundingClientRect();
    return { x: rig.left + rig.width / 2, y: rig.top + rig.height * 0.45 };
  });
}

function isHolding() {
  return browser.inPage(() => {
    return document.querySelector('.room-frame').classList.contains('is-caressing') || !!window.__tamaPad?.paw.pressed;
  });
}

/** Un pas de la patte au clavier : les flèches restent enfoncées d'autant plus longtemps que la cible est loin. */
async function keyboardStep(dx, dy, distance) {
  const keys = [];
  if (Math.abs(dx) > 3) {
    keys.push(dx > 0 ? 'ArrowRight' : 'ArrowLeft');
  }
  if (Math.abs(dy) > 3) {
    keys.push(dy > 0 ? 'ArrowDown' : 'ArrowUp');
  }
  for (const key of keys) {
    await browser.keyDown(key);
  }
  await sleep(Math.max(25, Math.min(250, distance * 0.6)));
  for (const key of keys) {
    await browser.keyUp(key);
  }
}

/** Un pas de la patte à la manette : le stick est poussé plus fort si la cible est loin. */
async function padStep(dx, dy, distance) {
  const strength = Math.min(1, 0.22 + distance / 320);
  await pad.axis(0, dx / distance * strength);
  await pad.axis(1, dy / distance * strength);
  await sleep(34);
}

/** Amène la patte (manette ou clavier) sur un point de l'écran, en corrigeant sa route à chaque pas. */
async function movePawTo(device, target) {
  if (device === 'pad' && !(await browser.ev('!!navigator.getGamepads()[0]'))) {
    await pad.connect();
    await sleep(300);
  }
  // un premier petit mouvement fait apparaître la patte
  if (device === 'pad') {
    await pad.stick(0.3, 0, 100);
  } else {
    await browser.press('ArrowRight', 40);
  }
  for (let step = 0; step < 150; step++) {
    const paw = (await padState(browser)).pawAt;
    const dx = target.x - paw.x;
    const dy = target.y - paw.y;
    const distance = Math.hypot(dx, dy);
    if (distance < PAW_ARRIVED_PX) {
      break;
    }
    if (device === 'pad') {
      await padStep(dx, dy, distance);
    } else {
      await keyboardStep(dx, dy, distance);
    }
  }
  if (device === 'pad') {
    await pad.axis(0, 0);
    await pad.axis(1, 0);
  }
}

/** Commence une caresse tenue : appui long puis allers-retours (souris ou doigt), ou A / Entrée tenu sur l'animal. */
async function startCaress(device, point) {
  if (device === 'mouse') {
    await browser.mouse('mouseMoved', point.x, point.y);
    await browser.mouse('mousePressed', point.x, point.y);
    await sleep(450);
    for (let stroke = 0; stroke < 8; stroke++) {
      await browser.mouse('mouseMoved', point.x + (stroke % 2 ? 14 : -14), point.y + stroke * 2, { down: true });
      await sleep(60);
    }
  }
  if (device === 'touch') {
    await browser.touch('touchStart', point.x, point.y);
    await sleep(450);
    for (let stroke = 0; stroke < 8; stroke++) {
      await browser.touch('touchMove', point.x + (stroke % 2 ? 14 : -14), point.y + stroke * 2);
      await sleep(60);
    }
  }
  if (device === 'pad') {
    await movePawTo('pad', point);
    await pad.down('a');
  }
  if (device === 'keys') {
    await movePawTo('keys', point);
    await browser.keyDown('Enter');
  }
}

/** Le bouton resté enfoncé remonte plus tard : cela ne doit pas compter comme un nouveau toucher. */
async function releaseCaressLate(device, cause, point) {
  if (device === 'mouse') {
    await browser.mouse('mouseReleased', point.x, point.y);
  }
  if (device === 'touch') {
    await browser.touch('touchEnd');
  }
  if (device === 'pad' && cause === 'focus') {
    await pad.up('a');
  }
  if (device === 'keys') {
    await browser.keyUp('Enter');
  }
}

const holdingDevices = touch ? ['touch'] : ['mouse', 'pad', 'keys'];
for (const device of holdingDevices) {
  const causes = device === 'pad' ? ['focus', 'unplug'] : ['focus'];
  for (const cause of causes) {
    await startScenario();
    await sleep(800);
    const point = await petCaressPoint();
    await startCaress(device, point);
    await sleep(900);
    const heldBefore = await isHolding();
    if (cause === 'focus') {
      await browser.inPage(() => {
        window.dispatchEvent(new Event('blur'));
      });
    } else {
      await pad.disconnect();
    }
    await sleep(600);
    const heldAfter = await isHolding();
    const what = cause === 'focus' ? 'la fenêtre perd le focus' : 'la manette est débranchée';
    check(
      `${device} : une caresse en cours, ${what} → la caresse est lâchée`,
      heldBefore && !heldAfter,
      `tenu ${heldBefore}, après ${heldAfter}`,
    );
    await releaseCaressLate(device, cause, point);
    await sleep(400);
    await checkPetIsCoherent(`${device} : après la perte ${cause === 'focus' ? 'du focus' : 'de la manette'}`);
  }
}

// ---- Bilan ----
check(
  'aucune erreur JavaScript',
  !browser.errors.filter((error) => !/HTTP 4/.test(error)).length,
  browser.errors.join(' | '),
);
const passedCount = results.filter(Boolean).length;
console.log(`interruptions ${width}x${height} ${species}${touch ? ' touch' : ''}: ${passedCount}/${results.length}`);
browser.close();
process.exit(0);
