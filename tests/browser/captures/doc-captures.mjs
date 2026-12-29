// Les captures de la documentation de livraison (docs/captures/, montrées dans README.md) : l'accueil, l'adoption, les cinq pièces
// (une espèce chacune), la boutique, le sac, l'album, un téléphone couché et un téléphone debout.
// La lumière de la maison est réglée sur 14 h dans le navigateur de la capture seulement (Date.getHours est remplacé dans la
// page : le jeu n'est pas modifié).
// Usage : node tests/browser/captures/doc-captures.mjs
import { writeFileSync } from 'node:fs';
import { open, sleep, sql } from '../lib/browser.mjs';

const DOCS_CAPTURES = new URL('../../../docs/captures/', import.meta.url).pathname;

// une espèce différente dans chaque pièce, pour montrer les cinq
const ROOMS = [
  ['bedroom', 'kitty'],
  ['kitchen', 'rabbit'],
  ['bathroom', 'blob'],
  ['playroom', 'sprout'],
  ['garden', 'flame'],
];
const PAGES = [
  ['/shop', 'boutique'],
  ['/inventory#chambre', 'sac'],
  ['/journal#relation', 'album'],
];
// les bulles de premier contact déjà vues : rien ne cache la pièce sur les captures
const HINTS_ALREADY_SEEN = ['plan', 'needs', 'room:bedroom', 'room:kitchen', 'room:bathroom', 'room:playroom', 'room:garden'];

const browser = await open();
await browser.send('Page.addScriptToEvaluateOnNewDocument', {
  source: 'Date.prototype.getHours = function () { return 14; }; Date.prototype.getMinutes = function () { return 0; };',
});

let number = 1;

/** Enregistre l'écran entier dans docs/captures/<numéro>-<nom>.png. */
async function save(name) {
  const capture = await browser.send('Page.captureScreenshot', { format: 'png' });
  const fileName = `${String(number).padStart(2, '0')}-${name}.png`;
  writeFileSync(DOCS_CAPTURES + fileName, Buffer.from(capture.result.data, 'base64'));
  number++;
}

await browser.size(1280, 800);
await browser.nav('/', 2500);
await save('accueil');

const username = 'cl_' + Date.now().toString().slice(-6);
await browser.register(username);
await browser.nav('/pet/create', 2500);
await save('adoption');

await browser.createPet('Gigi', 'kitty');
const userId = sql(`select id from users where username='${username}';`);
for (const [room, species] of ROOMS) {
  sql(`update pets set species='${species}', hunger=75, happiness=75, energy=80, cleanliness=85, health=100 `
    + `where user_id=${userId};`);
  await browser.nav('/game', 1500);
  await browser.inPage((hints) => localStorage.setItem('tamalife:hints', JSON.stringify(hints)), HINTS_ALREADY_SEEN);
  await browser.nav('/game', 2500);
  await browser.inPage((name) => document.querySelector(`[data-room-go=${name}]`).click(), room);
  await sleep(4500);
  await save(`jeu-${room}`);
}

for (const [path, name] of PAGES) {
  await browser.nav(path, 1800);
  await save(name);
}

await browser.size(844, 390, true);
await browser.nav('/game', 3500);
await save('telephone-paysage');

await browser.size(390, 844, true);
await browser.nav('/game', 2000);
await save('telephone-portrait');

console.log('captures :', number - 1, JSON.stringify([...new Set(browser.errors)]));
browser.close();
process.exit(0);
