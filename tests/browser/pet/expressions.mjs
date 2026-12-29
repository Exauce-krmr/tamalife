// Les expressions des besoins (faim, fatigue, sommeil) pour une espèce : les visages, les gestes courts (bâillement,
// assoupissement), les bulles d'envie, la respiration visible pendant le sommeil. À la souris, des bandes de film de l'animal
// en mouvement sont enregistrées (out/expr_<espèce>_*.strip), puis assemblées en images par pet/strips.mjs.
// Usage : node tests/browser/pet/expressions.mjs [largeur] [hauteur] [espèce] [tactile : 1] [rm]
import { writeFileSync } from 'node:fs';
import { open, sleep, sql, OUT } from '../lib/browser.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const touch = process.argv[5] === '1';
const reducedMotion = process.argv[6] === 'rm';
// les films sont faits à la souris, sans mouvement réduit
const filming = !touch && !reducedMotion;
const rmTag = reducedMotion ? '_rm' : '';

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

/** Une étape du test, écrite à part (sur la sortie d'erreur) pour suivre un test long. */
const step = (message) => process.stderr.write(`[${species}] ${message}\n`);

const browser = await open({ rm: reducedMotion });
const username = 'x_' + Date.now().toString().slice(-6);
const userId = `(select id from users where username='${username}')`;
await browser.size(width, height, touch);
await browser.register(username);
await browser.createPet('Gigi', species);
step('animal créé');

/** Change des besoins de l'animal dans la base ; il est toujours en bonne santé. */
function setPet(values) {
  const assignments = Object.entries(values).map(([column, value]) => `${column}=${value}`).join(', ');
  sql(`update pets set ${assignments}, health=100, illness_kind=null, illness_ends_at=null where user_id=${userId};`);
}

const pose = () => browser.ev(`document.querySelector('#pet').dataset.pose || ''`);
const gesture = () => browser.ev(`document.querySelector('#pet').dataset.gag || ''`);
const mood = () => browser.ev(`document.querySelector('#pet').dataset.mood`);
const faceShown = (face) => browser.ev(`getComputedStyle(document.querySelector('#pet .face-${face}')).display !== 'none'`);
const wishShown = () => browser.ev(`!!document.querySelector('.room-pet .wish')`);
const wishKind = () => browser.ev(`document.querySelector('.room-pet .wish')?.dataset.wish || ''`);

/** Compte les bulles d'envie qui apparaissent (à relancer après chaque chargement de page). */
const countWishes = () => browser.inPage(() => {
  window.__wishes = 0;
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.classList?.contains('wish')) {
          window.__wishes++;
        }
      }
    }
  });
  observer.observe(document.querySelector('.room-frame'), { childList: true, subtree: true });
});
const wishCount = () => browser.ev('window.__wishes || 0');

/** Le serveur couche l'animal, comme si le joueur l'avait mis au lit. */
const putToBed = () => browser.inPage(() => fetch('/game/action', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-CSRF-Token': document.querySelector('meta[name=csrf-token]').content,
    Accept: 'application/json',
  },
  body: JSON.stringify({ action: 'sleep', item: null }),
}).then((response) => response.status));

/** Une capture de l'écran entier ; une capture bloquée ne doit pas bloquer le test (6 s au plus). */
async function shotWithTimeout(name) {
  const done = await Promise.race([browser.shot(name).then(() => true), sleep(6000).then(() => false)]);
  step(`capture ${name} ${done ? 'ok' : 'BLOQUÉE'}`);
}

const posesWhileFilming = new Set();

/**
 * Une bande de film : frameCount images de l'animal et de ses alentours, intervalMs entre deux, dans out/expr_<espèce>_<nom>.strip
 * (une liste JSON d'images, pas un fichier .html : Vite recharge toutes les pages ouvertes quand un .html change).
 */
async function film(name, frameCount = 8, intervalMs = 280) {
  const frames = [];
  for (let frame = 0; frame < frameCount; frame++) {
    const pet = await browser.box('.room-pet');
    const margin = pet.width * 0.55;
    const x = Math.max(0, pet.x - margin * 0.3);
    const y = Math.max(0, pet.y - margin);
    // une zone hors de l'écran peut bloquer la capture
    const clip = { x, y, width: Math.min(width - x, pet.width + margin), height: Math.min(height - y, pet.height + margin) };
    posesWhileFilming.add(await pose());
    const png = await Promise.race([browser.capture(clip), sleep(4000).then(() => null)]);
    if (png) {
      frames.push(png);
    }
    await sleep(intervalMs);
  }
  writeFileSync(`${OUT}/expr_${species}_${name}.strip`, JSON.stringify(frames));
}

/** Attend qu'une condition soit vraie (ou que le temps soit écoulé), en la relisant tous les intervalMs. */
async function waitFor(condition, timeoutMs, intervalMs = 150) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await condition()) {
      return true;
    }
    await sleep(intervalMs);
  }
  return false;
}

// ---- 1. La faim : un visage qui supplie (sans goutte de sueur), puis une bulle de repas qui vient et repart ----
setPet({ hunger: 8, happiness: 70, energy: 80, cleanliness: 80 });
await browser.nav('/game', 1500);
await countWishes();
await sleep(1100);
check('faim : le visage qui supplie est affiché', await faceShown('hungry'));
check('faim : ni goutte de sueur ni texte dans le visage', await browser.inPage(() => {
  const face = document.querySelector('#pet .face-hungry');
  return !face.querySelector('[fill="#6ec6ff"], [fill="#9fd6ff"], text');
}));
check('faim : de grands yeux (deux reflets chacun)', await browser.ev(`document.querySelectorAll('#pet .face-hungry .eyes circle').length === 4`));

step('attente de la bulle de repas');
const waitStart = Date.now();
await waitFor(wishShown, 16000);
const firstWishAfter = (Date.now() - waitStart) / 1000;
check('faim : une bulle de repas apparaît quelques secondes après l\'arrivée', (await wishKind()) === 'food', `après ${firstWishAfter} s`);
check('la bulle est une image seulement (un dessin, pas de texte ; un bouton avec un nom lu à voix haute)', await browser.inPage(() => {
  const wish = document.querySelector('.room-pet .wish');
  return !!wish.querySelector('svg') && wish.innerText.trim() === '' && !!wish.querySelector('button.dream-bubble[aria-label]');
}));
await sleep(900);
if (filming) {
  await film('food-bubble', 6, 300);
}
check('la bulle reste dans la pièce', await browser.inPage(() => {
  const bubble = document.querySelector('.room-pet .wish .dream-bubble')?.getBoundingClientRect();
  const frame = document.querySelector('.room-frame').getBoundingClientRect();
  return !bubble || (bubble.top >= frame.top - 2 && bubble.right <= frame.right + 2);
}));
await shotWithTimeout(`expr_${species}_hungry_${width}x${height}${rmTag}`);
await waitFor(async () => !(await wishShown()), 6000, 200);
check('la bulle repart toute seule (environ 3,5 s)', !(await wishShown()));
const wishesBefore = await wishCount();
console.log('bulles vues', wishesBefore, 'la première après', firstWishAfter, 's');
await sleep(15000);
check('elle ne revient pas tout de suite (une toutes les 40 s au plus)', (await wishCount()) === wishesBefore,
  `${wishesBefore} -> ${await wishCount()}`);
step('faim terminée');

// ---- 2. La fatigue : paupières lourdes, bâillements, assoupissements, une bulle de sommeil ----
// fatigué, mais au-dessus de l'énergie où il s'endort tout seul (10)
setPet({ hunger: 80, happiness: 70, energy: 16, cleanliness: 80 });
await browser.nav('/game', 2600);
const tiredFace = await browser.inPage(() => {
  const face = document.querySelector('#pet .face-tired');
  return { eyeLines: face.querySelectorAll('.eyes path').length, drawnZ: !!face.querySelector('[stroke="#9b87e0"]') };
});
check('fatigue : paupières lourdes (les yeux encore ouverts), pas de Z dessiné dans le visage',
  (await mood()) === 'tired' && tiredFace.eyeLines >= 4 && !tiredFace.drawnZ, JSON.stringify(tiredFace));

const posesSeen = new Set();
const gesturesOverlapping = [];
let yawnFilmed = false;
let dozeFilmed = false;
let sleepWishSeen = false;
const tiredStart = Date.now();
while (Date.now() - tiredStart < 100000 && !(posesSeen.has('yawn') && posesSeen.has('doze') && sleepWishSeen)) {
  const currentPose = await pose();
  posesSeen.add(currentPose);
  if (currentPose === 'yawn' && !yawnFilmed && !touch) {
    yawnFilmed = true;
    await film('yawn', 12, 240);
  }
  // un assoupissement qui commence (le module de repos nomme son geste sur l'animal) : on filme toute la lutte, la chute
  // et le réveil
  if (!dozeFilmed && !touch && (await gesture()) === 'doze') {
    dozeFilmed = true;
    await film('doze', 16, 260);
  }
  // rien ne joue par-dessus un geste qui a son visage : pendant un bâillement ou un assoupissement, aucune autre pose
  const currentGesture = await gesture();
  if (['yawn', 'doze'].includes(currentGesture) && currentPose && currentPose !== currentGesture) {
    gesturesOverlapping.push(`${currentGesture} avec la pose ${currentPose}`);
  }
  if ((await wishKind()) === 'sleep') {
    sleepWishSeen = true;
  }
  await sleep(120);
}
posesWhileFilming.forEach((seen) => posesSeen.add(seen));
const poseList = [...posesSeen].join('|');
if (reducedMotion) {
  check('mouvement réduit : ni bâillement ni assoupissement (seul le visage le dit)', !posesSeen.has('yawn') && !posesSeen.has('doze'), poseList);
} else {
  check('fatigue : il bâille et s\'assoupit en moins de 100 s', posesSeen.has('yawn') && posesSeen.has('doze'), poseList);
}
check('fatigue : une bulle de sommeil (oreiller et lune) apparaît', sleepWishSeen);
check('aucun geste par-dessus un autre', gesturesOverlapping.length === 0, gesturesOverlapping.join('; '));
await sleep(3200);
check('après un bâillement ou un assoupissement, le visage de l\'humeur revient', ['', 'yawn', 'doze'].includes(await pose()));

// une action interrompt proprement un bâillement : on attend qu'il commence, puis on couche l'animal
if (!reducedMotion) {
  await waitFor(async () => ['yawn', 'doze'].includes(await pose()), 40000, 80);
}
await putToBed();
await browser.nav('/game', 3500);
step('fatigue terminée');

// ---- 3. Le sommeil : le visage endormi, la respiration visible, aucune bulle d'envie ----
check('endormi : le visage du sommeil', (await pose()) === 'sleeping' && (await faceShown('sleep')));
const bodyHeights = [];
for (let sample = 0; sample < 30; sample++) {
  bodyHeights.push(await browser.ev(`document.querySelector('#pet .pet-rig').getBoundingClientRect().height`));
  await sleep(150);
}
const breathing = Math.max(...bodyHeights) - Math.min(...bodyHeights);
if (reducedMotion) {
  check('endormi (mouvement réduit) : il reste immobile', breathing < 1, breathing.toFixed(2));
} else {
  check('endormi : la respiration se voit (le corps monte et descend)', breathing > 1.5, `${breathing.toFixed(2)} px`);
}
await sleep(1500);
if (filming) {
  await film('asleep', 10, 450);
}
check('endormi : aucune bulle d\'envie', !(await wishShown()));
const posesAsleep = new Set();
for (let sample = 0; sample < 100; sample++) {
  posesAsleep.add(await pose());
  await sleep(200);
}
check('endormi pendant 20 s : seulement le visage du sommeil (ou d\'un cauchemar)',
  [...posesAsleep].every((seen) => seen === 'sleeping' || seen === 'nightmare'), [...posesAsleep].join('|'));
await shotWithTimeout(`expr_${species}_asleep_${width}x${height}${rmTag}`);

const errors = [...new Set(browser.errors)].filter((error) => !error.startsWith('HTTP 422') && !error.includes('chart'));
check('aucune erreur JavaScript', errors.length === 0, JSON.stringify(errors));

const device = touch ? 'touch' : 'mouse';
console.log(`${width}x${height} ${device} ${species}${reducedMotion ? ' RM' : ''}: ${results.filter(Boolean).length}/${results.length}`);
browser.close();
