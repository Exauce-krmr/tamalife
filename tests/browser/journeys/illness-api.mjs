// La maladie par les vraies routes HTTP du jeu (règles, protections, persistance), appelées depuis la page avec son jeton CSRF :
// pas de soin pour un animal en bonne santé ; malade, pas de jeu ni de mini-jeu ; soins inconnus ou mal formés refusés ; trois
// soins simultanés n'en font qu'un ; le bon soin laisse environ 30 % du temps ; un écart obligatoire entre deux soins ; les soins
// ne guérissent jamais d'un coup ; la fin naturelle (même joueur absent) ; endormi, pas de soin et la maladie passe deux fois
// plus vite ; mort, pas de soin.
// Un compte de test neuf est créé pour ce scénario (aucun autre compte n'est touché).
// Usage : node tests/browser/journeys/illness-api.mjs
import { open, sql } from '../lib/browser.mjs';

const results = [];

function check(name, passed, detail = '') {
  results.push({ name, passed: !!passed, detail });
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();
const username = 'i_' + Date.now().toString().slice(-6);
const userId = `(select id from users where username='${username}')`;
const petId = `(select id from pets where user_id=${userId})`;
const petValue = (column) => sql(`select ${column} from pets where user_id=${userId};`);
const setPet = (values) => sql(`update pets set ${values} where user_id=${userId};`);
const now = () => Math.floor(Date.now() / 1000);
const caresLogged = () => +sql(`select count(*) from action_logs where action='care' and pet_id=${petId}`);
const recoveryMemories = () => +sql(`select count(*) from pet_memories where memory_key='first_recovery' and pet_id=${petId}`);

/** Un POST JSON depuis la page, qui rend { status, body }. */
function post(url, body = {}) {
  return browser.inPage(async (address, payload) => {
    const token = document.querySelector('meta[name=csrf-token]').content;
    const response = await fetch(address, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token, 'Accept': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await response.json().catch(() => ({}));
    return { status: response.status, body: json };
  }, url, body);
}

/** Trois soins envoyés en même temps, et leurs codes HTTP. */
function threeSimultaneousCares(care) {
  return browser.inPage((careName) => {
    const token = document.querySelector('meta[name=csrf-token]').content;
    const sendCare = () => fetch('/game/care', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token, 'Accept': 'application/json' },
      body: JSON.stringify({ care: careName }),
    }).then((response) => response.status);
    return Promise.all([sendCare(), sendCare(), sendCare()]);
  }, care);
}

const gameState = () => browser.inPage(() => fetch('/game/state').then((response) => response.json()));

// ---- Préparation : un lapin en bonne santé ----
await browser.size(1280, 800);
await browser.register(username);
await browser.createPet('Gigi', 'rabbit');
await browser.nav('/game', 2200);

let response = await post('/game/care', { care: 'tisane' });
check('un animal en bonne santé ne prend pas de soin (422)', response.status === 422, response.body.error);

// ---- Malade (un rhume de 3 h) : l'état, les jeux interdits, les soins mal formés ----
const fallenIllAt = now();
const coldTimes = `illness_started_at=${fallenIllAt}, illness_ends_at=${fallenIllAt + 10800}`;
setPet(`illness_kind='cold', ${coldTimes}, illness_cared_at=0, health=60`);
let state = await gameState();
check(
  "l'état montre la maladie",
  state.illness.active && state.illness.kind === 'cold' && state.illness.severity > 0.95 && state.pet.mood === 'sick',
  JSON.stringify(state.illness),
);
response = await post('/game/action', { action: 'play', item: null });
check('pas de jeu quand il est malade (422)', response.status === 422, response.body.error);
response = await post('/minigame/start', { game: 'ball', level: '' });
check('pas de mini-jeu quand il est malade (422)', response.status === 422, response.body.error);
response = await post('/game/care', { care: 'poison' });
check('un soin inconnu est refusé', response.status === 422);
response = await post('/game/care', { care: ['tisane'] });
check('un soin du mauvais type (une liste) est refusé', response.status === 422);

// ---- Trois soins simultanés : un seul passe ----
const simultaneous = await threeSimultaneousCares('tisane');
check(
  'trois soins simultanés : un seul accepté',
  simultaneous.filter((status) => status === 200).length === 1,
  JSON.stringify(simultaneous),
);
const secondsLeft = +petValue('illness_ends_at') - now();
check('le bon soin laisse environ 30 % du temps', secondsLeft > 3000 && secondsLeft < 3400, String(secondsLeft));
check('santé +4 et un soin noté', +petValue('health') >= 63.9 && caresLogged() === 1, petValue('health'));
response = await post('/game/care', { care: 'tisane' });
check('un second soin juste après est refusé (écart obligatoire)', response.status === 422, response.body.error);

// ---- Les soins ne guérissent jamais d'un coup ----
// on enchaîne des soins en reculant le dernier dans le temps (l'écart obligatoire est respecté)
for (let attempt = 0; attempt < 6; attempt++) {
  setPet('illness_cared_at=illness_cared_at-200');
  response = await post('/game/care', { care: 'tisane' });
  if (!(await gameState()).illness.active) {
    break;
  }
}
state = await gameState();
check(
  "les soins ne la finissent jamais d'un coup : il reste au moins 2 minutes",
  state.illness.active && state.illness.ends_at - state.server_time >= 100,
  JSON.stringify(state.illness),
);
setPet(`illness_ends_at=${now() - 5}`);
state = await gameState();
check("puis elle finit d'elle-même", !state.illness.active && state.events.some((event) => event.type === 'illness_end'));
check('le souvenir de la guérison est écrit', recoveryMemories() === 1);
check("l'humeur n'est plus « malade »", state.pet.mood !== 'sick');

// ---- Fin naturelle pendant l'absence du joueur ----
const awayStart = now();
setPet(`illness_kind='weary', illness_started_at=${awayStart - 20000}, illness_ends_at=${awayStart - 5000}, illness_last_end=0`);
state = await gameState();
check(
  "une maladie arrivée à sa fin pendant l'absence du joueur est finie au regard suivant",
  !state.illness.active && state.events.some((event) => event.type === 'illness_end'),
  JSON.stringify(state.events),
);

// ---- Endormi : pas de soin ; et dormir malade fait passer la maladie deux fois plus vite ----
const asleepStart = now();
const chillTimes = `illness_started_at=${asleepStart}, illness_ends_at=${asleepStart + 10800}`;
setPet(`illness_kind='chill', ${chillTimes}, illness_cared_at=0, energy=40`);
response = await post('/game/action', { action: 'sleep', item: null });
check('un animal malade peut dormir', response.status === 200, response.body.error);
response = await post('/game/care', { care: 'compress' });
check('pas de soin pendant le sommeil (422)', response.status === 422, response.body.error);
// une heure de sommeil simulée : le début du sommeil et le dernier calcul reculés d'une heure
setPet('activity_started_at=activity_started_at-3600, last_tick_at=last_tick_at-3600, illness_ends_at=illness_ends_at-0');
state = await gameState();
const remaining = state.illness.ends_at - state.server_time;
check(
  'une heure de sommeil retire une heure de plus à la maladie (deux fois plus vite)',
  remaining < 7300 && remaining > 7000,
  String(remaining),
);

// ---- Mort : pas de soin ----
setPet('is_alive=0, health=0');
response = await post('/game/care', { care: 'syrup' });
check('un animal mort ne prend pas de soin (422)', response.status === 422, response.body.error);

// les refus 422 sont les réponses attendues de ce scénario
const errors = [...new Set(browser.errors)].filter((error) => !error.startsWith('HTTP 422'));
check('aucune erreur JavaScript', errors.length === 0, JSON.stringify(errors));

const failedCount = results.filter((result) => !result.passed).length;
console.log(`illness API: ${results.length - failedCount}/${results.length}`);
browser.close();
