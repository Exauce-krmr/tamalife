// Les changements d'appareil, vérifiés pendant de vrais gestes (docs/conception/historique-des-decisions.md) :
//   A. manette -> souris pendant une caresse ;
//   B. manette -> souris pendant un glisser (la balle tenue par la patte) ;
//   C. souris -> manette pendant un survol, et pendant une caresse à la souris ;
//   D. la manette débranchée pendant un geste, puis rebranchée ;
//   E. la patte qui porte un aliment dans la cuisine pendant que la souris bouge.
// Tout du long, un échantillonneur vérifie À CHAQUE IMAGE qu'il y a exactement un pointeur à l'écran (la patte affichée
// <=> le curseur du système caché).
// Comment : un compte de test « qa_… » avec un compagnon qui a un peu faim et deux pommes ; la manette est simulée.
// Usage : node tests/browser/devices/paw-qa.mjs [largeur] [hauteur] [espèce] [rm]
import { open, sleep, sql } from '../lib/browser.mjs';
import { installPad, padOf, XBOX } from '../lib/fake-pad.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const reducedMotion = process.argv[5] === 'rm';
const tag = `${width}x${height}_${species}${reducedMotion ? '_rm' : ''}`;

const PAW_ARRIVED_PX = 6;   // la patte est « arrivée » à moins de 6 px de la cible
// A tenu un peu plus d'un quart de seconde avant de bouger : le jeu y voit une caresse (valeur de la version précédente)
const CARESS_HOLD_MS = 260;

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open({ rm: reducedMotion });
await installPad(browser);
const pad = padOf(browser);

// ---- Préparation : un compagnon qui a un peu faim, deux pommes, les astuces déjà vues ----
const username = 'qa_' + Date.now().toString().slice(-6);
await browser.size(width, height);
await browser.register(username);
await browser.createPet('Mochi', species);
const userId = sql(`select id from users where username='${username}';`);
sql(`update pets set hunger=40, energy=85, happiness=55, cleanliness=80, health=100 where user_id=${userId};`);
sql(`insert into inventory (user_id,item_key,quantity) values (${userId},'apple',2) `
  + 'on duplicate key update quantity=quantity+2;');
const hunger = () => +sql(`select hunger from pets where user_id=${userId};`);
await browser.nav('/game', 2000);
await browser.inPage(() => {
  const seen = ['plan', 'needs', 'room:kitchen', 'room:garden', 'room:bathroom', 'room:playroom'];
  localStorage.setItem('tamalife:hints', JSON.stringify(seen));
});
await browser.nav('/game', 3000);

/** Attend qu'une condition, exécutée dans la page, devienne vraie, et rend true (ou false si le délai est écoulé). */
async function waitFor(pageCondition, timeoutMs = 5000, ...args) {
  for (let elapsed = 0; elapsed < timeoutMs; elapsed += 100) {
    if (await browser.inPage(pageCondition, ...args)) {
      return true;
    }
    await sleep(100);
  }
  return false;
}

const shown = (selector) => !!document.querySelector(selector);

/** Le centre et la taille d'un élément à l'écran, ou null s'il n'existe pas. */
function boxOf(selector) {
  return browser.inPage((target) => {
    const element = document.querySelector(target);
    if (!element) {
      return null;
    }
    const box = element.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2, w: box.width, h: box.height };
  }, selector);
}

/** L'état de la patte et du pointeur : appareil actif, patte affichée / qui s'efface / appuyée, curseur caché, caresse. */
function readPaw() {
  return browser.inPage(() => {
    const pad = window.__tamaPad;
    return {
      device: pad.device,
      shown: pad.paw.shown,
      leaving: pad.paw.leaving,
      pressed: pad.paw.pressed,
      at: pad.paw.position,
      cursorHidden: document.documentElement.classList.contains('pad-cursor'),
      caressing: document.querySelector('.room-frame').classList.contains('is-caressing'),
      ctx: pad.context,
    };
  });
}

const pawPosition = () => browser.ev('window.__tamaPad.paw.position');
const isCaressing = () => browser.inPage(() => document.querySelector('.room-frame').classList.contains('is-caressing'));
const isCarryingFood = () => browser.inPage(() => document.documentElement.classList.contains('is-carrying-food'));

/** Pousse le stick gauche vers un point jusqu'à ce que la patte y soit (plus fort si la cible est loin). */
async function steerPawTo(targetX, targetY, maxSteps = 160) {
  for (let step = 0; step < maxSteps; step++) {
    const paw = await pawPosition();
    const dx = targetX - paw.x;
    const dy = targetY - paw.y;
    const distance = Math.hypot(dx, dy);
    if (distance < PAW_ARRIVED_PX) {
      break;
    }
    const strength = Math.min(1, 0.22 + distance / 320);
    await pad.axis(0, dx / distance * strength);
    await pad.axis(1, dy / distance * strength);
    await sleep(34);
  }
}

async function releaseStick() {
  await pad.axis(0, 0);
  await pad.axis(1, 0);
}

/** Amène la patte sur un point, puis lâche le stick et la laisse se poser. */
async function aim(targetX, targetY, maxSteps = 160) {
  await steerPawTo(targetX, targetY, maxSteps);
  await releaseStick();
  await sleep(150);
}

/**
 * Amène la patte sur un élément (à `offsetY` fois sa hauteur sous son centre). L'élément peut bouger (l'animal respire,
 * marche) : on recommence jusqu'à six fois tant que la patte n'est pas dans le tiers central de l'élément.
 */
async function aimAt(selector, offsetY = 0) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const target = await boxOf(selector);
    if (!target) {
      return;
    }
    await aim(target.x, target.y + target.h * offsetY);
    const paw = (await readPaw()).at;
    const now = await boxOf(selector);
    const closeX = Math.abs(paw.x - now.x) < now.w * 0.35;
    const closeY = Math.abs(paw.y - (now.y + now.h * offsetY)) < now.h * 0.35;
    if (closeX && closeY) {
      return;
    }
    await sleep(400);
  }
}

/** Un vrai mouvement de souris (trois positions, 80 px en tout), assez grand pour vouloir la main. */
async function wiggleMouse(startX = 300, startY = 300) {
  await browser.mouse('mouseMoved', startX, startY);
  await browser.mouse('mouseMoved', startX + 40, startY + 30);
  await browser.mouse('mouseMoved', startX + 80, startY + 60);
  await sleep(150);
}

/** A tenu sur la tête de l'animal, puis quelques allers-retours du stick : une caresse à la patte. */
async function startPawCaress(strokes) {
  await aimAt('#pet .pet-rig', -0.08);
  await pad.down('a');
  await sleep(CARESS_HOLD_MS);
  for (let stroke = 0; stroke < strokes; stroke++) {
    await pad.stick(stroke % 2 ? -0.35 : 0.35, 0, 220);
  }
}

// l'échantillonneur : un seul pointeur, à chaque image (la patte affichée et pas en train de s'effacer <=> le curseur caché)
await browser.inPage(() => {
  window.__two = 0;
  window.__none = 0;
  window.__frames = 0;
  const sample = () => {
    const paw = window.__tamaPad?.paw;
    if (paw) {
      window.__frames++;
      const pawVisible = paw.shown && !paw.leaving && getComputedStyle(paw.el).display !== 'none';
      const cursorHidden = document.documentElement.classList.contains('pad-cursor');
      if (pawVisible && !cursorHidden) {
        window.__two++;
      }
      if (!pawVisible && cursorHidden) {
        window.__none++;
      }
    }
    requestAnimationFrame(sample);
  };
  sample();
});
// un espion sur les requêtes du jeu (pour savoir si le serveur a entendu la caresse)
await browser.inPage(() => {
  window.__sent = [];
  const originalFetch = window.fetch;
  window.fetch = (url, options) => {
    if (/\/game\//.test(String(url))) {
      window.__sent.push(String(url) + ' ' + ((options && options.body) || ''));
    }
    return originalFetch(url, options);
  };
});

// ---- A. Manette -> souris pendant une caresse ----
await pad.connect();
await pad.stick(0.3, 0, 150);
await sleep(800);
await startPawCaress(3);
let paw = await readPaw();
check('A. une caresse à la patte est en cours', paw.caressing && paw.pressed, JSON.stringify(paw));
await wiggleMouse();
paw = await readPaw();
check(
  'A. la souris bouge : la caresse continue, la patte reste, la souris attend',
  paw.caressing && paw.pressed && paw.shown && paw.device === 'pad' && paw.cursorHidden,
  JSON.stringify(paw),
);
await pad.stick(0.35, 0, 220);
paw = await readPaw();
check('A. la patte caresse encore après le mouvement de la souris (rien n\'est perdu)', paw.caressing, JSON.stringify(paw));
await pad.up('a');
await sleep(400);
paw = await readPaw();
check(
  'A. le joueur a continué à la manette après le mouvement de la souris : la manette garde la main '
    + '(le dernier appareil utilisé gagne, sans clignotement)',
  !paw.caressing && paw.device === 'pad' && paw.shown && paw.cursorHidden,
  JSON.stringify(paw),
);

await sleep(600);
await startPawCaress(3);
await wiggleMouse(320, 320);
paw = await readPaw();
check(
  'A. deuxième caresse, la souris bouge : la caresse continue (la souris attend)',
  paw.caressing && paw.pressed && paw.shown && paw.device === 'pad',
  JSON.stringify(paw),
);
await sleep(300);
await pad.up('a');
await sleep(400);
paw = await readPaw();
check(
  'A. A relâché sans retoucher la manette : la caresse finit normalement, la souris prend la suite, '
    + 'la patte s\'en va, le curseur revient',
  !paw.caressing && paw.device === 'mouse' && !paw.shown && !paw.cursorHidden,
  JSON.stringify(paw),
);
const sentRequests = await browser.ev('JSON.stringify(window.__sent)');
check('A. le serveur a entendu la caresse (début et fin)', /caress/.test(sentRequests));

// ---- B. Manette -> souris pendant un glisser : la balle tenue par la patte ----
await pad.stick(0.3, 0, 150);
await sleep(600);
for (let attempt = 0; attempt < 6; attempt++) {
  await aimAt('.room-zones[data-room-layer=bedroom] [data-zone=ball]');
  const pawOnBall = await browser.inPage(() => {
    const position = window.__tamaPad.paw.position;
    return !!document.elementFromPoint(position.x, position.y)?.closest('[data-zone=ball]');
  });
  if (pawOnBall) {
    await pad.tap('a');
    break;
  }
  await sleep(1200);   // l'animal passait peut-être devant la balle : on le laisse s'écarter
}
check('B. le jeu de balle commence à la patte', await waitFor(shown, 6000, '.fetch-layer'));
await sleep(1800);   // la balle est posée devant le joueur
const ballAtStart = await boxOf('.play-ball');
if (ballAtStart) {
  await aim(ballAtStart.x, ballAtStart.y);
}
await pad.down('a');
await sleep(150);
const ballIsHeld = () => browser.ev(`!!document.querySelector('.play-ball.is-held')`);
check('B. la patte tient la balle', await ballIsHeld());

const heldBefore = await boxOf('.play-ball');
await pad.axis(1, -1);   // un coup de stick vers le haut : la balle doit suivre la patte
await sleep(120);
await pad.axis(1, 0);
const heldAfter = await boxOf('.play-ball');
check(
  'B. la patte emporte la balle (le coup de stick)',
  heldAfter && heldBefore && Math.hypot(heldAfter.x - heldBefore.x, heldAfter.y - heldBefore.y) > 10,
  `${Math.round(heldBefore?.y)} -> ${Math.round(heldAfter?.y)}`,
);
await wiggleMouse(200, 200);
paw = await readPaw();
check(
  'B. la souris bouge pendant le glisser : la balle reste tenue par la patte, un seul pointeur',
  await ballIsHeld() && paw.shown && paw.device === 'pad' && paw.cursorHidden,
  JSON.stringify(paw),
);
await pad.up('a');
// pendant 1,2 s, la plus grande distance parcourue par la balle depuis le lâcher : un vrai lancer va loin
let throwDistance = 0;
for (let elapsed = 0; elapsed < 1200; elapsed += 60) {
  const ball = await boxOf('.play-ball');
  if (ball) {
    throwDistance = Math.max(throwDistance, Math.hypot(ball.x - heldAfter.x, ball.y - heldAfter.y));
  }
  await sleep(60);
}
paw = await readPaw();
check(
  'B. A relâché : le lancer a lieu (rien n\'est perdu), puis la souris prend la suite',
  throwDistance > 40 && paw.device === 'mouse' && !paw.shown,
  `${Math.round(throwDistance)} px, ${JSON.stringify(paw)}`,
);
await browser.key('Escape');
await waitFor(() => !document.querySelector('.fetch-layer'), 5000);
await sleep(1200);

// ---- C. Souris -> manette pendant un survol, et pendant une caresse à la souris ----
const bowl = await boxOf('.room-zones[data-room-layer=bedroom] [data-zone=bowl]');
await browser.mouse('mouseMoved', bowl.x - 30, bowl.y - 10);
await browser.mouse('mouseMoved', bowl.x, bowl.y);
await sleep(700);
const bowlLit = () => browser.inPage(() => document.getElementById('room-bowl').classList.contains('is-lit'));
check('C. la souris sur la gamelle : la gamelle s\'allume', await bowlLit());
await pad.stick(-0.3, -0.3, 200);
await sleep(100);
paw = await readPaw();
const mouseTipShown = await browser.ev(`!!document.querySelector('.tip.is-on')`);
check(
  'C. la manette sert : la patte apparaît, la lumière et la bulle de la souris s\'en vont (la patte n\'est pas sur la gamelle)',
  paw.device === 'pad' && paw.shown && paw.cursorHidden && !(await bowlLit()) && !mouseTipShown,
  JSON.stringify(paw),
);

await wiggleMouse(600, 300);
const pet = await boxOf('#pet .pet-rig');
const caressY = pet.y - pet.h * 0.1;
await browser.mouse('mouseMoved', pet.x, caressY);
await browser.mouse('mousePressed', pet.x, caressY);
await sleep(250);
for (let stroke = 0; stroke < 5; stroke++) {
  await browser.mouse('mouseMoved', pet.x + (stroke % 2 ? 25 : -25), caressY, { down: 1 });
  await sleep(90);
}
const mouseCaressStarted = await isCaressing();
await pad.stick(0.4, 0, 250);
paw = await readPaw();
check(
  'C. une caresse à la souris : la manette poussée pendant ce temps attend, la caresse continue, aucune patte n\'apparaît',
  mouseCaressStarted && paw.caressing && paw.device === 'mouse' && !paw.shown && !paw.cursorHidden,
  JSON.stringify(paw),
);
await browser.mouse('mouseReleased', pet.x, caressY);
await sleep(200);
await pad.stick(0.3, 0, 150);
paw = await readPaw();
check(
  'C. le bouton de la souris relâché : la manette prend la suite à sa prochaine utilisation',
  paw.device === 'pad' && paw.shown && paw.cursorHidden,
  JSON.stringify(paw),
);

// ---- D. Débrancher pendant un geste, rebrancher ----
await startPawCaress(2);
await pad.disconnect();
await sleep(400);
paw = await readPaw();
check(
  'D. débranchée pendant une caresse : la caresse est lâchée proprement, la patte s\'en va, le curseur du système revient',
  !paw.caressing && !paw.pressed && !paw.shown && !paw.cursorHidden,
  JSON.stringify(paw),
);
await pad.connect(XBOX);
await sleep(150);
const noteText = await browser.inPage(() => document.querySelector('.pad-note.is-on')?.textContent || '');
check('D. rebranchée : « Manette prête », une seule petite note', /Manette prête/.test(noteText));
await pad.up('a');
await pad.stick(0.3, 0, 150);
paw = await readPaw();
check(
  'D. le bouton tenu pendant le branchement n\'est pas un appui ; la patte est revenue',
  paw.shown && !paw.pressed && !paw.caressing && paw.device === 'pad',
  JSON.stringify(paw),
);

// ---- E. La patte porte un aliment dans la cuisine (l'ancienne main avant l'étape 1), la souris bouge pendant ce temps ----
await pad.tap('rb');   // RB : la pièce suivante, la cuisine
await waitFor(() => document.querySelector('.room-frame').dataset.room === 'kitchen', 4000);
await sleep(1500);
await pad.stick(0.3, 0, 100);
await aimAt('.room-zones[data-room-layer=kitchen] [data-zone=fridge]');
await pad.tap('a');
await waitFor(shown, 6000, '.fridge-panel:not([hidden])');
await sleep(500);

const appleChip = await boxOf('.food-chip[data-food=apple]');
await steerPawTo(appleChip.x, appleChip.y);
await releaseStick();
await sleep(120);
await pad.down('a');   // A tenu sur la pomme : la patte la prend
await sleep(120);

const kitchenBowl = await boxOf('#kitchen-bowl');
// un premier trajet à vitesse fixe jusqu'à 60 px de la gamelle : la patte porte bien la pomme en chemin
for (let step = 0; step < 25; step++) {
  const position = await pawPosition();
  const dx = kitchenBowl.x - position.x;
  const dy = kitchenBowl.y - position.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 60) {
    break;
  }
  await pad.axis(0, dx / distance * 0.7);
  await pad.axis(1, dy / distance * 0.7);
  await sleep(34);
}
await releaseStick();
const carryingOnTheWay = await isCarryingFood();
const hungerBefore = hunger();
await steerPawTo(kitchenBowl.x, kitchenBowl.y);
await releaseStick();
await wiggleMouse(150, 150);
const stillCarrying = await isCarryingFood();
const pawShown = await browser.ev('window.__tamaPad.paw.shown');
check(
  'E. la patte porte une pomme au-dessus de la gamelle ; la souris bouge : la pomme reste tenue par la patte',
  carryingOnTheWay && stillCarrying && pawShown,
);
await pad.up('a');
// le repas est enregistré par le serveur : on lit la faim en base jusqu'à 10 s
let fed = false;
for (let attempt = 0; attempt < 40 && !fed; attempt++) {
  fed = hunger() > hungerBefore;
  await sleep(250);
}
paw = await readPaw();
const pawStillThere = await browser.ev('window.__tamaPad.paw.shown && !window.__tamaPad.paw.leaving');
check(
  'E. lâchée dans la gamelle : l\'animal est nourri (rien n\'est perdu), puis la souris prend la suite',
  fed && paw.device === 'mouse' && !pawStillThere,
  JSON.stringify(paw),
);

// ---- Bilan de tout le test, image par image ----
const framesWithTwoPointers = await browser.ev('window.__two');
const framesWithoutPointer = await browser.ev('window.__none');
const frameCount = await browser.ev('window.__frames');
check(
  'jamais deux pointeurs à la fois (chaque image du test)',
  framesWithTwoPointers === 0,
  `${framesWithTwoPointers} images avec deux pointeurs sur ${frameCount}`,
);
check(
  'jamais aucun pointeur (curseur caché sans patte ni main)',
  framesWithoutPointer === 0,
  `${framesWithoutPointer} images sans pointeur sur ${frameCount}`,
);
check(
  'aucune erreur JavaScript',
  !browser.errors.filter((error) => !/HTTP 4/.test(error)).length,
  browser.errors.join(' | '),
);

console.log(`paw-qa ${tag}: ${results.filter(Boolean).length}/${results.length}`);
browser.close();
process.exit(0);
