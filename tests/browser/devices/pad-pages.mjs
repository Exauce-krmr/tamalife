// Les autres pages, avec une manette (simulée) seulement. Ce qui est vérifié :
//   - l'adoption depuis le début (choisir, un prénom « Au hasard », adopter) ;
//   - la boutique (choisir et acheter, onglets avec LB / RB, défilement au stick droit, retour, le chemin de la maison) ;
//   - le sac : installer une décoration ; le sac, l'album, l'ancienne adresse de l'historique se parcourent ;
//   - la page des commandes dessine les symboles de la manette utilisée (Xbox ou PlayStation).
// Comment : un compte de test « pp_… » ; les pièces et l'achat d'un tapis sont posés directement (base, requête du site).
// Usage : node tests/browser/devices/pad-pages.mjs [largeur] [hauteur] [ps]
import { open, sleep, sql } from '../lib/browser.mjs';
import { installPad, padOf, padState, XBOX, DUALSENSE } from '../lib/fake-pad.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const padModel = process.argv[4] === 'ps' ? DUALSENSE : XBOX;
const isPlayStation = padModel === DUALSENSE;

// les huit directions de la croix, rangées par angle (en huitièmes de tour, 0 = droite, 2 = bas)
const DIRECTIONS_BY_ANGLE = {
  0: ['right'],
  1: ['down', 'right'],
  2: ['down'],
  3: ['down', 'left'],
  4: ['left'],
  '-4': ['left'],
  '-3': ['up', 'left'],
  '-2': ['up'],
  '-1': ['up', 'right'],
};

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();
await installPad(browser);
const pad = padOf(browser);
const username = 'pp_' + Date.now().toString().slice(-6);
const userIdQuery = `(select id from users where username='${username}')`;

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

const pathIs = (path) => location.pathname === path;

/** Branche la manette (chaque page chargée a besoin d'une nouvelle connexion de la fausse manette). */
async function connectPad() {
  await pad.connect(padModel);
  await sleep(250);
}

const isSelected = (selector) => browser.inPage((target) => {
  return !!document.querySelector('[data-pad-focus]')?.matches(target);
}, selector);
const coins = () => +sql(`select coins from users where username='${username}';`);

/** S'exécute dans la page : l'écart entre l'élément choisi et la cible, « hit » si c'est elle, null si elle n'existe pas. */
function offsetToward(selector) {
  const target = document.querySelector(selector);
  const focused = document.querySelector('[data-pad-focus]');
  if (!target) {
    return null;
  }
  if (focused && focused.matches(selector)) {
    return 'hit';
  }
  const from = (focused || document.body).getBoundingClientRect();
  const to = target.getBoundingClientRect();
  return {
    dx: (to.left + to.width / 2) - (from.left + from.width / 2),
    dy: (to.top + to.height / 2) - (from.top + from.height / 2),
  };
}

/** Comme un joueur qui voit le bouton et pousse vers lui, pas à pas (8 directions), jusqu'à ce qu'il soit choisi. */
async function aim(selector, maxSteps = 30) {
  for (let step = 0; step < maxSteps; step++) {
    const offset = await browser.inPage(offsetToward, selector);
    if (offset === 'hit') {
      return true;
    }
    if (!offset) {
      return false;
    }
    const angle = Math.round(Math.atan2(offset.dy, offset.dx) / (Math.PI / 4));
    const buttons = DIRECTIONS_BY_ANGLE[angle];
    for (const button of buttons) {
      await pad.down(button);
    }
    await sleep(90);
    for (const button of buttons) {
      await pad.up(button);
    }
    await sleep(160);
  }
  return isSelected(selector);
}

/** Avance dans une direction jusqu'à ce que la sélection corresponde (au plus `maxSteps` pas), comme un joueur qui cherche. */
async function seek(direction, selector, maxSteps = 25) {
  for (let step = 0; step < maxSteps; step++) {
    if (await isSelected(selector)) {
      return true;
    }
    await pad.tap(direction, 80, 120);
  }
  return isSelected(selector);
}

await browser.size(width, height);
await browser.register(username);

// ---- L'adoption, depuis le début, à la manette seulement ----
await browser.nav('/pet/create', 2500);
await connectPad();
await pad.tap('right');
let padInfo = await padState(browser);
check('adoption : le premier pas choisit un compagnon', /creature/.test(String(padInfo.focus)), JSON.stringify(padInfo));
// le compagnon atteint s'avance (le casting) : confirmer le choisit
await pad.tap('right');
await pad.tap('a');
check(
  'adoption : confirmer le choisit (étape du prénom)',
  await waitFor(() => document.getElementById('creator').dataset.step === 'name', 4000),
);
await sleep(900);   // la plaque se retourne vers le prénom
// le prénom est choisi et le clavier du jeu est venu tout seul (la manette sur ses touches) : « haut » quitte les touches.
// « Au hasard » est un bouton de la plaque, pour tous les appareils (aucune touche cachée)
check(
  'adoption : le clavier du jeu est venu tout seul sur le prénom',
  await waitFor(() => window.__tamaKeyboard?.isOpen() && !!window.__tamaKeyboard.picked, 2000),
);
for (let step = 0; step < 4; step++) {
  if (await isSelected('#creator-random, #creator-adopt')) {
    break;
  }
  await pad.tap('up');
}
check('adoption : le bouton « Au hasard » est atteint', await aim('#creator-random', 8));
await pad.tap('a');
const petName = await browser.ev(`document.getElementById('creator-input').value`);
check('adoption : « Au hasard » propose un prénom (aucun clavier nécessaire)', petName.length >= 2, petName);
check('adoption : le bouton « Adopter » est atteint', await aim('#creator-adopt', 8));
await pad.tap('a');
check('adoption : confirmer adopte, le jeu s\'ouvre', await waitFor(pathIs, 8000, '/game'));
const savedSpecies = sql(`select species from pets where user_id=${userIdQuery};`);
const savedName = sql(`select name from pets where user_id=${userIdQuery};`);
check(
  'adoption : le compagnon existe sur le serveur avec le prénom proposé',
  !!savedSpecies && savedName === petName,
  savedSpecies,
);

// ---- La boutique : choisir et acheter, les onglets, le défilement, le retour ----
sql(`update users set coins=200 where username='${username}';`);
await browser.nav('/game', 2500);
await browser.nav('/shop', 2500);
await connectPad();
await pad.tap('down');
padInfo = await padState(browser);
check('boutique : le premier pas choisit quelque chose de la page', !!padInfo.focus, JSON.stringify(padInfo));
check('boutique : les boutons « Acheter » sont atteints avec les directions', await seek('down', '[data-buy]', 20));
const coinsBefore = coins();
await pad.tap('a');
await sleep(1200);   // la réponse du serveur
const coinsAfter = coins();
check('boutique : confirmer achète (le serveur prend les pièces)', coinsAfter < coinsBefore, `${coinsBefore} -> ${coinsAfter}`);

// la boutique est un lieu du jeu : ses sections sont des onglets (resources/js/pages/place.js), LB / RB passent de l'un à l'autre
const selectedTab = () => browser.inPage(() => document.querySelector('.place-tab[aria-selected="true"]')?.dataset.tab);
const firstTab = await selectedTab();
await pad.tap('rb');
await sleep(500);
const nextTab = await selectedTab();
const selectionInToys = await browser.inPage(() => {
  return !!document.getElementById('jouets').contains(document.activeElement) || document.activeElement.dataset.tab === 'jouets';
});
check(
  'boutique : RB passe à l\'onglet suivant, la sélection dedans',
  firstTab === 'consommables' && nextTab === 'jouets' && selectionInToys,
  `${firstTab} -> ${nextTab}`,
);
await pad.tap('lb');
await sleep(500);
const previousTab = await selectedTab();
check('boutique : LB revient à l\'onglet précédent', previousTab === 'consommables', `${nextTab} -> ${previousTab}`);
const panelScroll = () => browser.ev(`document.querySelector('.place-panel').scrollTop`);
const scrollBefore = await panelScroll();
await pad.stick(0, 1, 600, 'r');   // le stick droit poussé vers le bas pendant 0,6 s
const scrollAfter = await panelScroll();
check(
  'boutique : le stick droit fait défiler le panneau du lieu',
  scrollAfter > scrollBefore + 50,
  `${scrollBefore} -> ${scrollAfter}`,
);
await pad.tap('menu');
padInfo = await padState(browser);
const homeSelected = await browser.ev(`!!document.activeElement.closest('.place-home')`);
check('un lieu : le bouton Menu choisit le chemin de la maison', homeSelected, padInfo.active);
await pad.tap('b');
check('une page sans rien d\'ouvert : retour ramène à la page précédente (le jeu)', await waitFor(pathIs, 5000, '/game'));

// ---- Le sac : installer une décoration à la manette ----
await browser.nav('/shop', 2000);
// le tapis est acheté directement par la requête du site (l'achat à la manette est vérifié plus haut)
await browser.inPage(async (item) => {
  const token = document.querySelector('meta[name=csrf-token]').content;
  await fetch('/shop/buy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token, 'Accept': 'application/json' },
    body: JSON.stringify({ item }),
  });
}, 'rug_sun');
await browser.nav('/inventory#chambre', 2500);
await connectPad();
await pad.tap('down');   // (l'onglet de la chambre, comme l'ouvre le lien de la boutique)
check('sac : le bouton « Installer » du tapis est atteint avec les directions', await aim('[data-place="rug_sun"]'));
await pad.tap('a');
const badgeShown = await waitFor(() => {
  return !document.querySelector('[data-decor-card="rug_sun"] [data-installed-badge]').classList.contains('hidden');
}, 4000);
check('sac : confirmer l\'installe (le serveur répond, le badge « Installé » apparaît)', badgeShown);
const installedCount = +sql(`select count(*) from room_decor where item_key='rug_sun' and user_id=${userIdQuery};`);
check('sac : la décoration est installée sur le serveur', installedCount === 1);

// ---- Le sac, l'album, l'ancienne adresse de l'historique (maintenant un onglet de l'album) : navigation sans erreur ----
for (const page of ['/inventory', '/journal', '/history']) {
  await browser.nav(page, 2500);
  await connectPad();
  await pad.tap('down');
  await pad.tap('down');
  padInfo = await padState(browser);
  check(
    `${page} : les directions choisissent les éléments de la page`,
    !!padInfo.focus && padInfo.device === 'pad',
    JSON.stringify(padInfo),
  );
}

// ---- La page des commandes : les symboles de la manette utilisée ----
await browser.nav('/about', 2000);
await connectPad();
await pad.tap('down');
const familyShown = await browser.ev(`document.querySelector('[data-pad-family]')?.textContent`);
const glyphCount = await browser.inPage(() => document.querySelectorAll('#manette [data-pad-glyph] svg').length);
const rightGlyphs = await browser.inPage((playStation) => {
  const cross = !!document.querySelector('#manette svg[aria-label="Croix"]');
  const letterA = !!document.querySelector('#manette svg[aria-label="A"]');
  return playStation ? cross && !letterA : letterA;
}, isPlayStation);
check(
  'À propos : les commandes sont dessinées avec les symboles de la manette utilisée',
  glyphCount >= 10 && familyShown === (isPlayStation ? 'PlayStation' : 'Xbox') && rightGlyphs,
  `${familyShown} ${glyphCount}`,
);
await browser.shot(`pad_about_${width}x${height}_${isPlayStation ? 'ps' : 'xbox'}`);

// ---- Bilan ----
check(
  'aucune erreur JavaScript',
  !browser.errors.filter((error) => !/HTTP 4/.test(error)).length,
  browser.errors.join(' | '),
);
const passedCount = results.filter(Boolean).length;
console.log(`pad pages ${width}x${height} ${isPlayStation ? 'playstation' : 'xbox'}: ${passedCount}/${results.length}`);
browser.close();
process.exit(0);
