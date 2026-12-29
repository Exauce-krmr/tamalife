// La patte : le pointeur de la scène pour la manette (docs/conception/historique-des-decisions.md). Ce qui est vérifié :
//   1. elle apparaît au premier usage de la manette, seule (pas d'anneau, pas de barre de commandes, curseur caché) ;
//   2. ses mouvements sont libres et proportionnels à l'inclinaison du stick, la croix fait de petits pas ;
//   3. viser : l'objet s'allume, le mot près de la patte dit l'action ; la patte ne bouge jamais toute seule ;
//   4. A = un clic (les mêmes requêtes qu'avec la souris) ; 5. A tenu = une caresse ; 6. glisser = la balle ;
//   7. les fenêtres gardent leur propre navigation, la patte revient où elle était ;
//   8. changer d'appareil ne coupe jamais un geste ; débrancher, rebrancher ; la souris et le doigt prennent la main ;
//   9. le lit et un animal endormi ; 10. la même patte dans les autres pièces, l'ancien interrupteur `?patte=0` disparu.
// Tout du long, la plus grande avancée de la patte d'une image à l'autre est mesurée (jamais de saut).
// Comment : un compte de test « pw_… » ; la manette est simulée (padlib.mjs).
// Usage : node tests/browser/devices/paw.mjs [largeur] [hauteur] [espèce] [rm]     (écrit out/paw_*.png)
import { open, sleep, sql } from '../lib/browser.mjs';
import { installPad, padOf, XBOX, DUALSENSE } from '../lib/fake-pad.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const reducedMotion = process.argv[5] === 'rm';
const tag = `${width}x${height}_${species}${reducedMotion ? '_rm' : ''}`;

const PAW_ARRIVED_PX = 6;       // la patte est « arrivée » à moins de 6 px de la cible
const MAX_FRAME_JUMP_PX = 41;   // au-delà de 40 px d'une image à l'autre, l'œil voit la patte sauter au lieu de glisser
// une caresse : A tenu un peu plus d'un quart de seconde avant de bouger (valeur reprise de la version précédente)
const CARESS_HOLD_MS = 260;

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open({ rm: reducedMotion });
await installPad(browser);
const pad = padOf(browser);

// ---- Préparation : un compagnon en forme ----
const username = 'pw_' + Date.now().toString().slice(-6);
await browser.size(width, height);
await browser.register(username);
await browser.createPet('Mochi', species);
const userId = sql(`select id from users where username='${username}';`);
sql(`update pets set hunger=70, energy=85, happiness=55, cleanliness=80, health=100 where user_id=${userId};`);
await browser.nav('/game', 3000);

/** Attend qu'une condition, exécutée dans la page, devienne vraie, et rend true (ou false si le délai est écoulé). */
async function waitFor(pageCondition, timeoutMs = 5000, ...args) {
  for (let elapsed = 0; elapsed < timeoutMs; elapsed += 120) {
    if (await browser.inPage(pageCondition, ...args)) {
      return true;
    }
    await sleep(120);
  }
  return false;
}

const shown = (selector) => !!document.querySelector(selector);
const hiddenById = (id) => document.getElementById(id).hidden;
const notCaressing = () => !document.querySelector('.room-frame').classList.contains('is-caressing');
const roomIs = (room) => document.querySelector('.room-frame').dataset.room === room;

/** L'état de la patte et de ce qui l'entoure (contexte, mot affiché, barre, note, curseur, pièce, plus grand saut). */
function readPaw() {
  return browser.inPage(() => {
    const pad = window.__tamaPad;
    return {
      ctx: pad.context,
      shown: pad.paw.shown,
      at: pad.paw.position,
      word: document.querySelector('.paw-word:not([hidden])')?.textContent || '',
      bar: !!document.querySelector('.pad-hints, .pad-switch'),
      note: document.querySelector('.pad-note.is-on')?.textContent || '',
      ring: !!document.querySelector('[data-pad-focus]'),
      device: pad.device || '',
      cls: pad.paw.el.className,
      cursor: getComputedStyle(document.body).cursor,
      room: document.querySelector('.room-frame').dataset.room,
      max: window.__pawMax || 0,
    };
  });
}

const pawPosition = async () => (await readPaw()).at;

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

const isCaressing = () => browser.inPage(() => document.querySelector('.room-frame').classList.contains('is-caressing'));
const pawPressed = () => browser.ev('window.__tamaPad.paw.pressed');
const isLit = (id) => browser.inPage((elementId) => document.getElementById(elementId).classList.contains('is-lit'), id);
const focusInside = (selector) => browser.inPage((target) => !!document.activeElement.closest(target), selector);
const distanceBetween = (first, second) => Math.hypot(first.x - second.x, first.y - second.y);
const zoneSelector = (zone) => `.room-zones[data-room-layer=bedroom] [data-zone="${zone}"]`;

/** Un joueur qui vise : pousse le stick vers le point, plus doucement en approchant. Rend la position de la patte. */
async function aim(targetX, targetY, maxSteps = 140) {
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
  await pad.axis(0, 0);
  await pad.axis(1, 0);
  await sleep(120);
  return pawPosition();
}

/**
 * Vise un élément qui peut bouger (l'animal marche) : la cible est remesurée jusqu'à ce que la patte soit dessus (huit essais).
 * offsetX / offsetY : un décalage en fractions de la taille de l'élément.
 */
async function aimAt(selector, offsetY = 0, offsetX = 0) {
  let position = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    const target = await boxOf(selector);
    if (!target) {
      return null;
    }
    position = await aim(target.x + target.w * offsetX, target.y + target.h * offsetY);
    const now = await boxOf(selector);
    const closeX = Math.abs(position.x - (now.x + now.w * offsetX)) < now.w * 0.35;
    const closeY = Math.abs(position.y - (now.y + now.h * offsetY)) < now.h * 0.35;
    if (closeX && closeY) {
      break;
    }
  }
  return position;
}

/** Est-ce que l'élément sous la patte appartient à cette zone de la chambre ? */
function pawIsOverZone(zone) {
  return browser.inPage((zoneName) => {
    const position = window.__tamaPad.paw.position;
    return !!document.elementFromPoint(position.x, position.y)?.closest(`[data-zone="${zoneName}"]`);
  }, zone);
}

/**
 * Comme un joueur : vise un objet de la chambre et appuie sur A dès que l'objet montre qu'il est sous la patte (l'animal, qui
 * se tient devant les objets, peut gêner un moment : on attend alors qu'il bouge, comme le ferait un joueur).
 */
async function useZone(zone) {
  for (let attempt = 0; attempt < 6; attempt++) {
    await aimAt(zoneSelector(zone));
    if (await pawIsOverZone(zone)) {
      await pad.tap('a');
      return true;
    }
    await sleep(1200);
  }
  return false;
}

/** Un vrai mouvement de souris (trois positions), assez grand pour vouloir la main. */
async function moveMouseFrom(startX, startY, waitMs) {
  await browser.mouse('mouseMoved', startX, startY);
  await browser.mouse('mouseMoved', startX + 40, startY + 30);
  await browser.mouse('mouseMoved', startX + 80, startY + 60);
  await sleep(waitMs);
}

/** A tenu sur la tête de l'animal (sans encore bouger). */
async function pressOnPet(holdMs = CARESS_HOLD_MS) {
  await aimAt('#pet .pet-rig', -0.05);
  await pad.down('a');
  await sleep(holdMs);
}

// la plus grande avancée de la patte d'une image à l'autre, pendant tout le test
await browser.inPage(() => {
  window.__pawMax = 0;
  const sample = () => {
    const paw = window.__tamaPad?.paw;
    if (paw?.shown) {
      const position = paw.position;
      if (window.__pawLast) {
        const jump = Math.hypot(position.x - window.__pawLast.x, position.y - window.__pawLast.y);
        window.__pawMax = Math.max(window.__pawMax, jump);
      }
      window.__pawLast = { ...position };
    } else {
      window.__pawLast = null;
    }
    requestAnimationFrame(sample);
  };
  sample();
});
// ce qui est dit au serveur (les mêmes requêtes qu'avec la souris)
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
const sentRequests = () => browser.ev('JSON.stringify(window.__sent)');

/**
 * Jusqu'où la balle s'éloigne de `from`, au plus loin, pendant `durationMs` (en mouvement réduit l'animal la rapporte tout
 * de suite : la position finale seule ne dirait rien).
 */
async function ballTravel(from, durationMs = 1200) {
  let farthest = 0;
  for (let elapsed = 0; elapsed < durationMs; elapsed += 60) {
    const ball = await boxOf('.play-ball');
    if (ball && from) {
      farthest = Math.max(farthest, distanceBetween(ball, from));
    }
    await sleep(60);
  }
  return farthest;
}

// ---- 1. Elle apparaît ----
await pad.connect();
await sleep(150);
let paw = await readPaw();
check('pas de patte avant d\'utiliser la manette', !paw.shown, JSON.stringify(paw));
await pad.stick(0.3, 0, 120);
paw = await readPaw();
const petAtStart = await boxOf('#pet .pet-rig');
check(
  'la patte apparaît sur l\'animal au premier usage de la manette',
  paw.ctx === 'scene' && paw.shown && Math.abs(paw.at.x - petAtStart.x) < petAtStart.w * 0.6,
  JSON.stringify(paw),
);
const arrivalAnimation = await browser.inPage(() => getComputedStyle(document.querySelector('.pad-paw .paw-art')).animationName);
check(
  reducedMotion ? 'mouvement réduit : pas de petit saut à l\'arrivée' : 'avec un petit saut à l\'arrivée',
  reducedMotion ? arrivalAnimation === 'none' : /is-arriving/.test(paw.cls) && arrivalAnimation === 'paw-arrive',
);
check(
  'un seul pointeur : pas d\'anneau de sélection, pas de barre de commandes, aucun signe de l\'appareil, '
    + 'le curseur du système caché',
  !paw.ring && !paw.bar && paw.cursor === 'none',
  JSON.stringify(paw),
);
await browser.shot(`paw_arrive_${tag}`);

// ---- 2. Les mouvements ----
const visibleRoom = await boxOf('.room-cell');   // la partie de la pièce à l'écran (sur un téléphone, la pièce glisse)
const startPoint = { x: visibleRoom.x, y: visibleRoom.y - visibleRoom.h * 0.2 };

/** La distance parcourue vers la droite en 0,4 s avec le stick incliné de `tilt` (depuis le même point de départ). */
async function travelWithTilt(tilt) {
  await aim(startPoint.x, startPoint.y);
  const from = await pawPosition();
  await pad.stick(tilt, 0, 400);
  const to = await pawPosition();
  return to.x - from.x;
}

const slowTravel = await travelWithTilt(0.3);
const fastTravel = await travelWithTilt(0.9);
check(
  'la vitesse suit l\'inclinaison du stick (une légère poussée est lente et précise)',
  slowTravel > 2 && fastTravel > slowTravel * 3,
  `30 % : ${Math.round(slowTravel)} px, 90 % : ${Math.round(fastTravel)} px en 0,4 s`,
);
await aim(startPoint.x, startPoint.y);
const beforeCross = await pawPosition();
await pad.hold('right', 300);
const afterCross = await pawPosition();
const crossTravel = afterCross.x - beforeCross.x;
check(
  'la croix fait de petits pas réguliers (elle ne saute jamais sur un objet)',
  crossTravel > 4 && crossTravel < 120,
  `${Math.round(crossTravel)} px en 0,3 s`,
);

// ---- 3. Viser, et le mot ----
await aimAt(zoneSelector('bowl'));
paw = await readPaw();
const bowlLitWithoutBox = await browser.inPage(() => {
  const lit = document.getElementById('room-bowl').classList.contains('is-lit');
  const noBox = getComputedStyle(document.querySelector('[data-zone=bowl]')).boxShadow === 'none';
  return lit && noBox && !!document.querySelector('.paw-word svg[aria-label="A"]');
});
check(
  'viser la gamelle : la gamelle elle-même s\'allume (pas de cadre autour) et le mot dit « Nourrir » '
    + 'avec le A d\'une manette Xbox',
  /Nourrir/.test(paw.word) && bowlLitWithoutBox,
  JSON.stringify(paw),
);
const bowlCovered = await browser.inPage(() => {
  const art = window.__tamaPad.paw.el.querySelector('.paw-art').getBoundingClientRect();
  const bowl = document.getElementById('room-bowl').getBoundingClientRect();
  const overlapWidth = Math.max(0, Math.min(art.right, bowl.right) - Math.max(art.left, bowl.left));
  const overlapHeight = Math.max(0, Math.min(art.bottom, bowl.bottom) - Math.max(art.top, bowl.top));
  return overlapWidth * overlapHeight / (bowl.width * bowl.height);
});
check(
  'la patte (54 px sur 1280) ne cache pas l\'objet qu\'elle montre (elle pend sous le point qu\'elle touche)',
  bowlCovered < 0.5,
  `${Math.round(bowlCovered * 100)} % de la gamelle sous la patte`,
);
await browser.shot(`paw_bowl_${tag}`);
await aimAt('#pet .pet-rig', -0.05);
paw = await readPaw();
check('sur l\'animal, le mot dit « Caresser »', /Caresser/.test(paw.word), paw.word);
await aimAt('.need[data-need="hunger"]');
paw = await readPaw();
const needMarked = await browser.inPage(shown, '.need[data-need="hunger"][data-paw-over]');
check(
  'la patte sort de la pièce jusqu\'aux besoins (ils gardent leur bulle d\'aide, pas de mot)',
  needMarked && !paw.word,
  JSON.stringify(paw),
);
// l'aide à la visée est douce : poussée lentement près de la balle, la patte est attirée ; elle ne bouge jamais seule au repos
const ballZone = await boxOf(zoneSelector('ball'));
await aim(ballZone.x - ballZone.w * 1.2, ballZone.y - ballZone.h * 1.3);
const restStart = await pawPosition();
await sleep(700);
const restEnd = await pawPosition();
check('la patte ne bouge jamais toute seule (stick au repos, près d\'un objet)', distanceBetween(restEnd, restStart) < 0.5);

// ---- 4. Le clic ----
const reachedBlocks = await useZone('blocks');
await sleep(900);
const blocksTry = reachedBlocks
  ? 'A a été appuyé sur les cubes'
  : 'les cubes sont restés couverts (par l\'animal) à chaque essai : A n\'a jamais été appuyé';
check(
  'A sur les cubes : la même requête qu\'un clic de souris',
  /object[^,]*blocks/.test(await sentRequests()),
  `${blocksTry} · ${await sentRequests()}`,
);
await aimAt('#pet .pet-rig', -0.05);
await browser.inPage(() => {
  window.__sent = [];
});
await pad.tap('a', 80, 900);
check('A sur l\'animal : un toucher (tap) pour le serveur', /kind[^,]*tap/.test(await sentRequests()), await sentRequests());

// ---- 5. Tenir : la caresse ----
await sleep(1200);
await pressOnPet();
let stroked = false;
for (let stroke = 0; stroke < 6; stroke++) {
  await pad.stick(stroke % 2 ? -0.4 : 0.4, 0, 230);
  stroked = stroked || await isCaressing();
}
check('tenir A en bougeant caresse l\'animal (la caresse de la souris)', stroked);
check('aucun mot pendant qu\'on tient', !(await readPaw()).word);
await pad.tap('b');
check(
  'B lâche ce qui est tenu (la caresse s\'arrête)',
  await waitFor(() => {
    return !document.querySelector('.room-frame').classList.contains('is-caressing') && !window.__tamaPad.paw.pressed;
  }, 2000),
);
await pad.up('a');
await sleep(300);

// ---- 6. Glisser : le jeu de balle ----
await sleep(1500);
await useZone('ball');
const fetchStarted = await waitFor(shown, 6000, '.fetch-layer');
check('A sur la balle lance le jeu de balle, la patte reste', fetchStarted && (await readPaw()).ctx === 'scene');
await sleep(1800);   // la balle est posée devant le joueur
const ballBeforeFlick = await boxOf('.play-ball');
if (ballBeforeFlick) {
  await aim(ballBeforeFlick.x, ballBeforeFlick.y);
}
paw = await readPaw();
check('sur la balle, le mot dit « Prendre et lancer »', /lancer/i.test(paw.word), paw.word);
await pad.down('a');
await sleep(120);
await pad.axis(0, -1);   // un coup de stick, puis on lâche : un lancer
await sleep(140);
await pad.up('a');
await pad.axis(0, 0);
const flickDistance = await ballTravel(ballBeforeFlick);
check(
  'tenir la balle, donner un coup, lâcher : la balle est lancée',
  flickDistance > 40,
  `${Math.round(flickDistance)} px au plus loin`,
);
await sleep(3500);   // l'animal rapporte la balle
const playFloor = await boxOf('.fetch-layer');
if (await browser.inPage(shown, '.fetch-layer')) {
  await aim(playFloor.x + playFloor.w * 0.3, playFloor.y + playFloor.h * 0.25);
  paw = await readPaw();
  const ballBeforeThrow = await boxOf('.play-ball');
  await pad.tap('a', 80, 0);
  const throwDistance = await ballTravel(ballBeforeThrow);
  check(
    'A sur le sol y lance la balle (mot « Lancer ici »)',
    /Lancer ici/.test(paw.word) && throwDistance > 30,
    `${paw.word} ${Math.round(throwDistance)} px`,
  );
}
await browser.shot(`paw_fetch_${tag}`);
await pad.tap('b');
check('B arrête le jeu de balle', await waitFor(() => !document.querySelector('.fetch-layer'), 5000));
await sleep(1500);

// ---- 7. Les fenêtres gardent leur propre navigation ----
await aimAt('.hud-who');
const atNameButton = await pawPosition();
await pad.tap('a');
const nameCardOpen = await waitFor(() => !document.getElementById('who-card').hidden, 1500);
paw = await readPaw();
check(
  'une fenêtre (la carte du nom) : la patte s\'en va, le premier élément est choisi',
  nameCardOpen && !paw.shown && paw.ctx === 'panel' && await focusInside('#who-card'),
  JSON.stringify(await readPaw()),
);
await pad.tap('down');
await pad.tap('down');
check(
  'dans la fenêtre, la croix déplace la sélection, à l\'intérieur ; toujours pas de barre de commandes',
  await focusInside('#who-card') && !(await readPaw()).bar,
);
await browser.shot(`paw_window_${tag}`);
await pad.tap('b');
await pad.stick(0.01, 0, 60);
paw = await readPaw();
const cardClosedNoRing = await browser.inPage(() => {
  const active = document.activeElement;
  return document.getElementById('who-card').hidden && (active === document.body || !active.matches(':focus-visible'));
});
check(
  'B ferme la fenêtre ; la patte revient où elle était, aucun bouton ne garde un anneau de focus',
  cardClosedNoRing && paw.shown && paw.ctx === 'scene' && distanceBetween(paw.at, atNameButton) < 3,
  JSON.stringify(paw),
);
await pad.tap('menu');
paw = await readPaw();
const siteMenuShown = await browser.ev(`!document.getElementById('site-menu').hidden`);
check(
  'Menu ouvre le menu du jeu avec son premier lien choisi ; B le ferme',
  siteMenuShown && await focusInside('#site-menu') && !paw.shown,
);
await pad.tap('b');

// ---- 8. Les appareils : un changement ne coupe jamais un geste, un seul pointeur, aucun signe ----
await sleep(800);
await pressOnPet();
for (let stroke = 0; stroke < 3; stroke++) {
  await pad.stick(stroke % 2 ? -0.35 : 0.35, 0, 220);
}
const strokingBeforeMouse = await isCaressing();
await moveMouseFrom(300, 300, 250);
paw = await readPaw();
check(
  'la souris bouge pendant une caresse à la patte : la caresse continue, la patte reste (la souris attend)',
  strokingBeforeMouse && paw.device === 'pad' && paw.shown && await isCaressing(),
  JSON.stringify(paw),
);
await pad.up('a');
await sleep(350);
paw = await readPaw();
check(
  'A relâché : la caresse finit comme d\'habitude, puis la souris prend la main aussitôt et la patte s\'efface '
    + '(pas de second pointeur)',
  paw.device === 'mouse' && !paw.shown && paw.cursor !== 'none' && !(await isCaressing()),
  JSON.stringify(paw),
);
check('aucune note, aucun signe du changement d\'appareil', !paw.note && !paw.bar);

// comme un joueur : la balle amenée à l'écran (la pièce glisse sur un téléphone), la souris sur une partie que l'animal ne
// couvre pas
await browser.inPage(() => {
  const zone = document.querySelector('.room-zones[data-room-layer=bedroom] [data-zone=ball]');
  const cell = zone.closest('.room-cell');
  if (!cell) {
    return;
  }
  const zoneBox = zone.getBoundingClientRect();
  const cellBox = cell.getBoundingClientRect();
  if (zoneBox.left < cellBox.left + 10 || zoneBox.right > cellBox.right - 10) {
    const offset = zoneBox.left + zoneBox.width / 2 - (cellBox.left + cellBox.width / 2);
    cell.scrollBy({ left: offset, behavior: 'instant' });
  }
});
await sleep(400);
const ballPoint = await browser.inPage(() => {
  const zone = document.querySelector('.room-zones[data-room-layer=bedroom] [data-zone=ball]');
  const box = zone.getBoundingClientRect();
  for (const fractionY of [0.5, 0.3, 0.7, 0.15, 0.85]) {
    for (const fractionX of [0.5, 0.3, 0.7, 0.15, 0.85]) {
      const pointX = box.left + box.width * fractionX;
      const pointY = box.top + box.height * fractionY;
      if (document.elementFromPoint(pointX, pointY)?.closest('[data-zone=ball]')) {
        return { x: pointX, y: pointY };
      }
    }
  }
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
});
await browser.mouse('mouseMoved', ballPoint.x - 20, ballPoint.y - 20);
await browser.mouse('mouseMoved', ballPoint.x, ballPoint.y);
await sleep(300);
const ballBoxless = await browser.inPage(() => getComputedStyle(document.querySelector('[data-zone=ball]')).boxShadow === 'none');
check('la souris sur la balle : la même lumière sur la balle elle-même, pas de cadre', (await isLit('room-ball')) && ballBoxless);
await browser.shot(`paw_mouse_hover_${tag}`);
await pad.stick(0.3, 0, 150);
paw = await readPaw();
check(
  'retour à la manette : la patte réapparaît (avec son petit saut), la lumière laissée par la souris s\'éteint',
  paw.device === 'pad' && paw.shown && !(await isLit('room-ball')) && (reducedMotion || /is-arriving/.test(paw.cls)),
  JSON.stringify(paw),
);
await browser.key('k');
await sleep(200);
paw = await readPaw();
check(
  'une touche du clavier ne change rien de visible (la patte reste, aucune note)',
  paw.device === 'pad' && paw.shown && !paw.note && !paw.bar,
  JSON.stringify(paw),
);
await browser.mouse('mouseMoved', 500, 300);
await browser.mouse('mouseMoved', 560, 340);
await browser.mouse('mouseMoved', 620, 380);
await sleep(300);
await browser.click('.hud-menu');
await sleep(300);
await browser.click('[data-settings-open]');   // « Commandes de la manette » est dans les Réglages
await sleep(400);
await browser.click('[data-pad-help]');
await sleep(300);
const helpShown = await browser.inPage(() => {
  const help = document.getElementById('pad-help');
  return !help.hidden && /patte/i.test(help.textContent);
});
check('les commandes sont montrées à la demande : « Commandes de la manette » dans les Réglages', helpShown);
await browser.key('Escape');
await sleep(200);
check('Échap ferme la fenêtre des commandes (même ouverte à la souris)', await browser.inPage(hiddenById, 'pad-help'));
await pad.stick(0.3, 0, 150);

// ---- 8b. Aucune barre de commandes dans aucune pièce de la maison ----
const roomsSeen = [];
for (const room of ['kitchen', 'bathroom', 'playroom', 'garden', 'bedroom']) {
  await browser.inPage((roomName) => {
    document.querySelector(`[data-room-go=${roomName}]`).click();
  }, room);
  await waitFor(roomIs, 4000, room);
  await sleep(1200);   // l'animal finit d'entrer
  await pad.tap('right');
  await pad.tap('down');
  await sleep(200);
  paw = await readPaw();
  roomsSeen.push(`${room}:${paw.bar ? 'BAR' : 'ok'}`);
  await browser.shot(`paw_room_${room}_${tag}`);
}
check(
  'les cinq pièces à la manette : jamais de barre de commandes, jamais de signe de l\'appareil',
  roomsSeen.every((seen) => seen.endsWith('ok')),
  roomsSeen.join(' '),
);
await pad.stick(0.3, 0, 150);

// ---- 8c. Débrancher et rebrancher ----
await pressOnPet(200);
await pad.disconnect();
await sleep(400);
paw = await readPaw();
check(
  'débranchée pendant un appui : ce qui était tenu est lâché, la patte s\'en va',
  !paw.shown && !(await pawPressed()) && await browser.inPage(notCaressing),
  JSON.stringify(paw),
);
await pad.connect(XBOX);
await sleep(100);
paw = await readPaw();
check('rebranchée : « Manette prête » (une vraie nouvelle connexion)', /Manette prête/.test(paw.note), JSON.stringify(paw));
await pad.up('a');
await pad.stick(0.3, 0, 100);
const pawBeforeMouse = await pawPosition();
await moveMouseFrom(300, 300, 300);
paw = await readPaw();
check(
  'la souris prend la main : la patte et son mot s\'en vont, le curseur du système revient',
  paw.device === 'mouse' && !paw.shown && !paw.word && paw.cursor !== 'none',
  JSON.stringify(paw),
);
await pad.stick(0.3, 0, 100);
paw = await readPaw();
check(
  'retour à la manette : la patte revient où elle était',
  paw.shown && paw.ctx === 'scene' && distanceBetween(paw.at, pawBeforeMouse) < 40,
  `${JSON.stringify(pawBeforeMouse)} -> ${JSON.stringify(paw.at)}`,
);

await browser.send('Emulation.setTouchEmulationEnabled', { enabled: true });
await browser.touch('touchStart', 700, 300);
await sleep(60);
await browser.touch('touchEnd');
await sleep(300);
paw = await readPaw();
const pawStillVisible = await browser.inPage(() => {
  const pawState = window.__tamaPad.paw;
  return pawState.shown && getComputedStyle(pawState.el).display !== 'none';
});
check('un doigt prend la main : la patte s\'en va', paw.device === 'touch' && !pawStillVisible, JSON.stringify(paw));
await browser.send('Emulation.setTouchEmulationEnabled', { enabled: false });

await pad.disconnect();
await pad.connect(DUALSENSE);
await pad.stick(0.3, 0, 100);
await aimAt(zoneSelector('bowl'));
const playStationGlyph = await browser.inPage(() => {
  const cross = !!document.querySelector('.paw-word svg[aria-label="Croix"]');
  return cross && !document.querySelector('.paw-word svg[aria-label="A"]');
});
check('une manette PlayStation : le mot utilise sa croix, jamais un A', playStationGlyph);

// ---- 9. Le lit et un animal endormi (une fenêtre avec sa propre navigation) ----
sql(`update pets set energy=20 where user_id=${userId};`);
await browser.nav('/game', 3000);
await pad.connect();
await pad.stick(0.3, 0, 100);
await aimAt(zoneSelector('bed'));
paw = await readPaw();
const underPaw = await browser.inPage(() => {
  const position = window.__tamaPad.paw.position;
  const element = document.elementFromPoint(position.x, position.y);
  const name = element?.dataset?.zone || element?.id || element?.className?.baseVal || element?.className || element?.tagName;
  return name + ' bed:' + JSON.stringify(document.querySelector('[data-zone=bed]').getBoundingClientRect());
});
check('sur le lit, le mot dit « Coucher »', /Coucher/.test(paw.word), JSON.stringify(paw) + ' sous la patte : ' + underPaw);
await pad.tap('a');
const sleepNoteShown = () => !document.getElementById('sleep-note').classList.contains('hidden');
check('A sur le lit couche l\'animal (serveur)', await waitFor(sleepNoteShown, 9000));
await sleep(1500);
// on vise un peu à gauche du centre du lit (décalage repris de la version précédente : l'animal endormi est au milieu)
await aimAt(zoneSelector('bed'), 0, -0.36);
const atBed = await pawPosition();
await pad.tap('a');
const pickerOpen = await waitFor(() => !document.getElementById('picker').classList.contains('hidden'), 2000);
check(
  'le lit d\'un animal endormi ouvre le choix : la patte s\'en va, un choix est sélectionné',
  pickerOpen && !(await readPaw()).shown && await focusInside('#picker'),
);
await pad.tap('b');
await pad.stick(0.01, 0, 60);
paw = await readPaw();
const pickerClosedStillAsleep = await browser.inPage(() => {
  const pickerHidden = document.getElementById('picker').classList.contains('hidden');
  return pickerHidden && !document.getElementById('sleep-note').classList.contains('hidden');
});
check(
  'B ferme le choix (l\'animal continue de dormir) ; la patte est revenue au lit',
  pickerClosedStillAsleep && paw.shown && distanceBetween(paw.at, atBed) < 3,
  JSON.stringify(paw),
);
await browser.shot(`paw_asleep_${tag}`);

// ---- 10. La même patte dans les autres pièces (étape 1 : un seul système partout) ----
sql(`update pets set activity='none', activity_started_at=NULL, activity_ends_at=NULL, energy=85 where user_id=${userId};`);
await browser.nav('/game', 3000);
await pad.connect();
await pad.stick(0.3, 0, 100);
const pawInBedroom = await pawPosition();
await pad.tap('rb');
await waitFor(roomIs, 4000, 'kitchen');
await sleep(800);
paw = await readPaw();
check(
  'RB va à la cuisine : la même patte, à la même place (pas de sélection, pas d\'anneau)',
  paw.room === 'kitchen' && paw.ctx === 'scene' && paw.shown && !paw.ring && distanceBetween(paw.at, pawInBedroom) < 30,
  JSON.stringify(paw),
);
await pad.tap('lb');
await waitFor(roomIs, 4000, 'bedroom');
await sleep(800);
paw = await readPaw();
check('LB revient à la chambre : la patte est toujours là', paw.ctx === 'scene' && paw.shown, JSON.stringify(paw));
await browser.nav('/game?patte=0', 3000);
await pad.connect();
await pad.stick(0.3, 0, 100);
paw = await readPaw();
check(
  'l\'ancien interrupteur ?patte=0 a disparu : il n\'y a pas d\'ancien système à faire revenir',
  paw.ctx === 'scene' && paw.shown && !paw.ring && !paw.bar,
  JSON.stringify(paw),
);
check('un changement de page n\'est pas une nouvelle connexion : pas de nouveau « Manette prête »', !(await readPaw()).note);

// ---- Bilan ----
paw = await readPaw();
check(
  'jamais de saut : la plus grande avancée d\'une image à l\'autre reste petite',
  paw.max < MAX_FRAME_JUMP_PX,
  `${Math.round(paw.max)} px`,
);
check(
  'aucune erreur JavaScript',
  !browser.errors.filter((error) => !/HTTP 4/.test(error)).length,
  browser.errors.join(' | '),
);
console.log(`paw ${tag}: ${results.filter(Boolean).length}/${results.length}`);
browser.close();
process.exit(0);
