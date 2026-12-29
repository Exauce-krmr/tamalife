// Un objet d'une pièce pendant qu'il répond à un clic : 8 images de l'objet et de ses alentours, à 70 ms d'intervalle
// (tests/browser/out/film_<pièce>_<zone>_<n>.png). Outil pour regarder : il ne vérifie rien.
// Usage : node tests/browser/captures/filmstrip.mjs <pièce> <zone> [largeur] [hauteur]
//   exemple : node tests/browser/captures/filmstrip.mjs playroom horse
import { writeFileSync } from 'node:fs';
import { open, sleep, OUT } from '../lib/browser.mjs';

const [room, zone, width = 1280, height = 800] = process.argv.slice(2);

const FRAME_COUNT = 7;           // images après le clic (une de plus avant)
const FRAME_INTERVAL_MS = 70;
const MARGIN = 60;               // les pixels gardés autour de l'objet

const browser = await open();
await browser.size(+width, +height);
await browser.register('f_' + Date.now().toString().slice(-6));
await browser.createPet('Gigi', 'blob');
await browser.nav('/game', 2800);
await browser.inPage((name) => document.querySelector(`[data-room-go=${name}]`).click(), room);
await sleep(3200);

const zoneBox = await browser.rect(`.room-zones[data-room-layer=${room}] .room-zone[data-zone=${zone}]`);
const clip = {
  x: Math.max(0, zoneBox.l - MARGIN),
  y: Math.max(0, zoneBox.t - MARGIN),
  width: zoneBox.w + MARGIN * 2,
  height: zoneBox.h + MARGIN * 2,
};

const frames = [await browser.capture(clip)];
await browser.mouse('mouseMoved', zoneBox.x, zoneBox.y);
await browser.mouse('mousePressed', zoneBox.x, zoneBox.y);
await browser.mouse('mouseReleased', zoneBox.x, zoneBox.y);
for (let frame = 0; frame < FRAME_COUNT; frame++) {
  await sleep(FRAME_INTERVAL_MS);
  frames.push(await browser.capture(clip));
}

frames.forEach((png, index) => {
  writeFileSync(`${OUT}/film_${room}_${zone}_${index}.png`, Buffer.from(png, 'base64'));
});
browser.close();
