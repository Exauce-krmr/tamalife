// L'entrée du site (docs/conception/refonte-experience.md §12 et §3.4, étape 3), avec UN SEUL appareil à la fois (la manette
// seule, le clavier seul, la souris, un doigt). Ce qui est vérifié :
//   - les deux chemins (« Adopter », « Retrouver ») ; les cartes s'ouvrent et s'échangent SUR PLACE (aucune page chargée) ;
//   - les trois étapes de l'adoption ;
//   - l'écriture : avec la manette, le clavier du jeu vient tout seul, reste ouvert d'un champ à l'autre, n'est jamais
//     reconstruit ; rien ne saute ;
//   - les erreurs sont dites dans la carte, le pseudo est gardé ; un mot de passe n'est montré que sur demande (l'œil) ;
//   - sur un téléphone, jamais deux claviers à la fois.
// Comment : un compte de test neuf (« en… », lettres seulement pour être tapé facilement au clavier du jeu).
// Usage : node tests/browser/journeys/entry.mjs [largeur] [hauteur] [appareil pad|keys|mouse|touch]
import { open, sleep, sql } from '../lib/browser.mjs';
import { installPad, padOf } from '../lib/fake-pad.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const device = process.argv[4] || 'pad';
const touch = device === 'touch';

const PASSWORD = 'mochi_doux';
// le clavier du jeu en minuscules (resources/js/ui/vkeyboard.js), rangée par rangée
const KEYBOARD_ROWS = [
  ['a', 'z', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['q', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm'],
  ['shift', 'w', 'x', 'c', 'v', 'b', 'n', '_', '-', 'back'],
  ['plane', '.', '@', 'space', 'enter'],
];
// le passage d'une carte à l'autre : la hauteur glisse ; plus de 40 px d'une image à l'autre se verrait comme un saut
const MAX_HEIGHT_JUMP_PX = 40;
const CARD_SWITCH_MS = 700;

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();
await installPad(browser);
const pad = padOf(browser);
await browser.size(width, height, touch);

/** Attend qu'une condition, exécutée dans la page, devienne vraie, et rend true (ou false si le délai est écoulé). */
async function waitFor(pageCondition, timeoutMs = 6000, ...args) {
  for (let elapsed = 0; elapsed < timeoutMs; elapsed += 100) {
    if (await browser.inPage(pageCondition, ...args)) {
      return true;
    }
    await sleep(100);
  }
  return false;
}

// un pseudo fait de lettres seulement : les chiffres de l'heure deviennent a, b, c…
const digitsToLetters = (number) => [...String(number)].map((digit) => 'abcdefghij'[+digit]).join('');
const username = 'en' + digitsToLetters(Date.now().toString().slice(-7));

function readKeyboard() {
  return browser.inPage(() => ({
    open: window.__tamaKeyboard?.isOpen() ?? false,
    picked: window.__tamaKeyboard?.picked ?? null,
  }));
}

const fieldValue = (selector) => browser.inPage((target) => document.querySelector(target).value, selector);
const pathname = () => browser.ev('location.pathname');
const activeId = () => browser.ev('document.activeElement?.id');
/** Le marqueur posé dans la page : s'il est encore là, aucune nouvelle page n'a été chargée. */
const stillSamePage = () => browser.ev('window.__samePage === true');
const markPage = () => browser.inPage(() => {
  window.__samePage = true;
});
const sameKeyboardNode = () => browser.ev('window.__tamaKeyboard?.node === window.__vkbNode');
const errorText = () => browser.inPage(() => document.querySelector('.entry-error')?.textContent || '');
const errorShown = () => !!document.querySelector('.entry-error');
const keyboardIsOpen = () => window.__tamaKeyboard?.isOpen();
const inputModeOf = (selector) => browser.inPage((target) => document.querySelector(target).getAttribute('inputmode'), selector);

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

async function pressEscape() {
  await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
}

function centerOf(selector) {
  return browser.inPage((target) => {
    const element = document.querySelector(target);
    element.scrollIntoView({ block: 'nearest' });
    const box = element.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }, selector);
}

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
    await sleep(40);
    await browser.touch('touchEnd');
  } else {
    await browser.mouse('mouseMoved', point.x, point.y);
    await browser.mouse('mousePressed', point.x, point.y);
    await browser.mouse('mouseReleased', point.x, point.y);
  }
  await sleep(120);
}

function keyboardPosition(letter) {
  for (let row = 0; row < KEYBOARD_ROWS.length; row++) {
    const column = KEYBOARD_ROWS[row].indexOf(letter);
    if (column >= 0) {
      return [row, column];
    }
  }
  return null;
}

/** À la manette, sur le clavier du jeu : déplace la sélection jusqu'à la lettre, puis A. */
async function typeLetterWithPad(letter) {
  const [targetRow, targetColumn] = keyboardPosition(letter);
  for (let attempt = 0; attempt < 30; attempt++) {
    const { picked } = await readKeyboard();
    if (!picked) {
      // la manette n'est pas encore sur les touches : A sur le champ l'y amène
      await pad.tap('a', 70, 120);
      continue;
    }
    const [row, column] = picked;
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

/** Écrit un texte, comme le fait chaque appareil. */
async function write(text) {
  for (const letter of text) {
    if (device === 'keys' || device === 'mouse') {
      await browser.key(letter);
    } else if (device === 'pad') {
      await typeLetterWithPad(letter);
    } else {
      await tap(`.vkb-key[data-key="${letter}"]`);
    }
  }
}

/** S'exécute dans la page : la direction de la croix qui mène du champ choisi vers le champ voulu. */
function directionToward(selector) {
  if (window.__tamaKeyboard.picked) {
    return 'up';   // la manette est sur les touches : on remonte vers le formulaire
  }
  const current = document.activeElement.getBoundingClientRect();
  const target = document.querySelector(selector).getBoundingClientRect();
  // (sur un téléphone couché, les deux mots de passe sont côte à côte : gauche / droite entre eux)
  if (Math.abs(target.top - current.top) < 10) {
    return target.left < current.left ? 'left' : 'right';
  }
  return target.top < current.top ? 'up' : 'down';
}

/** S'exécute dans la page : le champ voulu est-il choisi (et la manette hors des touches) ? */
function fieldIsChosen(selector, keysMustBeLeft) {
  const chosen = document.activeElement?.matches(selector);
  return keysMustBeLeft ? chosen && !window.__tamaKeyboard.picked : chosen;
}

/** Met la sélection (et l'écriture) sur un champ, comme le fait chaque appareil. */
async function chooseField(selector) {
  if (device === 'pad') {
    // comme un joueur : on remonte des touches vers le formulaire, puis haut / bas jusqu'au champ ; jamais par Valider
    for (let attempt = 0; attempt < 12; attempt++) {
      if (await browser.inPage(fieldIsChosen, selector, true)) {
        break;
      }
      await pad.tap(await browser.inPage(directionToward, selector), 70, 140);
    }
    await pad.tap('a', 70, 200);   // A sur le champ : la manette passe sur les touches, on écrit
    return;
  }
  if (device === 'keys') {
    for (let attempt = 0; attempt < 14; attempt++) {
      if (await browser.inPage(fieldIsChosen, selector, false)) {
        break;
      }
      await browser.press('Tab');
    }
    return;
  }
  await tap(selector);
}

/** Envoie le formulaire depuis le dernier champ, comme le fait chaque appareil. */
async function submitForm() {
  if (device === 'pad') {
    await pad.tap('menu');
  } else if (device === 'touch') {
    await tap('.vkb-key[data-key="enter"]');
  } else {
    await pressEnter();
  }
}

/** Rebranche la manette (une nouvelle visite) et descend sur le premier champ : le clavier du jeu doit venir tout seul. */
async function reconnectPadOnFirstField() {
  await pad.disconnect();
  await sleep(150);
  await pad.connect();
  await sleep(300);
  await pad.tap('down');
  await waitFor(keyboardIsOpen, 2000);
}

/** Au doigt : touche le champ, et prend le clavier du jeu s'il n'est pas déjà ouvert (le choix est gardé pendant la visite). */
async function touchFieldWithGameKeyboard(selector) {
  await tap(selector);
  if (!(await readKeyboard()).open) {
    await tap('#panel-login [data-vkb-optin]');
  }
  await sleep(300);
}

/** Met la sélection sur un champ de la connexion, selon l'appareil. */
async function chooseLoginField(selector) {
  if (device === 'pad') {
    await reconnectPadOnFirstField();
  } else if (device === 'touch') {
    await touchFieldWithGameKeyboard(selector);
  } else {
    await chooseField(selector);
  }
}

function logout() {
  return browser.inPage(async () => {
    const token = document.querySelector('meta[name=csrf-token]').content;
    await fetch('/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ _token: token }),
    });
  });
}

// ---- 1. L'entrée : deux chemins qui disent ce qu'ils font ----
await browser.nav('/', 2500);
if (device === 'pad') {
  await pad.connect();
  await sleep(300);
}
await markPage();
const paths = await browser.inPage(() => {
  return [...document.querySelectorAll('.entry-path')].map((path) => {
    return path.querySelector('b').textContent + ' | ' + path.querySelector('.entry-path-text span').textContent;
  });
});
check(
  'deux chemins qui disent ce qu\'ils font',
  paths.length === 2 && /Adopter mon compagnon/.test(paths[0]) && /compte/.test(paths[0])
    && /Retrouver mon compagnon/.test(paths[1]),
  JSON.stringify(paths),
);
const petUncovered = await browser.inPage(() => {
  const pet = document.querySelector('.entry-pet .pet-svg').getBoundingClientRect();
  const pathsBox = document.querySelector('.entry-paths').getBoundingClientRect();
  return pet.bottom <= pathsBox.top + 4 || pet.right <= pathsBox.left || pet.left >= pathsBox.right;
});
check('aucun chemin ne couvre le compagnon', petUncovered);

// « Adopter » s'ouvre sur place
if (device === 'pad') {
  await pad.tap('down');
  await pad.tap('a');
} else if (device === 'keys') {
  for (let attempt = 0; attempt < 6; attempt++) {
    if (await browser.ev(`document.activeElement?.matches('.entry-path.is-main')`)) {
      break;
    }
    await browser.press('Tab');
  }
  await pressEnter();
} else {
  await tap('.entry-path.is-main');
}
await sleep(500);
const registerPanelShown = await browser.ev(`!document.getElementById('panel-register').hidden`);
check(
  '« Adopter » ouvre la carte sur place (aucune page chargée), l\'adresse suit',
  await stillSamePage() && (await pathname()) === '/register' && registerPanelShown,
);
const threeStepsFirstNow = await browser.inPage(() => {
  const current = document.querySelector('#panel-register .adopt-steps li.is-now');
  return current?.dataset.stepOf === '1' && document.querySelectorAll('#panel-register .adopt-steps li').length === 3;
});
check('la carte montre les trois étapes, la première en cours', threeStepsFirstNow);
check('aucune icône de clavier dans les champs', (await browser.ev(`document.querySelectorAll('.field-kb').length`)) === 0);

// ---- 2. Passer à « Retrouver » puis revenir : sur place, la hauteur de la carte glisse ----
// la hauteur de la carte est relevée à chaque image (40 images) pendant le changement
await browser.inPage(() => {
  window.__h = [];
  const sample = () => {
    const stack = document.querySelector('.entry-stack');
    window.__h.push(Math.round(stack.getBoundingClientRect().height));
    if (window.__h.length < 40) {
      requestAnimationFrame(sample);
    }
  };
  sample();
});
await clickInPage('[data-entry-switch=login]');
await sleep(CARD_SWITCH_MS);
const cardHeights = await browser.ev('window.__h');
const heightJumps = cardHeights.slice(1).map((cardHeight, index) => Math.abs(cardHeight - cardHeights[index]));
const biggestJump = Math.max(...heightJumps);
// la hauteur de l'écran ou, avec le clavier du jeu ouvert (une manette sur un écran bas), la place au-dessus de lui
const availableHeight = await browser.inPage(() => {
  if (window.__tamaKeyboard?.isOpen()) {
    return Math.round(document.getElementById('vkb').getBoundingClientRect().top);
  }
  return innerHeight;
});
const heightChanged = cardHeights[0] !== cardHeights.at(-1);
const alreadyFullHeight = cardHeights[0] >= availableHeight - 40;
check(
  'connexion : sur place, la carte change de hauteur en glissant (ou garde la hauteur de l\'écran, sur un écran bas) '
    + `(aucun saut de plus de ${MAX_HEIGHT_JUMP_PX} px d'une image à l'autre)`,
  await stillSamePage() && (await pathname()) === '/login' && biggestJump <= MAX_HEIGHT_JUMP_PX
    && (heightChanged || alreadyFullHeight),
  JSON.stringify({ de: cardHeights[0], a: cardHeights.at(-1), saut: biggestJump }),
);
await clickInPage('[data-entry-switch=register]');
await sleep(CARD_SWITCH_MS);
check('retour à l\'inscription, sur place', await stillSamePage() && (await pathname()) === '/register');

// ---- 3. Écrire : le compte ----
await browser.inPage(() => {
  window.__vkbOpens = 0;
  window.__vkbCloses = 0;
});
if (device === 'pad') {
  // le premier champ est choisi : le clavier est venu tout seul, la manette est sur ses touches
  if ((await activeId()) !== 'register-username') {
    await pad.tap('down');
  }
  await waitFor(keyboardIsOpen, 2000);
  const keyboard = await readKeyboard();
  check(
    'manette : le champ choisi, le clavier vient tout seul, la manette est sur ses touches',
    keyboard.open && !!keyboard.picked,
    JSON.stringify(keyboard),
  );
  // on surveille le clavier : rangées ajoutées (il serait reconstruit), ouvertures et fermetures (il clignoterait)
  await browser.inPage(() => {
    window.__vkbNode = window.__tamaKeyboard.node;
    window.__rowsAdded = 0;
    const isRow = (node) => node.nodeType === 1 && node.classList.contains('vkb-row');
    new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        window.__rowsAdded += [...mutation.addedNodes].filter(isRow).length;
      }
    }).observe(window.__vkbNode, { childList: true });
    new MutationObserver(() => {
      if (window.__tamaKeyboard.isOpen()) {
        window.__vkbOpens++;
      } else {
        window.__vkbCloses++;
      }
    }).observe(window.__vkbNode, { attributes: true, attributeFilter: ['class'] });
  });
} else if (device === 'touch') {
  await tap('#register-username');
  check(
    'toucher : le champ ouvre le clavier du téléphone, celui du jeu reste fermé',
    !(await readKeyboard()).open && (await inputModeOf('#register-username')) !== 'none',
  );
  const oneDiscreetChoice = await browser.inPage(() => {
    const links = [...document.querySelectorAll('#panel-register [data-vkb-optin]')];
    return links.length === 1 && getComputedStyle(links[0]).display !== 'none';
  });
  check('toucher : un seul choix discret « Écrire avec le clavier de TamaLife » sous le formulaire', oneDiscreetChoice);
  await tap('#panel-register [data-vkb-optin]');
  await sleep(400);
  check(
    'toucher : le clavier du jeu au lieu de celui du téléphone (jamais les deux)',
    (await readKeyboard()).open && (await inputModeOf('#register-username')) === 'none',
  );
  await browser.inPage(() => {
    window.__vkbNode = window.__tamaKeyboard.node;
  });
} else {
  await chooseField('#register-username');
}
if (device !== 'pad' && device !== 'touch') {
  check(`${device} : on tape directement, le clavier du jeu ne vient pas`, !(await readKeyboard()).open);
}

await write(username);
check('le pseudo est écrit', (await fieldValue('#register-username')) === username, await fieldValue('#register-username'));
await chooseField('#register-password');
await write(PASSWORD);
if (device === 'pad' || device === 'touch') {
  const closes = await browser.ev('window.__vkbCloses ?? 0');
  const rowsAdded = await browser.ev('window.__rowsAdded ?? 0');
  check(
    'changer de champ : le même clavier, jamais fermé ni rouvert, jamais reconstruit',
    await sameKeyboardNode() && (await readKeyboard()).open && closes === 0 && rowsAdded === 0,
    JSON.stringify({ closes: await browser.ev('window.__vkbCloses'), rows: await browser.ev('window.__rowsAdded') }),
  );
}
const passwordType = await browser.ev(`document.querySelector('#register-password').type`);
check('le mot de passe est masqué', passwordType === 'password');
await chooseField('#register-username');
if (device === 'pad') {
  const writingField = await browser.ev('window.__tamaKeyboard.field?.id');
  check(
    'revenir au premier champ : le clavier reste ouvert, il écrit là',
    (await readKeyboard()).open && writingField === 'register-username',
  );
}
await chooseField('#register-password_confirm');
await write(PASSWORD);
if (device === 'pad') {
  await browser.shot(`entry-pad-confirm-${width}x${height}`);
  // le champ où l'on écrit reste au-dessus du clavier
  const fieldAboveKeyboard = await browser.inPage(() => {
    const field = document.querySelector('#register-password_confirm').getBoundingClientRect();
    const keyboard = document.getElementById('vkb').getBoundingClientRect();
    return field.bottom <= keyboard.top + 1 && field.top >= 0;
  });
  check('manette : le champ écrit est au-dessus du clavier, rien ne le cache', fieldAboveKeyboard);
  await browser.shot(`entry-${device}-clavier-${width}`);
} else if (device === 'touch') {
  await browser.shot(`entry-${device}-clavier-${width}`);
} else {
  await browser.shot(`entry-${device}-${width}`);
}
await submitForm();   // depuis le dernier champ : « Valider » à la manette, Entrée du clavier du jeu au doigt, Entrée sinon
const onAdoptionPage = await waitFor(() => location.pathname === '/pet/create', 8000);
const secondStepNow = onAdoptionPage
  && await waitFor(() => document.querySelector('.adopt-steps li.is-now')?.dataset.stepOf === '2', 3000);
check('le compte est créé : l\'adoption continue (étape 2, le compagnon)', secondStepNow, await pathname());
check('le compte existe sur le serveur', sql(`select count(*) from users where username='${username}';`) === '1');

// ---- 4. Se déconnecter, puis « Retrouver mon compagnon », d'abord avec un mauvais mot de passe ----
await logout();
await browser.nav('/login', 2500);
await chooseLoginField('#login-username');
await write(username);
await chooseField('#login-password');
await write('mauvais');
await submitForm();
await waitFor(errorShown, 6000);
check('mauvais mot de passe : l\'erreur est dite dans la carte, en mots simples', /incorrect/.test(await errorText()));
check('le pseudo est gardé, rien à retaper', (await fieldValue('#login-username')) === username);
await browser.shot(`entry-erreur-${device}-${width}`);

await chooseLoginField('#login-password');
check('après l\'erreur, le mot de passe est le champ choisi', (await activeId()) === 'login-password', await activeId());
await write(PASSWORD);
await submitForm();
check(
  'la connexion aboutit',
  await waitFor(() => location.pathname === '/pet/create' || location.pathname === '/game', 8000),
  await pathname(),
);

// ---- 5. Un pseudo déjà pris ; l'œil du mot de passe ----
await logout();
await browser.nav('/register', 2000);
await browser.inPage((name, password) => {
  document.querySelector('#register-username').value = name;
  document.querySelector('#register-password').value = password;
  document.querySelector('#register-password_confirm').value = password;
  document.getElementById('panel-register').requestSubmit();
}, username, PASSWORD);
await waitFor(errorShown, 6000);
check(
  'pseudo déjà pris : l\'erreur est dans la carte, le pseudo est gardé',
  /déjà pris/.test(await errorText()) && (await fieldValue('#register-username')) === username,
);
// la page a été rechargée par le serveur avec son erreur : son script doit être prêt avant de toucher l'œil (vu une fois sous
// la charge de trois navigateurs : le clic arrivait avant que l'écouteur soit posé)
await waitFor(() => !!document.querySelector('.entry.is-ready'), 4000);
await browser.inPage((password) => {
  document.querySelector('#register-password').value = password;
  document.querySelector('#panel-register .field.is-secret .field-eye').click();
}, PASSWORD);
await sleep(120);
const typeAfterFirstClick = await browser.ev(`document.querySelector('#register-password').type`);
const typeAfterSecondClick = await browser.inPage(() => {
  document.querySelector('#panel-register .field.is-secret .field-eye').click();
  return document.querySelector('#register-password').type;
});
check('l\'œil montre le mot de passe, puis le cache', typeAfterFirstClick === 'text' && typeAfterSecondClick === 'password');

// ---- 6. Échap : la carte se ferme sur place, retour aux deux chemins ----
await markPage();
await pressEscape();
await sleep(500);
const cardClosed = await browser.inPage(() => !document.getElementById('entry').classList.contains('has-panel'));
check(
  'Échap : la carte se ferme sur place, les deux chemins reviennent',
  await stillSamePage() && (await pathname()) === '/' && cardClosed,
);

// ---- Bilan ----
const errors = [...new Set(browser.errors)].filter((error) => !/HTTP 4/.test(error));
check('aucune erreur JavaScript', errors.length === 0, JSON.stringify(errors));

console.log(`entry ${width}x${height} ${device}: ${results.filter(Boolean).length}/${results.length}`);
browser.close();
process.exit(0);
