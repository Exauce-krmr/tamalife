// Le poisson de la mare du jardin : il nage (ou reste immobile en mouvement réduit), et à chaque mesure son corps entier (pas
// seulement son centre) est dans l'eau. Comment : 160 mesures espacées de 200 ms (32 s) ; les quatre extrémités du poisson
// (gauche, droite, haut, bas), là où PixiJS le dessine, doivent être dans l'ellipse de l'eau. Produit aussi une bande de
// 12 images de la mare pour regarder la nage : out/pond_film_<largeur>x<hauteur>.png.
// Un compte de test neuf est créé pour ce scénario (aucun autre compte n'est touché).
// Usage : node tests/browser/rooms/pond.mjs [largeur hauteur [rm]]
import { open, sleep } from '../lib/browser.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const reducedMotion = process.argv[4] === 'rm';

const SAMPLE_COUNT = 160;
const SAMPLE_STEP_MS = 200;
const FILM_FRAMES = 12;
const FILM_STEP_MS = 400;

const results = [];

function check(name, passed, detail = '') {
  results.push({ name, passed: !!passed, detail });
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open({ rm: reducedMotion });
const username = 'p_' + Date.now().toString().slice(-6);

/** La position du poisson et le nombre de ses extrémités hors de l'eau (l'ellipse de 72 unités de rayon de la mare). */
function measureFish() {
  return browser.inPage(() => {
    const water = document.querySelector('#gar-pond ellipse[rx="72"]').getBoundingClientRect();
    const fish = window.__tamaScene?.rect('#gar-pond .gar-fish')
      ?? document.querySelector('#gar-pond .gar-fish').getBoundingClientRect();
    const centerX = water.x + water.width / 2;
    const centerY = water.y + water.height / 2;
    const radiusX = water.width / 2;
    const radiusY = water.height / 2;
    const middleY = fish.top + fish.height / 2;
    const middleX = fish.left + fish.width / 2;
    const ends = [[fish.left, middleY], [fish.right, middleY], [middleX, fish.top], [middleX, fish.bottom]];
    const outside = ends.filter(([pointX, pointY]) => {
      return ((pointX - centerX) / radiusX) ** 2 + ((pointY - centerY) / radiusY) ** 2 > 1.0001;
    });
    return { x: Math.round(fish.left), y: Math.round(fish.top), out: outside.length };
  });
}

function pondBox() {
  return browser.inPage(() => {
    const box = document.querySelector('#gar-pond').getBoundingClientRect();
    return { x: box.x, y: box.y, w: box.width, h: box.height };
  });
}

/** Pose les images côte à côte sur la page vide, pour les photographier ensemble. */
function showFrames(frames) {
  return browser.inPage((images) => {
    document.body.style.cssText = 'margin:0;background:#fff7ea;display:flex;flex-wrap:wrap;gap:4px;width:1300px';
    images.forEach((data) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      document.body.appendChild(image);
    });
    return true;
  }, frames);
}

// ---- Préparation : un animal au jardin (le mode tactile sous 700 px de large, comme un téléphone) ----
await browser.size(width, height, width < 700);
await browser.register(username);
await browser.createPet('Gigi', 'blob');
await browser.nav('/game', 2600);
await browser.ev(`document.querySelector('[data-room-go=garden]').click()`);
await sleep(3000);   // le changement de pièce et l'entrée de l'animal

// ---- Mesures ----
const fishXs = [];
const samplesOutside = [];
for (let sample = 0; sample < SAMPLE_COUNT; sample++) {
  const fish = await measureFish();
  fishXs.push(fish.x);
  if (fish.out) {
    samplesOutside.push(sample);
  }
  await sleep(SAMPLE_STEP_MS);
}

// ---- Vérification ----
const swimRange = `${Math.min(...fishXs)}..${Math.max(...fishXs)}`;
const swimWidth = Math.max(...fishXs) - Math.min(...fishXs);
if (reducedMotion) {
  check('mouvement réduit : le poisson ne bouge pas', swimWidth <= 1, swimRange);
} else {
  check('le poisson nage (il traverse la mare)', swimWidth > 8, swimRange);
}
check(
  "le poisson entier reste dans l'eau à chaque mesure (32 s)",
  samplesOutside.length === 0,
  `outside at samples ${samplesOutside.join(',')}`,
);
await browser.shot(`pond_${width}x${height}${reducedMotion ? '_rm' : ''}`);

// ---- Une bande d'images de la mare (12 images, 400 ms d'écart), pour regarder la nage ----
const pond = await pondBox();
const clip = { x: pond.x - 10, y: pond.y - 20, width: pond.w + 20, height: pond.h + 30, scale: Math.min(3, 420 / pond.w) };
const frames = [];
for (let frame = 0; frame < FILM_FRAMES; frame++) {
  const capture = await browser.send('Page.captureScreenshot', { format: 'png', clip });
  frames.push(capture.result.data);
  await sleep(FILM_STEP_MS);
}
await browser.send('Page.navigate', { url: 'about:blank' });
await sleep(300);
await showFrames(frames);
await sleep(800);
await browser.size(1300, 700);
await sleep(200);
await browser.shot(`pond_film_${width}x${height}`);

const errors = [...new Set(browser.errors)].filter((error) => !error.startsWith('HTTP 422'));
check('aucune erreur JavaScript', errors.length === 0, JSON.stringify(errors));

const failedCount = results.filter((result) => !result.passed).length;
console.log(`pond ${width}x${height}${reducedMotion ? ' RM' : ''}: ${results.length - failedCount}/${results.length}`);
browser.close();
