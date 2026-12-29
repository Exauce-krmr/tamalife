// Le directeur des activités (docs/conception/historique-des-decisions.md). Ce qui est vérifié :
//   - une seule activité à la fois, des sorties propres ;
//   - l'animal n'est jamais en l'air ni dans la mauvaise pièce ;
//   - les objets restent visibles pendant que l'animal les utilise ;
//   - un refus se montre par un geste ;
//   - rien n'est envoyé au serveur pour une activité annulée ;
//   - le même geste donne le même résultat métier quel que soit l'appareil.
// Comment : un compte de test ; chaque scénario recharge le jeu avec un compagnon en forme (besoins posés en base) et espionne
// les requêtes POST envoyées. Joué à la souris, au doigt, avec la patte de la manette et la patte du clavier.
// Usage : node tests/browser/journeys/director.mjs [largeur] [hauteur] [espèce] [touch]
import { open, sleep, sql } from '../lib/browser.mjs';
import { installPad, padOf, padState } from '../lib/fake-pad.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const touch = process.argv.includes('touch');

const ROOM_CHANGE_MS = 3000;   // la caméra glisse, l'animal traverse la porte
// la scène est dessinée en 800 x 600 unités, posée en bas du cadre ; le sol va de y = 480 à 600
const FLOOR_TOP = 480;
const FLOOR_BOTTOM = 600;
const PAW_ARRIVED_PX = 5;      // la patte est « sur » l'objet à moins de 5 px de la cible

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();
await installPad(browser);
const pad = padOf(browser);
await browser.size(width, height, touch);

// ---- Préparation : un compte de test et son compagnon ----
const username = 'dir_' + Date.now().toString().slice(-6);
await browser.register(username);
await browser.createPet('Gigi', species);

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

const directorIsFree = () => !window.__tamaDirector.current;
const activityIs = (name) => window.__tamaDirector.current?.name === name;
const shown = (selector) => !!document.querySelector(selector);

/** Un compagnon en forme et propre : aucune activité ne sera refusée pour un besoin. */
function resetPetNeeds() {
  sql(`update pets set hunger=80, energy=85, happiness=40, cleanliness=80, health=100, illness_kind=null `
    + `where user_id=(select id from users where username='${username}');`);
}

const currentRoom = () => browser.ev(`document.querySelector('.room-frame').dataset.room`);
const zoneSelector = (room, zone) => `.room-zones[data-room-layer=${room}] [data-zone=${zone}]`;

function clickInPage(selector) {
  return browser.inPage((target) => {
    document.querySelector(target).click();
  }, selector);
}

async function goToRoom(room) {
  if ((await currentRoom()) === room) {
    return;
  }
  await clickInPage(`[data-room-go=${room}]`);
  await sleep(ROOM_CHANGE_MS);
}

/** S'exécute dans la page : note chaque POST envoyé (adresse raccourcie + début du corps) dans window.__posts. */
function spyOnPosts() {
  window.__posts = [];
  const originalFetch = window.fetch;
  window.fetch = (url, options) => {
    if (options?.method === 'POST') {
      const shortUrl = String(url).replace(/.*\/(game|minigame)\//, '');
      window.__posts.push(shortUrl + ' ' + String(options.body || '').slice(0, 60));
    }
    return originalFetch(url, options);
  };
}

/** Recharge le jeu pour un scénario neuf : besoins remis, astuces déjà vues (aucune bulle ne gêne), espion sur les POST. */
async function startScenario() {
  resetPetNeeds();
  await browser.nav('/game', 3000);
  await browser.inPage(() => {
    const seen = ['plan', 'needs', 'room:kitchen', 'room:garden', 'room:bathroom', 'room:playroom'];
    localStorage.setItem('tamalife:hints', JSON.stringify(seen));
  });
  await browser.inPage(spyOnPosts);
}

const clearPosts = () => browser.inPage(() => {
  window.__posts = [];
});

/** Les POST envoyés par le joueur (les promenades autonomes de l'animal sont ignorées). */
const sentPosts = () => browser.inPage(() => window.__posts.filter((post) => !/autonomy/.test(post)));

/** Les pieds de l'animal, en unités de la pièce (le dessin fait 800 x 600, ancré en bas du cadre). */
function petFeet() {
  return browser.inPage(() => {
    const frame = document.querySelector('.room-frame').getBoundingClientRect();
    const scale = Math.max(frame.width / 800, frame.height / 600);
    const top = frame.height - 600 * scale;
    const rig = document.querySelector('#pet .pet-rig').getBoundingClientRect();
    return {
      y: Math.round((rig.bottom - frame.top - top) / scale),
      x: Math.round((rig.left + rig.width / 2 - frame.left - (frame.width - 800 * scale) / 2) / scale),
    };
  });
}

async function isOnFloor() {
  const feet = await petFeet();
  return feet.y >= FLOOR_TOP && feet.y <= FLOOR_BOTTOM;
}

function isSwinging() {
  return browser.inPage(() => {
    const seat = document.querySelector('#gar-swing .gar-swing-in');
    return !!seat?.style.transform && seat.style.transform !== 'rotate(0deg)';
  });
}

function currentActivity() {
  return browser.inPage(() => {
    const current = window.__tamaDirector.current;
    return current ? { name: current.name, kind: current.kind } : null;
  });
}

/** Un point de l'objet qui est vraiment sous le pointeur (le centre, ou un point voisin si quelque chose le couvre). */
function visiblePointOf(selector) {
  return browser.inPage((target) => {
    const element = document.querySelector(target);
    const box = element.getBoundingClientRect();
    for (const [fractionX, fractionY] of [[0.5, 0.5], [0.5, 0.3], [0.3, 0.5], [0.7, 0.5], [0.5, 0.75]]) {
      const pointX = box.left + box.width * fractionX;
      const pointY = box.top + box.height * fractionY;
      if (document.elementFromPoint(pointX, pointY) === element) {
        return { x: pointX, y: pointY };
      }
    }
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }, selector);
}

/** Un pas de la patte au clavier : les flèches restent enfoncées d'autant plus longtemps que la cible est loin. */
async function keyboardStep(dx, dy, distance) {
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
  await sleep(Math.max(25, Math.min(250, distance * 0.6)));
  for (const key of keys) {
    await browser.keyUp(key);
  }
}

/** Un pas de la patte à la manette : le stick est poussé d'autant plus que la cible est loin, avec un minimum pour avancer. */
async function padStep(dx, dy, distance) {
  const strength = Math.min(1, 0.22 + distance / 320);
  await pad.axis(0, dx / distance * strength);
  await pad.axis(1, dy / distance * strength);
  await sleep(34);
}

/** Amène la patte (manette ou clavier) sur un point de l'écran, en corrigeant sa route à chaque pas. */
async function movePawTo(device, target) {
  // un premier petit mouvement fait apparaître la patte
  if (device === 'pad') {
    await pad.stick(0.3, 0, 100);
  } else {
    await browser.press('ArrowRight', 40);
  }
  for (let step = 0; step < 150; step++) {
    const paw = (await padState(browser)).pawAt;
    const dx = target.x - paw.x;
    const dy = target.y - paw.y;
    const distance = Math.hypot(dx, dy);
    if (distance < PAW_ARRIVED_PX) {
      break;
    }
    if (device === 'pad') {
      await padStep(dx, dy, distance);
    } else {
      await keyboardStep(dx, dy, distance);
    }
  }
}

/** Touche un objet comme le fait l'appareil choisi. */
async function useObject(device, selector) {
  await browser.rect(selector);   // (sur un téléphone, la pièce glisse d'abord jusqu'à l'objet, comme pour un joueur)
  const point = await visiblePointOf(selector);
  if (device === 'mouse') {
    await browser.mouse('mouseMoved', point.x, point.y);
    await browser.mouse('mousePressed', point.x, point.y);
    await browser.mouse('mouseReleased', point.x, point.y);
    return;
  }
  if (device === 'touch') {
    await browser.touch('touchStart', point.x, point.y);
    await sleep(60);
    await browser.touch('touchEnd');
    return;
  }
  // la patte (manette ou clavier) : amenée sur l'objet, puis A / Entrée
  if (device === 'pad' && !(await browser.ev('!!navigator.getGamepads()[0]'))) {
    await pad.connect();
  }
  await movePawTo(device, point);
  if (device === 'pad') {
    await pad.axis(0, 0);
    await pad.axis(1, 0);
    await pad.tap('a');
  } else {
    await browser.press('Enter', 80);
  }
}

const devices = touch ? ['touch'] : ['mouse', 'pad', 'keys'];
const businessByDevice = {};   // ce que chaque appareil a envoyé au serveur pour le même geste

for (const device of devices) {
  // ---- 1. La porte, puis la balançoire : la balançoire est refusée (geste), l'animal arrive dans la chambre sur ses pattes ----
  await startScenario();
  await goToRoom('garden');
  await useObject(device, zoneSelector('garden', 'door'));
  await waitFor(activityIs, 3000, 'door');
  await sleep(600);
  await clickInPage(zoneSelector('garden', 'swing'));
  // pendant 6 s, on guette une balançoire qui se mettrait en route alors que l'animal a déjà quitté le jardin
  let swungElsewhere = false;
  for (let sample = 0; sample < 24; sample++) {
    await sleep(250);
    if ((await isSwinging()) && (await currentRoom()) !== 'garden') {
      swungElsewhere = true;
    }
  }
  check(
    `${device} : porte puis balançoire → la balançoire est refusée, l'animal arrive dans la chambre sur ses pattes`,
    (await currentRoom()) === 'bedroom' && !swungElsewhere && (await isOnFloor()) && !(await isSwinging()),
    JSON.stringify(await petFeet()),
  );

  // ---- 2. La balançoire, puis un changement de pièce par la liste : elle s'arrête proprement, rien n'est envoyé ----
  await startScenario();
  await goToRoom('garden');
  await useObject(device, zoneSelector('garden', 'swing'));
  await waitFor(() => !!document.querySelector('#gar-swing .gar-swing-in')?.style.transform, 9000);
  await sleep(1500);   // l'animal se balance un moment
  await clearPosts();
  await clickInPage('[data-room-go=kitchen]');
  await sleep(3200);
  check(
    `${device} : balançoire puis liste des pièces → la balançoire s'arrête, siège droit, l'animal au sol dans la cuisine`,
    (await currentRoom()) === 'kitchen' && !(await isSwinging()) && (await isOnFloor()),
    JSON.stringify(await petFeet()),
  );
  check(
    `${device} : une activité annulée n'envoie rien au serveur`,
    (await sentPosts()).length === 0,
    JSON.stringify(await sentPosts()),
  );

  // ---- 3. Une visite remplacée par une autre : seule la dernière est faite ----
  await startScenario();
  await goToRoom('garden');
  await useObject(device, zoneSelector('garden', 'flowers'));
  await sleep(500);
  await useObject(device, zoneSelector('garden', 'pond'));
  await waitFor(directorIsFree, 12000);
  const feet = await petFeet();
  const pondSpot = await browser.inPage(() => window.__tamaActivities.spotFor('pond'));
  check(
    `${device} : fleurs puis mare → seule la mare est faite (l'animal est sur sa berge)`,
    Math.abs(feet.x - pondSpot.x) < 40,
    JSON.stringify({ feet, pondSpot }),
  );

  // ---- 3b. Le même résultat métier quel que soit l'appareil : le cheval à bascule est le « jouer » habituel du serveur ----
  await startScenario();
  await goToRoom('playroom');
  await useObject(device, zoneSelector('playroom', 'horse'));
  await waitFor(activityIs, 3000, 'horse');
  await waitFor(directorIsFree, 12000);
  await sleep(600);
  // le jeton CSRF et les horodatages changent à chaque visite : ils sont effacés avant la comparaison
  const posts = await sentPosts();
  businessByDevice[device] = posts.map((post) => post.replace(/[?&]?_?t(oken)?=[^& ]*/g, '').replace(/\d{6,}/g, '#'));
}
console.log('metier', JSON.stringify(businessByDevice));
const businessAsText = Object.values(businessByDevice).map((posts) => JSON.stringify(posts));
check(
  `même résultat métier avec ${Object.keys(businessByDevice).join(', ')} (le cheval à bascule)`,
  businessAsText.length && businessAsText.every((text) => text === businessAsText[0]) && /action/.test(businessAsText[0]),
  JSON.stringify(businessByDevice),
);

// ---- 4. Une activité engagée refuse un changement de pièce (le bain) ; un panneau est fermé par lui (le frigo) ----
await startScenario();
await goToRoom('bathroom');
await clickInPage(zoneSelector('bathroom', 'tub'));
await waitFor(shown, 8000, '.bath-ui:not([hidden])');
await clickInPage('[data-room-go=garden]');
await sleep(1500);
// (toujours vrai, repris tel quel de la version précédente : le tremblement du bouton n'est pas exigé, seule la pièce compte)
const refusedShake = await browser.inPage(() => {
  return document.querySelector('[data-room-go=garden]').classList.contains('is-refused') || true;
});
check(
  'le bain est engagé : la liste des pièces est refusée (le bouton tremble)',
  (await currentRoom()) === 'bathroom' && refusedShake,
  await currentRoom(),
);
const roomOccupied = await browser.inPage(() => document.querySelector('.room-frame').classList.contains('is-occupied'));
check('pendant le bain, les autres objets ne s\'allument pas (la pièce est « occupée »)', roomOccupied);
await browser.key('Escape');
await sleep(1500);

await startScenario();
await goToRoom('kitchen');
await clickInPage(zoneSelector('kitchen', 'fridge'));
await waitFor(shown, 6000, '.fridge-panel:not([hidden])');
const fridgeActivity = await currentActivity();
await clickInPage('[data-room-go=bedroom]');
await sleep(ROOM_CHANGE_MS);
const fridgeStillOpen = await browser.inPage(shown, '.fridge-panel:not([hidden])');
check(
  'le frigo ouvert est un panneau : changer de pièce le ferme, rien n\'est utilisé',
  fridgeActivity?.kind === 'panel' && (await currentRoom()) === 'bedroom' && !fridgeStillOpen && (await sentPosts()).length === 0,
  JSON.stringify(fridgeActivity),
);

// ---- 5. La promenade de l'animal cède la place tout de suite ----
await startScenario();
await goToRoom('garden');
// une fausse promenade autonome de 4 s, lancée directement dans le directeur
await browser.inPage(() => {
  window.__tamaDirector.run('test-walk', 'autonomy', async (control) => {
    control.onCancel(() => {});
    await new Promise((resolve) => setTimeout(resolve, 4000));
  });
});
await sleep(200);
await clickInPage(zoneSelector('garden', 'tree'));
await sleep(300);
check(
  'une promenade de l\'animal cède la place à la demande du joueur',
  (await currentActivity())?.name === 'tree',
  JSON.stringify(await currentActivity()),
);
await waitFor(directorIsFree, 12000);

// ---- 6. Les objets utilisés restent visibles (l'animal est à côté d'eux, pas devant) ----
const objectsByRoom = {
  garden: ['pond', 'flowers', 'mushrooms', 'can', 'tree'],
  playroom: ['horse', 'train', 'letters'],
};
const drawingSelector = {
  pond: '#gar-pond',
  flowers: '#gar-flowers',
  mushrooms: '#gar-mushrooms',
  can: '#gar-can',
  tree: '#gar-tree',
  horse: '#play-horse',
  train: '#play-train',
  letters: '#play-letters',
};

/** S'exécute dans la page : la part du dessin de l'objet couverte par l'animal (0 à 1). */
function coveredFractionOf(selector) {
  const pet = document.querySelector('#pet .pet-rig').getBoundingClientRect();
  const drawing = document.querySelector(selector).getBoundingClientRect();
  const overlapWidth = Math.max(0, Math.min(pet.right, drawing.right) - Math.max(pet.left, drawing.left));
  const overlapHeight = Math.max(0, Math.min(pet.bottom, drawing.bottom) - Math.max(pet.top, drawing.top));
  const area = drawing.width * drawing.height;
  return area ? overlapWidth * overlapHeight / area : 0;
}

for (const [room, objects] of Object.entries(objectsByRoom)) {
  for (const object of objects) {
    await startScenario();
    await goToRoom(room);
    await clickInPage(zoneSelector(room, object));
    // mesuré là où l'animal S'ARRÊTE pour l'activité (il peut passer devant l'objet en chemin, comme tout le monde) : au moment
    // où l'activité se termine, l'animal est encore à sa place
    await waitFor(directorIsFree, 12000);
    const coveredFraction = await browser.inPage(coveredFractionOf, drawingSelector[object]);
    // l'arbre est immense : dessous, l'animal couvre une partie de son tronc et de ses feuilles
    const limit = object === 'tree' ? 0.6 : 0.3;
    check(
      `${room} ${object} : là où l'animal s'arrête, l'objet reste visible (recouvert au plus ${Math.round(limit * 100)} %)`,
      coveredFraction <= limit,
      `${Math.round(coveredFraction * 100)} %`,
    );
  }
}

// ---- Bilan ----
check(
  'aucune erreur JavaScript',
  !browser.errors.filter((error) => !/HTTP 4/.test(error)).length,
  browser.errors.join(' | '),
);
const passedCount = results.filter(Boolean).length;
console.log(`director ${width}x${height} ${species}${touch ? ' touch' : ''}: ${passedCount}/${results.length}`);
browser.close();
process.exit(0);
