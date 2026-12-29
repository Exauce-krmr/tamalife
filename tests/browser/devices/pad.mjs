// Le jeu joué avec la patte, déplacée par une manette (simulée) OU par les flèches du clavier
// (docs/conception/historique-des-decisions.md). Les mêmes scénarios qu'avant l'étape 1, maintenant avec UN seul pointeur
// dans la scène :
//   1. la détection de la manette ; 2. les cinq pièces (chaque objet répond à la patte) ; 3. les panneaux ;
//   4. LB / RB (les chiffres au clavier), la place de la patte gardée, rien d'utilisé par erreur au changement de pièce ;
//   5. un besoin mène à sa place ; 6. la caresse ; 7. la balle ; 8. le jeu de mémoire ; 9. le brossage ; 10. le bain ;
//   11. la cuisine, le sommeil ; 12. les appareils ; 13. débrancher, rebrancher, une autre famille, une manette non standard.
// Les garanties de l'étape 1 : un seul appui par touche tenue, un arrêt propre au relâchement.
// Ce qu'une fausse manette ne peut pas dire (vrais pilotes, sensation d'un vrai stick) : docs/manette.md, et le test avec
// une vraie manette (pad-real.mjs).
// Comment : un compte de test « pad_… » ; l'état de l'animal est posé en base avant chaque scénario.
// Usage : node tests/browser/devices/pad.mjs [largeur] [hauteur] [espèce] [pad|keys] [rm]     (écrit out/pad_*.png)
import { open, sleep, sql } from '../lib/browser.mjs';
import { installPad, padOf, padState, DUALSENSE, GENERIC } from '../lib/fake-pad.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const mode = process.argv.includes('keys') ? 'keys' : 'pad';
const reducedMotion = process.argv.includes('rm');

const ROOM_CHANGE_MS = 2900;   // la caméra glisse, l'animal traverse la porte
const ROOMS = ['bedroom', 'kitchen', 'bathroom', 'playroom', 'garden'];
const HINTS_SEEN = ['plan', 'needs', 'room:kitchen', 'room:garden', 'room:bathroom', 'room:playroom'];

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open({ rm: reducedMotion });
await installPad(browser);
const pad = padOf(browser);

// ---- Préparation : un compagnon, des pièces et trois pommes ----
const username = 'pad_' + Date.now().toString().slice(-6);
await browser.size(width, height);
await browser.register(username);
await browser.createPet('Gigi', species);
const userId = sql(`select id from users where username='${username}';`);

/** Une colonne de l'animal, lue en base (en texte). */
const petColumn = (column) => sql(`select ${column} from pets where user_id=${userId};`);

/** Pose les besoins de l'animal (en bonne santé, pas malade). */
function setPetNeeds(values) {
  const assignments = Object.entries(values).map(([column, value]) => `${column}=${value}`).join(',');
  sql(`update pets set ${assignments}, health=100, illness_kind=null where user_id=${userId};`);
}

sql(`update users set coins=300 where id=${userId};`);
sql(`insert into inventory (user_id,item_key,quantity) values (${userId},'apple',3) `
  + 'on duplicate key update quantity=quantity+3;');
setPetNeeds({ hunger: 40, energy: 85, happiness: 55, cleanliness: 35 });

const readPad = () => padState(browser);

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

/** Attend qu'une condition lue en base devienne vraie (40 lectures espacées de 250 ms, comme pour un repas). */
async function waitForServer(condition) {
  for (let attempt = 0; attempt < 40; attempt++) {
    if (condition()) {
      return true;
    }
    await sleep(250);
  }
  return false;
}

// Des conditions courtes, exécutées dans la page (avec waitFor ou browser.inPage).
const shown = (selector) => !!document.querySelector(selector);
const notShown = (selector) => !document.querySelector(selector);
const roomIs = (room) => document.querySelector('.room-frame').dataset.room === room;
const hasClass = (id, className) => document.getElementById(id).classList.contains(className);
const lacksClass = (id, className) => !document.getElementById(id).classList.contains(className);

/** Est-ce que l'élément est visible pour le module de la manette (un panneau ouvert, par exemple) ? */
function isVisible(selector) {
  return browser.inPage((target) => {
    const element = document.querySelector(target);
    return !!element && window.__tamaPad.focus.visible(element);
  }, selector);
}

function centerOf(selector) {
  return browser.inPage((target) => {
    const element = document.querySelector(target);
    if (!element) {
      return null;
    }
    const box = element.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2, w: box.width, h: box.height };
  }, selector);
}

/**
 * S'exécute dans la page : un point de l'élément vraiment visible (pas sous l'animal, pas hors de la pièce sur un téléphone),
 * ou son centre. D'abord un point entouré de l'élément sur 8 px dans les quatre directions (confortable à viser), sinon
 * n'importe quel point visible ; `seen` dit si un point visible a été trouvé.
 */
function visiblePointInPage(selector) {
  const element = document.querySelector(selector);
  if (!element) {
    return null;
  }
  const box = element.getBoundingClientRect();
  const isOnElement = (pointX, pointY) => {
    const hit = document.elementFromPoint(pointX, pointY);
    return hit && (hit === element || element.contains(hit));
  };
  const isComfortable = (pointX, pointY) => isOnElement(pointX, pointY)
    && isOnElement(pointX - 8, pointY) && isOnElement(pointX + 8, pointY)
    && isOnElement(pointX, pointY - 8) && isOnElement(pointX, pointY + 8);
  const pointAt = ([fractionX, fractionY]) => [box.left + box.width * fractionX, box.top + box.height * fractionY];
  const comfortableFractions = [
    [0.5, 0.5], [0.5, 0.3], [0.3, 0.5], [0.7, 0.5], [0.5, 0.75], [0.25, 0.25], [0.75, 0.25],
    [0.25, 0.75], [0.75, 0.75], [0.15, 0.5], [0.85, 0.5], [0.5, 0.15], [0.5, 0.88],
  ];
  for (const fraction of comfortableFractions) {
    const [pointX, pointY] = pointAt(fraction);
    if (isComfortable(pointX, pointY)) {
      return { x: pointX, y: pointY, seen: true };
    }
  }
  for (const fraction of comfortableFractions.slice(0, 9)) {
    const [pointX, pointY] = pointAt(fraction);
    if (isOnElement(pointX, pointY)) {
      return { x: pointX, y: pointY, seen: true };
    }
  }
  return { x: box.left + box.width / 2, y: box.top + box.height / 2, seen: false };
}

const visiblePointOf = (selector) => browser.inPage(visiblePointInPage, selector);

function clickInPage(selector) {
  return browser.inPage((target) => {
    document.querySelector(target).click();
  }, selector);
}

async function goToRoomByList(room) {
  await clickInPage(`[data-room-go=${room}]`);
  await sleep(ROOM_CHANGE_MS);
}

/** S'exécute dans la page : note les POST envoyés, et compte les appuis de la patte (événements synthétiques). */
function spyOnPostsAndPresses() {
  window.__posts = [];
  const originalFetch = window.fetch;
  window.fetch = (url, options) => {
    if (options?.method === 'POST') {
      window.__posts.push(String(url) + ' ' + (options.body || ''));
    }
    return originalFetch(url, options);
  };
  // chaque appui envoyé par la patte (non « isTrusted ») est compté : une touche tenue doit en donner UN
  window.__downs = 0;
  window.__ups = 0;
  document.addEventListener('pointerdown', (event) => {
    if (!event.isTrusted) {
      window.__downs++;
    }
  }, true);
  document.addEventListener('pointerup', (event) => {
    if (!event.isTrusted) {
      window.__ups++;
    }
  }, true);
}

/** Recharge le jeu pour un scénario neuf, dans la chambre, avec les deux espions (POST envoyés, appuis de la patte). */
async function enterGame() {
  await browser.nav('/game', 3000);
  // le jeu revient dans la pièce où on l'a laissé : chaque scénario commence dans la chambre
  if (!(await browser.inPage(roomIs, 'bedroom'))) {
    await goToRoomByList('bedroom');
  }
  await browser.inPage(spyOnPostsAndPresses);
}

function resetCounters() {
  return browser.inPage(() => {
    window.__posts = [];
    window.__downs = 0;
    window.__ups = 0;
  });
}

/** Les POST du joueur (la lecture de l'état et les promenades autonomes sont ignorées). */
const sentPosts = () => browser.inPage(() => window.__posts.filter((post) => !/\/game\/state|autonomy/.test(post)));

// ---- Les deux façons de déplacer la patte : la manette, les flèches ----
const padDriver = {
  name: 'manette',
  /** Fait apparaître la patte (la manette est branchée si besoin). */
  async wake() {
    if (!(await browser.ev('!!navigator.getGamepads()[0]'))) {
      await pad.connect();
    }
    await pad.stick(0.3, 0, 120);
  },
  /** Un petit pas vers la cible : le stick est poussé plus fort si elle est loin. */
  async stepTowards(dx, dy, distance) {
    const strength = Math.min(1, 0.22 + distance / 320);
    await pad.axis(0, dx / distance * strength);
    await pad.axis(1, dy / distance * strength);
    await sleep(34);
  },
  async stop() {
    await pad.axis(0, 0);
    await pad.axis(1, 0);
    await sleep(60);
  },
  press: () => pad.down('a'),
  release: () => pad.up('a'),
  back: () => pad.tap('b'),
  /** Pièce suivante (1) ou précédente (-1) : RB / LB. */
  async changeRoom(direction) {
    await pad.tap(direction > 0 ? 'rb' : 'lb');
  },
};

const keyboardDriver = {
  name: 'clavier',
  async wake() {
    await browser.press('ArrowRight', 40);
    await sleep(80);
  },
  /** Un petit pas vers la cible : les flèches restent enfoncées d'autant plus longtemps que la cible est loin. */
  async stepTowards(dx, dy, distance) {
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
    await sleep(Math.max(25, Math.min(320, distance * 0.9)));
    for (const key of keys) {
      await browser.keyUp(key);
    }
    await sleep(25);
  },
  async stop() {
    await sleep(40);
  },
  press: () => browser.keyDown('Enter'),
  release: () => browser.keyUp('Enter'),
  back: () => browser.press('Escape'),
  /** Pièce suivante (1) ou précédente (-1) : les touches 1 à 5 désignent les pièces dans l'ordre. */
  async changeRoom(direction) {
    const index = ROOMS.indexOf((await readPad()).room);
    await browser.press(String(index + 1 + direction));
  },
};

const pawDriver = mode === 'pad' ? padDriver : keyboardDriver;

/** Amène la patte sur un point, ou sur un élément remesuré à chaque pas (la pièce glisse sur un téléphone, l'animal marche). */
async function movePawTo(target, closeEnoughPx = 6) {
  for (let step = 0; step < 200; step++) {
    const point = typeof target === 'string' ? await visiblePointOf(target) : target;
    const paw = (await readPad()).pawAt;
    if (!point || !paw) {
      break;
    }
    const dx = point.x - paw.x;
    const dy = point.y - paw.y;
    const distance = Math.hypot(dx, dy);
    if (distance < closeEnoughPx) {
      break;
    }
    await pawDriver.stepTowards(dx, dy, distance);
  }
  await pawDriver.stop();
}

let lastTouched = '';   // ce que la patte a vraiment touché (dit quand une vérification échoue)

function describeUnderPaw() {
  return browser.inPage(() => {
    const paw = window.__tamaPad.paw;
    const element = document.elementFromPoint(paw.position.x, paw.position.y);
    const className = typeof element?.className === 'string' ? element.className : element?.className?.baseVal;
    const name = element?.closest('[data-zone]')?.dataset.zone || element?.id || className || element?.tagName || '?';
    const where = ' @' + Math.round(paw.position.x) + ',' + Math.round(paw.position.y);
    return name + where + (paw.shown ? '' : ' (patte cachée)');
  });
}

/** Est-ce que la patte est vraiment au-dessus de l'élément ? */
function pawIsOver(selector) {
  return browser.inPage((target) => {
    const position = window.__tamaPad.paw.position;
    const hit = document.elementFromPoint(position.x, position.y);
    const element = document.querySelector(target);
    return !!element && (hit === element || element.contains(hit));
  }, selector);
}

/**
 * Comme un joueur, la patte appuie une fois vraiment au-dessus de l'objet : l'animal peut passer devant (en entrant dans la
 * salle de jeux, il marche devant la table ; audit de l'échec intermittent, docs/conception/refonte-experience.md §10).
 * Un appui sur l'animal serait une caresse.
 */
async function pawTap(target) {
  for (let attempt = 0; attempt < 6; attempt++) {
    await movePawTo(target, 3);
    if (typeof target !== 'string' || await pawIsOver(target)) {
      break;
    }
    await sleep(400);
  }
  lastTouched = await describeUnderPaw();
  await pawDriver.press();
  await sleep(90);
  await pawDriver.release();
  await sleep(250);
}

/** Prend un objet avec la patte (appui tenu), le porte jusqu'à `to`, le lâche. */
async function pawCarry(from, to) {
  await movePawTo(from);
  await pawDriver.press();
  await sleep(120);
  await movePawTo(to);
  await pawDriver.release();
  await sleep(250);
}

/** Ce que la patte montre : le mot affiché, les objets allumés, la patte « au-dessus », et de quoi expliquer un échec. */
function readUnderPaw() {
  return browser.inPage(() => {
    const pad = window.__tamaPad;
    const why = 'boucle clavier ' + (pad.keys.running ? 'oui' : 'non') + ', appareil ' + pad.device
      + ', situation ' + pad.context + ', patte ' + pad.paw.el.className;
    return {
      word: document.querySelector('.paw-word:not([hidden])')?.textContent.trim() || '',
      lit: [...document.querySelectorAll('.is-lit')].map((element) => element.id),
      over: document.querySelector('.pad-paw')?.classList.contains('is-over'),
      why,
    };
  });
}

/** Le nombre de zones de la pièce dessinées comme un rectangle (ombre, fond ou contour) : il doit rester à zéro. */
function countDrawnRectangles() {
  return browser.inPage(() => {
    return [...document.querySelectorAll('.room-zone')].filter((zone) => {
      const style = getComputedStyle(zone);
      const transparent = style.backgroundColor === 'rgba(0, 0, 0, 0)' || style.backgroundColor === 'transparent';
      return style.boxShadow !== 'none' || !transparent || style.outlineStyle !== 'none';
    }).length;
  });
}

const caressingNow = () => document.querySelector('.room-frame').classList.contains('is-caressing');
const pawPressed = () => browser.ev('window.__tamaPad.paw.pressed');
const padCursorOn = () => browser.inPage(() => document.documentElement.classList.contains('pad-cursor'));
const activeFocusIn = (selector) => browser.inPage((target) => !!document.activeElement.closest(target), selector);

await enterGame();
let padInfo;

// ---- 1. La détection ----
if (mode === 'pad') {
  padInfo = await readPad();
  check(
    'pas de manette : pas de boucle, la manette ne pointe pas, pas de barre',
    !padInfo.running && !padInfo.connected && padInfo.device !== 'pad' && !padInfo.bar,
  );
  await pad.connect();
  await sleep(300);
  padInfo = await readPad();
  const familyXbox = await browser.ev(`window.__tamaPad.hints.family === 'xbox'`);
  check(
    'une manette se branche : une seule boucle, sa famille connue, une petite note « Manette prête »',
    padInfo.running && padInfo.connected === 1 && padInfo.hasPad && /Manette prête/.test(padInfo.sign) && familyXbox,
    JSON.stringify(padInfo),
  );
  // deux événements de connexion de plus : si une seconde boucle démarrait, on lirait la manette deux fois plus souvent
  const framesBefore = await browser.ev('window.__tamaPad.input.frames');
  await browser.inPage(() => {
    window.dispatchEvent(new Event('gamepadconnected'));
    window.dispatchEvent(new Event('gamepadconnected'));
  });
  await sleep(1000);
  const framesPerSecond = (await browser.ev('window.__tamaPad.input.frames')) - framesBefore;
  check(
    'plusieurs événements de connexion ne lancent jamais une seconde boucle (environ 60 lectures par seconde)',
    framesPerSecond > 20 && framesPerSecond < 80,
    `${framesPerSecond} images en ~1 s`,
  );
}
await pawDriver.wake();
padInfo = await readPad();
check(
  `${pawDriver.name} : la patte apparaît sur l'animal, le curseur du système est caché, rien d'autre`,
  padInfo.paw && padInfo.ctx === 'scene' && await padCursorOn() && !padInfo.bar && !padInfo.focus,
  JSON.stringify(padInfo),
);

// ---- 2. Les cinq pièces : la patte partout, chaque objet atteignable, il s'allume, son verbe, jamais un rectangle ----
/** S'exécute dans la page : les zones de la pièce visibles à l'écran (sur un téléphone, une partie de la pièce). */
function zonesOnScreen(room) {
  const zones = [...document.querySelectorAll(`.room-zones[data-room-layer=${room}] .room-zone`)];
  return zones.filter((zone) => {
    const box = zone.getBoundingClientRect();
    return box.width > 2 && box.right > 0 && box.left < innerWidth;
  }).map((zone) => zone.dataset.zone);
}

const formatPosition = (position) => (position ? Math.round(position.x) + ',' + Math.round(position.y) : '-');

/**
 * Vise une zone et rend ce que la patte montre. L'animal marche : il a pu passer sur l'objet entre-temps (comme à la souris) :
 * on vise à nouveau, et on le dit. Il peut y rester un moment : jusqu'à trois essais, à deux secondes d'écart. Entre deux
 * essais la patte est un peu déplacée, comme le fait un joueur : une patte immobile 5 s s'efface et ne dit plus de verbe,
 * c'est voulu (point 15 de docs/conception/historique-des-decisions.md : la patte était effacée sur les cubes, pas perdue).
 */
async function aimZone(selector, onAimedAgain) {
  await movePawTo(selector, 4);
  await sleep(160);
  let answer = await readUnderPaw();
  for (let attempt = 0; attempt < 3; attempt++) {
    if (answer.word && answer.over) {
      break;
    }
    onAimedAgain();
    await sleep(attempt ? 2000 : 0);
    const pawBefore = (await readPad()).pawAt;
    if (pawBefore) {
      await movePawTo({ x: pawBefore.x + 28, y: pawBefore.y }, 6);
    }
    const pawMoved = (await readPad()).pawAt;
    await movePawTo(selector, 3);
    await sleep(160);
    answer = await readUnderPaw();
    // (dit en cas d'échec : la patte a-t-elle vraiment bougé entre les essais, et où est le focus de la page)
    if (!answer.word) {
      const pawAfterX = Math.round((await readPad()).pawAt?.x ?? -1);
      const focus = await browser.inPage(() => {
        const active = document.activeElement;
        return active?.id || active?.className || active?.tagName;
      });
      answer.why += ` ; essai ${attempt + 1} : patte ${formatPosition(pawBefore)} -> ${formatPosition(pawMoved)}`
        + ` -> ${pawAfterX}, focus ${focus}`;
    }
  }
  return answer;
}

for (const room of ROOMS) {
  if ((await readPad()).room !== room) {
    await clickInPage(`[data-room-go=${room}]`);
    await sleep(ROOM_CHANGE_MS);
    await pawDriver.wake();
  }
  const zones = await browser.inPage(zonesOnScreen, room);
  const withoutAnswer = [];
  const aimedAgain = [];
  for (const zone of zones) {
    const selector = `.room-zones[data-room-layer=${room}] [data-zone="${zone}"]`;
    const point = await visiblePointOf(selector);
    if (!point?.seen) {
      continue;   // sous l'animal en ce moment : l'animal est devant, comme à la souris
    }
    const answer = await aimZone(selector, () => {
      if (!aimedAgain.includes(zone)) {
        aimedAgain.push(zone);
      }
    });
    if (!answer.word || !answer.over) {
      withoutAnswer.push(`${zone}(${answer.word || 'sans mot'} ; touché : ${await describeUnderPaw()} ; ${answer.why})`);
    }
  }
  padInfo = await readPad();
  check(
    `${room} : la patte est le pointeur ; chaque objet à l'écran lui répond (lumière, son verbe)`,
    padInfo.paw && padInfo.ctx === 'scene' && zones.length > 0 && !withoutAnswer.length,
    `${zones.length} objets ; sans réponse : ${withoutAnswer.join(', ')} ; visés deux fois : ${aimedAgain.join(', ') || 'aucun'}`,
  );
  if (aimedAgain.length) {
    console.log(`  (${room} : visés deux fois, l'animal passait devant : ${aimedAgain.join(', ')})`);
  }
  const ringInScene = await browser.inPage(shown, '.room-frame [data-pad-focus]');
  check(
    `${room} : aucun rectangle, aucun anneau de sélection dans la scène`,
    (await countDrawnRectangles()) === 0 && !ringInScene,
  );
  await browser.shot(`pad_${mode}_${room}_${width}x${height}_${species}`);
}
// les besoins et les boutons de la barre du haut se pointent aussi
await movePawTo('.need[data-need="health"] .need-gauge');
await sleep(150);
check('la patte marque un besoin (pas d\'anneau de formulaire)', await browser.inPage(shown, '.need[data-paw-over]'));
await goToRoomByList('bedroom');

// ---- 3. Les panneaux : la liste des pièces, le menu, la fenêtre des commandes ----
await pawTap('.hud-room');
padInfo = await readPad();
check(
  'la patte ouvre la liste des pièces : un panneau, la patte s\'en va',
  await isVisible('#room-menu') && padInfo.ctx === 'panel' && !padInfo.paw,
  JSON.stringify(padInfo),
);
if (mode === 'pad') {
  await pad.tap('down');
  padInfo = await readPad();
  check('dans le panneau, la manette choisit à l\'intérieur', await activeFocusIn('#room-menu'), padInfo.active);
  for (let press = 0; press < 6; press++) {
    await pad.tap('down');
  }
  check('la sélection reste dans la liste ouverte (une fenêtre modale reste modale)', await activeFocusIn('#room-menu'));
}
await pawDriver.back();
await sleep(300);
padInfo = await readPad();
// (au clavier, la patte ne revient qu'au prochain usage des flèches)
check(
  'retour ferme la liste ; de retour dans la scène, la patte revient où elle était',
  !(await isVisible('#room-menu')) && padInfo.ctx === 'scene' && (mode === 'keys' || padInfo.paw),
  JSON.stringify(padInfo),
);
if (mode === 'pad') {
  await pad.tap('menu');
  padInfo = await readPad();
  check(
    'le bouton Menu ouvre le menu du jeu avec son premier lien choisi',
    await isVisible('#site-menu') && await activeFocusIn('#site-menu'),
    JSON.stringify(padInfo),
  );
  await pad.tap('b');
  check('retour ferme le menu', !(await isVisible('#site-menu')));
  await pad.tap('view');
  padInfo = await readPad();
  const xboxHelp = await browser.inPage(() => {
    const help = document.getElementById('pad-help');
    const letterA = !!help.querySelector('svg[aria-label="A"]');
    const cross = !!help.querySelector('svg[aria-label="Croix"]');
    return letterA && !cross && /patte/.test(help.textContent) && !/la main/i.test(help.textContent);
  });
  check(
    'Affichage ouvre la fenêtre des commandes, avec les symboles Xbox et les commandes de la scène',
    await isVisible('#pad-help') && padInfo.ctx === 'panel' && xboxHelp,
  );
  await browser.shot(`pad_help_${width}x${height}_${species}`);
  await pad.tap('b');
  check('retour ferme la fenêtre des commandes', !(await isVisible('#pad-help')));
}

// ---- 4. Les pièces avec LB / RB (les chiffres au clavier) ; la patte garde sa place ; rien n'est utilisé par erreur ----
/** La partie de la pièce affichée à l'écran (sur un téléphone, la pièce est plus large que l'écran). */
function readVisibleRoomPart() {
  return browser.inPage(() => {
    const frame = document.querySelector('.room-frame').getBoundingClientRect();
    const cell = document.querySelector('.room-cell')?.getBoundingClientRect() || frame;
    const left = Math.max(frame.left, cell.left);
    const top = Math.max(frame.top, cell.top);
    const right = Math.min(frame.right, cell.right);
    const bottom = Math.min(frame.bottom, cell.bottom);
    return { l: left, t: top, w: right - left, h: bottom - top, x: (left + right) / 2, y: (top + bottom) / 2 };
  });
}

const readRoomPlace = () => browser.ev('window.__tamaPad.roomPlace');

await pawDriver.wake();
const visiblePart = await readVisibleRoomPart();
await movePawTo({ x: visiblePart.x + visiblePart.w * 0.15, y: visiblePart.y + 40 });
const placeBefore = await readRoomPlace();
if (mode === 'pad') {
  // deux appuis à la suite = une seule pièce
  await pad.tap('rb', 90, 100);
  await pad.tap('rb', 90, 100);
} else {
  await pawDriver.changeRoom(1);
}
await sleep(ROOM_CHANGE_MS);
padInfo = await readPad();
check(
  `${mode === 'pad' ? 'RB' : 'le chiffre 2'} va à la pièce suivante`
    + `${mode === 'pad' ? ' ; un second appui juste après ne saute pas une pièce' : ''}`,
  padInfo.room === 'kitchen',
  padInfo.room,
);
const placeAfter = await readRoomPlace();
// (en proportions de la partie de la pièce à l'écran : un téléphone montre une partie de la pièce)
const roomPart = await readVisibleRoomPart();
const expectedPaw = { x: roomPart.l + placeBefore.x * roomPart.w, y: roomPart.t + placeBefore.y * roomPart.h };
const samePlaceX = Math.abs(padInfo.pawAt.x - expectedPaw.x) <= roomPart.w * 0.02;
const samePlaceY = Math.abs(padInfo.pawAt.y - expectedPaw.y) <= roomPart.h * 0.02;
check(
  'la patte est à la même place de la nouvelle pièce (±2 %)',
  padInfo.paw && samePlaceX && samePlaceY,
  `${JSON.stringify(placeBefore)} -> ${JSON.stringify(placeAfter)}`,
);
await sleep(800);
await pawDriver.changeRoom(-1);
await sleep(ROOM_CHANGE_MS);
check(`${mode === 'pad' ? 'LB' : 'le chiffre 1'} revient à la pièce précédente`, (await readPad()).room === 'bedroom');
if (mode === 'pad') {
  await pad.tap('lb');
  await sleep(1500);
  check('LB dans la première pièce ne fait rien (pas de saut au jardin)', (await readPad()).room === 'bedroom');
}
// tenu sur la gamelle pendant que la pièce change : rien n'est utilisé, l'appui doit d'abord remonter, aucun clic n'arrive
// dans la nouvelle pièce
await resetCounters();
await movePawTo('.room-zones[data-room-layer=bedroom] [data-zone=bowl]');
await pawDriver.press();
await sleep(150);
await clickInPage('[data-room-go=kitchen]');
await sleep(60);
const stillHeldAfterChange = await pawPressed();   // lâché à la demande, avant l'effacement
await pawDriver.press();   // (un second appui pendant le changement : refusé)
await sleep(100);
await sleep(2700);         // la fin du changement de pièce
await pawDriver.release();
await sleep(600);
const postsAfterChange = await sentPosts();
const fridgeVisible = await isVisible('.fridge-panel');
check(
  'tenu sur un objet quand la pièce change : le geste est lâché sans clic, rien n\'arrive au serveur',
  !stillHeldAfterChange && postsAfterChange.length === 0 && !fridgeVisible,
  `tenu après: ${stillHeldAfterChange}, posts ${JSON.stringify(postsAfterChange)}, frigo ${fridgeVisible}`,
);
await pawDriver.press();
await sleep(80);
const pressedAgain = await pawPressed();
await pawDriver.release();
await sleep(200);
check('une fois la touche / le bouton remonté, la patte touche à nouveau', pressedAgain);
await goToRoomByList('bedroom');

// ---- 5. Un besoin mène à sa place : la faim -> le frigo ; un aliment porté à la gamelle avec la patte ----
const hungerBeforeApple = +petColumn('hunger');
await pawTap('.need[data-need="hunger"] .need-gauge');
const fridgeOpened = await waitFor(shown, 9000, '.fridge-panel:not([hidden])');
check(
  'l\'anneau de la faim : la cuisine et le frigo, la patte pointe toujours (le frigo fait partie de la scène)',
  fridgeOpened && (await readPad()).ctx === 'scene',
);
await sleep(400);
await pawCarry('.food-chip[data-food="apple"]', '.room-zones[data-room-layer=kitchen] [data-zone=bowl]');
let fed = await waitForServer(() => +petColumn('hunger') > hungerBeforeApple);
check(
  'la pomme portée à la gamelle avec la patte nourrit l\'animal (serveur)',
  fed,
  `${hungerBeforeApple} -> ${petColumn('hunger')}`,
);
await sleep(2500);   // l'animal mange

// ---- 6. La caresse : une touche / un bouton tenu est UN geste continu, le relâchement l'arrête ----
setPetNeeds({ hunger: 40, energy: 85, happiness: 55, cleanliness: 35 });
await enterGame();
await pawDriver.wake();
await movePawTo('#pet .pet-rig');
await sleep(200);
check('sur l\'animal, le mot dit « Caresser »', /Caresser/.test((await readUnderPaw()).word));
await resetCounters();
await pawDriver.press();
await sleep(260);
if (mode === 'keys') {
  // les répétitions qu'envoie le système quand une touche reste enfoncée
  for (let repeat = 0; repeat < 6; repeat++) {
    await browser.keyDown('Enter', { repeat: true });
    await sleep(40);
  }
}
let stroked = false;
const petBody = await centerOf('#pet .pet-rig');
for (let stroke = 0; stroke < 6; stroke++) {
  await movePawTo({ x: petBody.x + (stroke % 2 ? -1 : 1) * petBody.w * 0.2, y: petBody.y - petBody.h * 0.1 }, 10);
  if (await browser.inPage(caressingNow)) {
    stroked = true;
  }
}
const pressesWhileHeld = await browser.ev('window.__downs');
await pawDriver.release();
await sleep(500);
const releases = await browser.ev('window.__ups');
check('tenir et bouger caresse l\'animal (la caresse de la souris)', stroked);
check(
  'l\'appui tenu est UN appui (pas de répétition), son relâchement UN relâchement',
  pressesWhileHeld === 1 && releases === 1,
  `downs ${pressesWhileHeld}, ups ${releases}`,
);
check(
  'après le relâchement la caresse s\'arrête (rien ne continue tout seul)',
  !(await browser.inPage(caressingNow)) && !(await pawPressed()),
);

// ---- 7. La balle : la patte lance le jeu, un toucher sur le sol lance la balle, retour arrête ----
// (l'animal joue peut-être seul avec la balle : on attend d'abord qu'elle soit revenue à sa place, comme un joueur à la souris)
await waitFor(() => {
  const box = document.querySelector('.room-zones[data-room-layer=bedroom] [data-zone=ball]').getBoundingClientRect();
  return box.width > 2 && box.left > 0;
}, 15000);
await pawTap('.room-zones[data-room-layer=bedroom] [data-zone=ball]');
const fetchStarted = await waitFor(shown, 6000, '.fetch-layer');
const ballDetail = await browser.inPage(() => {
  const zone = document.querySelector('.room-zones[data-room-layer=bedroom] [data-zone=ball]');
  const box = zone.getBoundingClientRect();
  const drawing = document.querySelector('#room-ball');
  return JSON.stringify({
    zone: [box.left, box.top, box.width],
    disp: drawing?.getAttribute('display'),
    ob: drawing && drawing.getBoundingClientRect().width,
    layerHidden: zone.parentElement.hidden,
    room: document.querySelector('.room-frame').dataset.room,
  });
});
check('la patte sur la balle lance le jeu de balle', fetchStarted, lastTouched + ' ' + ballDetail);
await waitFor(shown, 3000, '.play-ball');
await sleep(1800);   // la balle est posée devant le joueur
padInfo = await readPad();
check(
  'le jeu de balle se joue avec la même patte, sans aucune barre',
  padInfo.ctx === 'scene' && padInfo.paw && !padInfo.bar,
  JSON.stringify(padInfo),
);
const ballBefore = await centerOf('.play-ball');
const roomFrame = await centerOf('.room-frame');
await movePawTo({ x: roomFrame.x + roomFrame.w * 0.3, y: roomFrame.y + roomFrame.h * 0.32 });
check('sur le sol, le mot dit où va la balle', /Lancer/.test((await readUnderPaw()).word));
await pawDriver.press();
await sleep(80);
await pawDriver.release();
// pendant 1,4 s, la plus grande distance parcourue par la balle (l'animal peut la rapporter vite)
let throwDistance = 0;
for (let elapsed = 0; elapsed < 1400; elapsed += 60) {
  const ball = await centerOf('.play-ball');
  if (ball && ballBefore) {
    throwDistance = Math.max(throwDistance, Math.hypot(ball.x - ballBefore.x, ball.y - ballBefore.y));
  }
  await sleep(60);
}
check('un toucher de la patte sur le sol y lance la balle', throwDistance > 20, `${Math.round(throwDistance)} px au plus loin`);
await sleep(3500);   // l'animal rapporte la balle
await pawDriver.back();
check('retour arrête le jeu de balle', await waitFor(notShown, 4000, '.fetch-layer'));
await sleep(1500);

// ---- 8. Le jeu de mémoire : un panneau, une grille parcourue par rangées et colonnes, une partie entière ----
// (ce que fait l'animal de son entrée jusqu'à l'appui : affiché si le jeu ne s'ouvre pas)
await browser.inPage(() => {
  window.__hist = [];
  window.__t0 = performance.now();
  const record = () => {
    const current = window.__tamaDirector?.current;
    const pet = document.querySelector('#pet').getBoundingClientRect();
    const entry = (current ? current.name + '/' + current.kind : '-') + ' x' + Math.round(pet.left + pet.width / 2);
    const elapsed = performance.now() - window.__t0;
    if (window.__hist.at(-1)?.[1] !== entry) {
      window.__hist.push([Math.round(elapsed), entry]);
    }
    if (window.__hist.length < 60 && elapsed < 15000) {
      setTimeout(record, 100);
    }
  };
  record();
});
await clickInPage('[data-room-go=playroom]');
await sleep(ROOM_CHANGE_MS);
await pawDriver.wake();
await pawTap('.room-zones[data-room-layer=playroom] [data-zone=table]');
const arenaOpened = await waitFor(() => !!document.getElementById('arena'), 5000);
padInfo = await readPad();
const arenaDetail = await browser.inPage(() => {
  const frame = document.querySelector('.room-frame');
  const state = {
    room: frame.dataset.room,
    current: window.__tamaDirector?.current ?? null,
    back: window.__tamaBack?.stack?.() ?? null,
    busy: frame.classList.contains('is-busy'),
    hist: window.__hist,
  };
  const toasts = [...document.querySelectorAll('.toast')].map((toast) => toast.textContent).join(' | ');
  return JSON.stringify(state) + ' ' + toasts;
});
check(
  'la patte sur la table ouvre le jeu de mémoire, un panneau (la patte s\'en va)',
  arenaOpened && padInfo.ctx === 'panel' && !padInfo.paw,
  lastTouched + ' ' + arenaDetail,
);
await sleep(600);

/** S'exécute dans la page : le centre de l'élément qui a le focus. */
function focusedCenter() {
  const box = document.activeElement.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

const focusIndex = () => browser.inPage(() => [...document.querySelectorAll('*')].indexOf(document.activeElement));

/**
 * Amène la sélection sur un élément avec les directions seulement (ou Tab au clavier). Une diagonale suit d'abord son plus
 * grand côté ; quand cet appui ne bouge rien (la fin de la dernière rangée de la grille de mémoire), l'autre côté, comme le
 * ferait un joueur. (Point 16 de docs/conception/historique-des-decisions.md : sur une diagonale exacte, le soulèvement de
 * 2-3 px d'une carte survolée décidait du côté, et « droite » sur la dernière carte était appuyé 30 fois.)
 */
async function moveSelectionTo(selector) {
  let stuck = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    if (await browser.inPage((target) => document.activeElement === document.querySelector(target), selector)) {
      return true;
    }
    const target = await centerOf(selector);
    if (!target) {
      return false;
    }
    const focused = await browser.inPage(focusedCenter);
    const dx = target.x - focused.x;
    const dy = target.y - focused.y;
    const horizontal = dx > 0 ? 'right' : 'left';
    const vertical = dy > 0 ? 'down' : 'up';
    const mostlyHorizontal = Math.abs(dx) > Math.abs(dy);
    const direction = (mostlyHorizontal !== stuck) && Math.abs(dx) > 8 ? horizontal : (Math.abs(dy) > 8 ? vertical : horizontal);
    const focusIndexBefore = await focusIndex();
    if (mode === 'pad') {
      await pad.tap(direction, 80, 120);
    } else {
      await browser.press('Tab');
    }
    const focusDidNotMove = (await focusIndex()) === focusIndexBefore;
    stuck = mode === 'pad' && focusDidNotMove ? !stuck : false;
  }
  return false;
}

async function confirmSelection() {
  if (mode === 'pad') {
    await pad.tap('a', 80, 160);
  } else {
    await browser.press('Enter');
    await sleep(160);
  }
}

const focusElement = (selector) => browser.inPage((target) => {
  document.querySelector(target).focus();
}, selector);

if (mode === 'pad') {
  await pad.tap('down');
  await moveSelectionTo('[data-game][data-level="easy"]');
} else {
  await focusElement('[data-game][data-level="easy"]');
}
await confirmSelection();
check('un niveau commence avec confirmer', await waitFor(() => document.querySelectorAll('.mem-card').length === 8, 5000));
await sleep(600);   // les cartes se posent
if (mode === 'pad') {
  const selectCard = (index) => browser.inPage((cardIndex) => {
    const card = document.querySelectorAll('.mem-card')[cardIndex];
    card.focus();
    window.__tamaPad.focus.select(card);
  }, index);
  const focusedCardIndex = () => browser.inPage(() => {
    return [...document.querySelectorAll('.mem-card')].indexOf(document.activeElement);
  });
  await selectCard(0);
  const cardPositions = await browser.inPage(() => {
    return [...document.querySelectorAll('.mem-card')].map((card) => {
      const box = card.getBoundingClientRect();
      return [Math.round(box.left), Math.round(box.top)];
    });
  });
  const rowLength = cardPositions.filter((position) => Math.abs(position[1] - cardPositions[0][1]) < 5).length;
  await pad.tap('down');
  const indexAfterDown = await focusedCardIndex();
  await browser.inPage((cardIndex) => {
    window.__tamaPad.focus.select(document.querySelectorAll('.mem-card')[cardIndex]);
  }, rowLength - 1);
  await pad.tap('right');
  const indexAfterRightAtEnd = await focusedCardIndex();
  check(
    'la grille se parcourt par rangées et colonnes : bas garde la colonne, droite en fin de rangée passe à la rangée suivante',
    indexAfterDown === rowLength && (cardPositions.length <= rowLength || indexAfterRightAtEnd === rowLength),
    `rangée de ${rowLength}, bas -> ${indexAfterDown}, droite en fin -> ${indexAfterRightAtEnd}`,
  );
}
// une partie entière : chaque carte atteinte avec les directions (manette) ou Tab (clavier) et retournée avec confirmer.
// Les paires sont lues dans la page (le dessin de la face de chaque carte), numérotées à partir de 1 pour :nth-child
const pairs = await browser.inPage(() => {
  const groups = {};
  document.querySelectorAll('.mem-card').forEach((card, index) => {
    if (card.classList.contains('is-matched')) {
      return;
    }
    const face = card.querySelector('.front').innerHTML;
    groups[face] = groups[face] || [];
    groups[face].push(index + 1);
  });
  return Object.values(groups).filter((pair) => pair.length === 2);
});
await sleep(900);
let everyCardReached = true;
for (const [first, second] of pairs) {
  for (const cardNumber of [first, second]) {
    const card = `.mem-card:nth-child(${cardNumber})`;
    if (mode === 'pad') {
      everyCardReached = (await moveSelectionTo(card)) && everyCardReached;
    } else {
      await focusElement(card);
    }
    await confirmSelection();
    await sleep(cardNumber === second ? 300 : 60);   // après la seconde carte, la paire se ferme
  }
}
const gameOver = await waitFor(shown, 9000, '#arena-again');
let explanation = '';
if (!gameOver || !everyCardReached) {
  explanation = await browser.inPage(() => JSON.stringify({
    cartes: document.querySelectorAll('.mem-card').length,
    trouvees: document.querySelectorAll('.mem-card.is-matched').length,
    retournees: document.querySelectorAll('.mem-card.is-flipped, .mem-card.is-open').length,
    resultat: !!document.getElementById('arena-again'),
    focus: document.activeElement?.className || document.activeElement?.tagName,
  }));
}
check(
  'une partie entière se joue jusqu\'au bout à la manette / au clavier (écran du résultat)',
  gameOver && everyCardReached,
  `toutes atteintes : ${everyCardReached} ; ${explanation}`,
);
await browser.shot(`pad_${mode}_memory_${width}x${height}_${species}`);
await pawDriver.back();
const arenaClosed = await waitFor(() => !document.getElementById('arena'), 3000);
check('retour quitte le jeu, de retour dans la scène', arenaClosed && (await readPad()).ctx === 'scene');
await sleep(800);

// ---- 9. Le brossage : l'anneau de la propreté, une brosse prise sur l'étagère, frotter avec la patte tenue ----
setPetNeeds({ hunger: 70, energy: 85, happiness: 70, cleanliness: 30 });
await enterGame();
await pawDriver.wake();
await pawTap('.need[data-need="cleanliness"] .need-gauge');
const shelfOpened = await waitFor(shown, 9000, '.shelf-panel:not([hidden])');
check('l\'anneau de la propreté ouvre l\'étagère des soins, dans la scène', shelfOpened && (await readPad()).ctx === 'scene');
await sleep(3000);   // l'animal entre d'abord (une brosse demandée pendant qu'il marche est refusée, comme à la souris)
await pawCarry('.tool-chip[data-tool="brush"]', '#pet .pet-rig');
check('la brosse portée à l\'animal lance le brossage', await waitFor(shown, 6000, '.groom-layer'));
await sleep(900);
const dirtSpot = await centerOf('#pet .dirt circle:not([display])');   // une tache encore visible
if (dirtSpot) {
  await movePawTo(dirtSpot);
}
await pawDriver.press();
const petForBrushing = await centerOf('#pet .pet-rig');
for (let stroke = 0; stroke < 8; stroke++) {
  const strokeX = petForBrushing.x + (stroke % 2 ? -1 : 1) * petForBrushing.w * 0.18;
  const strokeY = petForBrushing.y + (stroke % 3 ? 0.08 : -0.08) * petForBrushing.h;
  await movePawTo({ x: strokeX, y: strokeY }, 10);
}
await pawDriver.release();
await sleep(200);
const brushingProgress = await browser.inPage(() => {
  return parseFloat(document.querySelector('.groom-progress i')?.style.width || '0');
});
check('frotter avec la patte tenue nettoie les taches (progression)', brushingProgress > 0, `${brushingProgress}%`);
await pawDriver.back();
check('retour arrête le brossage (rien n\'est dépensé)', await waitFor(notShown, 3000, '.groom-layer'));
padInfo = await readPad();
check('après l\'activité, la patte est toujours le pointeur', padInfo.paw && padInfo.ctx === 'scene', JSON.stringify(padInfo));

// ---- 10. Le bain : le bouchon porté jusqu'à la bonde avec la patte ----
await pawTap('.room-zones[data-room-layer=bathroom] [data-zone=tub]');
const bathStarted = await waitFor(shown, 8000, '.bath-ui:not([hidden]) .bath-token');
check('la patte sur la baignoire lance le bain', bathStarted && (await readPad()).paw);
await pawCarry('.bath-token', '[data-drop=drain]');
check(
  'le bouchon est porté jusqu\'à la bonde avec la patte (étape suivante)',
  await waitFor(shown, 4000, '.bath-steps li[data-step="1"].is-now'),
);
await browser.shot(`pad_${mode}_bath_${width}x${height}_${species}`);
await pawDriver.back();
check('retour arrête le bain', await waitFor(shown, 4000, '.bath-ui[hidden]'));
await sleep(1200);

// ---- 11. La cuisine : une pomme sur la planche, trois coupes, l'assiette à la gamelle ----
setPetNeeds({ hunger: 30, energy: 85, happiness: 70, cleanliness: 80 });
await enterGame();
await pawDriver.wake();
await pawTap('.need[data-need="hunger"] .need-gauge');
await waitFor(shown, 9000, '.fridge-panel:not([hidden])');
await sleep(400);
await pawCarry('.food-chip[data-food="apple"]', '#kitchen-board');
const recipeOpened = await waitFor(shown, 4000, '.prep-panel:not([hidden]) .prep-cut');
check('la pomme est portée sur la planche avec la patte (la recette s\'ouvre)', recipeOpened && (await readPad()).paw);
const cuttingStage = await centerOf('.prep-stage');
// trois coupes horizontales d'un bord à l'autre de la planche, 12 px plus bas à chaque fois
for (let cut = 0; cut < 3; cut++) {
  const cutY = cuttingStage.y - cuttingStage.h * 0.2 + cut * 12;
  await pawCarry({ x: cuttingStage.x - cuttingStage.w * 0.4, y: cutY }, { x: cuttingStage.x + cuttingStage.w * 0.4, y: cutY });
}
check('trois coupes avec la patte : l\'assiette est prête', await waitFor(shown, 3000, '.prep-plate'));
const hungerBeforePlate = +petColumn('hunger');
await pawCarry('.prep-plate', '#kitchen-bowl');
fed = await waitForServer(() => +petColumn('hunger') > hungerBeforePlate);
check('l\'assiette portée à la gamelle nourrit l\'animal (serveur)', fed, `${hungerBeforePlate} -> ${petColumn('hunger')}`);
padInfo = await readPad();
check('la patte reste le pointeur une fois le repas servi', padInfo.paw && padInfo.ctx === 'scene', JSON.stringify(padInfo));
await sleep(2500);   // l'animal mange

// ---- 11b. Le sommeil par l'anneau de l'énergie, le choix du lit (un panneau) pendant qu'il dort, le réveil ----
setPetNeeds({ hunger: 80, energy: 20, happiness: 70, cleanliness: 80 });
await enterGame();
await pawDriver.wake();
await pawTap('.need[data-need="energy"] .need-gauge');
const sleepNoteShown = () => {
  const note = document.getElementById('sleep-note');
  return !!note && !note.classList.contains('hidden');
};
let asleep = false;
for (let attempt = 0; attempt < 40 && !asleep; attempt++) {
  asleep = sql(`select activity from pets where user_id=${userId}`) === 'sleep' && await browser.inPage(sleepNoteShown);
  if (!asleep) {
    await sleep(250);
  }
}
check('l\'anneau de l\'énergie couche l\'animal (serveur)', asleep);
await sleep(4000);   // l'animal va d'abord à sa place (il passe sur le lit entre-temps)
await pawTap('.room-zones[data-room-layer=bedroom] [data-zone=bed]');
let bedChoiceOpen = await waitFor(lacksClass, 3000, 'picker', 'hidden');
if (!bedChoiceOpen) {
  console.log(`  (lit : visé une deuxième fois, la patte touchait ${lastTouched})`);
  await sleep(1500);
  await pawTap('.room-zones[data-room-layer=bedroom] [data-zone=bed]');
  bedChoiceOpen = await waitFor(lacksClass, 3000, 'picker', 'hidden');
}
check('le lit d\'un animal endormi ouvre le choix (un panneau)', bedChoiceOpen && (await readPad()).ctx === 'panel', lastTouched);
if (mode === 'pad') {
  await pad.tap('down');
  await moveSelectionTo('#picker button:last-child');
  await pad.tap('a');
} else {
  await focusElement('#picker button:last-child');
  await browser.press('Enter');
}
const pickerClosed = await waitFor(hasClass, 2000, 'picker', 'hidden');
check(
  '« Le laisser dormir » ferme le panneau, l\'animal continue de dormir',
  pickerClosed && await browser.inPage(lacksClass, 'sleep-note', 'hidden'),
);
await pawDriver.wake();
await pawTap('.sleep-tag-wake');
check(
  'le bouton « Réveiller » de l\'étiquette du sommeil, touché par la patte, le réveille',
  await waitFor(hasClass, 6000, 'sleep-note', 'hidden'),
);
await sleep(1500);

// ---- 12. Les appareils : la souris, Tab, puis de nouveau la patte ; un seul pointeur à la fois ----
await browser.mouse('mouseMoved', 200, 200);
await browser.mouse('mouseMoved', 260, 240);
await browser.mouse('mouseMoved', 320, 300);
await sleep(450);
padInfo = await readPad();
check(
  'la souris prend la main : la patte s\'efface, le curseur revient, aucune note sur l\'appareil',
  padInfo.device === 'mouse' && !padInfo.paw && !padInfo.bar && !padInfo.sign && !(await padCursorOn()),
  JSON.stringify(padInfo),
);
await pawDriver.wake();
padInfo = await readPad();
check(
  'la patte reprend la main à son premier usage',
  padInfo.device === (mode === 'pad' ? 'pad' : 'keys') && padInfo.paw,
  padInfo.device,
);
// Tab (accessibilité) : la patte s'en va, l'objet atteint s'allume, pas de contour ; Entrée l'utilise
await browser.inPage(() => {
  document.activeElement?.blur();
});
const zoneOfFocus = () => browser.inPage(() => document.activeElement?.closest?.('.room-zone')?.dataset.zone || null);
let zoneReachedByTab = null;
for (let press = 0; press < 40 && !zoneReachedByTab; press++) {
  await browser.press('Tab');
  zoneReachedByTab = await zoneOfFocus();
}
padInfo = await readPad();
const litCount = await browser.ev(`document.querySelectorAll('.is-lit').length`);
const noOutline = await browser.inPage(() => getComputedStyle(document.activeElement).outlineStyle === 'none');
check(
  'Tab atteint un objet : la patte s\'en va, l\'objet s\'allume, pas de contour',
  zoneReachedByTab && !padInfo.paw && padInfo.device === 'tab' && litCount >= 1 && noOutline,
  `${zoneReachedByTab} ${JSON.stringify(padInfo)}`,
);
await browser.press('ArrowLeft', 60);
await sleep(200);
padInfo = await readPad();
check(
  'une flèche ramène la patte ; la lumière de Tab s\'en va',
  padInfo.paw && padInfo.device === 'keys' && !(await zoneOfFocus()),
  JSON.stringify(padInfo),
);

if (mode === 'pad') {
  await pad.stick(0.3, 0, 120);
  await movePawTo('.hud-room');
  await pad.down('a');
  await sleep(60);
  const roomChip = await browser.rect('.hud-room');
  await browser.mouse('mousePressed', roomChip.x, roomChip.y);
  await browser.mouse('mouseReleased', roomChip.x, roomChip.y);
  await pad.up('a');
  await sleep(250);
  check(
    'un appui de manette et un vrai clic au même moment sur la liste des pièces l\'ouvrent une fois (pas ouverte puis fermée)',
    await isVisible('#room-menu'),
  );
  await pad.tap('b');
  await sleep(300);

  // ---- 13. Débrancher, rebrancher, une autre famille, une manette sans disposition standard ----
  await pad.disconnect();
  await sleep(500);
  padInfo = await readPad();
  check(
    'la manette s\'en va : la boucle s\'arrête, la patte s\'en va, rien n\'est annoncé',
    !padInfo.running && !padInfo.hasPad && !padInfo.bar && !padInfo.paw,
    JSON.stringify(padInfo),
  );
  // branchée AVEC le bouton déjà tenu, en une seule étape : en deux appels, une image du jeu pourrait lire la manette entre
  // les deux (A relevé, puis A enfoncé), ce qui est un vrai appui, compté à raison (échoué une fois ainsi à la stabilisation)
  await browser.inPage((padId) => {
    window.__pad.connect(padId);
    window.__pad.button(0, true);
  }, DUALSENSE);
  await sleep(300);
  await pad.up('a');
  await sleep(200);
  // (la comparaison de __downs avec lui-même, reprise telle quelle de la version précédente, est toujours vraie :
  // ce sont les panneaux restés fermés qui prouvent qu'aucun appui n'a eu lieu)
  const notPressed = !(await isVisible('#room-menu')) && !(await isVisible('#site-menu'))
    && (await browser.ev('window.__downs')) === (await browser.ev('window.__downs'));
  await pad.stick(0.3, 0, 150);
  padInfo = await readPad();
  const familyPlayStation = await browser.ev(`window.__tamaPad.hints.family === 'playstation'`);
  check(
    'une manette PlayStation branchée : de nouveau « Manette prête », sa famille connue, '
      + 'le bouton tenu à son retour n\'est pas un appui',
    /Manette prête/.test(padInfo.sign) && familyPlayStation && notPressed && padInfo.paw,
    JSON.stringify(padInfo),
  );
  await pad.tap('view');
  const playStationHelp = await browser.inPage(() => {
    const cross = !!document.querySelector('#pad-help svg[aria-label="Croix"]');
    return cross && !document.querySelector('#pad-help svg[aria-label="A"]');
  });
  check('la fenêtre des commandes montre les symboles PlayStation', playStationHelp);
  await pad.tap('b');
  await pad.disconnect();
  await sleep(200);

  // une manette sans disposition standard : 12 boutons, 10 axes, la croix est un « chapeau » sur l'axe 9
  // (-1 = haut, 1.2857 = au repos, selon la convention de ces manettes)
  await pad.connect(GENERIC, '', 12, 10);
  await sleep(200);
  const pawBeforeHat = (await readPad()).pawAt;
  await pad.axis(9, -1);
  await sleep(400);
  await pad.axis(9, 1.2857);
  await sleep(200);
  padInfo = await readPad();
  check(
    'une manette sans disposition standard (chapeau) déplace quand même la patte',
    padInfo.paw && Math.hypot(padInfo.pawAt.x - pawBeforeHat.x, padInfo.pawAt.y - pawBeforeHat.y) > 2,
    JSON.stringify(padInfo),
  );

  // la boucle dort dans un onglet caché et revient
  const setTabHidden = (hidden) => browser.inPage((isHidden) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => isHidden });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await setTabHidden(true);
  await sleep(300);
  const runningWhileHidden = (await readPad()).running;
  await setTabHidden(false);
  await sleep(300);
  check(
    'pas de boucle tant que l\'onglet est caché ; elle repart quand il est montré',
    !runningWhileHidden && (await readPad()).running,
  );
} else {
  // le clavier : une touche tenue quand la fenêtre perd le focus ne remonte jamais : le geste est lâché, rien ne continue
  await movePawTo('#pet .pet-rig');
  await browser.keyDown('Enter');
  await sleep(200);
  await browser.inPage(() => {
    window.dispatchEvent(new Event('blur'));
  });
  await sleep(200);
  check('Entrée tenue quand la fenêtre perd le focus : le geste est lâché', !(await pawPressed()));
  await browser.keyUp('Enter');
  // un champ de texte garde ses flèches (la carte du nom)
  await clickInPage('.hud-who');
  await sleep(400);
  const hasNameField = await browser.inPage(shown, '#who-card input:not([hidden])');
  if (hasNameField) {
    await browser.inPage(() => {
      const input = document.querySelector('#who-card input');
      input.focus();
      input.value = 'abc';
      input.setSelectionRange(3, 3);
    });
    await browser.press('ArrowLeft');
    check(
      'dans un champ de texte, les flèches déplacent le curseur du texte, pas la patte',
      (await browser.ev('document.activeElement.selectionStart')) === 2,
    );
  }
  await browser.press('Escape');
  await sleep(300);
}

// ---- Bilan ----
check(
  'aucune erreur JavaScript',
  !browser.errors.filter((error) => !/HTTP 4/.test(error)).length,
  browser.errors.join(' | '),
);
const passedCount = results.filter(Boolean).length;
console.log(`pad ${mode} ${width}x${height} ${species}${reducedMotion ? ' rm' : ''}: ${passedCount}/${results.length}`);
browser.close();
process.exit(0);
