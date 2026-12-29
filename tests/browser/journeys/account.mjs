// « Mon compte » dans les Réglages du jeu, joué comme un joueur : changer son mot de passe, puis supprimer son compte.
// Un compte de test neuf est créé pour ce scénario, puis supprimé par le scénario lui-même (aucun autre compte n'est touché).
// Usage : node tests/browser/journeys/account.mjs
import { open, sleep, sql } from '../lib/browser.mjs';

const PANEL_SETTLE_MS = 300;    // un panneau des Réglages qui s'ouvre ou change d'onglet
const ANSWER_MS = 800;          // la réponse du serveur, puis son message affiché dans le panneau

const results = [];

function check(name, passed, detail = '') {
  results.push(passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();
await browser.size(1280, 800);

// ---- Préparation : un joueur avec un compagnon, les Réglages ouverts sur l'onglet Compte ----
const username = 'tacc' + Date.now().toString(36);
await browser.register(username);
await browser.createPet('Lou', 'sprout');
await browser.nav('/game', 2500);
await clickAndWait('.hud-menu');
await clickAndWait('[data-settings-open]');
await clickAndWait('[data-tab=account]');

async function clickAndWait(selector) {
  await browser.click(selector);
  await sleep(PANEL_SETTLE_MS);
}

/** Amène un élément du panneau à l'écran, comme le ferait le joueur en faisant défiler. */
function scrollTo(selector) {
  return browser.inPage((target) => {
    document.querySelector(target).scrollIntoView({ block: 'center' });
  }, selector);
}

/** Écrit dans un champ du panneau. */
async function fill(selector, text) {
  await scrollTo(selector);
  await browser.click(selector);
  await browser.inPage((target, value) => {
    document.querySelector(target).value = value;
  }, selector, text);
}

/** Envoie un formulaire du compte et rend le message qu'il affiche. */
async function submit(form) {
  const button = `[data-account=${form}] [type=submit]`;
  await scrollTo(button);
  await browser.click(button);
  await sleep(ANSWER_MS);
  return browser.inPage((formName) => {
    return document.querySelector(`[data-account=${formName}] .settings-msg`)?.textContent ?? '';
  }, form);
}

const passwordHash = () => sql(`SELECT password_hash FROM users WHERE username = '${username}'`);
const accountExists = () => sql(`SELECT COUNT(*) FROM users WHERE username = '${username}'`) === '1';

// ---- Changer le mot de passe ----
const hashBefore = passwordHash();
await fill('[data-account=password] [name=current]', 'mauvais');
await fill('[data-account=password] [name=password]', 'nouveau12');
await fill('[data-account=password] [name=confirm]', 'nouveau12');
const refused = await submit('password');
check(
  'un mot de passe actuel faux est refusé, avec un message',
  /incorrect/.test(refused) && passwordHash() === hashBefore,
  refused,
);

await fill('[data-account=password] [name=current]', 'secret12');
await fill('[data-account=password] [name=password]', 'nouveau12');
await fill('[data-account=password] [name=confirm]', 'nouveau12');
const accepted = await submit('password');
check('le bon mot de passe actuel permet le changement', /changé/.test(accepted) && passwordHash() !== hashBefore, accepted);

// ---- Supprimer le compte (deux étapes : le mot de passe, puis le pseudo écrit à nouveau) ----
await scrollTo('[data-account-delete-open]');
await clickAndWait('[data-account-delete-open]');
await fill('[data-account=delete] [name=password]', 'nouveau12');
await fill('[data-account=delete] [name=confirm]', 'pas-mon-pseudo');
const wrongName = await submit('delete');
check('un pseudo mal recopié bloque la suppression', /pseudo/.test(wrongName) && accountExists(), wrongName);

await fill('[data-account=delete] [name=confirm]', username);
await submit('delete');
await sleep(ANSWER_MS);
const page = await browser.ev('location.pathname');
check("la suppression ramène à l'accueil et efface le compte", page === '/' && !accountExists(), page);

// ---- Bilan ----
const unexpectedErrors = browser.errors.filter((error) => !error.startsWith('HTTP 422'));
check('aucune erreur JavaScript inattendue', unexpectedErrors.length === 0, unexpectedErrors.join(' | '));
console.log(`account: ${results.filter(Boolean).length}/${results.length}`);
browser.close();
