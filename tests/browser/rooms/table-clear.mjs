// La table du jeu de mémoire (salle de jeux) reste utilisable quoi qu'ait fait l'animal (stabilisation du 21 décembre).
// Chaque comportement qui pourrait le laisser devant la table est joué dans la salle de jeux : venir devant pour demander de
// l'attention, un salut, un pas de côté quand il refuse une caresse, une marche vers « devant » ou vers la fenêtre, une caresse
// qui l'arrête pendant qu'il passe devant la table en entrant, un clic sur la table au moment où il passe devant.
// Ensuite, pour chaque scénario et chaque répétition :
//  - au repos, l'animal ne cache pas la table (s'il y a été arrêté, il s'écarte de lui-même en moins de 5 s) ;
//  - la patte du clavier posée sur la table, puis Entrée, ouvre le jeu de mémoire (jamais une caresse) ;
//  - (scénario du clic) le clic sur la table ouvre le jeu, même s'il tombe sur l'animal qui passe.
// Un compte de test neuf est créé pour ce scénario (aucun autre compte n'est touché).
// Usage : node tests/browser/rooms/table-clear.mjs [répétitions [largeur hauteur [espèce]]]
//   ONLY=<expression> ne joue que les scénarios dont le nom correspond.
import { open, sleep, sql } from '../lib/browser.mjs';
import { padState } from '../lib/fake-pad.mjs';

const repeats = +process.argv[2] || 3;
const width = +process.argv[3] || 1280;
const height = +process.argv[4] || 800;
const species = process.argv[5] || 'flame';

const ROOM_SETTLE_MS = 2600;            // le retour dans la chambre et l'entrée de l'animal
const ARRIVAL_IN_PLAYROOM_MS = 3800;    // l'animal est arrivé à sa place de repos, à gauche de la table
const STEP_ASIDE_LIMIT_MS = 5000;       // arrêté devant la table, il doit s'en écarter de lui-même avant ce délai
const GAME_OPEN_TIMEOUT_MS = 5000;      // le jeu de mémoire s'ouvre
const TABLE_ZONE = '.room-zones[data-room-layer=playroom] [data-zone=table]';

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

const browser = await open();
const username = 'tc_' + Date.now().toString().slice(-6) + Math.floor(Math.random() * 90 + 10);

const currentRoom = () => browser.ev(`document.querySelector('.room-frame').dataset.room`);
const memoryGameIsOpen = () => browser.ev(`!!document.getElementById('arena')`);
const petInTheWay = () => browser.ev('window.__tamaPetView.inTheWay()');
const petDebugState = () => browser.ev('JSON.stringify(window.__tamaPetView.debugState())');

async function goToRoom(room) {
  await browser.inPage((roomName) => {
    document.querySelector(`[data-room-go=${roomName}]`).click();
  }, room);
  await waitFor(async () => (await currentRoom()) === room, 4500, 150);
}

/**
 * La part de la table où un appui tomberait sur l'animal (une grille de 15 × 15 points sur la zone de la table) : `c` de 0
 * à 1, et `x`, le milieu de l'animal à l'écran.
 */
function tableCover() {
  return browser.inPage((tableZone) => {
    const zone = document.querySelector(tableZone).getBoundingClientRect();
    let points = 0;
    let onPet = 0;
    for (let column = 1; column < 16; column++) {
      for (let row = 1; row < 16; row++) {
        const element = document.elementFromPoint(zone.left + zone.width * column / 16, zone.top + zone.height * row / 16);
        points++;
        if (element?.closest('.room-pet')) {
          onPet++;
        }
      }
    }
    const pet = document.querySelector('.room-pet .pet-svg').getBoundingClientRect();
    return { c: onPet / points, x: Math.round(pet.left + pet.width / 2) };
  }, TABLE_ZONE);
}

/** Un point de la table où se trouve l'animal s'il y en a un, sinon le milieu de la table. */
function tablePointOnThePet() {
  return browser.inPage((tableZone) => {
    const zone = document.querySelector(tableZone).getBoundingClientRect();
    for (let column = 1; column < 16; column++) {
      for (let row = 1; row < 16; row++) {
        const pointX = zone.left + zone.width * column / 16;
        const pointY = zone.top + zone.height * row / 16;
        if (document.elementFromPoint(pointX, pointY)?.closest('.room-pet')) {
          return { x: pointX, y: pointY };
        }
      }
    }
    return { x: zone.left + zone.width / 2, y: zone.top + zone.height / 2 };
  }, TABLE_ZONE);
}

/** L'animal est-il en pleine pose (une réaction, une activité) ? */
function petIsPosing() {
  return browser.inPage(() => {
    return !!window.__tamaPetView && (document.querySelector('#pet').dataset.pose || '') !== '' ? 1 : 0;
  });
}

/** Attend que l'animal reste immobile 1,2 s (sa marche, sa réaction, un pas de côté sont finis), au plus timeoutMs. */
async function waitUntilStill(timeoutMs = 12000) {
  let previous = null;
  let stillFor = 0;
  for (let elapsed = 0; elapsed < timeoutMs; elapsed += 200) {
    const cover = await tableCover();
    const posing = await petIsPosing();
    if (previous && Math.abs(cover.x - previous.x) < 2 && !posing) {
      stillFor += 200;
      if (stillFor >= 1200) {
        return cover;
      }
    } else {
      stillFor = 0;
    }
    previous = cover;
    await sleep(200);
  }
  return tableCover();
}

// ---- La patte du clavier, déplacée par les flèches (comme dans tests/browser/rooms/pad.mjs) ----
async function pawPosition() {
  return (await padState(browser)).pawAt;
}

/** Amène la patte sur `target` : flèches tenues d'autant plus longtemps que la cible est loin (au plus 160 pas). */
async function movePawTo(target) {
  for (let step = 0; step < 160; step++) {
    const paw = await pawPosition();
    if (!paw) {
      break;
    }
    const deltaX = target.x - paw.x;
    const deltaY = target.y - paw.y;
    const distance = Math.hypot(deltaX, deltaY);
    if (distance < 6) {
      break;
    }
    const keys = [];
    if (Math.abs(deltaX) > 3) {
      keys.push(deltaX > 0 ? 'ArrowRight' : 'ArrowLeft');
    }
    if (Math.abs(deltaY) > 3) {
      keys.push(deltaY > 0 ? 'ArrowDown' : 'ArrowUp');
    }
    for (const key of keys) {
      await browser.keyDown(key);
    }
    await sleep(Math.max(25, Math.min(320, distance * 0.9)));
    for (const key of keys) {
      await browser.keyUp(key);
    }
    await sleep(25);
  }
}

/** Le point visé sur la table : le milieu, un peu au-dessus du centre de la zone. */
function tableAim() {
  return browser.inPage((tableZone) => {
    const zone = document.querySelector(tableZone).getBoundingClientRect();
    return { x: zone.left + zone.width / 2, y: zone.top + zone.height * 0.45 };
  }, TABLE_ZONE);
}

/** Ce qui est sous la patte : une zone, l'animal (« PET ») ou la classe de l'élément. */
function underPaw() {
  return browser.inPage(() => {
    const paw = window.__tamaPad.paw.position;
    const element = document.elementFromPoint(paw.x, paw.y);
    const zone = element?.closest('[data-zone]')?.dataset.zone;
    if (zone) {
      return zone;
    }
    if (element?.closest('.room-pet')) {
      return 'PET';
    }
    return element?.className?.baseVal ?? element?.className ?? '';
  });
}

/** Ferme le jeu de mémoire s'il est ouvert (Échap, au plus trois fois), puis laisse la salle de jeux se reposer. */
async function closeMemoryGame() {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!(await memoryGameIsOpen())) {
      break;
    }
    await browser.press('Escape', 60);
    await sleep(900);
  }
  await sleep(600);
}

// ---- Les scénarios : ce que fait l'animal (une fonction jouée dans la page), ou un geste du joueur (ENTRY, CROSS) ----
// (les fonctions ne rendent rien : la page ne doit pas attendre la fin d'une marche avant de rendre la main au test)
const SCENARIOS = {
  'attention (devant, il y reste)': () => {
    window.__tamaPetView.askAttention();
  },
  'salut (devant)': () => {
    window.__tamaPetView.greet();
  },
  'refus de caresse (pas de côté)': () => {
    window.__tamaPetView.strokeStart('aloof', 0, 'head');
    setTimeout(() => window.__tamaPetView.strokeEnd(), 300);
  },
  'marche vers « devant »': () => {
    window.__tamaPetView.walkTo({ x: 400, y: 556 }, { interruptible: true });
  },
  'marche vers la fenêtre': () => {
    window.__tamaPetView.walkTo({ x: 400, y: 504 }, { interruptible: true });
  },
  'caresse pendant l’entrée, devant la table': 'ENTRY',
  'clic sur la table pendant qu’il passe devant': 'CROSS',
};

/** CROSS : le joueur clique la table au moment même où l'animal passe devant ; la table répond (le jeu), pas l'animal. */
async function clickTableWhileThePetCrosses(name, tally) {
  await waitFor(async () => (await petInTheWay()) && (await tableCover()).c > 0, 4000, 40);
  const point = await tablePointOnThePet();
  const clickOnPet = await browser.inPage((pointX, pointY) => {
    return !!document.elementFromPoint(pointX, pointY)?.closest('.room-pet');
  }, point.x, point.y);
  // on note la cible du premier appui reçu par la page, pour comprendre un échec
  await browser.inPage(() => {
    window.__firstPointerDown = [];
    document.addEventListener('pointerdown', (event) => {
      const className = event.target.className?.baseVal ?? event.target.className;
      window.__firstPointerDown.push((event.target.dataset?.zone || '') + '/' + className);
    }, { capture: true, once: true });
  });
  await browser.mouse('mouseMoved', point.x, point.y);
  await browser.mouse('mousePressed', point.x, point.y);
  await sleep(60);
  await browser.mouse('mouseReleased', point.x, point.y);
  const opened = await waitFor(memoryGameIsOpen, GAME_OPEN_TIMEOUT_MS, 150);
  tally.tries++;
  tally.restingXs.push(clickOnPet ? 'sur l’animal' : 'à côté');
  if (!opened) {
    tally.missed++;
    const pageState = await browser.inPage((clickPoint) => {
      return JSON.stringify({
        reçu: window.__firstPointerDown,
        dir: window.__tamaDirector.current?.name ?? null,
        input: document.documentElement.dataset.input,
        point: clickPoint,
      });
    }, point);
    console.log(`  ${name} : le clic ${clickOnPet ? 'sur l’animal' : 'à côté'} n'a pas ouvert le jeu`, pageState);
  }
  await closeMemoryGame();
}

/** ENTRY : la main se pose sur l'animal au moment où il passe devant la table en entrant, puis le lâche. */
async function holdThePetDuringItsEntry() {
  const caught = await waitFor(async () => (await tableCover()).c > 0.1, 4000, 50);
  if (caught) {
    await browser.inPage(() => {
      window.__tamaPetView.hold(0, 'head');
    });
  }
  await sleep(900);
  await browser.inPage(() => {
    window.__tamaPetView.release?.();
  });
  if (!caught) {
    console.log('  (entrée : l’animal n’est pas passé devant la table cette fois)');
  }
}

/**
 * Après le comportement : l'animal au repos cache-t-il la table ? Puis la patte du clavier sur la table, Entrée : le jeu
 * s'ouvre-t-il ?
 */
async function checkTableAfterwards(name, tally) {
  let cover = await waitUntilStill();
  // arrêté devant la table par le joueur (la caresse), il peut y rester tant qu'on le caresse, puis il s'écarte de lui-même :
  // on mesure le temps que cela prend (au plus 5 s)
  let waited = 0;
  const trace = [];
  while (cover.c > 0 && waited < STEP_ASIDE_LIMIT_MS) {
    await sleep(200);
    waited += 200;
    cover = await tableCover();
    const state = await petDebugState();
    if (trace.at(-1) !== state) {
      trace.push(state);
    }
  }
  if (cover.c > 0) {
    console.log(`  ${name} : resté devant la table, état :`, trace.join(' -> '));
  }
  if (waited) {
    tally.waits.push(waited);
  }
  tally.tries++;
  tally.restingXs.push(cover.x);
  if (cover.c > 0) {
    tally.hidden++;
  }

  // le joueur : la patte du clavier (une flèche la fait paraître), amenée sur la table, puis Entrée
  await browser.press('ArrowRight', 40);
  await sleep(120);
  await movePawTo(await tableAim());
  await sleep(150);
  const whatWasUnderThePaw = await underPaw();
  await browser.press('Enter', 60);
  const opened = await waitFor(memoryGameIsOpen, GAME_OPEN_TIMEOUT_MS, 150);
  if (!opened) {
    tally.missed++;
    const hiddenPercent = (cover.c * 100).toFixed(0);
    console.log(`  ${name} : sous la patte ${whatWasUnderThePaw}, animal à x ${cover.x}, table cachée ${hiddenPercent} %`);
  }
  await closeMemoryGame();
}

// ---- Préparation ----
await browser.size(width, height);
await browser.register(username);
await browser.createPet('Gigi', species);
const userId = sql(`select id from users where username='${username}';`);

/** Un animal en forme qui a envie de jouer (rien d'autre ne passe avant). */
function setPet() {
  const values = 'hunger=70, energy=85, happiness=40, cleanliness=80, health=100, illness_kind=null';
  sql(`update pets set ${values} where user_id=${userId};`);
}

setPet();
await browser.nav('/game', 3000);

// ---- Action : chaque scénario, `repeats` fois ----
const tallies = {};
for (let round = 0; round < repeats; round++) {
  for (const [name, behaviour] of Object.entries(SCENARIOS)) {
    if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) {
      continue;
    }
    tallies[name] ??= { hidden: 0, missed: 0, tries: 0, restingXs: [], waits: [] };
    setPet();
    await goToRoom('bedroom');
    await sleep(ROOM_SETTLE_MS);
    await goToRoom('playroom');
    if (behaviour === 'CROSS') {
      await clickTableWhileThePetCrosses(name, tallies[name]);
      continue;
    }
    if (behaviour === 'ENTRY') {
      await holdThePetDuringItsEntry();
    } else {
      await sleep(ARRIVAL_IN_PLAYROOM_MS);
      await browser.inPage(behaviour);
    }
    await checkTableAfterwards(name, tallies[name]);
  }
}

// ---- Vérification : deux contrôles par scénario, sur toutes ses répétitions ----
for (const [name, tally] of Object.entries(tallies)) {
  const waitTimes = tally.waits.map((waited) => (waited / 1000).toFixed(1) + ' s').join(', ');
  const waits = tally.waits.length ? ` ; parti de devant la table après ${waitTimes}` : '';
  console.log(
    `  ${name} : ${tally.tries} essais, table cachée au repos ${tally.hidden}, appui sur la table sans jeu ${tally.missed}`
    + ` (x au repos : ${tally.restingXs.join(', ')})${waits}`,
  );
  check(
    `${name} : il ne reste jamais devant la table (il s'écarte en moins de 5 s s'il y a été arrêté)`,
    tally.hidden === 0,
    `${tally.hidden}/${tally.tries}`,
  );
  check(`${name} : la patte sur la table ouvre toujours le jeu de mémoire`, tally.missed === 0, `${tally.missed}/${tally.tries}`);
}
const errors = [...new Set(browser.errors)].filter((error) => !error.startsWith('HTTP 422'));
check('aucune erreur JavaScript', errors.length === 0, JSON.stringify(errors));

const failedCount = results.filter((result) => !result.passed).length;
console.log(`table-clear ${width}x${height} ${species} x${repeats}: ${results.length - failedCount}/${results.length}`);
browser.close();
process.exit(0);
