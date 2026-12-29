// La salle de bain jouée comme un joueur :
// - Nettoyer ouvre l'étagère (jamais l'ancienne liste), les outils proposés selon l'espèce (la flamme n'a pas d'éponge) ;
// - le brossage : un savon choisi, l'outil glissé sur l'animal, chaque tache frottée ; la propreté monte, le savon part
//   une fois ;
// - le bain en six gestes (bonde, eau à bonne température, l'animal porté dans la baignoire, savonner, rincer, sécher), la
//   baignoire en deux calques (son bord passe devant l'animal, jamais de découpe), la mousse qui reste dans la baignoire ;
// - un bain interrompu par Échap ne consomme rien ; trois clics rapides n'ouvrent qu'un bain ;
// - la pharmacie : rien à donner à un animal en bonne santé ; malade, le bon soin glissé sur lui rapproche nettement la fin
//   de la maladie, un second soin aussitôt est refusé par le serveur.
// Un compte de test neuf est créé pour ce scénario (aucun autre compte n'est touché).
// Usage : node tests/browser/rooms/bathroom.mjs [largeur hauteur espèce tactile(0|1) [rm]]
import { open, sleep, sql } from '../lib/browser.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const touch = process.argv[5] === '1';
const reducedMotion = process.argv[6] === 'rm';

const GAME_PAGE_LOAD_MS = 2800;
const ROOM_SETTLE_MS = 2600;        // le fondu, l'animal qui entre par la porte, la vue qui le suit sur téléphone
const CLEAN_ROUTE_MS = 3800;        // l'animal va à la salle de bain et l'étagère s'ouvre
const WALK_BESIDE_PANEL_MS = 3800;  // après le choix d'un savon, l'animal vient se placer à côté du panneau
const BATH_START_MS = 3500;         // l'animal va à la baignoire, le bain s'installe
const CABINET_OPEN_MS = 1200;       // la porte de la pharmacie s'ouvre, puis son panneau

// la maladie posée pour chaque espèce, et le soin qui lui convient
const ILLNESS_AND_RIGHT_CARE = {
  kitty: ['cold', 'tisane'],
  rabbit: ['chill', 'compress'],
  sprout: ['weary', 'syrup'],
  flame: ['cold', 'tisane'],
  blob: ['chill', 'compress'],
};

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
const username = 'b_' + Date.now().toString().slice(-6);
const userId = `(select id from users where username='${username}')`;
const petValue = (column) => +sql(`select ${column} from pets where user_id=${userId};`);

function stock(item) {
  const quantity = sql(`select coalesce(sum(quantity),0) from inventory where item_key='${item}' and user_id=${userId};`);
  return +(quantity || 0);
}

/** Un animal sale (et pour le reste en forme, sans maladie). */
function makeDirty(cleanliness = 30) {
  const values = `cleanliness=${cleanliness}, hunger=70, health=100, energy=80, illness_kind=null, illness_ends_at=null`;
  sql(`update pets set ${values} where user_id=${userId};`);
}

function caresLogged() {
  return +sql(`select count(*) from action_logs where action='care' and pet_id=(select id from pets where user_id=${userId})`);
}

const currentRoom = () => browser.ev(`document.querySelector('.room-frame').dataset.room`);
/** L'étape du bain en cours ('0' : la bonde … '5' : le séchage), lue dans la liste des étapes. */
const bathStep = () => browser.inPage(() => document.querySelector('.bath-steps li.is-now')?.dataset.step);
const foamCount = () => browser.ev(`document.querySelectorAll('.bath-foam').length`);
const isBathing = () => browser.inPage(() => document.querySelector('.room-frame').classList.contains('is-bathing'));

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

function clickBathroomZone(zone) {
  return browser.inPage((zoneName) => {
    document.querySelector(`.room-zones[data-room-layer=bathroom] .room-zone[data-zone=${zoneName}]`).click();
  }, zone);
}

async function centerOf(selector) {
  const box = await browser.rect(selector);
  return { x: box.x, y: box.y };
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

/** Appuyer en `from`, glisser en ligne droite jusqu'à `to` en `steps` pas, lâcher. */
async function drag(from, to, steps = 12) {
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

async function dragElement(selector, to) {
  await drag(await centerOf(selector), to);
}

/** Tient l'objet du bain (`tokenSelector`) et le promène sur l'animal : `rounds` allers-retours à plusieurs hauteurs du corps. */
async function rubOverPet(tokenSelector, rounds = 14) {
  const pet = await browser.rect('#pet');
  if (!(await browser.rect(tokenSelector))) {
    return;
  }
  const token = await centerOf(tokenSelector);
  const points = [];
  for (let round = 0; round < rounds; round++) {
    points.push({ x: pet.x + (round % 2 ? 34 : -34), y: pet.y + pet.h * (0.1 + 0.12 * (round % 4)) });
  }
  const last = points[points.length - 1];
  if (touch) {
    await browser.touch('touchStart', token.x, token.y);
    for (const point of points) {
      await browser.touch('touchMove', point.x, point.y);
      await sleep(40);
    }
    await browser.touch('touchEnd');
  } else {
    await browser.mouse('mouseMoved', token.x, token.y);
    await browser.mouse('mousePressed', token.x, token.y);
    for (const point of points) {
      await browser.mouse('mouseMoved', point.x, point.y, { down: 1 });
      await sleep(40);
    }
    await browser.mouse('mouseReleased', last.x, last.y);
  }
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
 * Frotte une tache de saleté avec l'outil tenu : 26 petits allers-retours.
 * Au doigt, l'outil est dessiné 52 px au-dessus du doigt (resources/js/pet/care/groom.js) : on touche plus bas pour qu'il passe
 * sur la tache.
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

/** Recharge le jeu et va à la salle de bain par le plan. */
async function reloadInBathroom() {
  await browser.nav('/game', GAME_PAGE_LOAD_MS);
  await press('[data-room-go=bathroom]');
  await sleep(ROOM_SETTLE_MS);
}

/**
 * La baignoire en deux calques : son bord, dessiné au-dessus, passe devant l'animal dans la baignoire ; jamais de découpe
 * de l'animal (docs/conception/refonte-experience.md, le bain). Rend aussi le nombre de bulles de mousse, et celles qui
 * sortent de la baignoire.
 */
function tubState() {
  return browser.inPage(() => {
    const tub = document.querySelector('svg.room-back[data-room-layer=bathroom] #bath-tub').getBoundingClientRect();
    const rig = document.querySelector('#pet .pet-rig').getBoundingClientRect();
    const water = document.querySelector('#bath-water').getBoundingClientRect();
    const foam = [...document.querySelectorAll('.bath-foam')].map((bubble) => {
      const box = bubble.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    });
    const outside = foam.filter((point) => {
      return point.x < tub.left || point.x > tub.right || point.y < rig.top - 30 || point.y > water.bottom + 6;
    });
    return {
      inTub: document.querySelector('.room-frame').classList.contains('is-in-tub'),
      front: getComputedStyle(document.querySelector('.room-tub-front')).visibility,
      clip: getComputedStyle(document.querySelector('.room-pet')).clipPath,
      foam: foam.length,
      out: outside.length,
    };
  });
}

/** On note chaque action envoyée au serveur pendant le bain (affichée plus bas, pour comprendre un échec). */
function recordServerActions() {
  return browser.inPage(() => {
    window.__actions = [];
    const realFetch = window.fetch;
    window.fetch = async (url, options) => {
      const response = await realFetch(url, options);
      if (String(url).includes('/game/action')) {
        window.__actions.push((options && options.body) + ' -> ' + response.status);
      }
      return response;
    };
  });
}

// ---- Préparation : un animal sale, deux bains moussants et deux savons ----
await browser.size(width, height, touch);
await browser.register(username);
await browser.createPet('Gigi', species);
makeDirty();
const products = `(${userId},'bubble_bath',2),(${userId},'soap',2)`;
sql(`insert into inventory (user_id,item_key,quantity) values ${products} on duplicate key update quantity=2;`);
await browser.nav('/game', GAME_PAGE_LOAD_MS);

// ---- L'étagère : Nettoyer mène à la salle de bain et l'ouvre ----
await press('[data-action=clean]');
await sleep(CLEAN_ROUTE_MS);
check(
  "Nettoyer : la salle de bain et l'étagère ouverte, pas de liste",
  (await currentRoom()) === 'bathroom' && (await isVisible('.shelf-panel')) && !(await isVisible('#picker')),
);
await browser.shot(`bath_shelf_${width}x${height}_${species}`);
const toolStates = JSON.stringify(await browser.inPage(() => {
  return [...document.querySelectorAll('.tool-chip')].map((chip) => {
    return chip.dataset.tool + ':' + (chip.classList.contains('is-out') ? 'out' : 'ok');
  });
}));
check(
  "les outils proposés (la flamme n'a pas d'éponge)",
  species === 'flame' ? toolStates.includes('sponge:out') : !toolStates.includes(':out'),
  toolStates,
);

// ---- Le brossage : un savon, puis l'outil glissé sur l'animal ----
// (la brosse pour la flamme, l'éponge pour le blob, sinon le peigne)
const tool = species === 'flame' ? 'brush' : species === 'blob' ? 'sponge' : 'comb';
const cleanlinessBeforeBrushing = petValue('cleanliness');
const soapsBefore = stock('soap');
await press('.product-chip[data-product=soap]');
await sleep(WALK_BESIDE_PANEL_MS);
const petBox = await browser.rect('#pet');
await dragElement(`.tool-chip[data-tool=${tool}]`, { x: petBox.x, y: petBox.y });
check("l'outil posé sur l'animal lance le brossage", await waitFor(() => isVisible('.groom-layer'), 10000, 250));
await sleep(500);   // les taches de saleté apparaissent sur l'animal
await browser.shot(`bath_brushing_${width}x${height}_${species}`);
for (const [spotX, spotY] of await dirtSpots()) {
  await scrubSpot(spotX, spotY);
}
await sleep(4500);   // la fin du brossage et la réponse du serveur
check(
  'le brossage rend nettement la propreté (serveur, plus de 20 points)',
  petValue('cleanliness') > cleanlinessBeforeBrushing + 20,
  `${cleanlinessBeforeBrushing}->${petValue('cleanliness')}`,
);
check('le savon choisi est consommé une fois', stock('soap') === soapsBefore - 1, `${soapsBefore}->${stock('soap')}`);

// ---- Le bain en six gestes ----
makeDirty();
await reloadInBathroom();
const cleanlinessBeforeBath = petValue('cleanliness');
const bubbleBathsBefore = stock('bubble_bath');
await recordServerActions();
await clickBathroomZone('tub');
await sleep(BATH_START_MS);
check('la baignoire lance le bain (étape 1 : la bonde)', (await isVisible('.bath-ui')) && (await bathStep()) === '0');
await browser.shot(`bath_step1_${width}x${height}_${species}`);

// 1. (le bain moussant, sauf pour la flamme), puis la bonde dans l'évacuation
if (species !== 'flame') {
  await dragElement('.bath-token[aria-label^="Bain moussant"]', await centerOf('.bath-drop[data-drop=tub]'));
  await sleep(300);
}
await dragElement('.bath-token[aria-label=Bouchon]', await centerOf('.bath-drop[data-drop=drain]'));
await sleep(900);
check('la bonde est mise : étape 2', (await bathStep()) === '1');

// 2. l'eau : le bouton glissé au milieu de l'échelle (température agréable), puis la baignoire se remplit
const temperatureTrack = await browser.rect('.bath-temp-track');
await drag(await centerOf('.bath-knob'), { x: temperatureTrack.x, y: temperatureTrack.y }, 6);
await browser.shot(`bath_step2_${width}x${height}_${species}`);
await waitFor(async () => (await bathStep()) !== '1', 8000, 400);
check("l'eau agréable remplit la baignoire : étape 3", (await bathStep()) === '2');

// 3. l'animal porté dans la baignoire
const petBeforeBath = await browser.rect('#pet');
await drag({ x: petBeforeBath.x, y: petBeforeBath.y }, await centerOf('.bath-drop[data-drop=tub]'));
await sleep(1800);   // l'animal se pose dans l'eau
check("l'animal est porté dans la baignoire : étape 4", (await bathStep()) === '3' && (await isBathing()));
await browser.shot(`bath_step3_${width}x${height}_${species}`);
const tubWithPet = await tubState();
check(
  "dans la baignoire : son bord passe devant l'animal, pas de découpe",
  tubWithPet.inTub && tubWithPet.front === 'visible' && (!tubWithPet.clip || tubWithPet.clip === 'none'),
  JSON.stringify(tubWithPet),
);

// 4. savonner
await rubOverPet('.bath-token');
await sleep(700);
check(
  "savonner : la mousse apparaît, puis l'étape 5 (rincer)",
  (await bathStep()) === '4' && (await foamCount()) > 3,
  String(await foamCount()),
);
const tubWithFoam = await tubState();
check(
  "la mousse reste sur l'animal et l'eau, jamais hors de la baignoire",
  tubWithFoam.foam > 3 && tubWithFoam.out === 0,
  JSON.stringify(tubWithFoam),
);
await browser.shot(`bath_step4_${width}x${height}_${species}`);

// 5. rincer
await rubOverPet('.bath-token');
await sleep(1500);
check("rincer : la mousse est partie, l'étape 6 (sécher)", (await bathStep()) === '5' && (await foamCount()) === 0);
await sleep(800);
await browser.shot(`bath_step5_${width}x${height}_${species}`);

// 6. sécher
await rubOverPet('.bath-token');
await sleep(6000);   // la sortie du bain et la réponse du serveur
console.log('ACTS', JSON.stringify(await browser.ev('window.__actions')));
check(
  "bain fini : le serveur a lavé l'animal (plus de 20 points)",
  petValue('cleanliness') > cleanlinessBeforeBath + 20,
  `${cleanlinessBeforeBath}->${petValue('cleanliness')}`,
);
if (species !== 'flame') {
  check(
    'le bain moussant versé est consommé une fois',
    stock('bubble_bath') === bubbleBathsBefore - 1,
    `${bubbleBathsBefore}->${stock('bubble_bath')}`,
  );
}
check('le bain est rangé, la baignoire vide', !(await isVisible('.bath-ui')) && !(await isBathing()));

// ---- Un bain interrompu : rien n'est consommé ----
makeDirty();
await reloadInBathroom();
const cleanlinessBeforeCancel = petValue('cleanliness');
const soapsBeforeCancel = stock('soap');
const bubbleBathsBeforeCancel = stock('bubble_bath');
await browser.inPage(() => {
  const tub = document.querySelector('.room-zones[data-room-layer=bathroom] .room-zone[data-zone=tub]');
  tub.click();
  tub.click();
  tub.click();
});
await sleep(BATH_START_MS);
const bathCount = await browser.ev(`document.querySelectorAll('.bath-ui').length`);
const tokenCount = await browser.ev(`document.querySelectorAll('.bath-token').length`);
check('trois clics rapides sur la baignoire : un seul bain', bathCount === 1 && tokenCount <= 2);
await dragElement('.bath-token[aria-label=Bouchon]', await centerOf('.bath-drop[data-drop=drain]'));
await sleep(900);
await browser.key('Escape');
await sleep(1500);   // la fin du bain et un éventuel envoi au serveur, qui ne doit pas avoir lieu
check(
  "Échap arrête le bain : rien n'est consommé, rien n'est lavé",
  !(await isVisible('.bath-ui'))
    && petValue('cleanliness') === cleanlinessBeforeCancel
    && stock('soap') === soapsBeforeCancel
    && stock('bubble_bath') === bubbleBathsBeforeCancel,
);

// ---- La pharmacie ----
await clickBathroomZone('cabinet');
await sleep(CABINET_OPEN_MS);
const allCuresOut = await browser.inPage(() => {
  return [...document.querySelectorAll('.cure-chip')].every((chip) => chip.classList.contains('is-out'));
});
check(
  "la pharmacie s'ouvre ; un animal en bonne santé : rien à donner",
  (await isVisible('.cabinet-panel')) && allCuresOut,
);
await browser.shot(`bath_cabinet_well_${width}x${height}_${species}`);
await browser.key('Escape');
await sleep(400);

// une maladie de l'espèce (3 h), et le soin qui lui convient
const now = Math.floor(Date.now() / 1000);
const [illness, rightCare] = ILLNESS_AND_RIGHT_CARE[species];
const illnessValues = `illness_kind='${illness}', illness_started_at=${now}, illness_ends_at=${now + 10800}`;
sql(`update pets set ${illnessValues}, illness_cared_at=0, health=60 where user_id=${userId};`);
await reloadInBathroom();
const bathroomDoorCalls = await browser.inPage(() => {
  return document.querySelector('[data-room-go=bathroom]').hasAttribute('data-need');
});
check("un animal malade : la porte de la salle de bain montre un point, la pharmacie l'appelle", bathroomDoorCalls);
await clickBathroomZone('cabinet');
await sleep(CABINET_OPEN_MS);
await browser.shot(`bath_cabinet_ill_${width}x${height}_${species}`);
const secondsLeftBefore = petValue('illness_ends_at') - now;
await sleep(3500);   // l'animal vient près de la pharmacie
const petNearCabinet = await browser.rect('#pet');
await dragElement(`.cure-chip[data-care=${rightCare}]`, { x: petNearCabinet.x, y: petNearCabinet.y });
await sleep(2500);   // le soin donné, puis la réponse du serveur
const secondsLeftAfter = petValue('illness_ends_at') - Math.floor(Date.now() / 1000);
check(
  "le bon soin glissé sur l'animal : la fin de la maladie se rapproche nettement",
  secondsLeftAfter < secondsLeftBefore * 0.4 && secondsLeftAfter > 3000,
  String(secondsLeftAfter),
);
check('la pharmacie est refermée après le soin', !(await isVisible('.cabinet-panel')));
await clickBathroomZone('cabinet');
await sleep(1000);
await dragElement(`.cure-chip[data-care=${rightCare}]`, { x: petNearCabinet.x, y: petNearCabinet.y });
await sleep(1500);
check('un second soin aussitôt est refusé par le serveur (toujours un seul soin noté)', caresLogged() === 1);

// les refus 422 du serveur (le second soin) sont attendus
const errors = [...new Set(browser.errors)].filter((error) => !error.startsWith('HTTP 422'));
check('aucune erreur JavaScript', errors.length === 0, JSON.stringify(errors));
console.log('ERR', JSON.stringify([...new Set(browser.errors)]));

const failedCount = results.filter((result) => !result.passed).length;
const mode = `${touch ? 'touch' : 'mouse'} ${species}${reducedMotion ? ' RM' : ''}`;
console.log(`${width}x${height} ${mode}: ${results.length - failedCount}/${results.length}`);
browser.close();
