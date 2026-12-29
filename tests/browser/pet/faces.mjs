// La galerie des visages qui comptent (faim, serein, joie, fatigue, bâillement, sommeil) pour les cinq espèces :
// une seule image, tests/browser/out/faces.png. Outil pour regarder : il ne vérifie rien.
// Comment : pour chaque visage, les besoins sont réglés dans la base (compte de test), la page est rechargée, puis la pose
// est forcée sur l'animal et ses animations sont figées avant la capture.
// Usage : node tests/browser/pet/faces.mjs
import { open, sleep, sql, saveGallery } from '../lib/browser.mjs';

const SPECIES = ['kitty', 'sprout', 'flame', 'blob', 'rabbit'];
const CONTENT = 'hunger=80, happiness=80, energy=80, cleanliness=80';
const TIRED = 'hunger=80, happiness=70, energy=24, cleanliness=80';
// [nom, besoins dans la base, pose forcée sur l'animal]
const FACES = [
  ['hungry', 'hunger=8, happiness=70, energy=80, cleanliness=80', ''],
  ['serene', CONTENT, 'content'],
  ['joy', CONTENT, 'joy'],
  ['tired', TIRED, ''],
  ['yawn', TIRED, 'yawn'],
  ['asleep', 'hunger=80, happiness=70, energy=80, cleanliness=80', 'sleeping'],
];

const browser = await open();

/** Force une pose (ou aucune) et fige toutes les animations de l'animal. */
function freezePose(pose) {
  return browser.inPage((wantedPose) => {
    if (wantedPose) {
      document.querySelector('#pet').dataset.pose = wantedPose;
    }
    document.querySelectorAll('.room-pet *').forEach((element) => {
      element.style.animation = 'none';
    });
  }, pose);
}

/** Capture la tête de l'animal : le centre de sa boîte, sans le bas du corps. */
async function captureFace() {
  const pet = await browser.box('#pet');
  return browser.capture({
    x: pet.x + pet.width * 0.2,
    y: pet.y + pet.height * 0.2,
    width: pet.width * 0.6,
    height: pet.height * 0.62,
    scale: 0.7,
  });
}

const sections = [];
for (const species of SPECIES) {
  const username = 'g_' + species + Date.now().toString().slice(-5);
  await browser.size(1280, 800);
  await browser.register(username);
  await browser.createPet('Gigi', species);
  const userId = `(select id from users where username='${username}')`;

  const pictures = [];
  for (const [label, needs, pose] of FACES) {
    sql(`update pets set ${needs}, health=100 where user_id=${userId};`);
    await browser.nav('/game', 2400);
    await freezePose(pose);
    await sleep(300);
    pictures.push({ label, png: await captureFace() });
  }
  sections.push({ title: species, pictures });
}

await saveGallery(browser, 'faces', sections, { width: 1100, height: 1300 });
browser.close();
