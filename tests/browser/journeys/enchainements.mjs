// Des enchaînements d'usage réel (docs/conception/refonte-experience.md, étape 1 : qui a la main, et la pile du « retour »).
// Chaque vérification est un constat de l'audit du 16 décembre devenu un test de non-régression :
//   1. qui a la main entre la manette et la souris ;
//   2. un Échap (ou un B) = une couche fermée, dans l'ordre, même quand la touche est maintenue ;
//   3. sans rien d'ouvert, B / Échap ramènent à la pièce d'où l'on vient (une seule, même en rafale) ;
//   4. une touche maintenue ne répète jamais une confirmation ;
//   5. le clavier du jeu : B le ferme, X efface ; les pages secondaires reculent d'une page à la fois ;
//   6. « À propos » est hors de la navigation, mais la page répond toujours.
// Comment : des comptes de test « ch_… » ; la manette est simulée (padlib.mjs).
// Usage : node tests/browser/journeys/enchainements.mjs [largeur] [hauteur]
import { open, sleep } from '../lib/browser.mjs';
import { installPad, padOf, padState } from '../lib/fake-pad.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;

// après l'arrivée dans une pièce, l'animal finit encore de marcher : 2,6 s avant de mesurer quoi que ce soit
const ROOM_ARRIVAL_SETTLE_MS = 2600;
const LAYER_CLOSE_MS = 350;

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();
await installPad(browser);
const pad = padOf(browser);
await browser.size(width, height, false);

/** Attend qu'une condition, exécutée dans la page, devienne vraie, et rend true (ou false si le délai est écoulé). */
async function waitFor(pageCondition, timeoutMs = 6000, ...args) {
  for (let elapsed = 0; elapsed < timeoutMs; elapsed += 120) {
    if (await browser.inPage(pageCondition, ...args)) {
      return true;
    }
    await sleep(120);
  }
  return false;
}

const roomIs = (room) => document.querySelector('.room-frame').dataset.room === room;
const roomIsNot = (room) => document.querySelector('.room-frame').dataset.room !== room;
const currentRoom = () => browser.ev(`document.querySelector('.room-frame').dataset.room`);
const pathname = () => browser.ev('location.pathname');
const activeDevice = async () => (await padState(browser)).device;
const zoneSelector = (room, zone) => `.room-zones[data-room-layer=${room}] [data-zone=${zone}]`;

function clickInPage(selector) {
  return browser.inPage((target) => {
    document.querySelector(target).click();
  }, selector);
}

async function goToRoom(room) {
  await clickInPage(`[data-room-go=${room}]`);
  await waitFor(roomIs, 5000, room);
  await sleep(ROOM_ARRIVAL_SETTLE_MS);
}

/** Attend que l'on ait quitté `room` (un retour en arrière), puis que l'animal soit arrivé. */
async function waitUntilLeft(room, settleMs = ROOM_ARRIVAL_SETTLE_MS) {
  await waitFor(roomIsNot, 5000, room);
  await sleep(settleMs);
}

function readOpenLayers() {
  return browser.inPage(() => ({
    menu: !document.getElementById('room-menu').hidden,
    fridge: !!document.querySelector('.fridge-panel:not([hidden])'),
  }));
}

// un vrai Échap (avec autoRepeat pour les répétitions qu'envoie le système quand la touche reste enfoncée)
function escapeDown(repeat = false) {
  return browser.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Escape',
    code: 'Escape',
    windowsVirtualKeyCode: 27,
    autoRepeat: repeat,
  });
}

function escapeUp() {
  return browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
}

async function pressEscape() {
  await escapeDown();
  await escapeUp();
}

/** Ouvre le frigo de la cuisine, puis la liste des pièces par-dessus : deux couches ouvertes. */
async function openFridgeThenRoomList() {
  await clickInPage(zoneSelector('kitchen', 'fridge'));
  await waitFor(() => !!document.querySelector('.fridge-panel:not([hidden])'), 6000);
  await sleep(400);
  await clickInPage('.hud-room');
  await sleep(300);
}

function logout() {
  return browser.inPage(async () => {
    const token = document.querySelector('meta[name=csrf-token]').content;
    await fetch('/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ _token: token }),
    });
  });
}

// ---- Préparation : un compte de test, les astuces déjà vues (pour qu'aucune bulle ne gêne) ----
const username = 'ch_' + Date.now().toString().slice(-7);
await browser.register(username);
await browser.createPet('Chaine', 'kitty');
await browser.nav('/game', 3000);
await browser.inPage(() => {
  const seen = ['plan', 'needs', 'room:kitchen', 'room:garden', 'room:bathroom', 'room:playroom'];
  localStorage.setItem('tamalife:hints', JSON.stringify(seen));
});
await browser.nav('/game', 3000);

// ---- 1. Qui a la main ----
await pad.connect();
await sleep(250);
await pad.stick(0.6, 0, 300);
await sleep(150);
check('la manette a la main après un appui', (await activeDevice()) === 'pad');

// une souris posée sur la table frémit d'un pixel : cela ne doit pas voler la main
let stolenAtSample = -1;
for (let sample = 0; sample < 40; sample++) {
  await browser.mouse('mouseMoved', 600 + (sample % 2), 400 + (sample % 2));
  await sleep(150);
  if ((await activeDevice()) === 'mouse') {
    stolenAtSample = sample;
    break;
  }
}
check(
  '40 frémissements d\'1 px de la souris ne prennent pas la main à la manette',
  stolenAtSample < 0,
  `pris au ${stolenAtSample}e`,
);

for (let step = 0; step < 6; step++) {
  await browser.mouse('mouseMoved', 600 + step * 12, 400 + step * 4);
  await sleep(16);
}
await sleep(120);
check('un vrai mouvement de souris (72 px en 100 ms) prend la main', (await activeDevice()) === 'mouse', await activeDevice());
const publishedInput = await browser.ev('document.documentElement.dataset.input');
check('l\'appareil actif est publié sur la page (data-input)', publishedInput === 'mouse', publishedInput);

await pad.tap('a');
await sleep(150);
// un geste lent et voulu (60 px/s) : la souris reprend aussi la main, sans devoir faire un saut de vitesse
let mouseX = 300;
const slowGestureStart = Date.now();
let mouseHasHand = false;
for (let step = 0; step < 60 && !mouseHasHand; step++) {
  mouseX += 1;
  await browser.mouse('mouseMoved', mouseX, 300);
  await sleep(16);
  mouseHasHand = (await activeDevice()) === 'mouse';
}
check(
  'un geste lent de la souris (60 px/s) reprend la main en moins d\'une seconde',
  mouseHasHand,
  `${Date.now() - slowGestureStart} ms`,
);
await pad.tap('a');
await sleep(150);
check('un seul appui de manette reprend la main', (await activeDevice()) === 'pad');
await browser.mouse('mousePressed', 700, 450);
await browser.mouse('mouseReleased', 700, 450);
await sleep(120);
check('un clic de souris reprend la main, même sans mouvement', (await activeDevice()) === 'mouse');

// ---- 2. Un Échap = une couche, dans l'ordre ----
await goToRoom('kitchen');
await openFridgeThenRoomList();
const bothOpen = await readOpenLayers();
check('frigo et liste des pièces ouverts', JSON.stringify(bothOpen) === '{"menu":true,"fridge":true}', JSON.stringify(bothOpen));
await pressEscape();
await sleep(LAYER_CLOSE_MS);
let layers = await readOpenLayers();
check(
  'un Échap ferme seulement la liste des pièces (la couche du dessus)',
  !layers.menu && layers.fridge,
  JSON.stringify(layers),
);

// Échap maintenu : un appui puis cinq répétitions du système, toutes les 30 ms
await escapeDown();
for (let repeat = 0; repeat < 5; repeat++) {
  await sleep(30);
  await escapeDown(true);
}
await escapeUp();
await sleep(LAYER_CLOSE_MS);
layers = await readOpenLayers();
check(
  'un Échap maintenu (répétitions du système) ne ferme qu\'une couche : le frigo, et la pièce ne change pas',
  !layers.fridge && (await currentRoom()) === 'kitchen',
  JSON.stringify({ layers, room: await currentRoom() }),
);

// la manette : B suit la même pile, une action par appui
await openFridgeThenRoomList();
await pad.tap('b');
await sleep(LAYER_CLOSE_MS);
layers = await readOpenLayers();
check('B de la manette : une seule couche aussi (la liste)', !layers.menu && layers.fridge, JSON.stringify(layers));
await pad.tap('b');
await sleep(LAYER_CLOSE_MS);
layers = await readOpenLayers();
check(
  'B encore : le frigo',
  !layers.menu && !layers.fridge && (await currentRoom()) === 'kitchen',
  JSON.stringify({ layers, room: await currentRoom() }),
);

// ---- 3. B / Échap sans rien d'ouvert : retour à la pièce d'où l'on vient ----
await goToRoom('garden');
await goToRoom('kitchen');
await pad.tap('b');
await waitUntilLeft('kitchen');
check('rien d\'ouvert, B ramène à la pièce d\'où l\'on vient (jardin)', (await currentRoom()) === 'garden', await currentRoom());
await pressEscape();
await waitUntilLeft('garden');
check('Échap encore : la pièce d\'avant (cuisine)', (await currentRoom()) === 'kitchen', await currentRoom());

// deux appuis en rafale pendant que l'animal revient : une seule pièce en arrière
await goToRoom('garden');
await goToRoom('kitchen');
await pad.tap('b', 60, 20);
await pad.tap('b', 60, 20);
await waitUntilLeft('kitchen', 3200);   // un peu plus long : un second retour, s'il avait lieu, aurait le temps de se voir
check('deux B en rafale : une seule pièce en arrière (le jardin)', (await currentRoom()) === 'garden', await currentRoom());

// ---- 4. Une touche maintenue ne répète jamais une confirmation ----
await browser.nav('/game', 2500);
// on compte les ouvertures de la liste des pièces
await browser.inPage(() => {
  const menu = document.getElementById('room-menu');
  window.__opens = 0;
  new MutationObserver(() => {
    if (!menu.hidden) {
      window.__opens++;
    }
  }).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
  document.querySelector('.hud-room').focus();
});
await browser.keyDown('Enter');
for (let repeat = 0; repeat < 8; repeat++) {
  await sleep(40);
  await browser.keyDown('Enter', { repeat: true });
}
await browser.keyUp('Enter');
await sleep(250);
const opens = await browser.ev('window.__opens');
const menuStillOpen = await browser.ev(`!document.getElementById('room-menu').hidden`);
check(
  'Entrée maintenue sur un bouton : une seule action (la liste s\'ouvre une fois et reste ouverte)',
  opens === 1 && menuStillOpen,
  String(opens),
);
await pressEscape();
await sleep(200);

// ---- 5. Le clavier du jeu : B ferme, X efface ----
const loginField = () => browser.ev(`document.querySelector('#login-username').value`);
await logout();
await browser.nav('/login', 2200);
await pad.connect();   // (une nouvelle page : la fausse manette est rebranchée)
await sleep(300);
await pad.tap('down');
await sleep(150);
if (!(await browser.ev('window.__tamaKeyboard?.isOpen()'))) {
  await pad.tap('a');
}
await sleep(200);
await browser.inPage(() => {
  const input = document.querySelector('#login-username');
  input.value = 'abc';
  input.setSelectionRange(3, 3);
});
await pad.tap('x');
await sleep(150);
check('clavier du jeu : X efface une lettre', (await loginField()) === 'ab', await loginField());
await pad.tap('b');
await sleep(250);
const keyboardOpen = await browser.ev('window.__tamaKeyboard.isOpen()');
check(
  'clavier du jeu : B le ferme (une seule action, le texte reste)',
  !keyboardOpen && (await loginField()) === 'ab' && (await pathname()) === '/login',
);
await pad.tap('b');
await sleep(900);
check('B encore : l\'écran d\'avant (l\'entrée)', (await pathname()) === '/', await pathname());

// ---- 5b. Les pages secondaires : Échap recule d'une page, même en rafale ----
const goTo = (path) => browser.inPage((target) => {
  location.href = target;
}, path);
await browser.register(username + 'p');
await browser.createPet('Page', 'blob');
await browser.nav('/game', 2200);
await goTo('/journal');
await sleep(1800);
await goTo('/shop');
await sleep(1800);
await pressEscape();
await sleep(20);
await pressEscape();
await sleep(2200);   // le chargement de la page précédente (et d'une seconde, si la rafale comptait deux fois)
check(
  'pages : deux Échap en rafale reculent d\'une seule page (boutique -> journal)',
  (await pathname()) === '/journal',
  await pathname(),
);
await pressEscape();
await sleep(2000);
check('pages : Échap encore -> le jeu', (await pathname()) === '/game', await pathname());

// ---- 6. « À propos » est hors de la navigation, la page répond toujours ----
function countAboutLinks(pages) {
  return browser.inPage(async (paths) => {
    let count = 0;
    for (const path of paths) {
      const html = await (await fetch(path)).text();
      count += (html.match(/href="\/about"/g) || []).length;
    }
    return count;
  }, pages);
}
const linksAtEntrance = await countAboutLinks(['/', '/login', '/register']);
const aboutStatus = await browser.inPage(async () => (await fetch('/about')).status);
check(
  '« À propos » : aucun lien dans l\'entrée, la page répond toujours',
  linksAtEntrance === 0 && aboutStatus === 200,
  JSON.stringify({ links: linksAtEntrance, status: aboutStatus }),
);
await browser.register(username + 'b');
await browser.createPet('Chaine', 'blob');
const linksInGame = await countAboutLinks(['/game', '/shop', '/inventory', '/journal', '/history']);
check('« À propos » : aucun lien dans le jeu ni dans les pages', linksInGame === 0, String(linksInGame));

// ---- Bilan ----
// Écartés : les refus du serveur (HTTP 4xx), et le message de Chromium quand une rafale d'Échap coupe le fondu entre deux pages
// (« Transition was aborted… Page already revealed », sans pile d'appel : le fondu est seulement écourté, rien ne casse).
const fadeCutShort = /Transition was aborted because of invalid state/;
const errors = [...new Set(browser.errors)].filter((error) => !/HTTP 4/.test(error) && !fadeCutShort.test(error));
check('aucune erreur JavaScript', errors.length === 0, JSON.stringify(errors));

console.log(`enchainements ${width}x${height}: ${results.filter(Boolean).length}/${results.length}`);
browser.close();
process.exit(0);
