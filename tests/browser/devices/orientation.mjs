// Les téléphones se jouent en paysage seulement. Tenu debout, un téléphone montre « Tourne ton téléphone pour jouer » et rien
// d'autre de la page ; tourné, la page revient, mise en page pour le paysage. Les ordinateurs et les tablettes ne voient jamais
// cet écran.
// Comment : un compte de test neuf ; chaque page est ouverte sur cinq tailles de téléphone debout, puis on tourne le téléphone
// (changement de taille de la fenêtre émulée) et on essaie les touches du clavier dans les deux sens.
// Usage : node tests/browser/devices/orientation.mjs
import { open, sleep } from '../lib/browser.mjs';

// le temps laissé à la page pour refaire sa mise en page après une rotation (valeurs reprises de la version précédente)
const ROTATION_SETTLE_MS = 1200;
const SHORT_ROTATION_SETTLE_MS = 600;
// le compagnon peut déborder un peu de la pièce (oreilles, queue)
const PET_OVERFLOW_PX = 40;

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();

/** Attend qu'une condition, exécutée dans la page, devienne vraie, et rend true, ou false si le délai est écoulé. */
async function waitFor(pageCondition, timeoutMs, ...args) {
  for (let elapsed = 0; elapsed < timeoutMs; elapsed += 200) {
    if (await browser.inPage(pageCondition, ...args)) {
      return true;
    }
    await sleep(200);
  }
  return false;
}

// ---- Préparation : un joueur avec un compagnon ----
const username = 'or_' + Date.now().toString().slice(-6);
await browser.size(1280, 800);
await browser.register(username);
await browser.createPet('Gigi', 'rabbit');

/** L'écran « Tourne ton téléphone » : affiché ? couvre-t-il tout ? reçoit-il le toucher ? quoi d'autre est visible ? */
function readRotateGate() {
  return browser.inPage(() => {
    const gate = document.querySelector('.rotate-gate');
    const style = getComputedStyle(gate);
    const box = gate.getBoundingClientRect();
    const elementAtCenter = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    const isShownElement = (element) => getComputedStyle(element).visibility === 'visible'
      && element.getBoundingClientRect().width > 0;
    const otherVisible = [...document.body.children]
      .filter((element) => element !== gate && isShownElement(element))
      .map((element) => element.className || element.tagName);
    return {
      shown: style.display !== 'none',
      covers: box.width >= innerWidth - 1 && box.height >= innerHeight - 1,
      hitGate: !!elementAtCenter?.closest('.rotate-gate'),
      text: gate.textContent.trim(),
      other: otherVisible,
      scrollW: document.documentElement.scrollWidth,
      w: innerWidth,
    };
  });
}

const currentRoom = () => browser.ev(`document.querySelector('.room-frame').dataset.room`);

// ---- Téléphones tenus debout : l'écran de rotation, et rien d'autre, sur chaque page ----
const pages = ['/', '/login', '/register', '/game', '/shop', '/inventory', '/journal', '/history', '/pet/create'];
const uprightPhones = [[390, 844], [360, 740], [375, 667], [430, 932], [412, 915]];
for (const [phoneWidth, phoneHeight] of uprightPhones) {
  await browser.size(phoneWidth, phoneHeight, true);
  for (const page of pages) {
    await browser.nav(page, 900);
    const gate = await readRotateGate();
    const aloneOverEverything = gate.shown && gate.covers && gate.hitGate && gate.other.length === 0;
    check(
      `${phoneWidth}x${phoneHeight} ${page} : « Tourne ton téléphone pour jouer », seul, sur tout l'écran`,
      aloneOverEverything && /Tourne ton téléphone pour jouer/.test(gate.text),
      JSON.stringify(gate),
    );
  }
}

await browser.size(390, 844, true);
await browser.nav('/game', 1500);
await browser.shot('orientation_portrait_390x844');

// ---- Debout, une touche ne fait rien dans la page cachée (les touches 1 à 5 changent de pièce) ----
await browser.press('3');
await sleep(1500);   // assez long pour qu'un changement de pièce, s'il avait lieu, soit visible
check('debout : une touche ne fait rien derrière l\'écran', (await currentRoom()) === 'bedroom');

// ---- Tourné : le jeu est là, mis en page pour le paysage, le compagnon dans sa pièce ----
await browser.size(844, 390, true);
await sleep(ROTATION_SETTLE_MS);
let gate = await readRotateGate();
const roomVisible = await browser.inPage(() => getComputedStyle(document.querySelector('.room-frame')).visibility);
check('tourné en paysage : l\'écran s\'en va, le jeu est montré', !gate.shown && roomVisible === 'visible', JSON.stringify(gate));

const layout = await browser.inPage(() => {
  const frame = document.querySelector('.room-frame').getBoundingClientRect();
  const pet = document.querySelector('#pet').getBoundingClientRect();
  return {
    frame: [frame.left, frame.top, frame.right, frame.bottom].map(Math.round),
    pet: [pet.left, pet.top, pet.right, pet.bottom].map(Math.round),
    scrollWidth: document.documentElement.scrollWidth,
    scrollHeight: document.documentElement.scrollHeight,
  };
});
const [frameLeft, , frameRight, frameBottom] = layout.frame;
const [petLeft, , petRight] = layout.pet;
const roomFits = frameRight <= 844 + 1 && frameBottom <= 390 + 1;
const petInside = petLeft >= frameLeft - PET_OVERFLOW_PX && petRight <= frameRight + PET_OVERFLOW_PX;
check(
  'tourné : la pièce tient dans l\'écran, le compagnon dedans, aucune page plus large que l\'écran',
  roomFits && petInside && layout.scrollWidth <= 844,
  JSON.stringify(layout),
);
await browser.shot('orientation_turned_844x390');

await browser.press('3');
const reachedBathroom = await waitFor(() => document.querySelector('.room-frame').dataset.room === 'bathroom', 4000);
check('tourné : les touches marchent à nouveau', reachedBathroom);

// ---- De nouveau debout, puis de nouveau en paysage : toujours juste ----
await browser.size(390, 844, true);
await sleep(SHORT_ROTATION_SETTLE_MS);
gate = await readRotateGate();
check('de nouveau debout : de nouveau l\'écran de rotation', gate.shown && gate.hitGate);

await browser.size(844, 390, true);
await sleep(ROTATION_SETTLE_MS);
gate = await readRotateGate();
check('de nouveau en paysage : le jeu', !gate.shown);

// ---- Jamais sur un ordinateur (même une fenêtre étroite) ni sur une tablette ----
const devicesWithoutGate = [
  [1280, 800, false, 'ordinateur'],
  [390, 844, false, 'fenêtre étroite d\'un ordinateur'],
  [768, 1024, true, 'tablette debout'],
  [1024, 768, true, 'tablette couchée'],
  [844, 390, true, 'téléphone couché'],
  [667, 375, true, 'petit téléphone couché'],
];
for (const [deviceWidth, deviceHeight, isTouch, label] of devicesWithoutGate) {
  await browser.size(deviceWidth, deviceHeight, isTouch);
  await browser.nav('/game', 1200);
  gate = await readRotateGate();
  check(`${label} ${deviceWidth}x${deviceHeight} : pas d'écran de rotation`, !gate.shown, JSON.stringify(gate));
}

// ---- Bilan ----
const errors = [...new Set(browser.errors)].filter((error) => !error.startsWith('HTTP 422'));
check('aucune erreur JavaScript', errors.length === 0, JSON.stringify(errors));

console.log(`orientation: ${results.filter(Boolean).length}/${results.length}`);
browser.close();
process.exit(0);
