// Les cinq pièces de la maison à une taille d'écran donnée : une capture par pièce, dans tests/browser/out/<pièce>_<L>x<H>_<espèce>.png.
// Outil pour regarder : il ne vérifie rien.
// Usage : node tests/browser/captures/shots.mjs [largeur] [hauteur] [espèce] [tactile : 1]
import { open, sleep } from '../lib/browser.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const touch = process.argv[5] === '1';

const ROOMS = ['bedroom', 'kitchen', 'bathroom', 'playroom', 'garden'];
// le temps de traverser la porte et d'arriver dans la pièce suivante
const ROOM_CHANGE_MS = 2600;

const browser = await open();
await browser.size(width, height, touch);
await browser.register('t_' + Date.now().toString().slice(-6));
await browser.createPet('Gigi', species);
await browser.nav('/game', 3000);

for (const room of ROOMS) {
  await browser.click(`[data-room-go=${room}]`);
  await sleep(ROOM_CHANGE_MS);
  // la souris dans un coin : aucune bulle d'aide ni anneau de survol sur la capture
  await browser.mouse('mouseMoved', 5, 5);
  await browser.shot(`${room}_${width}x${height}_${species}`);
}

console.log('erreurs :', JSON.stringify(browser.errors));
browser.close();
