// La maladie vue dans le navigateur : l'animal malade en a l'air et montre un symptôme de son espèce ; en guérissant, son
// visage s'améliore et les symptômes se font rares ; une maladie qui finit pendant que le navigateur est fermé laisse un animal
// guéri, et le journal le raconte. Comment : la maladie est posée dans la base (compte de test), puis lue par /game/state et sur
// la page (#pet, data-ill et le compteur data-symptoms).
// Un compte de test neuf est créé pour ce scénario (aucun autre compte n'est touché).
// Usage : node tests/browser/journeys/illness.mjs [largeur hauteur espèce tactile(0|1) [rm]]
import { open, sleep, sql } from '../lib/browser.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const touch = process.argv[5] === '1';
const reducedMotion = process.argv[6] === 'rm';

const GAME_PAGE_LOAD_MS = 3000;
const ILLNESS_OF_SPECIES = { kitty: 'cold', rabbit: 'chill', sprout: 'weary', flame: 'cold', blob: 'chill' };
const illness = ILLNESS_OF_SPECIES[species];

const results = [];

function check(name, passed, detail = '') {
  results.push({ name, passed: !!passed, detail });
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open({ rm: reducedMotion });
const username = 'n_' + Date.now().toString().slice(-6);
const userId = `(select id from users where username='${username}')`;
const now = () => Math.floor(Date.now() / 1000);
const symptomCount = async () => +(await browser.ev(`document.getElementById('pet').dataset.symptoms||0`));
const shownIllness = () => browser.ev(`document.getElementById('pet').dataset.ill`);

function recoveryMemories() {
  return +sql(`select count(*) from pet_memories where memory_key='first_recovery'
    and pet_id=(select id from pets where user_id=${userId})`);
}

/** L'humeur de l'animal et sa maladie, selon le serveur. */
function serverState() {
  return browser.inPage(async () => {
    const state = await fetch('/game/state').then((response) => response.json());
    return { mood: state.pet.mood, illness: state.illness };
  });
}

/** Compte les symptômes montrés pendant `seconds` secondes, et prend une capture du premier. */
async function countSymptoms(seconds) {
  const countAtStart = await symptomCount();
  const start = Date.now();
  let captured = false;
  while (Date.now() - start < seconds * 1000) {
    await sleep(500);
    if (!captured && (await symptomCount()) > countAtStart) {
      await sleep(350);   // le symptôme est en cours d'animation
      await browser.shot(`ill_${illness}_${species}_${width}x${height}`);
      captured = true;
    }
  }
  return (await symptomCount()) - countAtStart;
}

// ---- Préparation : un animal qui vient de tomber malade (3 h de maladie) ----
await browser.size(width, height, touch);
await browser.register(username);
await browser.createPet('Gigi', species);
const needs = 'hunger=70, cleanliness=70, energy=70, happiness=60, health=70';
const illnessValues = `illness_kind='${illness}', illness_started_at=${now()}, illness_ends_at=${now() + 10800}`;
sql(`update pets set ${needs}, ${illnessValues}, illness_cared_at=0 where user_id=${userId};`);
await browser.nav('/game', GAME_PAGE_LOAD_MS);

// ---- Malade ----
let state = await serverState();
check(
  "au début l'animal a l'air malade (visage malade)",
  state.mood === 'sick' && state.illness.active,
  JSON.stringify(state),
);
check("l'animal montre sa maladie (data-ill)", (await shownIllness()) === illness);
if (!reducedMotion) {
  const symptoms = await countSymptoms(34);
  check(`un symptôme de son espèce (${illness}) se montre en moins de 34 s`, symptoms >= 1, String(symptoms));
} else {
  const symptoms = await countSymptoms(20);
  check("mouvement réduit : pas d'animation de symptôme", symptoms === 0, String(symptoms));
}

// ---- La guérison : les visages s'améliorent à mesure que la maladie s'en va (il reste 25 min) ----
sql(`update pets set illness_ends_at=${now() + 1500} where user_id=${userId};`);
await browser.nav('/game', GAME_PAGE_LOAD_MS);
state = await serverState();
check('presque guéri : le visage est seulement fatigué (malade -> fatigué)', state.mood === 'tired', JSON.stringify(state.mood));
if (!reducedMotion) {
  const symptoms = await countSymptoms(40);
  check(
    "les symptômes se font plus rares en guérissant (moins qu'au début de la maladie)",
    symptoms <= 2,
    String(symptoms),
  );
}

// ---- La maladie finit pendant que le navigateur est ailleurs : le prochain regard trouve un animal guéri ----
await browser.nav('/about', 800);
sql(`update pets set illness_ends_at=${now() - 600} where user_id=${userId};`);
await browser.nav('/game', GAME_PAGE_LOAD_MS);
state = await serverState();
check(
  'la maladie a fini pendant que le navigateur était fermé',
  !state.illness.active && state.mood !== 'sick' && state.mood !== 'tired',
  JSON.stringify(state.mood),
);
check('plus de donnée de symptôme', (await shownIllness()) === '');
check('la guérison est notée dans le journal', recoveryMemories() === 1);
await browser.nav('/journal', 1800);
check('le journal la montre', await browser.ev(`document.body.innerText.includes('Bien remis')`));

const errors = [...new Set(browser.errors)];
check('aucune erreur JavaScript ni HTTP', errors.length === 0, JSON.stringify(errors));

const failedCount = results.filter((result) => !result.passed).length;
const mode = `${touch ? 'touch' : 'mouse'} ${species}${reducedMotion ? ' RM' : ''}`;
console.log(`${width}x${height} ${mode}: ${results.length - failedCount}/${results.length}`);
browser.close();
