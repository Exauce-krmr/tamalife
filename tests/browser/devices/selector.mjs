// La sélection dans les panneaux (docs/conception/refonte-experience.md, étape 2). Ce qui est vérifié :
//   - UNE seule pastille « soleil » sous l'élément choisi, quel que soit l'appareil ;
//   - l'élément garde ses propres couleurs (boutons foncés compris), sans contour ; la patte est à côté de lui ;
//   - la pastille glisse dans un panneau (le même élément, jamais recréé) ; la souris la déplace en survolant ;
//   - un doigt ne montre rien ; la scène (les aliments du frigo) utilise la lueur, jamais la pastille.
// Comment : un compte de test « sel_… » ; chaque panneau est ouvert avec chaque appareil (souris, clavier, manette simulée).
// Usage : node tests/browser/devices/selector.mjs [largeur] [hauteur] [touch]
// (captures : out/selector-<panneau>-<appareil>-<largeur>.png)
import { open, sleep, sql } from '../lib/browser.mjs';
import { installPad, padOf } from '../lib/fake-pad.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const touch = process.argv.includes('touch');

const ROOM_CHANGE_MS = 3200;
const PICK_GLIDE_MS = 350;       // la pastille glisse d'un élément à l'autre en un peu plus d'un tiers de seconde
const MIN_PAW_WIDTH_PX = 24;     // la patte dessinée à côté de l'élément : au moins 24 px de large (elle en fait 30)

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();
await installPad(browser);
const pad = padOf(browser);
await browser.size(width, height, touch);

// ---- Préparation : un compte de test, deux oreillers (pour que le lit propose un choix) ----
const username = 'sel_' + Date.now().toString().slice(-6);
await browser.register(username);
await browser.createPet('Sel', 'kitty');
const userId = `(select id from users where username='${username}')`;
sql(`insert into inventory (user_id,item_key,quantity) values (${userId},'pillow',2) on duplicate key update quantity=2;`);

function resetPetNeeds() {
  sql(`update pets set hunger=30, energy=40, happiness=40, cleanliness=30, health=100, illness_kind=null, activity='none' `
    + `where user_id=${userId};`);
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

const shown = (selector) => !!document.querySelector(selector);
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

/** Recharge le jeu pour un essai neuf : besoins remis, astuces déjà vues. */
async function startScenario() {
  resetPetNeeds();
  await browser.nav('/game', 3000);
  await browser.inPage(() => {
    const seen = ['plan', 'needs', 'room:kitchen', 'room:garden', 'room:bathroom', 'room:playroom'];
    localStorage.setItem('tamalife:hints', JSON.stringify(seen));
  });
}

async function connectPad() {
  await pad.connect();
  await sleep(300);
}

// chaque panneau : la pièce où il est, ce qui l'ouvre, ce qui prouve qu'il est ouvert, les éléments qu'on y choisit
const panels = [
  {
    name: 'pieces',
    room: 'bedroom',
    opener: '.hud-room',
    shown: '#room-menu:not([hidden])',
    items: '#room-menu [data-room-go]',
  },
  {
    name: 'menu',
    room: 'bedroom',
    opener: '.hud-menu',
    shown: '#site-menu:not([hidden])',
    items: '#site-menu a, #site-menu button',
  },
  {
    name: 'nom',
    room: 'bedroom',
    opener: '.hud-who',
    shown: '#who-card:not([hidden])',
    items: '#who-card button',
  },
  {
    name: 'lit',
    room: 'bedroom',
    opener: zoneSelector('bedroom', 'bed'),
    shown: '#picker:not(.hidden)',
    items: '#picker button',
  },
  {
    name: 'memoire',
    room: 'playroom',
    opener: zoneSelector('playroom', 'table'),
    shown: '#arena .arena-level',
    items: '#arena button',
  },
];

/** S'exécute dans la page : combien de pastilles, sous quoi, les couleurs de cet élément, la largeur de la patte. */
function readSelectionInPage() {
  const pastilles = [...document.querySelectorAll('.pick.is-on')];
  const picked = document.querySelector('.is-picked');
  const nameOf = (element) => {
    return element.dataset.roomGo || element.dataset.level || element.id || element.textContent.trim().slice(0, 14);
  };
  const selection = { pastilles: pastilles.length, cible: picked ? nameOf(picked) : null };
  if (pastilles.length && picked) {
    const pastille = pastilles[0].getBoundingClientRect();
    const element = picked.getBoundingClientRect();
    const paw = pastilles[0].querySelector('.pick-paw').getBoundingClientRect();
    const style = getComputedStyle(picked);
    selection.sous = pastille.left <= element.left + 1 && pastille.right >= element.right - 1
      && pastille.top <= element.top + 3 && pastille.bottom >= element.bottom - 1;
    selection.fond = style.backgroundColor;
    selection.filtre = style.filter;
    selection.contour = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
    selection.patte = Math.round(paw.width);
  }
  return selection;
}

const readSelection = () => browser.inPage(readSelectionInPage);

/** Les couleurs d'un élément au repos (pour comparer : la sélection ne le repeint jamais). */
function colorsAtRest(selector) {
  return browser.inPage((target) => {
    const style = getComputedStyle(document.querySelector(target));
    return [style.backgroundColor, style.color, style.filter];
  }, selector);
}

/** Une sélection correcte : une seule pastille, sous l'élément, sans contour, la patte assez grande, le fond d'origine. */
function isCleanSelection(selection, restColors) {
  const onePastilleUnder = selection.pastilles === 1 && selection.sous && !selection.contour;
  const sameColours = selection.filtre === 'none' && (!restColors || selection.fond === restColors[0]);
  return onePastilleUnder && selection.patte >= MIN_PAW_WIDTH_PX && sameColours;
}

/** S'exécute dans la page : un point de l'élément vraiment visible (l'animal peut se tenir devant un objet). */
function visiblePointInPage(selector) {
  const element = document.querySelector(selector);
  const box = element.getBoundingClientRect();
  for (const [fractionX, fractionY] of [[0.5, 0.5], [0.5, 0.3], [0.2, 0.5], [0.8, 0.5], [0.5, 0.8]]) {
    const pointX = box.left + box.width * fractionX;
    const pointY = box.top + box.height * fractionY;
    if (element.contains(document.elementFromPoint(pointX, pointY))) {
      return { x: pointX, y: pointY };
    }
  }
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/** Un vrai toucher, ou un clic, sur une partie visible d'un élément. */
async function hit(selector, how) {
  await browser.rect(selector);   // (sur un téléphone, la pièce glisse d'abord jusqu'à l'élément)
  const point = await browser.inPage(visiblePointInPage, selector);
  if (how === 'touch') {
    await browser.touch('touchStart', point.x, point.y);
    await sleep(60);
    await browser.touch('touchEnd');
  } else {
    await clickInPage(selector);
  }
}

/** S'exécute dans la page : le centre du n-ième élément visible d'une liste (ou du premier s'il y en a moins). */
function visibleItemCenter(itemsSelector, index) {
  const visible = [...document.querySelectorAll(itemsSelector)].filter((element) => element.getBoundingClientRect().width);
  const box = (visible[index] ?? visible[0]).getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/** Choisit un élément du panneau : la souris le survole, le clavier et la manette descendent puis vont à droite. */
async function pickWith(device) {
  if (device === 'mouse') {
    const target = await browser.inPage(visibleItemCenter, '[data-sel-test="1"]', 0);
    await browser.mouse('mouseMoved', target.x - 30, target.y);
    await browser.mouse('mouseMoved', target.x, target.y);
    await sleep(PICK_GLIDE_MS);
  }
  if (device === 'keys') {
    await browser.press('ArrowDown', 60);
    await sleep(250);
    await browser.press('ArrowRight', 60);
    await sleep(PICK_GLIDE_MS);
  }
  if (device === 'pad') {
    await pad.tap('down');
    await sleep(200);
    await pad.tap('right');
    await sleep(PICK_GLIDE_MS);
  }
}

/** Passe à l'élément suivant avec l'appareil. */
async function pickNextWith(device, itemsSelector) {
  if (device === 'pad') {
    await pad.tap('down');
  } else if (device === 'keys') {
    await browser.press('ArrowDown', 60);
  } else {
    const next = await browser.inPage(visibleItemCenter, itemsSelector, 2);
    await browser.mouse('mouseMoved', next.x, next.y);
  }
}

/**
 * Les couleurs de référence de l'élément choisi : celles de l'élément marqué s'il est bien celui-là, sinon le fond de
 * l'élément choisi mesuré un instant sans sa classe « is-picked ».
 */
async function restColorsOfPicked(markedColors) {
  if (await browser.inPage(() => document.querySelector('.is-picked')?.dataset.selTest === '1')) {
    return markedColors;
  }
  return browser.inPage(() => {
    const element = document.querySelector('.is-picked');
    if (!element) {
      return null;
    }
    element.classList.remove('is-picked');
    const background = getComputedStyle(element).backgroundColor;
    element.classList.add('is-picked');
    return [background];
  });
}

// ---- Chaque panneau, avec chaque appareil ----
const devices = touch ? ['touch'] : ['mouse', 'keys', 'pad'];
for (const panel of panels) {
  for (const device of devices) {
    await startScenario();
    await goToRoom(panel.room);
    // l'appareil a la main avant d'ouvrir le panneau
    if (device === 'pad') {
      await connectPad();
      await pad.stick(0.3, 0, 120);
    }
    if (device === 'keys') {
      await browser.press('ArrowRight', 40);
    }
    await hit(panel.opener, device);
    if (!(await waitFor(shown, 8000, panel.shown))) {
      check(`${panel.name} (${device}) : le panneau s'ouvre`, false);
      continue;
    }
    await sleep(700);   // le panneau finit de s'ouvrir
    // on marque le deuxième élément visible (ou le premier) pour mesurer ses couleurs au repos
    await browser.inPage((itemsSelector) => {
      const visible = [...document.querySelectorAll(itemsSelector)].filter((element) => element.getBoundingClientRect().width);
      (visible[1] ?? visible[0]).dataset.selTest = '1';
    }, panel.items);
    const markedColors = await colorsAtRest('[data-sel-test="1"]');

    if (device === 'touch') {
      const touchSelection = await readSelection();
      check(`${panel.name} au toucher : aucune pastille`, touchSelection.pastilles === 0, JSON.stringify(touchSelection));
      continue;
    }

    await pickWith(device);
    const selection = await readSelection();
    const restColors = await restColorsOfPicked(markedColors);
    check(
      `${panel.name} (${device}) : une seule pastille, sous l'élément, patte de 30 px, couleurs d'origine, aucun contour`,
      isCleanSelection(selection, restColors),
      JSON.stringify({ v: selection, base: restColors }),
    );

    // elle glisse : l'élément suivant, la même pastille (jamais recréée)
    await browser.inPage(() => {
      window.__pickNode = document.querySelector('.pick');
    });
    await pickNextWith(device, panel.items);
    await sleep(60);   // tout de suite après le changement : c'est là qu'une seconde pastille se verrait
    const samePastille = await browser.inPage(() => {
      return document.querySelector('.pick') === window.__pickNode && document.querySelectorAll('.pick.is-on').length === 1;
    });
    check(
      `${panel.name} (${device}) : en passant à l'élément suivant, la même pastille glisse (jamais recréée, jamais deux)`,
      samePastille,
    );
    await sleep(300);
    await browser.shot(`selector-${panel.name}-${device}-${width}`);
    await browser.key('Escape');
    await sleep(300);
  }
}

if (!touch) {
  // ---- Des allers-retours rapides entre la manette et la souris dans une liste : jamais deux sélections ----
  await startScenario();
  await connectPad();
  await pad.stick(0.3, 0, 120);
  await clickInPage('.hud-room');
  await sleep(400);
  let mostPastilles = 0;
  for (let round = 0; round < 6; round++) {
    await pad.tap(round % 2 ? 'up' : 'down', 60, 60);
    mostPastilles = Math.max(mostPastilles, (await readSelection()).pastilles);
    const item = await browser.inPage((index) => {
      const box = document.querySelectorAll('#room-menu [data-room-go]')[index].getBoundingClientRect();
      return { x: box.x, y: box.y, height: box.height };
    }, round % 5);
    for (let step = 0; step < 4; step++) {
      await browser.mouse('mouseMoved', item.x + 40 + step * 8, item.y + item.height / 2);
      await sleep(16);
    }
    await sleep(60);
    mostPastilles = Math.max(mostPastilles, (await readSelection()).pastilles);
  }
  check(
    'manette et souris en alternance rapide dans la liste : jamais plus d\'une pastille',
    mostPastilles === 1,
    String(mostPastilles),
  );
  await browser.key('Escape');
  await sleep(300);

  // ---- Le bouton foncé « Retour » du jeu de mémoire : atteint depuis les cartes par « haut », ses couleurs inchangées ----
  await startScenario();
  await goToRoom('playroom');
  await connectPad();
  await hit(zoneSelector('playroom', 'table'), 'click');
  await waitFor(shown, 8000, '#arena .arena-level');
  await sleep(800);
  const darkButtonColors = await colorsAtRest('#arena-close');
  await pad.tap('down');
  await sleep(250);
  await pad.tap('up');
  await sleep(PICK_GLIDE_MS);
  const darkSelection = await readSelection();
  check(
    'mémoire : « haut » depuis les cartes atteint le bouton foncé « Retour »',
    darkSelection.cible === 'arena-close',
    JSON.stringify(darkSelection),
  );
  check(
    '« Retour » choisi garde sa couleur foncée (une pastille autour, rien de repeint)',
    isCleanSelection(darkSelection, darkButtonColors),
    JSON.stringify({ vd: darkSelection, dark: darkButtonColors }),
  );
  await browser.shot(`selector-bouton-fonce-${width}`);
  await pad.tap('b');
  await sleep(600);

  // ---- Les activités sont des scènes : Tab sur un aliment du frigo = la lueur de l'objet, aucune pastille ----
  await startScenario();
  await goToRoom('kitchen');
  await hit(zoneSelector('kitchen', 'fridge'), 'click');
  await waitFor(() => {
    return [...document.querySelectorAll('.fridge-panel .food-chip')].some((element) => element.getBoundingClientRect().width);
  }, 8000);
  await sleep(600);
  let foodFocused = null;
  for (let attempt = 0; attempt < 40 && !foodFocused; attempt++) {
    await browser.press('Tab');
    foodFocused = await browser.inPage(() => (document.activeElement?.matches('.fridge-panel .food-chip') ? 1 : 0));
  }
  const foodLook = await browser.inPage(() => ({
    glow: /drop-shadow/.test(getComputedStyle(document.activeElement).filter),
    pastilles: document.querySelectorAll('.pick.is-on').length,
  }));
  check(
    'frigo (Tab) : l\'aliment s\'allume comme un objet de la scène, aucune pastille',
    foodFocused && foodLook.glow && foodLook.pastilles === 0,
    JSON.stringify(foodLook),
  );
}

// ---- Bilan ----
check(
  'aucune erreur JavaScript',
  !browser.errors.filter((error) => !/HTTP 4/.test(error)).length,
  browser.errors.join(' | '),
);
console.log(`selector ${width}x${height}${touch ? ' touch' : ''}: ${results.filter(Boolean).length}/${results.length}`);
browser.close();
process.exit(0);
