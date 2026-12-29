// Les deux dents de devant du lapin, dans CHAQUE visage : des gros plans (out/teeth_<étiquette>.png) et une vérification
// géométrique (app/services/PetFaces.php, openTeeth et lipTeeth).
//   - bouche ouverte (joie, repas, faim, bâillement…) : chaque dent est entièrement dans l'ouverture de la bouche ;
//   - bouche fermée (neutre, fatigue, sommeil…) : aucune ligne des lèvres ne traverse une dent.
// Puis en mouvement : pendant un vrai repas (la bouche mâche) et un vrai bâillement, les dents restent dans la bouche à chaque image.
// Usage : node tests/browser/pet/teeth.mjs [étiquette] [largeur] [hauteur]
import { open, sleep, sql, saveGallery } from '../lib/browser.mjs';

const tag = process.argv[2] || 'now';
const width = +process.argv[3] || 1280;
const height = +process.argv[4] || 800;

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();
const username = 't_' + Date.now().toString().slice(-6);
const userId = `(select id from users where username='${username}')`;
await browser.size(width, height);
await browser.register(username);
await browser.createPet('Gigi', 'rabbit');
sql(`update pets set hunger=80, energy=80 where user_id=${userId}`);
await browser.nav('/game', 2600);

const pictures = [];

/** Un gros plan de la bouche (le bas de la tête de l'animal), agrandi deux fois. */
async function captureMouth(label) {
  const pet = await browser.box('#pet');
  const png = await browser.capture({
    x: pet.x + pet.width * 0.34,
    y: pet.y + pet.height * 0.5,
    width: pet.width * 0.32,
    height: pet.height * 0.27,
    scale: 2.2,
  });
  pictures.push({ label, png });
}

const pose = () => browser.ev(`document.querySelector('#pet').dataset.pose || ''`);

// ---- 1. Chaque visage, immobile ----
await browser.inPage(() => {
  document.querySelectorAll('.room-pet *').forEach((element) => {
    element.style.animation = 'none';
  });
});
const faceNames = await browser.inPage(() => [...document.querySelectorAll('#pet .face')]
  .map((face) => face.getAttribute('class').replace('face face-', '')));

/** Montre seulement ce visage, puis cherche les dents hors de la bouche ou traversées par une lèvre. */
function inspectFace(faceName) {
  return browser.inPage((name) => {
    document.querySelectorAll('#pet .face').forEach((face) => face.style.setProperty('display', 'none', 'important'));
    const face = document.querySelector(`#pet .face-${name}`);
    face.style.setProperty('display', 'inline', 'important');
    const teeth = [...face.querySelectorAll('.teeth > *')];
    if (teeth.length === 0) {
      return { teeth: 0, problems: [] };
    }
    const opening = face.querySelector('.mouth-open');
    const lips = [...face.querySelectorAll('.lips')];
    const svg = document.querySelector('#pet');
    const point = (x, y) => {
      const svgPoint = svg.createSVGPoint();
      svgPoint.x = x;
      svgPoint.y = y;
      return svgPoint;
    };
    const problems = [];
    teeth.forEach((tooth, index) => {
      const box = tooth.getBBox();
      // l'intérieur de la dent : son contour peut toucher le bord de la bouche
      const inset = 0.6;
      const corners = [
        [box.x + inset, box.y + inset],
        [box.x + box.width - inset, box.y + inset],
        [box.x + inset, box.y + box.height - inset],
        [box.x + box.width - inset, box.y + box.height - inset],
      ];
      if (opening) {
        for (const [x, y] of corners) {
          if (!opening.isPointInFill(point(x, y))) {
            problems.push(`dent ${index} hors de la bouche en ${x.toFixed(1)},${y.toFixed(1)}`);
          }
        }
      }
      // 41 points le long de chaque lèvre : aucun ne doit tomber dans la dent
      for (const lip of lips) {
        const length = lip.getTotalLength();
        for (let step = 0; step <= 40; step++) {
          const onLip = lip.getPointAtLength((length * step) / 40);
          const insideTooth = onLip.x > box.x + 1.2 && onLip.x < box.x + box.width - 1.2
            && onLip.y > box.y + 1.2 && onLip.y < box.y + box.height - 1.2;
          if (insideTooth) {
            problems.push(`une lèvre traverse la dent ${index}`);
            break;
          }
        }
      }
    });
    return { teeth: teeth.length, problems };
  }, faceName);
}

for (const faceName of faceNames) {
  const report = await inspectFace(faceName);
  if (report.teeth > 0) {
    check(`dents dans la bouche : ${faceName}`, report.problems.length === 0, report.problems.join('; '));
  }
  await sleep(150);
  await captureMouth(faceName);
}

// ---- 2. En mouvement : à chaque image, la boîte des dents reste dans celle de l'ouverture ----
await browser.inPage(() => {
  document.querySelectorAll('#pet .face').forEach((face) => face.style.removeProperty('display'));
});

/** Les dents sont-elles dans la bouche ouverte de ce visage ? null si ce visage n'est pas affiché. */
function teethInsideMouth(faceName) {
  return browser.inPage((name) => {
    const face = document.querySelector(`#pet .face-${name}`);
    if (getComputedStyle(face).display === 'none') {
      return null;
    }
    const mouth = face.querySelector('.mouth-open').getBoundingClientRect();
    const teeth = face.querySelector('.teeth').getBoundingClientRect();
    return teeth.left >= mouth.left - 0.5 && teeth.right <= mouth.right + 0.5
      && teeth.top >= mouth.top - 0.5 && teeth.bottom <= mouth.bottom + 0.5;
  }, faceName);
}

/** Observe un visage en mouvement : rend la liste des réponses (vrai / faux) pour les images où il était affiché. */
async function watchMouth(faceName, frameCount, intervalMs) {
  const answers = [];
  for (let frame = 0; frame < frameCount; frame++) {
    const inside = await teethInsideMouth(faceName);
    if (inside !== null) {
      answers.push(inside);
      if (answers.length <= 6) {
        await captureMouth(faceName + ' (anim)');
      }
    }
    await sleep(intervalMs);
  }
  return answers;
}

// un repas : affamé, le frigo ouvert, le premier aliment servi au clavier
sql(`update pets set hunger=30, energy=80 where user_id=${userId}`);
await browser.nav('/game', 2600);
await browser.inPage(() => document.querySelector('[data-action=feed]').click());
for (let attempt = 0; attempt < 20 && !(await browser.ev(`!!document.querySelector('.fridge-panel')`)); attempt++) {
  await sleep(300);
}
await sleep(1500);
await browser.inPage(() => {
  const food = document.querySelector('.food-chip');
  food?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
});
for (let attempt = 0; attempt < 60 && (await pose()) !== 'eating'; attempt++) {
  await sleep(100);
}
const whileEating = await watchMouth('eat', 14, 120);

// un bâillement : très fatigué, on attend qu'il bâille tout seul (le moment est tiré au hasard : 5 minutes au plus)
sql(`update pets set hunger=80, energy=16 where user_id=${userId}`);
await browser.nav('/game', 2600);
const yawnWaitStart = Date.now();
while (Date.now() - yawnWaitStart < 5 * 60 * 1000 && (await pose()) !== 'yawn') {
  await sleep(100);
}
console.log(`bâillement attendu ${Math.round((Date.now() - yawnWaitStart) / 1000)} s`);
const whileYawning = await watchMouth('yawn', 14, 110);

check('en mâchant, les dents restent dans la bouche à chaque image',
  whileEating.length >= 3 && whileEating.every(Boolean), `${whileEating.length} images`);
check('en bâillant, les dents restent dans la bouche à chaque image',
  whileYawning.length >= 3 && whileYawning.every(Boolean), `${whileYawning.length} images`);

await saveGallery(browser, `teeth_${tag}`, [{ title: '', pictures }], { width: 1200, height: 900 });
console.log(`teeth ${tag}: ${results.filter(Boolean).length}/${results.length}`);
browser.close();
