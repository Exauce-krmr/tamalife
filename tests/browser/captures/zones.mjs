// Les zones touchables de chaque pièce, entourées en rose, pour vérifier à l'œil qu'elles tombent bien sur les dessins.
// Captures dans tests/browser/out/zones_<pièce>_<L>x<H>_<espèce>.png. Outil pour regarder : il ne vérifie rien.
// Usage : node tests/browser/captures/zones.mjs [largeur] [hauteur] [espèce]
import { open, sleep } from '../lib/browser.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';

const ROOMS = ['playroom', 'garden', 'kitchen', 'bathroom', 'bedroom'];

const browser = await open();
// sous 700 px de large, c'est un téléphone : écran tactile
await browser.size(width, height, width < 700);
await browser.register('z_' + Date.now().toString().slice(-6));
await browser.createPet('Gigi', species);
await browser.nav('/game', 2600);

/** Une feuille de style ajoutée à la page : chaque zone reçoit un contour pointillé et un fond rose léger. */
function outlineZones() {
  return browser.inPage(() => {
    let style = document.getElementById('zones-debug');
    if (!style) {
      style = document.createElement('style');
      style.id = 'zones-debug';
      document.head.appendChild(style);
    }
    style.textContent = '.room-zone { outline: 2px dashed #e0245e !important; background: rgb(224 36 94 / .12) !important }';
  });
}

for (const room of ROOMS) {
  await browser.inPage((name) => document.querySelector(`[data-room-go=${name}]`).click(), room);
  await sleep(3500);
  await outlineZones();
  await sleep(300);
  await browser.shot(`zones_${room}_${width}x${height}_${species}`);
}

browser.close();
