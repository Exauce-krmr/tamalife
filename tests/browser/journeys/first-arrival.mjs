// La première arrivée dans la maison : le message de bienvenue d'un nouveau compagnon, puis les bulles de premier contact
// (d'abord les pièces, ensuite les besoins), l'une après l'autre, jamais deux à la fois
// (point 12 de docs/conception/historique-des-decisions.md).
// Comment : un compte de test neuf, les astuces remises à zéro, puis la page est observée pendant 14 secondes (une mesure
// toutes les 200 ms) ; on note la suite des messages et des bulles vus à l'écran.
// Usage : node tests/browser/journeys/first-arrival.mjs [largeur] [hauteur] [touch]
import { open, sleep } from '../lib/browser.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const touch = process.argv[4] === 'touch';

// 70 mesures espacées de 200 ms : assez long pour voir passer la bienvenue, puis les deux bulles
const SAMPLE_COUNT = 70;
const SAMPLE_INTERVAL_MS = 200;

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();

// ---- Préparation : un joueur qui vient d'adopter, sans aucune astuce déjà vue ----
const username = 'fa_' + Date.now().toString().slice(-6);
await browser.size(width, height, touch);
await browser.register(username);
await browser.createPet('Gigi', 'kitty');
// la page d'adoption laisse ce marqueur pour que le jeu dise « Bienvenue » à l'arrivée (resources/js/pages/pet-create.js)
await browser.inPage((petName) => {
  localStorage.removeItem('tamalife:hints');
  sessionStorage.setItem('tama:welcome', petName);
}, 'Gigi');
await browser.nav('/game', 300);

/** Ce qui est affiché maintenant : les messages (toasts) et la bulle d'astuce visible (début du texte seulement). */
function readMessages() {
  return browser.inPage(() => {
    const toasts = [...document.querySelectorAll('.toast-stack .toast')].map((toast) => toast.textContent.trim().slice(0, 30));
    const tip = document.getElementById('tip');
    return { toasts, tip: tip && !tip.hidden ? tip.textContent.slice(0, 30) : '' };
  });
}

// ---- Action : observer l'écran et retenir chaque changement ----
const sequence = [];            // la suite des états différents : « messages / bulle »
let samplesWithBoth = 0;        // les mesures où un message et une bulle étaient visibles ensemble
for (let sample = 0; sample < SAMPLE_COUNT; sample++) {
  const screen = await readMessages();
  if (screen.toasts.length > 0 && screen.tip) {
    samplesWithBoth++;
  }
  const description = (screen.toasts.join('|') || '-') + ' / ' + (screen.tip || '-');
  if (sequence.at(-1) !== description) {
    sequence.push(description);
  }
  await sleep(SAMPLE_INTERVAL_MS);
}
console.log(sequence.join('\n'));

// ---- Vérification ----
const firstIndexOf = (pattern) => sequence.findIndex((description) => pattern.test(description));
const welcomeIndex = firstIndexOf(/Bienvenue/);
const roomsIndex = firstIndexOf(/pièces de la maison/);
const needsIndex = firstIndexOf(/Touche un besoin/);

check('le message de bienvenue est affiché', welcomeIndex !== -1);
check('la bulle des pièces vient ensuite', roomsIndex !== -1 && roomsIndex > welcomeIndex);
check('jamais une bulle et un message en même temps', samplesWithBoth === 0, `${samplesWithBoth} mesures`);
check('la bulle des besoins vient après celle des pièces', needsIndex > roomsIndex);

console.log(`first-arrival ${width}x${height}: ${results.filter(Boolean).length}/${results.length}`);
browser.close();
process.exit(0);
