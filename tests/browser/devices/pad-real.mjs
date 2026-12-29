// Une VRAIE manette branchée sur cet ordinateur (elle ne peut pas être simulée) : le jeu la voit-il, avec la bonne famille ?
// Personne n'appuie sur ses boutons ici : le navigateur connaît déjà la manette (elle a servi avant), le jeu doit la lister,
// lancer sa boucle de lecture, reconnaître sa famille (Xbox, PlayStation, Nintendo) et ne pas prendre la main tant qu'on n'y
// touche pas. Sans manette branchée, le test le dit et s'arrête.
// Usage : branchez une manette, puis node tests/browser/devices/pad-real.mjs
import { open, sleep } from '../lib/browser.mjs';

// les identifiants des fabricants connus (Microsoft, Sony, Nintendo) : une telle manette doit être reconnue
const KNOWN_BRAND = /045e|054c|057e|xbox|sony|nintendo/i;

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open({ realPads: true });
await browser.size(1280, 800);
await browser.register('pr_' + Date.now().toString().slice(-6));
await browser.createPet('Gigi', 'kitty');
await browser.nav('/game', 3000);

const padsSeen = await browser.inPage(() => [...navigator.getGamepads()]
  .filter(Boolean)
  .map((pad) => ({ id: pad.id, mapping: pad.mapping, buttons: pad.buttons.length, axes: pad.axes.length })));
if (padsSeen.length === 0) {
  console.log('pad real: aucune vraie manette branchée (rien à vérifier)');
  browser.close();
  process.exit(0);
}
const firstPad = padsSeen[0];

/** Ce que le jeu sait des manettes (resources/js/pad/) et l'appareil qu'il croit utilisé. */
const readGame = () => browser.inPage(() => ({
  connected: window.__tamaPad.input.connected,
  running: window.__tamaPad.input.running,
  family: window.__tamaPad.hints.family,
  hasPad: document.documentElement.classList.contains('has-pad'),
  device: document.documentElement.dataset.input || '',
}));
const game = await readGame();

check('le navigateur liste la manette', padsSeen.length >= 1, JSON.stringify(padsSeen));
check('le jeu la connaît et la lit (une seule boucle)', game.connected >= 1 && game.running, JSON.stringify(game));
check('sa famille est reconnue à son identifiant', game.family !== 'generic' || !KNOWN_BRAND.test(firstPad.id),
  `${firstPad.id} -> ${game.family}`);
check('une manette posée ne prend pas la main (la souris reste l\'appareil)', game.device !== 'pad', game.device);

// les sticks d'une manette posée bougent parfois un peu tout seuls : le jeu ne doit pas croire qu'on la prend
await sleep(3000);
check('toujours sans effet après 3 s (aucune dérive des sticks)', (await readGame()).device !== 'pad');

console.log(`pad real (${firstPad.id}, mapping "${firstPad.mapping}"): ${results.filter(Boolean).length}/${results.length}`);
browser.close();
process.exit(0);
