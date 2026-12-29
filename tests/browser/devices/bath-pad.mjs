// TOUT le bain joué avec la patte, déplacée par une manette (simulée) ou par les flèches du clavier (la souris et le doigt :
// bathroom.mjs), et la mise en scène de la baignoire en deux couches vérifiée à chaque étape
// (docs/conception/refonte-experience.md, le bain) :
//   - le devant de la baignoire passe au-dessus de l'animal seulement quand il est assis dedans, jamais de découpe de l'animal ;
//   - l'eau arrive à sa poitrine ; la mousse est sur l'eau et sur l'animal (jamais sur le mur ni dans la pièce) ;
//   - pour la flamme, du sable doré qui scintille au lieu de l'eau.
// Puis un bain interrompu (retour pendant qu'il est dans l'eau) : il sort, rien n'est nettoyé. Film facultatif.
// Comment : un compte de test « bp_… » avec un compagnon sale et un bain moussant.
// Usage : node tests/browser/devices/bath-pad.mjs [largeur] [hauteur] [espèce] [pad|keys] [rm] [film]
import { open, sleep, sql } from '../lib/browser.mjs';
import { installPad, padOf, padState } from '../lib/fake-pad.mjs';
import { film } from '../lib/film.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const mode = process.argv.includes('keys') ? 'keys' : 'pad';
const reducedMotion = process.argv.includes('rm');
const filmed = process.argv.includes('film');

const ROOM_CHANGE_MS = 4200;   // la pièce change en glissant, puis l'animal entre
// la surface de l'eau doit couper l'animal entre 45 % et 92 % de sa hauteur (sous le visage, au-dessus des pattes)
const CHEST_MIN = 0.45;
const CHEST_MAX = 0.92;
const MAX_RUB_PASSES = 6;      // au plus 6 passes de frottement pour chaque étape (laver, rincer, sécher)

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open({ rm: reducedMotion });
await installPad(browser);
const pad = padOf(browser);

// ---- Préparation : un compagnon sale, un bain moussant dans le sac ----
const username = 'bp_' + Date.now().toString().slice(-6);
await browser.size(width, height);
await browser.register(username);
await browser.createPet('Gigi', species);
const userId = sql(`select id from users where username='${username}';`);
sql(`update pets set cleanliness=30, hunger=70, energy=80, health=100, illness_kind=null where user_id=${userId};`);
sql(`insert into inventory (user_id,item_key,quantity) values (${userId},'bubble_bath',1) on duplicate key update quantity=1;`);
const cleanliness = () => +sql(`select cleanliness from pets where user_id=${userId};`);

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

const shown = (selector) => !!document.querySelector(selector);
const stepIs = (step) => document.querySelector('.bath-steps li.is-now')?.dataset.step === step;
const rinsedInPage = () => {
  return document.querySelector('.bath-steps li.is-now')?.dataset.step === '5' && !document.querySelector('.bath-foam');
};
const bathOverInPage = () => !document.querySelector('.bath-ui:not([hidden])') || !document.querySelector('.bath-token');
const inTubInPage = () => document.querySelector('.room-frame').classList.contains('is-in-tub');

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

/** L'étape du bain en cours (0 à 5), lue sur la frise des étapes. */
const currentStep = () => browser.inPage(() => document.querySelector('.bath-steps li.is-now')?.dataset.step ?? 'none');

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
async function movePawTo(target, closeEnoughPx = 6) {
  for (let step = 0; step < 200; step++) {
    const point = typeof target === 'string' ? await centerOf(target) : target;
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

/** Un appui bref de la patte sur un élément. */
async function pawTap(selector) {
  await movePawTo(selector, 3);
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

/** Frotte l'animal avec l'objet tenu (savon, éponge, serviette) : la patte balaie son corps, au-dessus de l'eau. */
async function rubPet(strokes = 12) {
  await movePawTo('.bath-token');
  await pawDriver.press();
  await sleep(120);
  const body = await centerOf('#pet .pet-rig');
  for (let stroke = 0; stroke < strokes; stroke++) {
    const side = stroke % 2 ? -1 : 1;
    const heightFraction = 0.25 - 0.06 * (stroke % 3);
    await movePawTo({ x: body.x + side * body.w * 0.2, y: body.y - body.h * heightFraction }, 10);
  }
  await pawDriver.release();
  await sleep(400);
}

/**
 * Frotte jusqu'à ce que la condition soit vraie (au plus 6 passes). La longueur à frotter est comptée en pixels d'écran sur
 * l'animal (le frotteur de bath.js) : sur un téléphone l'animal fait environ 80 px de large, le même lavage y prend donc
 * environ 3 passes là où une suffit sur un ordinateur. Le nombre de passes est affiché : c'est le confort du geste, pas un
 * échec (docs/conception/historique-des-decisions.md, stabilisation).
 */
async function rubUntil(pageCondition, label, ...args) {
  const petWidth = await browser.inPage(() => Math.round(window.__tamaPetView?.petRect?.().width ?? 0));
  const body = await centerOf('#pet .pet-rig');
  let passes = 0;
  do {
    await rubPet(14);
    passes++;
  } while (passes < MAX_RUB_PASSES && !(await browser.inPage(pageCondition, ...args)));
  const bodySize = `${Math.round(body?.w ?? 0)} x ${Math.round(body?.h ?? 0)} px`;
  console.log(`  (${label}: ${passes} passe(s) ; animal ${petWidth} px de large, corps ${bodySize})`);
}

/** La patte prend la poignée du robinet et la laisse dans la bande « eau agréable ». */
async function setComfortableWater() {
  const comfortableBand = await centerOf('.bath-temp-ok');
  await pawCarry('.bath-knob', { x: comfortableBand.x, y: comfortableBand.y });
}

/** S'exécute dans la page : le devant de la baignoire, une découpe, la mousse, l'eau, les paillettes, les zones, la lueur. */
function readStagingInPage() {
  const frame = document.querySelector('.room-frame');
  const front = document.querySelector('.room-tub-front');
  const pet = document.querySelector('.room-pet');
  const rig = document.querySelector('#pet .pet-rig').getBoundingClientRect();
  const tubDrawing = document.querySelector('svg.room-back[data-room-layer=bathroom] #bath-tub');
  const tub = tubDrawing.getBoundingClientRect();
  const water = document.querySelector('#bath-water');
  const waterBox = water.getBoundingClientRect();
  const foam = [...document.querySelectorAll('.bath-foam')].map((bubble) => {
    const box = bubble.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
  // une bulle « dehors » : hors de la largeur de la baignoire, bien au-dessus de l'animal, ou sous l'eau
  const isOutside = (bubble) => bubble.x < tub.left || bubble.x > tub.right
    || bubble.y < rig.top - 30 || bubble.y > waterBox.bottom + 6;
  return {
    inTub: frame.classList.contains('is-in-tub'),
    frontShown: getComputedStyle(front).visibility === 'visible',
    clip: getComputedStyle(pet).clipPath,
    foam: foam.length,
    foamOut: foam.filter(isOutside).length,
    waterFill: getComputedStyle(water).fill,
    waterTop: Math.round(waterBox.top),
    rigTop: Math.round(rig.top),
    rigH: Math.round(rig.height),
    sparks: getComputedStyle(document.querySelector('.bath-sparks')).display,
    zones: getComputedStyle(document.querySelector('.room-zones[data-room-layer=bathroom]')).visibility,
    glow: getComputedStyle(tubDrawing).filter,
  };
}

const readStaging = () => browser.inPage(readStagingInPage);
const noClip = (staging) => staging.clip === 'none' || !staging.clip;

async function playWholeBath() {
  // ---- Action : la salle de bain, la patte sur la baignoire ----
  await browser.nav('/game', 3000);
  await browser.inPage(() => {
    document.querySelector('[data-room-go=bathroom]').click();
  });
  await sleep(ROOM_CHANGE_MS);
  await pawDriver.wake();
  await pawTap('.room-zones[data-room-layer=bathroom] [data-zone=tub]');
  check('la patte sur la baignoire lance le bain', await waitFor(shown, 8000, '.bath-ui:not([hidden]) .bath-token'));
  let staging = await readStaging();
  check(
    'au repos : pas de devant de baignoire sur l\'animal, pas de découpe, les zones de la pièce cachées pendant le bain',
    !staging.inTub && !staging.frontShown && noClip(staging) && staging.zones === 'hidden',
    JSON.stringify(staging),
  );

  // ---- Le bain moussant (pas pour la flamme : elle prend un bain de sable), le bouchon, l'eau ----
  if (species !== 'flame') {
    await pawCarry('.bath-token[aria-label^="Bain moussant"]', '[data-drop=tub]');
  }
  await pawCarry('.bath-token[aria-label=Bouchon]', '[data-drop=drain]');
  check('le bouchon est porté jusqu\'à la bonde (étape 2)', await waitFor(stepIs, 4000, '1'), await currentStep());
  await setComfortableWater();
  check('une eau agréable remplit la baignoire (étape 3)', await waitFor(stepIs, 9000, '2'), await currentStep());
  staging = await readStaging();
  const sandForFlame = /bath-sand-grad/.test(staging.waterFill) && staging.sparks !== 'none';
  const waterForOthers = /bath-water-grad/.test(staging.waterFill) && staging.sparks === 'none';
  check(
    species === 'flame' ? 'la flamme : du sable doré qui scintille, pas d\'eau' : 'l\'eau : turquoise',
    species === 'flame' ? sandForFlame : waterForOthers,
    JSON.stringify(staging),
  );

  // ---- Installer l'animal : la patte le prend et le pose dans la baignoire ----
  await pawCarry('#pet .pet-rig', '[data-drop=tub]');
  check('l\'animal porté dans la baignoire (étape 4)', await waitFor(stepIs, 5000, '3'), await currentStep());
  await sleep(500);   // il s'assoit
  staging = await readStaging();
  const waterLevelOnPet = (staging.waterTop - staging.rigTop) / staging.rigH;
  check(
    'dans la baignoire : le devant de la baignoire au-dessus de lui, jamais de découpe',
    staging.inTub && staging.frontShown && noClip(staging),
    JSON.stringify(staging),
  );
  check(
    'la surface de l\'eau à sa poitrine (son visage au-dessus)',
    waterLevelOnPet > CHEST_MIN && waterLevelOnPet < CHEST_MAX,
    waterLevelOnPet.toFixed(2),
  );
  await browser.shot(`bathpad_${mode}_in_${width}x${height}_${species}`);

  // ---- Laver, rincer ----
  await rubUntil(stepIs, 'laver', '4');
  check('laver à la patte : de la mousse, puis l\'étape 5', await waitFor(stepIs, 5000, '4'), await currentStep());
  staging = await readStaging();
  check(
    'la mousse est sur l\'animal et sur l\'eau, jamais hors de la baignoire',
    staging.foam >= 4 && staging.foamOut === 0,
    JSON.stringify(staging),
  );
  await browser.shot(`bathpad_${mode}_foam_${width}x${height}_${species}`);
  await rubUntil(rinsedInPage, 'rincer');
  check('rincer : la mousse est partie, étape 6', await waitFor(rinsedInPage, 6000), await currentStep());
  await sleep(1200);   // il sort de la baignoire et va sur le tapis
  staging = await readStaging();
  check(
    'sorti de la baignoire (sur le tapis) : le devant de la baignoire est parti ; aucune lueur sur la baignoire pendant '
      + 'qu\'on le sèche',
    !staging.inTub && !staging.frontShown && staging.glow === 'none' && staging.zones === 'hidden',
    JSON.stringify(staging),
  );

  // ---- Sécher : le bain se termine, le serveur enregistre la propreté ----
  const cleanlinessBefore = cleanliness();
  await rubUntil(bathOverInPage, 'sécher');
  // le serveur répond après la fin du geste : on lit la propreté en base jusqu'à 10 s
  let cleaned = false;
  for (let attempt = 0; attempt < 40 && !cleaned; attempt++) {
    cleaned = cleanliness() > cleanlinessBefore + 20;
    await sleep(250);
  }
  check('sécher à la patte termine le bain : le serveur a lavé l\'animal', cleaned, `${cleanlinessBefore} -> ${cleanliness()}`);
  await sleep(1500);
  staging = await readStaging();
  const ashLeft = await browser.inPage(() => document.querySelector('.room-frame').classList.contains('is-ash'));
  check(
    'après le bain : la baignoire vide, son devant parti',
    !staging.inTub && !staging.frontShown && !ashLeft,
    JSON.stringify(staging),
  );

  // ---- Arrêter pendant qu'il est assis dans la baignoire : il en sort, le devant s'en va, rien n'est nettoyé ----
  sql(`update pets set cleanliness=30 where user_id=${userId};`);
  await browser.nav('/game', 3000);
  await pawDriver.wake();
  await pawTap('.room-zones[data-room-layer=bathroom] [data-zone=tub]');
  await waitFor(shown, 8000, '.bath-ui:not([hidden]) .bath-token');
  await pawCarry('.bath-token[aria-label=Bouchon]', '[data-drop=drain]');
  await sleep(500);
  await setComfortableWater();
  await waitFor(stepIs, 9000, '2');
  await pawCarry('#pet .pet-rig', '[data-drop=tub]');
  await waitFor(inTubInPage, 4000);
  const beforeBack = JSON.stringify(await browser.inPage(() => ({
    step: document.querySelector('.bath-steps li.is-now')?.dataset.step,
    inTub: document.querySelector('.room-frame').classList.contains('is-in-tub'),
  })));
  await pawDriver.back();
  const leftTheTub = await waitFor(() => {
    return !document.querySelector('.room-frame').classList.contains('is-in-tub') && !!document.querySelector('.bath-ui[hidden]');
  }, 4000);
  const cleanlinessAfterBack = cleanliness();
  const interfaceHidden = await browser.inPage(shown, '.bath-ui[hidden]');
  const stillInTub = await browser.inPage(inTubInPage);
  // aucun lavage demandé : la propreté ne peut que baisser lentement, jamais dépasser 30
  check(
    'retour pendant qu\'il est dans la baignoire : il en sort, le devant s\'en va, rien n\'est nettoyé (seule la lente baisse)',
    leftTheTub && cleanlinessAfterBack <= 30,
    `${beforeBack} -> sorti ${leftTheTub}, interface cachée ${interfaceHidden}, dans la baignoire ${stillInTub}, `
      + `propreté ${cleanlinessAfterBack}`,
  );
  await sleep(1800);
  staging = await readStaging();
  check('ensuite : pas de découpe, la baignoire vide', noClip(staging) && !staging.inTub, JSON.stringify(staging));
}

if (filmed) {
  const filmName = `bain-${mode}-${species}-${width}${reducedMotion ? '-rm' : ''}`;
  console.log(await film(browser, filmName, playWholeBath, { out: 'docs/conception/captures/refonte-experience/bain' }));
} else {
  await playWholeBath();
}

// ---- Bilan ----
const errors = [...new Set(browser.errors)].filter((error) => !error.startsWith('HTTP 422'));
check('aucune erreur JavaScript', errors.length === 0, JSON.stringify(errors));

const passedCount = results.filter(Boolean).length;
console.log(`bath ${mode} ${width}x${height} ${species}${reducedMotion ? ' RM' : ''}: ${passedCount}/${results.length}`);
browser.close();
process.exit(0);
