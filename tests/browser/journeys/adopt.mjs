// L'adoption (docs/conception/historique-des-decisions.md, maquette 1_selection) : la scène de casting, avec UN SEUL appareil à
// la fois. Ce qui est vérifié :
//   - le compagnon placé devant change (croix / flèches / clic sur un voisin / glissement du doigt) et la plaque le suit
//     (nom, description, point) ;
//   - celui qui est choisi reçoit un prénom dans la plaque (le clavier du jeu à la manette, « Au hasard » à la souris) ;
//   - le serveur a bien le compagnon demandé, avec son prénom.
// Comment : un compte de test neuf (« ad_… »), la page /pet/create jouée avec l'appareil donné.
// Usage : node tests/browser/journeys/adopt.mjs [largeur] [hauteur] [appareil pad|keys|mouse|touch] [espèce] [rm]
import { open, sleep, sql } from '../lib/browser.mjs';
import { installPad, padOf } from '../lib/fake-pad.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const device = process.argv[4] || 'pad';
const wantedSpecies = process.argv[5] || 'rabbit';
const touch = device === 'touch';

// le clavier du jeu en minuscules (resources/js/ui/vkeyboard.js) : les deux premières rangées suffisent pour « momo »
const KEYBOARD_ROWS = [
  ['a', 'z', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['q', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm'],
];
const CHANGE_SETTLE_MS = 350;   // le compagnon suivant s'avance sur la scène
const PLATE_TURN_MS = 700;      // la plaque se retourne vers le prénom

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open({ rm: process.argv.includes('rm') });
await installPad(browser);
const pad = padOf(browser);
await browser.size(width, height, touch);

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

// ---- Préparation : un compte de test sans compagnon, la page d'adoption ----
const username = 'ad_' + Date.now().toString().slice(-7);
await browser.register(username);
await browser.nav('/pet/create', 2800);
if (device === 'pad') {
  await pad.connect();
  await sleep(300);
}

const speciesInFront = () => browser.inPage(() => document.querySelector('.creature.is-current')?.dataset.species);
const nameField = () => browser.ev(`document.getElementById('creator-input').value`);
const textOf = (id) => browser.inPage((elementId) => document.getElementById(elementId).textContent, id);

function readPlate() {
  return browser.inPage(() => ({
    name: document.getElementById('plate-name').textContent,
    dot: document.querySelector('.plate-dots .is-on')?.dataset.dot,
    pick: document.getElementById('creator-pick-label').textContent,
  }));
}

function centerOf(selector) {
  return browser.inPage((target) => {
    const box = document.querySelector(target).getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }, selector);
}

/** Clique sur un élément dans la page (sans passer par la souris). */
function clickInPage(selector) {
  return browser.inPage((target) => {
    document.querySelector(target).click();
  }, selector);
}

/** Un clic ou un toucher bref sur un élément, selon l'appareil. */
async function tap(selector) {
  const point = await centerOf(selector);
  if (touch) {
    await browser.touch('touchStart', point.x, point.y);
    await sleep(50);
    await browser.touch('touchEnd');
  } else {
    await browser.mouse('mouseMoved', point.x, point.y);
    await browser.mouse('mousePressed', point.x, point.y);
    await browser.mouse('mouseReleased', point.x, point.y);
  }
  await sleep(250);
}

/** Entrée, envoyée comme une vraie touche (avec le texte « \r » qu'un formulaire attend pour se soumettre). */
async function pressEnter() {
  await browser.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
    text: '\r',
    unmodifiedText: '\r',
  });
  await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
}

/** Un glissement de doigt horizontal au milieu de l'écran : vers la gauche pour le suivant, vers la droite pour le précédent. */
async function swipe(direction) {
  const swipeY = height * 0.45;
  await browser.touch('touchStart', width * (direction > 0 ? 0.8 : 0.2), swipeY);
  await sleep(40);
  await browser.touch('touchMove', width * (direction > 0 ? 0.3 : 0.7), swipeY);
  await sleep(40);
  await browser.touch('touchEnd');
  await sleep(300);
}

/** Fait avancer le voisin de droite (direction 1) ou de gauche (-1), avec l'appareil du test. */
async function showNeighbour(direction) {
  if (device === 'pad') {
    return pad.tap(direction > 0 ? 'right' : 'left');
  }
  if (device === 'keys') {
    return browser.press(direction > 0 ? 'ArrowRight' : 'ArrowLeft');
  }
  if (device === 'mouse') {
    return tap(`.creature[data-side="${direction}"]`);
  }
  // un doigt glisse sur un téléphone, ou touche un voisin sur un écran large
  const isPhoneLayout = await browser.inPage(() => document.getElementById('creator').classList.contains('is-mobile'));
  if (isPhoneLayout) {
    return swipe(direction);
  }
  return tap(`.creature[data-side="${direction}"]`);
}

/** À la manette, sur le clavier du jeu : déplace la sélection jusqu'à la lettre, puis A. */
async function typeWithPad(text) {
  for (const letter of text) {
    const targetRow = KEYBOARD_ROWS.findIndex((row) => row.includes(letter));
    const targetColumn = KEYBOARD_ROWS[targetRow].indexOf(letter);
    for (let attempt = 0; attempt < 25; attempt++) {
      const [row, column] = await browser.ev('window.__tamaKeyboard.picked');
      if (row === targetRow && column === targetColumn) {
        break;
      }
      if (row !== targetRow) {
        await pad.tap(row < targetRow ? 'down' : 'up', 70, 90);
      } else {
        await pad.tap(column < targetColumn ? 'right' : 'left', 70, 90);
      }
    }
    await pad.tap('a', 70, 110);
  }
}

/** S'exécute dans la page : un message « Bienvenue à la maison » (suivi du prénom s'il est donné) est-il affiché ? */
function welcomeIsShown(name) {
  const expected = new RegExp(`Bienvenue à la maison${name ? ', ' + name : ''}`);
  const messages = [...document.querySelectorAll('.toast, [data-msg]')];
  return messages.some((message) => expected.test(message.textContent));
}

// ---- Vérification de départ : la page présente un compagnon ----
check('le titre parle de compagnon (pas de marque)', /compagnon/.test(await textOf('creator-title')));
const secondStepNow = await browser.inPage(() => {
  const current = document.querySelector('.adopt-steps li.is-now');
  const firstStep = document.querySelector('.adopt-steps li[data-step-of="1"]');
  return current?.dataset.stepOf === '2' && firstStep.classList.contains('is-done');
});
check('les étapes de l\'adoption : la deuxième en cours (le compte est fait)', secondStepNow);
const firstPlate = await readPlate();
const firstInFront = await speciesInFront();
check(
  'au départ, un compagnon est devant et la plaque le présente',
  !!firstInFront && firstPlate.dot === firstInFront && firstPlate.name.length > 3 && /^Choisir /.test(firstPlate.pick),
  JSON.stringify({ firstInFront, firstPlate }),
);
await browser.shot(`adopt-${device}-choose-${width}`);

// ---- 1. Changer le compagnon placé devant jusqu'à l'espèce voulue ----
const speciesOrder = await browser.inPage(() => {
  return [...document.querySelectorAll('.creature')].map((creature) => creature.dataset.species);
});
let moves = 0;
for (let attempt = 0; attempt < 8; attempt++) {
  if ((await speciesInFront()) === wantedSpecies) {
    break;
  }
  const direction = speciesOrder.indexOf(wantedSpecies) > speciesOrder.indexOf(await speciesInFront()) ? 1 : -1;
  await showNeighbour(direction);
  moves++;
  await sleep(CHANGE_SETTLE_MS);
}
const chosenPlate = await readPlate();
check(
  `${device} : le compagnon voulu (${wantedSpecies}) s'avance, la plaque le suit`,
  (await speciesInFront()) === wantedSpecies && chosenPlate.dot === wantedSpecies,
  JSON.stringify({ front: await speciesInFront(), chosenPlate, moves }),
);
const creatorStep = () => browser.ev(`document.getElementById('creator').dataset.step`);
check('changer ne choisit pas (on reste au choix)', (await creatorStep()) === 'choose');
// les autres attendent avec leurs propres couleurs (jamais grisés comme un bouton désactivé)
const neighboursInColour = await browser.inPage(() => {
  return [...document.querySelectorAll('.creature:not(.is-current)')].every((creature) => {
    const style = getComputedStyle(creature);
    return (style.filter === 'none' && +style.opacity >= 0.85) || style.opacity === '0';
  });
});
check('les voisins gardent leurs couleurs (ni grisés ni effacés)', neighboursInColour);

// celui qui s'avance se présente à SA façon (un geste de son espèce, le visage joyeux) : mesuré sur un changement tout frais.
// Sur un petit téléphone, les voisins ne sont pas affichés : on ne peut pas cliquer dessus.
if (!touch || width > 600) {
  const otherSpecies = speciesOrder[(speciesOrder.indexOf(wantedSpecies) + 1) % speciesOrder.length];
  await clickInPage(`.creature[data-species=${otherSpecies}]`);
  await sleep(250);
  const mood = await browser.inPage((speciesName) => {
    return document.querySelector(`.creature[data-species=${speciesName}] svg.pet-svg`).dataset.mood;
  }, otherSpecies);
  const reduced = await browser.ev(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
  check('celui qui s\'avance se présente (son geste, visage joyeux)', mood === 'happy' || reduced, mood);
  await clickInPage(`.creature[data-species=${wantedSpecies}]`);
  await sleep(500);
}

// ---- 2. Le choisir ----
if (device === 'pad') {
  // si la sélection de la manette n'est pas sur un compagnon, un cran vers le bas d'abord (comme la version précédente)
  const focusOnCreature = await browser.ev('document.activeElement?.dataset?.species ? 1 : 0');
  if (!focusOnCreature) {
    await pad.tap('down');
  }
  await pad.tap('a');
} else if (device === 'keys') {
  await pressEnter();
} else if (device === 'mouse') {
  await tap('#creator-pick');
} else {
  await tap('.creature.is-current');
}
const nameStepReached = await waitFor(() => document.getElementById('creator').dataset.step === 'name', 4000);
check(`${device} : choisi, place au prénom`, nameStepReached);
await sleep(PLATE_TURN_MS);
check('la plaque dit quel compagnon on nomme', (await textOf('plate-kind')) === chosenPlate.name);
const thirdStepNow = await browser.inPage(() => document.querySelector('.adopt-steps li.is-now')?.dataset.stepOf);
check('les étapes : la troisième en cours (son prénom)', thirdStepNow === '3');

// ---- 3. Son prénom ----
let petName = '';
if (device === 'pad') {
  check('manette : le champ du prénom est choisi', await waitFor(() => document.activeElement?.id === 'creator-input', 2000));
  check(
    'manette : le clavier du jeu vient tout seul, la manette est sur ses touches',
    await waitFor(() => window.__tamaKeyboard.isOpen() && !!window.__tamaKeyboard.picked, 2000),
  );
  const fieldAboveKeyboard = await waitFor(() => {
    const field = document.getElementById('creator-input').getBoundingClientRect();
    const keyboard = document.getElementById('vkb').getBoundingClientRect();
    return field.bottom <= keyboard.top + 1 && field.top >= 0;
  }, 1500);
  check('la plaque glisse au-dessus du clavier, le champ reste visible', fieldAboveKeyboard);
  await typeWithPad('momo');
  petName = 'momo';
  check('manette : le prénom est écrit', (await nameField()) === petName);
  await browser.shot(`adopt-${device}-name-${width}`);
  await pad.tap('menu');   // « Valider » : c'est le dernier champ, le formulaire est envoyé
} else if (device === 'keys') {
  for (const letter of 'Lulu') {
    await browser.key(letter);
  }
  petName = 'Lulu';
  await browser.shot(`adopt-${device}-name-${width}`);
  await pressEnter();
} else if (device === 'mouse') {
  await tap('#creator-random');
  petName = await nameField();
  check('« Au hasard » propose un prénom', petName.length >= 2, petName);
  await tap('#creator-random');
  const secondName = await nameField();
  check('« Au hasard » en propose un autre', secondName !== petName && secondName.length >= 2, `${petName} -> ${secondName}`);
  petName = secondName;
  const kindBelow = await textOf('plate-kind-sub');
  check(
    'le prénom s\'écrit en grand sur la plaque, l\'espèce dessous',
    (await textOf('plate-kind')) === petName && /^(le|la) /.test(kindBelow),
  );
  await browser.shot(`adopt-${device}-name-${width}`);
  await tap('#creator-adopt');
} else {
  await tap('#creator-input');
  if (!(await browser.ev('window.__tamaKeyboard?.isOpen()'))) {
    await tap('.casting-plate [data-vkb-optin]');
  }
  const gameKeyboardOnly = await browser.inPage(() => {
    const inputMode = document.getElementById('creator-input').getAttribute('inputmode');
    return window.__tamaKeyboard.isOpen() && inputMode === 'none';
  });
  check('toucher : le choix discret donne le clavier du jeu, celui du téléphone est retenu', gameKeyboardOnly);
  for (const letter of 'nino') {
    await tap(`.vkb-key[data-key="${letter}"]`);
  }
  petName = 'nino';
  await browser.shot(`adopt-${device}-name-${width}`);
  await tap('.vkb-key[data-key="enter"]');
}

// ---- Vérification : le jeu s'ouvre, l'accueil une seule fois, le serveur a le bon compagnon ----
check(
  `${device} : l'adoption aboutit, le jeu s'ouvre`,
  await waitFor(() => location.pathname === '/game', 8000),
  await browser.ev('location.pathname'),
);
const welcomed = await waitFor(welcomeIsShown, 4000, petName);
check('la maison l\'accueille une fois : « Bienvenue à la maison » avec son prénom', welcomed);
await browser.nav('/game', 2500);
check('l\'accueil ne revient pas à la visite suivante', !(await browser.inPage(welcomeIsShown, '')));
const savedPet = sql(`select concat(species, ':', name) from pets `
  + `where user_id=(select id from users where username='${username}') and is_alive=1;`);
check('le serveur a le compagnon choisi avec son prénom', savedPet === `${wantedSpecies}:${petName}`, savedPet);

// ---- Bilan ----
const errors = [...new Set(browser.errors)].filter((error) => !/HTTP 4/.test(error));
check('aucune erreur JavaScript', errors.length === 0, JSON.stringify(errors));

console.log(`adopt ${width}x${height} ${device} ${wantedSpecies}: ${results.filter(Boolean).length}/${results.length}`);
browser.close();
process.exit(0);
