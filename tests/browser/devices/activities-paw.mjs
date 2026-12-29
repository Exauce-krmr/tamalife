// Les activités VRAIMENT jouées avec la patte (docs/conception/historique-des-decisions.md §2.7), par la manette ou par les
// flèches du clavier, jusqu'au bout, avec la même réponse du serveur qu'à la souris :
//   le bain complet (six gestes), les croquettes jusqu'à la gamelle, la pharmacie pour un animal malade, le cheval à bascule,
//   la balançoire, le papillon.
// Chaque activité est chronométrée (le temps qu'il faut ici à un joueur qui déplace la patte comme une personne : un ordre de
// grandeur, pas une promesse).
// Comment : un compte de test « act_… », l'état de l'animal posé en base avant chaque activité.
// Usage : node tests/browser/devices/activities-paw.mjs [largeur] [hauteur] [espèce] [pad|keys]
import { open, sleep, sql } from '../lib/browser.mjs';
import { installPad, padOf, padState } from '../lib/fake-pad.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const mode = process.argv.includes('keys') ? 'keys' : 'pad';

const ROOM_CHANGE_MS = 2900;
const THREE_HOURS_S = 10800;

const results = [];
const durations = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();
await installPad(browser);
const pad = padOf(browser);

// ---- Préparation : un compte de test, du bain moussant et du savon dans le sac ----
const username = 'act_' + Date.now().toString().slice(-6);
await browser.size(width, height);
await browser.register(username);
await browser.createPet('Gigi', species);
const userId = sql(`select id from users where username='${username}';`);
sql(`insert into inventory (user_id,item_key,quantity) values (${userId},'bubble_bath',2),(${userId},'soap',2) `
  + 'on duplicate key update quantity=2;');

/** Une colonne de l'animal, lue en base. */
const petValue = (column) => +sql(`select ${column} from pets where user_id=${userId};`);
const bubbleBathCount = () => +sql(`select quantity from inventory where user_id=${userId} and item_key='bubble_bath'`);

/** Pose les besoins de l'animal (en bonne santé, pas malade). */
function setPetNeeds(values) {
  const assignments = Object.entries(values).map(([column, value]) => `${column}=${value}`).join(',');
  sql(`update pets set ${assignments}, health=100, illness_kind=null where user_id=${userId};`);
}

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

/** Attend qu'une condition lue en base devienne vraie (`attempts` lectures espacées de `intervalMs`). */
async function waitForServer(condition, attempts, intervalMs) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (condition()) {
      return true;
    }
    await sleep(intervalMs);
  }
  return false;
}

const shown = (selector) => !!document.querySelector(selector);
const stepIs = (step) => document.querySelector('.bath-steps li.is-now')?.dataset.step === step;
const isBathing = () => browser.inPage(() => document.querySelector('.room-frame').classList.contains('is-bathing'));
/** L'étape du bain en cours (0 à 5), lue sur la frise des étapes. */
const currentStep = () => browser.inPage(() => document.querySelector('.bath-steps li.is-now')?.dataset.step ?? null);

/** S'exécute dans la page : un point de l'élément vraiment sous le pointeur (le centre, ou un voisin s'il est couvert). */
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
  const fractions = [
    [0.5, 0.5], [0.5, 0.3], [0.3, 0.5], [0.7, 0.5], [0.5, 0.75],
    [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75],
  ];
  for (const [fractionX, fractionY] of fractions) {
    const pointX = box.left + box.width * fractionX;
    const pointY = box.top + box.height * fractionY;
    if (isOnElement(pointX, pointY)) {
      return { x: pointX, y: pointY };
    }
  }
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

// ---- La patte, conduite par la manette ou par les flèches du clavier ----
const padDriver = {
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
};

const keyboardDriver = {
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
};

const pawDriver = mode === 'pad' ? padDriver : keyboardDriver;

/** Amène la patte sur un sélecteur (suivi à chaque pas : la cible peut bouger) ou sur un point fixe. */
async function movePawTo(target, closeEnoughPx = 5) {
  for (let step = 0; step < 200; step++) {
    const point = typeof target === 'string' ? await browser.inPage(visiblePointInPage, target) : target;
    const paw = (await padState(browser)).pawAt;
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

/** Ce qui est sous la patte (pour comprendre un échec) : la zone, l'appareil, la patte visible ou non. */
function describeUnderPaw() {
  return browser.inPage(() => {
    const pad = window.__tamaPad;
    const position = pad.paw.position;
    const element = document.elementFromPoint(position.x, position.y);
    const className = typeof element?.className === 'string' ? element.className : element?.className?.baseVal;
    const name = element?.closest('[data-zone]')?.dataset.zone || element?.id || className || element?.tagName || '?';
    const where = ' @' + Math.round(position.x) + ',' + Math.round(position.y);
    return name + where + ' ' + pad.device + (pad.paw.shown ? '' : ' (patte cachée)');
  });
}

let lastTouched = '';

/** Un appui bref de la patte sur un élément. */
async function pawTap(selector) {
  await movePawTo(selector, 3);
  lastTouched = await describeUnderPaw();
  await pawDriver.press();
  await sleep(90);
  await pawDriver.release();
  await sleep(250);
}

/** Prend un objet avec la patte (appui tenu), le porte jusqu'à `to`, le lâche. */
async function pawCarry(from, to) {
  await movePawTo(from, 3);
  await pawDriver.press();
  await sleep(120);
  await movePawTo(to);
  await pawDriver.release();
  await sleep(300);
}

let rubLog = '';

/** Tient un objet et le frotte sur l'animal (laver, rincer, sécher, brosser). */
async function rubPet(from, strokes = 10) {
  await movePawTo(from, 3);
  rubLog = await describeUnderPaw();
  await pawDriver.press();
  await sleep(120);
  const holding = await browser.inPage(() => {
    const held = document.querySelector('.bath-token.is-held, .bath-token[aria-pressed="true"]');
    return held ? 'oui' : document.querySelector('.room-frame').className;
  });
  rubLog += ' | tient: ' + holding;
  const pet = await browser.inPage(() => {
    const box = document.querySelector('#pet .pet-rig').getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2, w: box.width, h: box.height };
  });
  // le même balayage que le test à la souris : au moins 34 px de chaque côté (l'animal peut être petit, toute la pièce
  // affichée sur un téléphone)
  const sweep = Math.max(34, pet.w * 0.22);
  for (let stroke = 0; stroke < strokes; stroke++) {
    const strokeX = pet.x + (stroke % 2 ? -sweep : sweep);
    const strokeY = pet.y + (-0.2 + 0.13 * (stroke % 4)) * pet.h;
    await movePawTo({ x: strokeX, y: strokeY }, 6);
  }
  await pawDriver.release();
  await sleep(300);
}

/** Lance une activité en notant sa durée (affichée à la fin). */
async function timed(name, activity) {
  const startedAt = Date.now();
  const result = await activity();
  durations.push(`${name} ${Math.round((Date.now() - startedAt) / 1000)} s`);
  return result;
}

async function goToRoom(room) {
  const alreadyThere = await browser.inPage((roomName) => document.querySelector('.room-frame').dataset.room === roomName, room);
  if (alreadyThere) {
    return;
  }
  await browser.inPage((roomName) => {
    document.querySelector(`[data-room-go=${roomName}]`).click();
  }, room);
  await sleep(ROOM_CHANGE_MS);
}

const zoneSelector = (room, zone) => `.room-zones[data-room-layer=${room}] [data-zone=${zone}]`;

/** Recharge le jeu, va dans la pièce et fait apparaître la patte. */
async function enterRoomWithPaw(room) {
  await browser.nav('/game', 3000);
  await goToRoom(room);
  await pawDriver.wake();
}

// ---- Le bain complet ----
setPetNeeds({ hunger: 80, energy: 85, happiness: 70, cleanliness: 25 });
await enterRoomWithPaw('bathroom');
const cleanlinessBefore = petValue('cleanliness');
const bubbleBathBefore = bubbleBathCount();
await timed('bain complet', async () => {
  await pawTap(zoneSelector('bathroom', 'tub'));
  const bathStarted = await waitFor(shown, 8000, '.bath-ui:not([hidden]) .bath-token');
  check(
    'la patte sur la baignoire lance le bain (étape 1 : le bouchon)',
    bathStarted && (await currentStep()) === '0',
    lastTouched,
  );
  if (!bathStarted) {
    // sans bain, la suite n'a pas de sens : on s'arrête ici (code de sortie 1, comme la version précédente)
    console.log('arrêt : le bain n\'a pas démarré');
    browser.close();
    process.exit(1);
  }
  await sleep(800);
  const bubbleBathOnShelf = await browser.inPage(shown, '.bath-token[aria-label^="Bain moussant"]');
  if (species !== 'flame' && bubbleBathOnShelf) {
    await pawCarry('.bath-token[aria-label^="Bain moussant"]', '.bath-drop[data-drop=tub]');
  }
  await pawCarry('.bath-token[aria-label=Bouchon]', '.bath-drop[data-drop=drain]');
  check('étape 1 → 2 : le bouchon porté jusqu\'à la bonde', await waitFor(stepIs, 3000, '1'));
  await sleep(400);

  // le robinet : la poignée tenue et tirée jusqu'à la place agréable (le milieu de la glissière), puis l'eau coule
  const trackMiddle = await browser.inPage(() => {
    const box = document.querySelector('.bath-temp-track').getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
  await pawCarry('.bath-knob', trackMiddle);
  check(
    'étape 2 → 3 : la poignée tirée avec la patte, une eau agréable remplit la baignoire',
    await waitFor(stepIs, 9000, '2'),
    await currentStep(),
  );

  await pawCarry('#pet .pet-rig', '.bath-drop[data-drop=tub]');
  const petInTub = await waitFor(stepIs, 4000, '3');
  check('étape 3 → 4 : l\'animal porté dans la baignoire', petInTub && await isBathing());
  await sleep(1200);   // il s'installe dans l'eau

  await rubPet('.bath-token', 12);
  const washed = await waitFor(stepIs, 4000, '4');
  if (!washed) {
    await browser.shot(`act_${mode}_wash_fail_${width}x${height}_${species}`);
  }
  const foamCount = await browser.ev(`document.querySelectorAll('.bath-foam').length`);
  check(
    'étape 4 → 5 : le savon frotté avec la patte tenue, de la mousse',
    washed,
    `${await currentStep()} ; ${rubLog} ; mousse ${foamCount}`,
  );
  await sleep(900);
  await rubPet('.bath-token', 12);
  check('étape 5 → 6 : rincé, la mousse est partie', await waitFor(stepIs, 4000, '5'), await currentStep());
  await sleep(900);
  await rubPet('.bath-token', 12);
  // le serveur enregistre le bain après le séchage : jusqu'à 12 s
  const cleaned = await waitForServer(() => petValue('cleanliness') > cleanlinessBefore + 20, 40, 300);
  check(
    'étape 6 : séché, le bain se termine, le serveur a lavé l\'animal',
    cleaned,
    `${cleanlinessBefore} -> ${petValue('cleanliness')}`,
  );
});
if (species !== 'flame') {
  check('le bain moussant versé est utilisé une fois (comme à la souris)', bubbleBathCount() === bubbleBathBefore - 1);
}
await waitFor(() => !document.querySelector('.room-frame').classList.contains('is-bathing'), 8000);
await browser.shot(`act_${mode}_bath_${width}x${height}_${species}`);

// ---- Les croquettes : le sac du comptoir porté jusqu'à la gamelle ----
setPetNeeds({ hunger: 30, energy: 85, happiness: 70, cleanliness: 80 });
await enterRoomWithPaw('kitchen');
const hungerBefore = petValue('hunger');
await timed('croquettes', async () => {
  await pawCarry(zoneSelector('kitchen', 'kibble'), zoneSelector('kitchen', 'bowl'));
  const fed = await waitForServer(() => petValue('hunger') > hungerBefore, 40, 250);
  check(
    'le sac de croquettes porté jusqu\'à la gamelle avec la patte nourrit l\'animal (serveur)',
    fed,
    `${hungerBefore} -> ${petValue('hunger')}`,
  );
});
await sleep(2500);   // l'animal mange

// ---- La pharmacie : un animal malade, le bon soin porté jusqu'à lui ----
const now = Math.floor(Date.now() / 1000);
// la maladie de chaque espèce et le soin qui lui convient
const illnessBySpecies = {
  kitty: ['cold', 'tisane'],
  rabbit: ['chill', 'compress'],
  sprout: ['weary', 'syrup'],
  flame: ['cold', 'tisane'],
  blob: ['chill', 'compress'],
};
const [illness, rightCare] = illnessBySpecies[species];
sql(`update pets set illness_kind='${illness}', illness_started_at=${now}, illness_ends_at=${now + THREE_HOURS_S}, `
  + `illness_cared_at=0, health=60, hunger=80 where user_id=${userId};`);
await enterRoomWithPaw('bathroom');
const illnessLeftBefore = petValue('illness_ends_at') - now;
await timed('pharmacie', async () => {
  await pawTap(zoneSelector('bathroom', 'cabinet'));
  const cabinetOpen = await waitFor(shown, 4000, '.cabinet-panel:not([hidden])');
  check('la patte ouvre la pharmacie (dans la scène)', cabinetOpen && (await padState(browser)).ctx === 'scene');
  await sleep(3500);   // l'animal vient jusqu'à la pharmacie
  await pawCarry(`.cure-chip[data-care=${rightCare}]`, '#pet .pet-rig');
  await sleep(2500);   // le soin est donné, le serveur répond
  const illnessLeft = petValue('illness_ends_at') - Math.floor(Date.now() / 1000);
  // la fin de la maladie doit se rapprocher beaucoup (moins de 40 % du temps restant), sans guérir d'un coup (plus de 3000 s)
  check(
    'le bon soin porté à l\'animal avec la patte : la fin de la maladie se rapproche beaucoup (serveur)',
    illnessLeft < illnessLeftBefore * 0.4 && illnessLeft > 3000,
    String(illnessLeft),
  );
});

// ---- La salle de jeux : le cheval à bascule ----
setPetNeeds({ hunger: 80, energy: 85, happiness: 40, cleanliness: 80 });
await enterRoomWithPaw('playroom');
const happinessBeforeHorse = petValue('happiness');
await timed('cheval à bascule', async () => {
  await pawTap(zoneSelector('playroom', 'horse'));
  const happier = await waitForServer(() => petValue('happiness') > happinessBeforeHorse, 30, 500);
  check(
    'le cheval à bascule touché avec la patte : un vrai jeu (le bonheur monte sur le serveur)',
    happier,
    `${happinessBeforeHorse} -> ${petValue('happiness')}`,
  );
});
await sleep(3000);

// ---- Le jardin : la balançoire, le papillon ----
setPetNeeds({ hunger: 80, energy: 85, happiness: 40, cleanliness: 80 });
await enterRoomWithPaw('garden');
await timed('balançoire', async () => {
  await pawTap(zoneSelector('garden', 'swing'));
  // le siège suit les cordes : s'il quitte sa place, l'animal se balance. La scène (PixiJS) dessine le jardin et y déplace le
  // siège ; sans elle, c'est le style du siège SVG qui change.
  const seatPosition = () => browser.inPage(() => {
    const seat = document.querySelector('#gar-swing .gar-seat');
    const box = seat.getBBox();
    const inScene = window.__tamaScene?.roomPoint(seat, box.x, box.y);
    return inScene ? { x: Math.round(inScene.x), y: Math.round(inScene.y) } : seat.style.transform || 'au repos';
  });
  const seatAtRest = await seatPosition();
  // au repos le siège glisse un peu de côté (le décor) mais ne monte jamais ; quand l'animal se balance, il monte au bout des cordes
  const movedAway = (seat) => (typeof seat === 'string'
    ? seat !== seatAtRest && !/translate\(0(\.00)?px, 0(\.00)?px\)/.test(seat)
    : seatAtRest.y - seat.y >= 3);
  let rode = false;
  for (let sample = 0; sample < 60 && !rode; sample++) {
    await sleep(250);
    rode = movedAway(await seatPosition());
  }
  check('la balançoire touchée avec la patte : l\'animal se balance', rode);
});
await sleep(9000);   // la balançoire se termine
const happinessBeforeButterfly = petValue('happiness');
await timed('papillon', async () => {
  await pawTap(zoneSelector('garden', 'butterfly'));
  const happier = await waitForServer(() => petValue('happiness') > happinessBeforeButterfly, 40, 500);
  check(
    'le papillon touché avec la patte : la poursuite finit par un vrai jeu (serveur)',
    happier,
    `${happinessBeforeButterfly} -> ${petValue('happiness')}`,
  );
});

// ---- Bilan ----
const errors = [...new Set(browser.errors)].filter((error) => !error.startsWith('HTTP 422'));
check('aucune erreur JavaScript', errors.length === 0, JSON.stringify(errors));
console.log('durées :', durations.join(' · '));
const passedCount = results.filter(Boolean).length;
console.log(`activities-paw ${mode} ${width}x${height} ${species}: ${passedCount}/${results.length}`);
browser.close();
process.exit(0);
