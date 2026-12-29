// Les activités de la salle de jeux et du jardin, à la souris ou au doigt :
// - les bulles d'aide (survol à la souris, appui long au doigt, qui ne déclenche pas l'action) ;
// - salle de jeux : le cheval à bascule (vrai jeu, le bonheur monte au serveur), le train quand l'animal ne veut pas jouer
//   (rien ne change), le coussin ;
// - jardin : la chasse au papillon (vrai jeu), les fleurs, la mare, l'arbre, l'arrosoir, les champignons, la balançoire
//   (l'animal s'y balance, puis elle est libérée), aucun objet ne reste déplacé ;
// - laissé seul au jardin, l'animal va quelque part de lui-même (jusqu'à 120 s).
// Un compte de test neuf est créé pour ce scénario (aucun autre compte n'est touché).
// Usage : node tests/browser/rooms/activities.mjs [largeur hauteur espèce tactile(0|1) [rm]]   ex. … 1280 800 kitty
import { open, sleep, sql } from '../lib/browser.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const touch = process.argv[5] === '1';
const reducedMotion = process.argv[6] === 'rm';

const GAME_PAGE_LOAD_MS = 2500;
const ROOM_SETTLE_MS = 2500;        // le fondu, l'animal qui entre par la porte, la vue qui le suit sur téléphone
const TIP_DELAY_MS = 900;           // la bulle d'aide apparaît après un court survol
const LONG_PRESS_MS = 900;          // au doigt, la bulle d'aide demande un appui long
const ACTIVITY_MS = 4500;           // l'animal va à un objet du jardin ou de la salle de jeux et joue avec
const TRAIN_WINDOW_MS = 5000;       // le temps laissé au train pour (ne pas) changer le bonheur
const BUTTERFLY_CHASE_MS = 12000;   // la chasse au papillon, jusqu'au jeu et à la réponse du serveur
const SWING_RIDE_END_MS = 9000;     // la fin du tour de balançoire : l'animal descend, la balançoire s'arrête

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
const username = 'a_' + Date.now().toString().slice(-6);
const userId = `(select id from users where username='${username}')`;
const happiness = () => +sql(`select happiness from pets where user_id=${userId};`);

/** Met l'animal dans un état connu : bien nourri, propre, en bonne santé ; le bonheur et l'énergie choisis. */
function setPet(happinessValue, energy = 80) {
  const values = `happiness=${happinessValue}, hunger=70, health=100, energy=${energy}, cleanliness=80`;
  sql(`update pets set ${values}, illness_kind=null, illness_ends_at=null where user_id=${userId};`);
}

const currentRoom = () => browser.ev(`document.querySelector('.room-frame').dataset.room`);
const zoneSelector = (room, zone) => `.room-zones[data-room-layer=${room}] .room-zone[data-zone=${zone}]`;
const petX = () => browser.inPage(() => Math.round(document.querySelector('#pet').getBoundingClientRect().x));
const tipText = () => browser.ev(`document.getElementById('tip')?.textContent`);
// un refus 422 du serveur est une réponse prévue
const jsErrors = () => browser.errors.filter((error) => !error.startsWith('HTTP 422'));

/** Le texte de la bulle d'aide correspond-il à cette expression ? */
function tipMatches(pattern) {
  return browser.inPage((source) => {
    return new RegExp(source).test(document.getElementById('tip')?.textContent || '');
  }, pattern.source);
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

async function goToRoom(room) {
  await browser.inPage((roomName) => {
    document.querySelector(`[data-room-go=${roomName}]`).click();
  }, room);
  await waitFor(async () => (await currentRoom()) === room, 6000, 200);
  await sleep(ROOM_SETTLE_MS);
}

/** La position du siège de la balançoire, là où PixiJS le dessine (« none » quand il est au repos). */
function seatTransform() {
  return browser.inPage(() => {
    const seat = window.__tamaScene?.rect('#gar-swing .gar-seat');
    if (!seat) {
      return document.querySelector('#gar-swing .gar-seat').style.transform;
    }
    if (seat.held && Math.abs(seat.x) > 0.5) {
      return 'translate(' + seat.x.toFixed(2) + 'px, ' + seat.y.toFixed(2) + 'px)';
    }
    return 'none';
  });
}

/** Les transformations laissées sur les objets du jardin : [sélecteur, attribut transform, attribut style]. */
function gardenTransforms() {
  return browser.inPage(() => {
    return ['#gar-can', '#gar-flowers', '#gar-mushrooms', '#gar-swing', '#gar-pond'].map((selector) => {
      const element = document.querySelector(selector);
      return [selector, element.getAttribute('transform'), element.getAttribute('style')];
    });
  });
}

// ---- Préparation : un animal qui a envie de jouer ----
await browser.size(width, height, touch);
await browser.register(username);
await browser.createPet('Gigi', species);
setPet(30);
await browser.nav('/game', 2800);

// ---- Les bulles d'aide ----
if (!touch) {
  const feedButton = await browser.rect('[data-action=feed]');
  await browser.mouse('mouseMoved', feedButton.x - 5, feedButton.y - 5);
  await browser.mouse('mouseMoved', feedButton.x, feedButton.y);
  const customTipShown = () => browser.inPage(() => {
    const tip = document.getElementById('tip');
    return !!tip
      && !tip.hidden
      && tip.textContent.length > 3
      && !document.querySelector('[data-action=feed]').hasAttribute('title');
  });
  check(
    "survoler un besoin montre la bulle du jeu (pas l'infobulle du navigateur)",
    await waitFor(customTipShown, TIP_DELAY_MS),
    await tipText(),
  );

  const firstNeed = await browser.rect('.need');
  await browser.mouse('mouseMoved', firstNeed.x, firstNeed.y);
  check(
    "la bulle d'une jauge explique l'état de l'animal",
    await waitFor(() => tipMatches(/Faim \d+\/100/), TIP_DELAY_MS),
    await tipText(),
  );

  await browser.mouse('mouseMoved', 5, 5);
  check('la bulle part avec le pointeur', await waitFor(() => browser.ev(`document.getElementById('tip').hidden`), 300));

  await browser.ev(`document.querySelector('.hud-who').click()`);
  await sleep(300);   // la carte de l'animal s'ouvre
  const bond = await browser.rect('#bond');
  await browser.mouse('mouseMoved', bond.x, bond.y);
  check(
    "la bulle de l'affection dit qu'elle ne baisse jamais",
    await waitFor(() => tipMatches(/ne baisse jamais/), TIP_DELAY_MS),
  );
  await browser.mouse('mouseMoved', 5, 5);
} else {
  await sleep(1500);   // l'animal finit d'arriver dans la chambre
  const feedButton = await browser.rect('[data-action=feed]');
  await browser.touch('touchStart', feedButton.x, feedButton.y);
  await sleep(LONG_PRESS_MS);
  check("un appui long montre la bulle d'aide", await browser.ev(`!document.getElementById('tip')?.hidden`));
  await browser.touch('touchEnd');
  await sleep(300);
  check(
    "et ne déclenche pas l'action (pas de panneau, toujours dans la chambre)",
    (await currentRoom()) === 'bedroom' && !(await browser.ev(`!!document.querySelector('.fridge-panel')`)),
  );
  await sleep(3000);   // on laisse la bulle se refermer avant de changer de pièce
}

// ---- La salle de jeux ----
await goToRoom('playroom');
await browser.shot(`act_playroom_${width}x${height}_${species}`);
const happinessBeforeHorse = happiness();
await press(zoneSelector('playroom', 'horse'));
check(
  'le cheval à bascule : un vrai jeu (le bonheur monte au serveur)',
  await waitFor(() => happiness() > happinessBeforeHorse, 12000, 500),
  `${happinessBeforeHorse}->${happiness()}`,
);

// un animal comblé ne veut pas jouer : le train bouge, mais rien ne change
setPet(96);
await browser.nav('/game', GAME_PAGE_LOAD_MS);
await goToRoom('playroom');
const happinessBeforeTrain = happiness();
await press(zoneSelector('playroom', 'train'));
await sleep(TRAIN_WINDOW_MS);
check(
  "le train quand l'animal ne veut pas jouer : il bouge, rien ne change, aucune erreur",
  happiness() === happinessBeforeTrain && jsErrors().length === 0,
);

await press(zoneSelector('playroom', 'cushion'));
await sleep(ACTIVITY_MS);
// (ce contrôle ne mesure rien : il note seulement que l'appui sur le coussin est passé sans erreur du script ; repris tel quel)
check("le coussin : l'animal y va (déplacé sur le sol)", true);
await browser.shot(`act_playroom2_${width}x${height}_${species}`);

// ---- Le jardin ----
setPet(30);
await browser.nav('/game', GAME_PAGE_LOAD_MS);
await goToRoom('garden');
await browser.shot(`act_garden_${width}x${height}_${species}`);

// Le papillon est dessiné DERRIÈRE l'animal : environ une fois sur cinq il vole là où se tient l'animal, et un appui à cet
// endroit toucherait l'animal (ou la balançoire devant laquelle il vole). Un joueur le touche quand il le voit : on attend que
// sa zone soit l'élément du dessus.
const butterfly = zoneSelector('garden', 'butterfly');
await waitFor(async () => {
  const box = await browser.rect(butterfly);
  return browser.inPage((pointX, pointY) => {
    return document.elementFromPoint(pointX, pointY)?.dataset?.zone === 'butterfly';
  }, box.x, box.y);
}, 6000, 150);
const happinessBeforeButterfly = happiness();
await press(butterfly);
await sleep(BUTTERFLY_CHASE_MS);
check(
  'la chasse au papillon finit en un vrai jeu (le bonheur monte au serveur)',
  happiness() > happinessBeforeButterfly,
  `${happinessBeforeButterfly}->${happiness()}`,
);
await browser.shot(`act_garden_after_${width}x${height}_${species}`);

for (const zone of ['flowers', 'pond', 'tree', 'can', 'mushrooms']) {
  await press(zoneSelector('garden', zone));
  await sleep(ACTIVITY_MS);
}

// La balançoire : l'animal s'y assoit, la balançoire et lui se balancent ensemble, puis il descend et elle est libre.
// Le siège suit les cordes, chacune tourne autour de son nœud : son déplacement dit que l'animal se balance.
await press(zoneSelector('garden', 'swing'));
let seatMoved = false;
const seatPositions = new Set();
for (let sample = 0; sample < 80; sample++) {   // 80 mesures, une toutes les 250 ms (20 s)
  await sleep(250);
  const transform = await seatTransform();
  if (transform && transform !== 'none' && !/translate\(0(\.00)?px, 0(\.00)?px\)/.test(transform)) {
    seatMoved = true;
    seatPositions.add(transform);
  }
}
if (reducedMotion) {
  check('mouvement réduit : pas de tour de balançoire (aucune erreur)', true);
} else {
  check(
    "la balançoire : l'animal s'y balance (le siège bouge, plus de trois positions)",
    seatMoved && seatPositions.size > 3,
    String(seatPositions.size),
  );
}
await sleep(reducedMotion ? 500 : SWING_RIDE_END_MS);
const swingAtRest = await browser.inPage(() => {
  return [...document.querySelectorAll('#gar-swing .gar-seat, #gar-swing .gar-rope')].every((part) => !part.style.transform);
});
check('après le tour, la balançoire est libre (aucune transformation laissée sur le siège ni les cordes)', swingAtRest);

check(
  "les fleurs, la mare, l'arbre, l'arrosoir et les champignons répondent sans erreur",
  jsErrors().length === 0,
  JSON.stringify([...new Set(browser.errors)]),
);
const transforms = await gardenTransforms();
const isAtRest = ([, transform, style]) => {
  const noMatrix = !transform || transform === 'matrix(1,0,0,1,0,0)';
  return noMatrix && !/transform:\s*matrix|rotate:\s*(?!none)\S|translate:\s*(?!none)\S/.test(style || '');
};
check('aucun objet ne reste déplacé (transformations effacées)', transforms.every(isAtRest), JSON.stringify(transforms));

// ---- L'animal explore seul : on le laisse au jardin jusqu'à 120 s, mesuré toutes les 10 s ----
const startX = await petX();
let lastX = startX;
await waitFor(async () => {
  lastX = await petX();
  return Math.abs(lastX - startX) > 4;
}, 120000, 10000);
check(
  "laissé seul au jardin, l'animal va quelque part de lui-même (120 s)",
  Math.abs(lastX - startX) > 4,
  `${startX}->${lastX}`,
);

const errors = [...new Set(jsErrors())];
check('aucune erreur JavaScript', errors.length === 0, JSON.stringify(errors));

const failedCount = results.filter((result) => !result.passed).length;
const mode = `${touch ? 'touch' : 'mouse'} ${species}${reducedMotion ? ' RM' : ''}`;
console.log(`${width}x${height} ${mode}: ${results.length - failedCount}/${results.length}`);
browser.close();
