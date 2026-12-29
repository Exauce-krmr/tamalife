// L'écran de jeu (pages/game.blade.php) : il demande l'état au serveur et ANIME la réponse. Il ne calcule jamais une
// statistique : PHP décide chaque action (un tour) et renvoie le nouvel état.
//
// Ce fichier est la RACINE DE COMPOSITION de l'écran de jeu : il crée les modules, donne à chacun ce dont il a besoin (des
// fonctions, pas des variables globales) et les relie. Le travail lui-même est fait dans les modules :
//   l'état reçu et les demandes à PHP   game/session.js        les anneaux des besoins, la carte du nom   game/needs-view.js
//   les soins (nourrir, jouer, laver)  game/cares.js          la liste « avec quel objet ? »             game/picker.js
//   les objets touchés dans les pièces game/room-objects.js   se déplacer dans la maison, « retour »     game/room-navigation.js
//   caresser l'animal                  game/pet-caress.js     les mots sur l'état                        game/texts.js
//   l'animal (allure, gestes)          pet/view.js et pet/    les pièces et leurs objets                 house/, room/, scene/
//   ce qui peut se faire maintenant    house/director.js      la caméra d'un téléphone                   house/camera.js
//   la cuisine, la gamelle             kitchen/               la salle de bain, le bain                  bathroom/
//   les mini-jeux                      minigames/             la manette, le clavier                     pad/ (lancé par app.js)
//
// Entrées : l'état du jeu et le catalogue des objets, écrits par PHP dans #game (data-state, data-items).
// Ce qu'il change : le DOM de l'écran de jeu, par les modules ; ici seulement le redessin à chaque nouvel état (renderState),
//           l'entrée dans une pièce (onRoomChanged), quelques écouteurs de l'interface autour de la pièce, et les crochets
//           window.__* lus par les tests navigateur (tests/browser/).
// Sorties : aucune exportation ; le module s'exécute une fois à l'ouverture de la page et nettoie tout à « pagehide ».
// Dialogue avec PHP : uniquement par ui.js (postJson, getJson), regroupé dans game/session.js ; les mini-jeux et la balle ont
//           leurs propres demandes (minigames/, game/ball-session.js).
//
// L'ORDRE DE CRÉATION COMPTE (chaque module ajoute ses éléments et ses écouteurs à la page) : il suit l'ordre historique,
// par exemple la scène avant la maison. Les fonctions passées sous forme « () => module » visent des modules créés plus bas :
// elles ne sont appelées qu'après la fin de cette initialisation.
import gsap from 'gsap';
import { toast } from '../shared/ui.js';
import { createPetView } from '../pet/view.js';
import { createDaylight } from '../room/daylight.js';
import { createZones } from '../room/zones.js';
import { createActivities } from '../room/activities.js';
import { createPond } from '../room/pond.js';
import { applyDecor } from '../room/decor.js';
import { createArena } from '../minigames/stage.js';
import { createDreams } from '../pet/bubbles/dreams.js';
import { initTips, hint, hide as hideTip } from '../ui/tips.js';
import { createHouse } from '../house/house.js';
import { createStage } from '../scene/stage.js';
import { screenRectOf, roomPointOf } from '../scene/objects.js';
import { createPopovers } from '../ui/popovers.js';
import { createDirector } from '../house/director.js';
import { createRoomCamera } from '../house/camera.js';
import { startTweenHygiene } from '../pet/body/tween-hygiene.js';
import { unavailableReason as explainUnavailable } from '../game/texts.js';
import { ROOM_ZONES } from '../house/rooms.js';
import { createKitchen } from '../kitchen/kitchen.js';
import { openLeaf, closeLeaf, resetLeaves } from '../house/doors.js';
import { showFarewell } from '../game/farewell.js';
import { initSettings } from '../ui/settings.js';
import { createBathroom } from '../bathroom/bathroom.js';
import { createBath } from '../bathroom/bath.js';
import { createGameSession } from '../game/session.js';
import { createNeedsView } from '../game/needs-view.js';
import { createPicker } from '../game/picker.js';
import { createRoomNavigation } from '../game/room-navigation.js';
import { createCares } from '../game/cares.js';
import { createPetCaress } from '../game/pet-caress.js';
import { createRoomObjects } from '../game/room-objects.js';

// Règles d'affichage (elles ne changent rien au jeu, seulement ce qu'on montre)
const DIRTY_BELOW = 40;                         // en dessous, l'animal a l'air sale
const MAX_ATTENTION_REQUESTS = 2;               // l'animal vient demander de l'attention au plus deux fois par visite...
const ATTENTION_PAUSE_MS = 5 * 60 * 1000;       // ... et jamais deux fois en cinq minutes : il n'insiste pas
const AUTONOMY_REPEAT_MS = 10 * 60 * 1000;      // un même geste autonome est signalé au plus une fois par dix minutes
const ENTERING_DOOR_CLOSE_MS = 1500;            // la porte par laquelle l'animal entre se referme derrière lui
const FOLLOW_PET_AFTER_ENTRY_MS = 1600;         // (téléphone) la vue rejoint l'animal une fois qu'il est entré

// Chaque soin du dock a sa pièce (house/rooms.js) : le dock y mène d'abord quand on est ailleurs.
// Nourrir et laver ont leur propre chemin (la cuisine, la salle de bain : game/cares.js).
const CARE_ROOMS = { play: ['bedroom'], sleep: ['bedroom'] };

// La première visite d'une pièce : une bulle d'aide montre l'objet par lequel commencer (une seule fois, ui/tips.js)
const FIRST_VISIT_HINTS = {
  playroom: ['horse', 'Touche un jouet : ton animal vient jouer avec.'],
  garden: ['butterfly', 'Touche le papillon, les fleurs ou la mare : ton animal explore.'],
  kitchen: ['fridge', 'Le frigo et la planche préparent les repas.'],
  bathroom: ['tub', 'La baignoire, la brosse et la pharmacie prennent soin de lui.'],
};

// ---- Ce que PHP a écrit dans la page ----

const root = document.getElementById('game');
const initialState = JSON.parse(root.dataset.state);
const items = JSON.parse(root.dataset.items);                  // le catalogue (nom, type, icône)
const roomFrame = document.querySelector('.room-frame');      // la pièce à l'écran (ses calques, ses zones, ses activités)

// ---- L'animal et l'état reçu du serveur ----

const petElement = document.getElementById('pet');
const petView = createPetView(petElement);                    // tout ce qui concerne l'allure et les gestes de l'animal
const stopTweenHygiene = startTweenHygiene(gsap);             // les animations qui ne pourront jamais jouer sont retirées
const session = createGameSession({ initialState, petView, onState: renderState });
const isSleeping = session.isSleeping;

welcomeNewlyAdoptedPet();

const pickerElement = document.getElementById('picker');
const buttons = document.querySelectorAll('[data-action]');
const sleepButton = document.querySelector('[data-action="sleep"]');
const sleepNote = document.getElementById('sleep-note');
const housePlan = document.querySelector('.house-plan');
const needsView = createNeedsView({ buttons, sleepButton, sleepNote, items, session, unavailableReason });

let house = null;                      // les pièces (house/house.js), créées une fois la scène construite
let zonesByRoom = {};                  // les objets touchables de chaque pièce
let lastDecorKey = null;               // les décorations du dernier état affiché (pour redessiner la chambre si elles changent)
let attentionRequests = 0;             // combien de fois l'animal a demandé de l'attention pendant cette visite
let lastAttentionRequestAt = 0;
const lastAutonomyReportAt = {};       // gestes autonomes déjà signalés au serveur : « geste:objet » -> heure

/**
 * Le directeur des activités (house/director.js, docs/conception/historique-des-decisions.md) : le seul endroit qui dit ce que
 * l'animal peut faire maintenant. Une demande qu'il refuse se voit par un geste : l'objet frissonne, l'animal regarde le joueur.
 */
const director = createDirector({
  room: () => house?.current ?? 'bedroom',
  onRefuse(activityName) {
    zonesByRoom[house?.current]?.refuse(activityName);
    petView.glance(0);
  },
});

const navigation = createRoomNavigation({ getHouse: () => house, session, petView, director });

// Les rêves et cauchemars de l'animal endormi : le serveur envoie les événements du sommeil, pet/bubbles/dreams.js les montre
const dreams = createDreams({
  wrapper: petElement.closest('.room-pet'),
  species: initialState.pet.species,
  serverNow: session.serverNow,
  onNightmare: (isNightmare, nightmareOptions) => petView.setNightmare(isNightmare, nightmareOptions),
  onDispel: session.dispelNightmare,
});

needsView.installTipTexts();
initTips();

// ---- Les soins (game/cares.js) : la liste de choix, la gamelle et la brosse sont créées ici ----

const picker = createPicker(pickerElement);
const cares = createCares({
  root,
  roomFrame,
  petElement,
  items,
  session,
  petView,
  picker,
  needsView,
  navigation,
  director,
  getHouse: () => house,
  getKitchen: () => kitchen,
  getBathroom: () => bathroom,
  getBath: () => bath,
  focusRoom,
  unfocusRoom,
  setZonesEnabled,
});
const send = cares.send;

buttons.forEach((button) => button.addEventListener('click', () => onCareButtonPressed(button)));

// ---- Toucher l'animal (game/pet-caress.js) ----

const petCaress = createPetCaress({
  petElement,
  roomFrame,
  petView,
  session,
  canTouch,
  getCurrentRoom: () => house?.current,
});
petView.onAutonomy(noteAutonomy);

// ---- Les objets des pièces (game/room-objects.js) ----

const roomObjects = createRoomObjects({
  roomFrame,
  petElement,
  items,
  session,
  petView,
  director,
  cares,
  navigation,
  focusRoom,
  rooms: {
    useActivity: (name) => activities.use(name),
    openFridge: () => kitchen.openFridge(),
    hintBoard: () => kitchen.hintBoard(),
    openShelf: () => bathroom.openShelf(),
    openCabinet: () => bathroom.openCabinet(),
    openMemoryGame: () => arena.open(),
  },
});
const bedroomZones = createZones(roomFrame, roomObjects.bedroomZoneDefinitions(), roomObjects.useBedroomObject, {
  onHover: roomObjects.glanceAt,       // le pointeur est sur un objet : l'animal y jette un coup d'œil
});

// La salle de jeux et le jardin : jouets et choses à regarder (room/activities.js), et l'animal qui explore tout seul
const activities = createActivities({
  roomFrame,
  addSceneSpeck: (speckOptions) => stage?.addSpeck(speckOptions),
  petView,
  director,
  getState: session.getState,
  isSleeping,
  canPlay: () => !unavailableReason('play'),
  play: () => send('play', null),
  recordAutonomy: noteAutonomy,
  currentRoomId: () => house.current,
});

zonesByRoom = { bedroom: bedroomZones };
Object.entries(ROOM_ZONES).forEach(([room, zoneDefinitions]) => {
  zonesByRoom[room] = createZones(roomFrame, zoneDefinitions, roomObjects.useRoomObject(room), { onHover: roomObjects.glanceAt, room });
});

// ---- La cuisine (kitchen/), la salle de bain et le bain (bathroom/) ----

const notifyError = (message) => toast(message, 'error');

// le joueur a mis un aliment dans la gamelle : le serveur vérifie, consomme l'aliment et nourrit l'animal
const kitchen = createKitchen({
  frame: roomFrame,
  getState: session.getState,
  items,
  petView,
  serve: (item, serveOptions) => send('feed', item, { serve: serveOptions }),
  notify: notifyError,
});
// (téléphone : la gamelle doit être à l'écran pendant qu'on y verse les croquettes)
roomFrame.querySelector('.room-zone[data-zone="kibble"]')?.addEventListener('pointerdown', (event) => {
  focusRoom();
  kitchen.kibbleDown(event);
});

const bath = createBath({
  frame: roomFrame,
  petElement,
  petView,
  getState: session.getState,
  items,
  notify: notifyError,
  finish: (product) => send('clean', product, { groomed: true }),
  onEnd: () => cares.releaseBusy(),
});

const bathroom = createBathroom({
  frame: roomFrame,
  petView,
  getState: session.getState,
  items,
  brush: cares.brushWith,
  care: cares.giveCare,
  notify: notifyError,
});

petView.setToys(cares.ownedToys(), initialState.bond.favorite);
petElement.tabIndex = 0;
petElement.setAttribute('aria-label', `${initialState.pet.name}, ton animal. Entrée pour le toucher.`);

// Les mini-jeux s'ouvrent par-dessus la pièce ; leurs résultats reviennent sous forme d'un nouvel état du jeu
const arena = createArena({
  petElement,
  getState: session.getState,
  onState: adoptMiniGameAnswer,
});

// ---- La maison : cinq pièces dans le même cadre (house/), dessinées par la scène (scene/stage.js) ----

const stage = createStage(roomFrame);
window.__tamaStage = stage;   // les tests navigateur attendent la scène (whenReady) et la mesurent (__tamaScene ci-dessous)
window.__tamaScene = { rect: (selector) => screenRectOf(document.querySelector(selector)), roomPoint: roomPointOf };
house = createHouse({
  frame: roomFrame,
  initial: readRememberedRoom(),
  canMove: () => session.isAlive() && !isSleeping() && petView.canLeave() && !director.occupied(),
  onRequest: navigation.requestRoom,
  onChange: onRoomChanged,
});
if (house.current !== 'bedroom') {
  petView.setLife({ room: house.current });
  zonesByRoom[house.current].place();
}
stage.showRoom(house.current);
navigation.registerBackLayer();

// ---- L'interface autour de la pièce (pages/game.blade.php) : menus, pastille de la pièce, besoins qui mènent quelque part ----

const { close: closePopovers } = createPopovers();
initSettings();
document.getElementById('room-menu')?.addEventListener('click', (event) => {
  if (event.target.closest('[data-room-go]')) closePopovers();
});
document.querySelector('[data-care-need]')?.addEventListener('click', goToMedicineCabinet);
// les besoins écrits dans la carte du nom mènent aux mêmes endroits que les anneaux
document.querySelectorAll('[data-need-go]').forEach((needLink) => needLink.addEventListener('click', () => {
  closePopovers();
  document.querySelector(`.need[data-need="${needLink.dataset.needGo}"]`)?.click();
}));
// le bouton « réveiller » de l'étiquette du sommeil est le même que l'anneau de l'énergie (qui dit alors « Réveiller »)
sleepNote.querySelector('.sleep-tag-wake')?.addEventListener('click', () => sleepButton.click());
// une bulle de souhait de l'animal (une assiette, un oreiller) se touche : elle mène à ce qu'elle demande
petView.onWish((wishKind) => document.querySelector(`.need[data-need="${wishKind === 'food' ? 'hunger' : 'energy'}"]`)?.click());

// Sur un téléphone la pièce défile ; pendant une activité elle est montrée en entier, sinon la vue suit l'animal
const camera = createRoomCamera({
  cell: document.querySelector('.room-cell'),
  frame: roomFrame,
  pet: petElement,
  relayout: () => petView.relayout(),
});
navigation.showPlace(house.current);
requestAnimationFrame(() => followPet(false));

// ---- Premier affichage ----

session.adopt(session.getState(), { instant: true });    // un animal déjà endormi est simplement sur son lit
showArrival();
session.startAutoRefresh();
activities.start();
const pond = createPond({
  roomFrame,
  isGardenShown: () => house.current === 'garden',
  addSceneSpeck: (speckOptions) => stage.addSpeck(speckOptions),
});
pond.start();
hint('plan', document.querySelector('.hud-room'), 'Les pièces de la maison sont ici.', { after: 2500, lasts: 5000 });
hint('needs', document.querySelector('.need'), 'Touche un besoin : ton animal va là où on y répond.', { after: 8000, lasts: 5000 });
// le papillon vole à travers le jardin : sa zone de toucher le suit
const butterflyTimer = setInterval(followButterfly, 500);

// Le cycle du jour et de la nuit ne change que la lumière de la pièce (variables CSS), jamais le jeu
const daylight = createDaylight(roomFrame, {
  actors: roomFrame ? [roomFrame.querySelector('.room-pet'), ...roomFrame.querySelectorAll('.room-front')] : [],
});

window.addEventListener('pagehide', stopEverything, { once: true });

// ---- Ce que suit le directeur des activités (les longs modules gardent leur logique ; le directeur seul juge) ----

director.track('care', 'engaged', () => session.isBusy());       // un soin en route vers le serveur, un repas servi
director.track('bath', 'engaged', () => bath.isActive());
director.track('ball', 'engaged', () => cares.isFetchActive());
director.track('brush', 'engaged', () => cares.isGroomActive());
director.track('memory', 'engaged', () => arena.isOpen());
director.track('fridge', 'panel', () => kitchen.isOpen(), () => kitchen.close());   // fermé par un changement de pièce : rien n'est utilisé
director.track('shelf', 'panel', () => bathroom.isOpen(), () => bathroom.close());
// les objets inutilisables maintenant ne s'allument pas sous le pointeur (touchés quand même, ils frissonnent : onRefuse)
setInterval(() => roomFrame.classList.toggle('is-occupied', director.occupied()), 200);

// Crochets pour les tests navigateur
window.__tamaDirector = director;
window.__gsap = gsap;                                // les mesures de performance mettent les animations en pause (tests/browser/perf/)
window.__tamaPetView = petView;                      // les tests pilotent l'animal (tests/browser/rooms/table-clear.mjs)
window.__tamaActivities = activities;                // les places calculées (tests/browser/rooms/placements.mjs)

// =====================================================================================================================
// Les fonctions ci-dessous sont appelées par l'initialisation ci-dessus (les déclarations de fonctions sont « remontées »).
// =====================================================================================================================

// ---- Redessiner l'écran à chaque nouvel état du serveur ----

/** Met l'écran à jour avec l'état renvoyé par le serveur. `deltas` : montrer les « +12 » (après une action du joueur). */
function renderState(nextState, previousState, { deltas = false, instant = false } = {}) {
  const pet = nextState.pet;
  needsView.renderNeeds(pet, deltas && previousState ? previousState.pet : null);
  sendMoodToPet(nextState, previousState);
  petView.setBond({ tier: nextState.bond.tier, tendencies: nextState.bond.tendencies });
  petView.setSleeping(nextState.activity.type === 'sleep', { instant });
  needsView.renderBond(nextState.bond);
  setZonesEnabled(pet.alive);
  applyDecor(roomFrame, nextState.room.decor, items);       // les décorations installées (changées depuis l'inventaire)
  redrawBedroomIfDecorChanged(nextState.room.decor);
  // ce dont dépendent les comportements autonomes : le moment de la journée (la lumière), les besoins, les nouvelles décorations
  petView.setLife({ period: roomFrame.dataset.period || 'day', stats: pet, recentDecor: nextState.room.recent || {}, decor: nextState.room.decor });
  needsView.renderCoins(nextState.coins);
  needsView.showMoodLabel(nextState.activity.type === 'sleep' && pet.alive ? 'sleeping' : pet.mood);
  needsView.renderCounts();
  kitchen.refresh();
  bathroom.refresh();
  petView.setIllness(nextState.illness);
  needsView.renderIllnessCall(nextState.illness);
  needsView.renderSleepControls();
  needsView.renderHouseCalls(nextState);
  dreams.sync(pet.alive ? nextState.activity : null);
  if (!instant) maybeAskAttention();

  if (!pet.alive) showFarewell(nextState);
  needsView.syncButtons();
  updateHints();
  syncHouse();
}

/** L'humeur n'est envoyée à l'animal que si elle change (sinon ses animations redémarreraient à chaque rafraîchissement). */
function sendMoodToPet(nextState, previousState) {
  const pet = nextState.pet;
  const isDirty = pet.cleanliness < DIRTY_BELOW;
  const isFirstDisplay = !previousState || previousState === nextState;
  const moodChanged = isFirstDisplay
    || previousState.pet.mood !== pet.mood
    || (previousState.pet.cleanliness < DIRTY_BELOW) !== isDirty;
  if (moodChanged) petView.setMood(pet.mood, isDirty);
}

/** Les décorations ont changé (installées depuis le sac) : la scène redessine la chambre avec elles. */
function redrawBedroomIfDecorChanged(decor) {
  const decorKey = JSON.stringify(decor);
  const decorChanged = lastDecorKey !== null && decorKey !== lastDecorKey;
  if (decorChanged && house?.current === 'bedroom') stage.showRoom('bedroom', { rebuild: true });
  lastDecorKey = decorKey;
}

// L'animal peut venir demander de l'attention (le serveur dit quand). Il le montre au plus deux fois par visite et n'insiste jamais.
function maybeAskAttention() {
  const state = session.getState();
  const petCanAsk = state.bond.wants_attention && state.pet.alive && !isSleeping();
  if (!petCanAsk || document.hidden || session.isBusy()) return;
  const askedTooOften = attentionRequests >= MAX_ATTENTION_REQUESTS || Date.now() - lastAttentionRequestAt < ATTENTION_PAUSE_MS;
  if (askedTooOften) return;
  attentionRequests += 1;
  lastAttentionRequestAt = Date.now();
  petView.askAttention();
}

/** Pourquoi un soin ne peut pas être fait maintenant (le serveur redécide ; ceci explique seulement avant l'appui) : game/texts.js */
function unavailableReason(action) {
  return explainUnavailable(session.getState(), isSleeping(), action);
}

function setZonesEnabled(isEnabled) {
  Object.values(zonesByRoom).forEach((zones) => zones.setEnabled(isEnabled));
}

function updateHints() {
  roomObjects.updateHints(zonesByRoom);
}

/** Les portes du plan sont estompées pendant le sommeil (l'animal reste dans sa chambre) ; un animal endormi ailleurs y est ramené. */
function syncHouse() {
  if (!house) return;
  const houseIsLocked = isSleeping() || !session.isAlive();
  housePlan?.toggleAttribute('data-locked', houseIsLocked);
  if (houseIsLocked) {
    kitchen.close();
    bathroom.close();
  }
  if (isSleeping() && house.current !== 'bedroom') house.go('bedroom', { instant: true });
}

// ---- Les réponses qui arrivent d'ailleurs ----

/** Un mini-jeu se termine : sa réponse est le nouvel état ; sans réponse (retour à la pièce), on redemande l'état à jour. */
function adoptMiniGameAnswer(answer) {
  if (!answer) {
    session.refresh();
    return;
  }
  session.adopt(answer);
  session.showEvents(answer.events);
}

// Un geste que l'animal a fait de lui-même (jouer avec un jouet, renifler) peut devenir un souvenir. Une habitude naît de la
// répétition dans le temps, pas d'un flot de requêtes : chaque sorte de geste est signalée au plus une fois par dix minutes.
function noteAutonomy(eventName, itemKey) {
  if (!session.isAlive() || isSleeping()) return;
  const reportKey = `${eventName}:${itemKey || ''}`;
  if (Date.now() - (lastAutonomyReportAt[reportKey] || 0) < AUTONOMY_REPEAT_MS) return;
  lastAutonomyReportAt[reportKey] = Date.now();
  session.interact('autonomy', { event: eventName, item: itemKey });
}

// ---- Les boutons de l'interface ----

/** Un bouton de soin du dock. Nourrir et laver mènent à leur pièce ; les autres soins ouvrent la liste « avec quel objet ? ». */
async function onCareButtonPressed(button) {
  const action = button.dataset.action;
  if (button === sleepButton && isSleeping()) return send('wake', null);   // l'animal dort : ce bouton le réveille
  if (action === 'feed') return cares.goFeed();                             // nourrir se fait dans la cuisine
  if (action === 'clean') return cares.goClean();                           // laver se fait dans la salle de bain
  const careRooms = CARE_ROOMS[action];
  const mustMoveFirst = careRooms && !careRooms.includes(house.current);
  // (par le directeur : jamais au milieu d'un bain)
  if (mustMoveFirst && !(await navigation.leadTo(careRooms[0]))) return;
  cares.openCarePicker(action, button.dataset.type);
}

/** La santé n'a pas de soin dans le dock : elle mène à la pharmacie de la salle de bain. */
async function goToMedicineCabinet() {
  if (!session.isAlive() || session.isBusy() || isSleeping()) return;
  focusRoom();
  if (house.current !== 'bathroom' && !(await navigation.leadTo('bathroom'))) return;
  bathroom.openCabinet();
}

/** On ne peut pas toucher l'animal pendant une demande au serveur, le memory ou le bain. */
function canTouch() {
  return session.isAlive() && !session.isBusy() && !arena.isOpen() && !bath.blocksTouch();
}

// ---- La caméra du téléphone (house/camera.js) ----

function focusRoom() {
  camera.focus();
}

function unfocusRoom() {
  camera.unfocus();
}

function followPet(smooth = true) {
  camera.follow(smooth);
}

// ---- Entrer dans une pièce ----

/** Appelée par la maison à chaque changement de pièce (`instant` : sans fondu ni entrée animée de l'animal). */
function onRoomChanged(roomId, previousRoomId, { instant }) {
  navigation.recordVisit(previousRoomId, roomId);
  hideTip();                           // une bulle de la pièce quittée ne doit pas rester au-dessus de la suivante
  picker.hide();
  kitchen.close();
  bathroom.close();
  resetLeaves(roomFrame);              // rien ne reste entrouvert quand la pièce change
  stage.showRoom(roomId);              // la scène dessine la pièce (scene/stage.js)
  rememberRoom(roomId);
  navigation.showPlace(roomId);
  setTimeout(() => followPet(), instant ? 0 : FOLLOW_PET_AFTER_ENTRY_MS);
  if (instant) petView.setLife({ room: roomId });
  else petView.enterRoom(roomId, roomId !== 'bedroom');
  if (!instant && roomId !== 'bedroom') openDoorBehindPet(roomId);
  zonesByRoom[roomId].place();
  updateHints();
  if (!instant && petIsAwake()) zonesByRoom[roomId].reveal();
  syncHouse();
  if (!instant && petIsAwake()) showFirstVisitHint(roomId);
}

function petIsAwake() {
  return session.isAlive() && !isSleeping();
}

/** L'animal entre par la porte de la pièce : les battants s'ouvrent, puis se referment derrière lui. */
function openDoorBehindPet(roomId) {
  openLeaf(`#door-${roomId}`, { duration: 0.3 });
  setTimeout(() => {
    if (house.current === roomId) closeLeaf(`#door-${roomId}`);
  }, ENTERING_DOOR_CLOSE_MS);
}

function showFirstVisitHint(roomId) {
  const firstHint = FIRST_VISIT_HINTS[roomId];
  if (!firstHint) return;
  const [zoneName, text] = firstHint;
  const zone = roomFrame.querySelector(`.room-zones[data-room-layer="${roomId}"] .room-zone[data-zone="${zoneName}"]`);
  hint(`room:${roomId}`, zone, text, { after: 2200 });
}

// La pièce est retenue pour la durée de l'onglet (sessionStorage) ; en navigation privée, elle n'est simplement pas retenue
function readRememberedRoom() {
  try {
    return sessionStorage.getItem('tama.room') || 'bedroom';
  } catch (error) {
    return 'bedroom';
  }
}

function rememberRoom(roomId) {
  try {
    sessionStorage.setItem('tama.room', roomId);
  } catch (error) {
    // navigation privée : la pièce n'est pas retenue
  }
}

function followButterfly() {
  if (house.current === 'garden' && !document.hidden) zonesByRoom.garden.place();
}

// ---- L'arrivée sur la page ----

/** Juste adopté (pet-create.js) : la maison l'accueille, une seule fois ; il salue son joueur, un message dit son nom. */
function welcomeNewlyAdoptedPet() {
  const welcomeName = takeWelcomeName();
  if (welcomeName === null) return;
  afterTwoFrames(() => {
    petView.greet();
    toast(`Bienvenue à la maison, ${welcomeName || session.getState().pet.name} !`, 'ok', { icon: 'house' });
  });
}

/** Lit puis efface le nom laissé par la page d'adoption ; null s'il n'y en a pas (ou en navigation privée). */
function takeWelcomeName() {
  let welcomeName = null;
  try {
    welcomeName = sessionStorage.getItem('tama:welcome');
    sessionStorage.removeItem('tama:welcome');
  } catch (error) {
    // navigation privée : pas d'accueil
  }
  return welcomeName;
}

function afterTwoFrames(callback) {
  requestAnimationFrame(() => requestAnimationFrame(callback));
}

/** Ce qui s'est passé pendant l'absence du joueur (salut, sommeil...), puis l'animal remarque que la pièce vient d'être ouverte. */
function showArrival() {
  const state = session.getState();
  const petCameBack = (state.events || []).some((event) => event.type === 'welcome_back');
  session.showEvents(state.events);
  if (!petCameBack && petIsAwake()) petView.noticeArrival();
  if (petIsAwake()) zonesByRoom[house.current].reveal();   // les objets touchables se montrent une fois
}

// ---- Quitter la page : arrêter les animations de l'animal, le cycle de la lumière, le rafraîchissement et leurs écouteurs ----

function stopEverything() {
  session.stopAutoRefresh();
  arena.close();
  petCaress.destroy();
  Object.values(zonesByRoom).forEach((zones) => zones.destroy());
  house.destroy();
  activities.destroy();
  pond.stop();
  clearInterval(butterflyTimer);
  camera.destroy();
  stopTweenHygiene();
  kitchen.destroy();
  bathroom.destroy();
  bath.destroy();
  petView.destroy();
  daylight.destroy();
}
