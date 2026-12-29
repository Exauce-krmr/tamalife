// La géométrie de chaque pièce, en unités de la pièce (800 x 600) : chaque zone touchable avec sa boîte, puis chaque dessin
// des calques « back » (derrière l'animal) et « front » (devant lui). Sert à concevoir et vérifier les places de l'animal.
// Outil pour regarder : il affiche les boîtes, sans verdict.
// Usage : node tests/browser/captures/geometry.mjs [espèce]
import { open, sleep } from '../lib/browser.mjs';

const species = process.argv[2] || 'kitty';

const ROOMS = ['bedroom', 'kitchen', 'bathroom', 'playroom', 'garden'];
const HINTS_ALREADY_SEEN = ['plan', 'needs', 'room:kitchen', 'room:garden', 'room:bathroom', 'room:playroom'];

const browser = await open();
await browser.size(1280, 800);
await browser.register('geo_' + Date.now().toString().slice(-6));
await browser.createPet('Geo', species);
await browser.nav('/game', 3000);
await browser.inPage((hints) => localStorage.setItem('tamalife:hints', JSON.stringify(hints)), HINTS_ALREADY_SEEN);

/** Les zones et les dessins d'une pièce, chacun avec sa boîte [gauche, haut, droite, bas]. */
function readRoom(room) {
  return browser.inPage((roomName) => {
    const boxOf = (element) => {
      let box;
      try {
        box = element.getBBox();
      } catch {
        return null;
      }
      return [box.x, box.y, box.x + box.width, box.y + box.height].map(Math.round);
    };

    const entries = [];
    for (const zone of document.querySelectorAll(`.room-zones[data-room-layer=${roomName}] [data-zone]`)) {
      const box = boxOf(zone);
      if (box) {
        entries.push({ name: zone.dataset.zone, box });
      }
    }
    for (const svg of document.querySelectorAll(`svg[data-room-layer="${roomName}"]`)) {
      const layer = svg.classList.contains('room-front') ? 'front' : 'back';
      for (const drawing of svg.querySelectorAll('[id]')) {
        // seulement les dessins posés dans la pièce (enfants ou petits-enfants du SVG), pas leurs détails
        const isPiece = drawing.parentElement === svg || drawing.parentElement.parentElement === svg;
        const box = isPiece ? boxOf(drawing) : null;
        if (box && box[2] > box[0]) {
          entries.push({ name: '#' + drawing.id, layer, box });
        }
      }
    }
    return entries;
  }, room);
}

const geometry = {};
for (const room of ROOMS) {
  if (room !== 'bedroom') {
    await browser.inPage((name) => document.querySelector(`[data-room-go=${name}]`).click(), room);
    await sleep(3200);
  }
  geometry[room] = await readRoom(room);
}

// une ligne par pièce et par objet, pour lire facilement
for (const [room, entries] of Object.entries(geometry)) {
  console.log(room);
  for (const entry of entries) {
    console.log('  ', JSON.stringify(entry));
  }
}
browser.close();
process.exit(0);
