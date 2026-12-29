// Vue de l'animal : le SEUL fichier que game.js utilise pour dessiner et animer le compagnon.
//
// Rôle : montrer ce que le serveur a décidé (humeur, sommeil, maladie, lien affectif) et répondre aux gestes
//   du joueur avec les animations GSAP de resources/js/pet/. Aucun besoin n'est calculé ici : la vue montre.
// Entrées : l'élément #pet (le <svg class="pet-svg"> avec data-species, data-mood, data-dirty), placé dans le
//   calque .room-pet d'un cadre .room-frame ; ensuite les appels de game.js et des activités des pièces.
// Ce qu'il modifie : data-mood, data-dirty, data-pose, data-ill et data-symptoms de l'animal, les classes
//   is-driven / is-animated, la position du calque .room-pet et les transformations des parties du dessin.
// Sorties : createPetView(petElement) renvoie l'objet décrit ci-dessous. L'élément #pet envoie un événement
//   'pet:behavior' ({ name, item }) à chaque comportement autonome (utile pour observer l'animal).
// Dépendances : gsap, pet/*.js, house/rooms.js (portes), motion.js (réglage « réduire les animations »),
//   scene/objects.js (les dessins de la balançoire).
//
// Le contrat (il ne change pas quand le système d'animation s'améliore) :
//   setMood(mood, dirty)   -> l'humeur calculée par PHP : l'animal prend l'attitude qui va avec
//   playAction(action)     -> 'feed' | 'play' | 'clean' : joue l'animation de cette action
//                             (playAction('play', { toy }) : joue avec un jouet de la boutique, il y va et le jouet bouge)
//   setSleeping(on, opts)  -> le serveur dit que l'animal dort (ou est réveillé) : il va au lit et dort aussi longtemps
//                             qu'il faut, ou se réveille doucement. opts.instant : il dormait déjà à l'ouverture de la page
//   destroy()              -> arrête tout et retire les écouteurs
// La relation, toujours dessinée d'après ce que le SERVEUR a décidé (voir GameEngine::interact) :
//   setBond({ tier, tendencies })   -> palier d'affection et tendances de caractère : petites différences de comportement
//   notice(side) / react(reaction, side)   -> une tape sur l'animal
//   hold(side, region) / release()         -> une main posée sur l'animal
//   strokeStart(reaction, side, region) / strokeMove(side, speed, region) / strokeEnd -> une caresse (voir pet/behaviour/touch.js)
//   glance(side)        -> le pointeur est sur un objet de la pièce : l'animal le regarde
//   visit(spot)         -> va voir un jouet          greet() -> accueille le joueur          askAttention() -> vient devant
//   onAutonomy(callback)-> prévenu quand l'animal a fait quelque chose de lui-même (jouet, découverte) : un souvenir
//   setToys(list, favorite) -> les jouets réutilisables de la boutique présents dans la pièce
//   setLife({ period, stats, recentDecor, decor }) -> ce dont dépendent les comportements autonomes
//   noticeArrival()     -> le joueur vient d'ouvrir la pièce : l'animal le remarque
//   setNightmare(on, { soothe }) -> l'animal endormi fait un cauchemar (visage inquiet, petits mouvements) ou se calme
//
// Le travail est réparti dans resources/js/pet/ :
//   parts.js    trouve les pièces du SVG          profiles.js  une attitude par humeur
//   idle.js     respiration, clignements, tête    motion.js    position et marche dans la pièce
//   wander.js   rares promenades spontanées       actions.js   une timeline par action du joueur
//
// Priorités (qui peut interrompre qui) :
//   - une action du joueur interrompt TOUJOURS ce qui se joue (le jeu l'a déjà comptée, l'animal doit la montrer) :
//     l'animation précédente est arrêtée proprement et l'animal repart de là où il est ;
//   - les comportements spontanés (clignements, petits gags, promenades) n'interrompent jamais une action ;
//   - un animal ENDORMI se réveille d'abord (courte animation de réveil) avant que la nouvelle action commence ;
//   - la mort arrête tout ;
//   - ordre des activités : ambient < clean < play < eat < sleep < dead. Il dit quelle animation gagne quand deux
//     choses sont demandées en même temps (canStart).
import gsap from 'gsap';
import { findParts, setPose, ORIGINS, FEET_ORIGIN } from './body/parts.js';
import { flutter } from './species/kit.js';
import { speciesOf } from './species/index.js';
import { buildDirt, dirtCount } from './care/dirt.js';
import { PROFILES } from './body/profiles.js';
import { createMotion, SPOTS, BED, spotIn } from './body/motion.js';
import { createIdle } from './body/idle.js';
import { createWanderer } from './behaviour/wander.js';
import { buildAction, wakeUp, sleepOnBed, POSE } from './behaviour/actions.js';
import { createReactions } from './behaviour/reactions.js';
import { createAutonomy } from './behaviour/autonomy.js';
import {
  symptom as playSymptom,
  recovered as playRecovery,
  takeCare as playTakeCare,
  bathReact as playBathReaction,
} from './care/care-fx.js';
import { feel as chooseGroomFeeling, show as showGroomFeeling } from './care/groom-feel.js';
import { createWishes } from './bubbles/wishes.js';
import { doorX } from '../house/rooms.js';
import { createFetchMoves } from './ball/fetch-moves.js';
import { createGeometry } from './body/geometry.js';
import { motionQuery } from '../shared/motion.js';
import * as scene from '../scene/objects.js';

const PRIORITY = { ambient: 0, clean: 1, play: 2, eat: 3, sleep: 4, dead: 5 };

/** Type d'activité de chaque action du joueur. */
const ACTION_KIND = { feed: 'eat', play: 'play', clean: 'clean' };

/** Le seuil des portes (house/door.blade.php) : là où l'animal se tient pour passer, et sa taille là-bas (il est loin). */
const DOORWAY = { x: 690, y: 452 };
const DOOR_SCALE = 0.7;

/** Fenêtres et séances qui occupent la pièce : aucune bulle d'envie pendant qu'elles sont ouvertes. */
const BUSY_ROOM_SELECTOR = '.fridge-panel, .prep-panel, .care-panel, .shelf-panel, .cabinet-panel, .groom-layer, .fetch-layer, .bath-ui:not([hidden])';

/** Les taches de saleté restent les mêmes pendant six heures (les mêmes taches après un rafraîchissement de la page). */
const DIRT_PERIOD_MS = 6 * 3600e3;

/** En dessous de cette propreté (envoyée par le serveur), les taches se voient. */
const DIRTY_BELOW = 40;

/** Les amplitudes successives de la balançoire, en degrés : elle monte de plus en plus haut puis ralentit. */
const SWING_AMPLITUDES = [7, 13, 17, 19, 16, 11, 6];

/** Nombre d'essais (un toutes les 0,4 s) pour libérer un endroit gênant, soit une trentaine de secondes. */
const RESETTLE_MAX_TRIES = 75;

const random = gsap.utils.random;

const doorwayOf = (room) => ({ x: doorX(room), y: DOORWAY.y });

/** Petit hachage stable d'un texte (le nom de l'espèce) : il sert de graine au placement des taches. */
function hashText(text) {
  return [...text].reduce((hash, character) => (hash * 31 + character.charCodeAt(0)) >>> 0, 7);
}

/** Page sans pièce autour de l'animal (ce n'est pas le cas aujourd'hui) : seules les faces d'humeur fonctionnent. */
function createStaticView(petElement) {
  return {
    setMood(mood, dirty) {
      petElement.dataset.mood = mood;
      petElement.dataset.dirty = dirty ? '1' : '0';
    },
    playAction() {},
    setSleeping() {},
    setBond() {},
    notice() {},
    react() {},
    strokeStart() { return false; },
    strokeMove() {},
    strokeEnd() {},
    hold() {},
    release() {},
    relax() {},
    stopWalk() {},
    glance() {},
    visitSoon() {},
    walkTo() { return Promise.resolve(); },
    cancelActivity() {},
    exitThrough() { return Promise.resolve(); },
    swing() { return Promise.resolve(false); },
    onWish() {},
    relayout() {},
    enterRoom() {},
    canLeave() { return false; },
    groomFeel() {},
    setIllness() {},
    recovered() {},
    takeCare() {},
    bathStart() { return Promise.resolve(false); },
    bathMove() { return Promise.resolve(); },
    carryTo() {},
    bathReact() {},
    bathEnd() {},
    petRect() { return { left: 0, top: 0, width: 0, height: 0 }; },
    bodySize() { return { w: 205, h: 200, dx: -102 }; },
    setFloor() {},
    groomStart() { return Promise.resolve(false); },
    groomRelax() {},
    groomUnrelax() {},
    groomEnd() {},
    restoreDirt() {},
    fetchStart() { return Promise.resolve(false); },
    fetchPos() { return { x: 400, y: 540, s: 1 }; },
    roomToPx() { return { x: 0, y: 0, k: 1 }; },
    pxToRoom() { return { x: 0, y: 0 }; },
    fetchRun() { return Promise.resolve(); },
    fetchLook() {},
    fetchNotice() {},
    fetchCatch() { return Promise.resolve(); },
    fetchReact() { return Promise.resolve(); },
    fetchEnd() {},
    visit() {},
    greet() {},
    askAttention() {},
    tierUp() {},
    follow() {},
    onAutonomy() {},
    setToys() {},
    setLife() {},
    noticeArrival() {},
    setNightmare() {},
    destroy() {},
  };
}

export function createPetView(petElement) {
  const parts = findParts(petElement);
  if (!parts.wrapper || !parts.frame) return createStaticView(petElement);

  const motion = createMotion(parts);
  const idle = createIdle(parts);
  const reducedQuery = motionQuery;

  // ---- État ----

  let reduced = reducedQuery.matches;   // « réduire les animations » (système ou Réglages)
  let mood = petElement.dataset.mood;
  let dirty = petElement.dataset.dirty === '1';
  let pendingMood = null;               // humeur reçue pendant une action : appliquée quand l'action se termine
  let current = null;                   // activité en cours : { kind, priority, asleep, timeline, extra, onKill?, interruptible? }
  let floor = null;                     // le sol de la pièce (room/floor.js) : les endroits où l'animal ne doit pas rester
  let resettleCall = null;
  let sleeping = false;                 // le serveur dit : endormi
  let arrivalPending = false;           // la réaction en cours est celle de « le joueur vient d'ouvrir la pièce »
  let bond = { tier: 0, tendencies: { playful: .2, curious: .2, cuddly: .2, calm: .2, independent: .2 } };
  let autonomyHandler = () => {};
  let wishHandler = () => {};
  let toys = [];                        // jouets réutilisables de la pièce : { key, spot, origin, trait, element() }
  let favoriteToy = null;
  let life = {
    period: 'day',
    stats: { hunger: 80, energy: 80, happiness: 80, cleanliness: 80, health: 100 },
    recentDecor: {},
    decor: {},
  };

  let restless = null;                  // timeline des petits mouvements d'un cauchemar
  let nightmareOn = false;              // le serveur montre un cauchemar : le visage du sommeil ne doit pas le cacher
  let nightmareWaiting = false;         // un cauchemar a commencé avant que l'animal soit couché : il débute dès qu'il dort

  let dirtKey = '';
  let groomRelaxTimeline = null;
  let illness = null;                   // { kind, severity } tant que l'animal est malade
  let symptomCall = null;
  let lastGroomFeelTime = 0;

  const setPetPose = (pose) => setPose(petElement, pose);

  /** L'attitude de l'humeur actuelle (aucune quand les animations sont réduites). */
  const currentProfile = () => (reduced ? null : PROFILES[mood] ?? null);

  /** Le caractère donne de petites préférences aux promenades (jamais une obligation). */
  function walkBias() {
    const tendencies = bond.tendencies;
    const independence = 1 + (tendencies.independent - 0.2);
    return {
      toys: 1 + 2 * (tendencies.playful - 0.2),
      window: 1 + 2 * (tendencies.curious - 0.2),
      home: 1 + 1.5 * (tendencies.calm - 0.2),
      rugL: independence,
      rugR: independence,
    };
  }

  function announceBehavior(name, detail) {
    const event = new CustomEvent('pet:behavior', { detail: { name, item: detail?.item } });
    petElement.dispatchEvent(event);
  }

  // ---- Les modules qui font vivre l'animal ----

  const autonomy = createAutonomy({
    parts,
    motion,
    setPose: setPetPose,
    idle,
    getContext: () => ({ mood, tier: bond.tier, tendencies: bond.tendencies, toys, favorite: favoriteToy, ...life }),
    onEvent: (event, detail) => autonomyHandler(event, detail),
    onStart: announceBehavior,
  });

  const wanderer = createWanderer({
    parts,
    motion,
    getProfile: currentProfile,
    isFree: () => !current && !reactions.active(),
    getBias: walkBias,
    autonomy,
    getRoom: () => life.room,
    onCancel: clearPoseIfIdle,
  });

  const reactions = createReactions({ parts, motion, idle, petElement, onEnd: afterReaction });

  // Pas de bâillement ni d'assoupissement pendant le sommeil, une action ou après la mort
  idle.setGuard(() => sleeping || !!current || mood === 'dead');

  // Ce qu'il voudrait (manger, dormir), dit par une image de temps en temps, seulement quand rien d'autre ne se passe (pet/bubbles/wishes.js)
  const wishes = createWishes({
    wrapper: parts.wrapper,
    species: parts.species,
    onTap: (kind) => wishHandler(kind),
    canShow: canShowWish,
  });

  function canShowWish() {
    if (mood === 'dead' || sleeping || current || reactions.active()) return false;
    if (document.getElementById('arena')) return false;               // un mini-jeu est ouvert
    if (parts.frame?.querySelector(BUSY_ROOM_SELECTOR)) return false; // un panneau ou une séance occupe la pièce
    return !parts.frame?.classList.contains('is-bathing');
  }

  /** Un comportement coupé en route ne doit pas laisser un visage à lui. */
  function clearPoseIfIdle() {
    if (!current) setPose(petElement, null);
  }

  /** Une activité automatique ne démarre que si elle est plus importante que ce qui se joue ; une action du joueur, toujours. */
  const canStart = (kind, fromPlayer) => fromPlayer || !current || PRIORITY[kind] > PRIORITY[current.kind];

  /** Crée une activité et la rend courante : tant qu'elle dure, rien de spontané ne démarre. */
  function startEntry(kind, fields = {}) {
    const entry = { kind, priority: PRIORITY[kind], asleep: false, timeline: null, extra: [], ...fields };
    current = entry;
    return entry;
  }

  /** Arrête ce que l'animal fait de lui-même (promenade, réaction, petits gags) pour laisser la place au joueur. */
  function pauseOwnLife() {
    wanderer.cancel();
    reactions.cancel();
    idle.suspend('behaviors');
  }

  /** La vie de tous les jours reprend : respiration, gags, promenades. */
  function resumeIdleLife() {
    idle.resume();
    wanderer.schedule();
  }

  function resumeIdleLifeIfFree() {
    if (free()) resumeIdleLife();
  }

  /** Retire et renvoie l'humeur reçue pendant l'activité (ou null). */
  function takePendingMood() {
    const next = pendingMood;
    pendingMood = null;
    return next;
  }

  /** Une réaction (toucher, accueil...) est finie : l'humeur reçue entre-temps est appliquée, ou la vie de repos reprend. */
  function afterReaction() {
    const next = takePendingMood();
    // après avoir remarqué le joueur, l'animal retourne à ses affaires dans les secondes qui suivent
    const soon = arrivalPending;
    arrivalPending = false;
    if (next) {
      applyMood(next.mood, next.dirty);
    } else if (!sleeping) {
      // (endormi : la vie de repos reste arrêtée)
      idle.resume();
      wanderer.schedule(soon);
    }
    resettle();
  }

  // ---- Humeur ----

  function showMood(newMood, newDirty) {
    mood = newMood;
    wishes.setMood(mood);
    dirty = newDirty;
    petElement.dataset.mood = mood;
    petElement.dataset.dirty = dirty ? '1' : '0';
  }

  /** Visage de l'humeur et attitude d'un animal vivant. */
  function applyMood(newMood, newDirty) {
    showMood(newMood, newDirty);
    const moodProfile = PROFILES[mood];
    if (reduced || !moodProfile) {
      idle.stop();
      wanderer.cancel();
      return;
    }
    if (sleeping) {
      // endormi : la nouvelle humeur est gardée pour le réveil, rien ne bouge (pas de bâillement en dormant)
      idle.remember(moodProfile);
      return;
    }
    idle.apply(moodProfile);
    wanderer.schedule(true);
  }

  /** La mort arrête toutes les animations d'un coup. */
  function die() {
    sleeping = false;
    stopRestless();
    reactions.cancel();
    interrupt(false);
    wanderer.cancel();
    idle.stop();
    showMood('dead', dirty);
  }

  function setMood(newMood, newDirty) {
    if (newMood === 'dead') {
      die();
      return;
    }
    const busy = current || reactions.active();
    if (busy) {
      pendingMood = { mood: newMood, dirty: newDirty };   // attend la fin de l'action
      return;
    }
    applyMood(newMood, newDirty);
  }

  // ---- Actions ----

  /** Remet au repos tout ce qu'une action a pu bouger. */
  function resetAfterAction(kind, extra = []) {
    setPose(petElement, null);
    const effects = Object.values(parts.fx).flat();
    const touched = [parts.root, parts.mouth, parts.dirt, parts.ball, ...extra, ...effects].filter(Boolean);
    gsap.killTweensOf(touched);
    gsap.set(touched, { clearProps: 'all' });
    gsap.killTweensOf(parts.bob);
    gsap.set(parts.bob, { clearProps: 'transform' });
    if (kind === 'sleep') {
      gsap.killTweensOf(parts.rig);
      gsap.set(parts.rig, { clearProps: 'transform' });
    }
    motion.apply();
  }

  /** Arrête l'activité en cours sans la finir. Les mouvements propres à l'animal (respiration...) reprennent. */
  function interrupt(resumeIdle = true) {
    if (!current) return;
    const { kind, timeline, extra, onKill } = current;
    timeline.kill();
    current = null;
    onKill?.();                                    // celui qui attendait ce mouvement (une marche) est libéré
    resetAfterAction(kind, extra);
    if (resumeIdle && currentProfile()) idle.resume();
    resettle();                                    // une marche coupée a pu le laisser devant la table des souvenirs
  }

  // ---- Jamais devant un objet du joueur (la table des souvenirs de la salle de jeux : room/floor.js KEEP_CLEAR) ----
  // Aucune marche ne peut FINIR là (chaque destination passe par floor.fix), mais le joueur peut arrêter l'animal pendant
  // qu'il passe devant (une caresse, une tape). Dès qu'il est de nouveau libre, il va donc à la place libre la plus proche.
  // Sans cela, une tape destinée à la table devenait une caresse, encore et encore (stabilisation du 21 décembre).

  function resettle(tries = 0) {
    resettleCall?.kill();
    const delay = tries ? 0.4 : 0.5;
    resettleCall = gsap.delayedCall(delay, () => {
      resettleCall = null;
      tryToResettle(tries);
    });
  }

  function tryToResettle(tries) {
    const blocking = floor && mood !== 'dead' && !sleeping && floor.blocked(motion.pos);
    if (!blocking) return;
    const busy = current || reactions.active() || document.hidden;
    if (busy) {
      if (tries < RESETTLE_MAX_TRIES) resettle(tries + 1);
      return;
    }
    const freePlace = floor.clearPlace(motion.pos);
    if (freePlace) walkTo(freePlace, { interruptible: true });
  }

  function finish(entry) {
    if (current !== entry) return;
    current = null;
    resetAfterAction(entry.kind, entry.extra);
    const next = takePendingMood();
    if (next) applyMood(next.mood, next.dirty);
    else resumeIdleLife();
    resettle();
  }

  /** Appelé au milieu de l'animation du lavage : la saleté est partie, le nouvel état se montre. */
  function revealClean() {
    if (pendingMood) showMood(mood, pendingMood.dirty);
    else petElement.dataset.dirty = '0';
  }

  /** « Réduire les animations » : aucun mouvement, l'animal montre seulement le visage de l'action un moment. */
  function reducedReaction(action) {
    setPose(petElement, POSE[action]);
    const entry = startEntry(ACTION_KIND[action]);
    entry.timeline = gsap.delayedCall(1.8, () => finish(entry));
  }

  function startAction(action, kind, options = {}) {
    wishes.hide();                                  // le joueur répond : la bulle d'envie s'en va
    reactions.cancel();
    interrupt();
    wanderer.cancel();
    if (reduced) {
      reducedReaction(action);
      return;
    }
    idle.suspend(kind === 'sleep' ? 'all' : 'behaviors');
    const extra = options.toy ? [options.toy.element] : [];
    const entry = startEntry(kind, { extra });
    const showPose = (pose) => {
      setPose(petElement, pose);
      entry.asleep = pose === POSE.sleep;           // asleep : le visage endormi est montré
    };
    entry.timeline = buildAction(action, { parts, motion, setPose: showPose, revealClean, toy: options.toy, food: options.food });
    entry.timeline.eventCallback('onComplete', () => finish(entry));
  }

  /** L'animal dort : il se réveille doucement, puis `startNextAction` lance la nouvelle action. */
  function wakeThen(startNextAction) {
    current.timeline.kill();                        // arrête l'animation du sommeil, l'animal reste roulé en boule
    const entry = startEntry('sleep');
    const resumeIdle = () => {
      if (current === entry && currentProfile()) idle.resume();
    };
    entry.timeline = wakeUp({ parts, setPose: setPetPose, resumeIdle });
    entry.timeline.eventCallback('onComplete', () => {
      if (current === entry) startNextAction();
    });
  }

  function playAction(action, options = {}) {
    const kind = ACTION_KIND[action];
    if (!kind || mood === 'dead' || !canStart(kind, true)) return;
    const mustWakeFirst = current && current.asleep && !reduced;
    if (mustWakeFirst) {
      wakeThen(() => startAction(action, kind, options));
      return;
    }
    startAction(action, kind, options);
  }

  // ---- Sommeil (il dure aussi longtemps que le serveur le dit) ----

  /** Va au lit et dort. Pendant le sommeil, `current` reste défini : rien d'autre ne peut commencer. */
  function enterSleep(instant) {
    stopRestless();
    reactions.cancel();
    interrupt(false);
    wanderer.cancel();
    idle.suspend('all');
    const entry = startEntry('sleep');
    if (reduced) {
      // aucun mouvement : il est simplement sur le lit, les yeux fermés
      motion.teleport(BED);
      setPose(petElement, POSE.sleep);
      entry.asleep = true;
      if (nightmareWaiting) setNightmare(true);
      entry.timeline = gsap.timeline();
      return;
    }
    const showSleepPose = (pose) => {
      entry.asleep = pose === POSE.sleep;
      const showNightmare = entry.asleep && nightmareOn;
      setPose(petElement, showNightmare ? 'nightmare' : pose);
      if (entry.asleep && nightmareWaiting) setNightmare(true);
    };
    entry.timeline = sleepOnBed({ parts, motion, setPose: showSleepPose }, { instant });
    if (instant) entry.asleep = true;
  }

  /** Se réveille doucement (voir wakeUp), puis saute du lit et retourne au milieu de la pièce. */
  function leaveSleep() {
    stopRestless();
    if (!current || current.kind !== 'sleep') return;
    const wasAsleep = current.asleep;
    current.timeline.kill();
    if (reduced) {
      leaveSleepWithoutMotion();
      return;
    }
    const entry = startEntry('sleep');
    const timeline = gsap.timeline();
    if (wasAsleep) timeline.add(wakeUp({ parts, setPose: setPetPose, resumeIdle: () => {} }));
    const walkStart = wasAsleep ? '+=0.1' : 0;
    timeline.add(motion.goTo(SPOTS.home, { fromBed: motion.onBed() }), walkStart);
    entry.timeline = timeline;
    // finish() remet le corps au repos et rend l'humeur
    timeline.eventCallback('onComplete', () => finish(entry));
  }

  function leaveSleepWithoutMotion() {
    const next = takePendingMood();
    current = null;
    resetAfterAction('sleep');
    motion.teleport(SPOTS.home);
    applyMood(next ? next.mood : mood, next ? next.dirty : dirty);
  }

  function setSleeping(on, { instant = false } = {}) {
    if (mood === 'dead' || on === sleeping) return;
    sleeping = on;
    if (on) {
      wishes.hide();
      enterSleep(instant);
    } else {
      leaveSleep();
    }
  }

  // ---- Cauchemar (l'animal endormi est un peu inquiet et bouge un peu ; voir resources/js/pet/bubbles/dreams.js) ----

  function stopRestless() {
    if (!restless) return;
    restless.kill();
    restless = null;
    gsap.to(parts.root, { rotation: 0, x: 0, duration: 0.5, ease: 'sine.out' });
  }

  /**
   * on = true : l'animal endormi fronce un peu les sourcils (visage « nightmare ») et remue légèrement.
   * on = false : il retrouve son visage paisible ; après un cauchemar apaisé (soothe), une grande respiration et il se repose.
   * Seulement s'il dort vraiment : un réveil ou la mort l'annulent.
   */
  function setNightmare(on, { soothe = false } = {}) {
    const asleep = !!(current && current.kind === 'sleep' && current.asleep);
    nightmareOn = on;
    if (on) startNightmare(asleep);
    else endNightmare(asleep, soothe);
  }

  function startNightmare(asleep) {
    if (!asleep) {
      nightmareWaiting = true;
      return;
    }
    nightmareWaiting = false;
    setPose(petElement, 'nightmare');
    if (reduced || restless) return;
    restless = buildRestlessTimeline();
  }

  /** Les petits mouvements d'un sommeil agité, répétés sans fin, à la manière de chaque espèce. */
  function buildRestlessTimeline() {
    const timeline = gsap.timeline({ repeat: -1, repeatDelay: 0.9 });
    timeline.to(parts.root, { rotation: -2.5, x: -1.5, duration: 0.2, ease: 'sine.inOut', yoyo: true, repeat: 3, transformOrigin: FEET_ORIGIN });
    if (parts.earL) flutter(timeline, parts, 5, 0, 0.14, 6);
    if (parts.flameBase) {
      timeline.to(parts.flameBase, { scaleX: 0.8, scaleY: 0.85, duration: 0.3, yoyo: true, repeat: 3, svgOrigin: ORIGINS.flame }, 0);
    }
    if (parts.species === 'blob') {
      timeline.to(parts.bob, { scaleX: 1.03, scaleY: 0.97, duration: 0.15, yoyo: true, repeat: 5, svgOrigin: ORIGINS.feet }, 0);
    }
    return timeline;
  }

  function endNightmare(asleep, soothe) {
    nightmareWaiting = false;
    stopRestless();
    if (!asleep) return;
    setPose(petElement, POSE.sleep);
    if (soothe && !reduced) playSoothingBreath();
  }

  /** Une grande respiration... puis il se repose de nouveau, la tête lourde. */
  function playSoothingBreath() {
    const timeline = gsap.timeline();
    timeline.to(parts.bob, { scaleY: 1.05, scaleX: 0.98, duration: 1.1, ease: 'sine.inOut', svgOrigin: ORIGINS.feet });
    timeline.to(parts.bob, { scaleY: 1, scaleX: 1, duration: 1.4, ease: 'sine.inOut', svgOrigin: ORIGINS.feet });
    timeline.to(parts.heads, { y: 5, rotation: 3, duration: 1.6, ease: 'sine.inOut', svgOrigin: ORIGINS.neck }, 0.4);
  }

  // ---- Relation : le serveur décide, l'animal montre ----

  /** Le joueur veut l'animal (tape, caresse, geste) : une marche commencée de lui-même s'arrête, il répond au joueur. */
  function claim() {
    if (current?.interruptible) interrupt();
  }

  const stopWalk = claim;

  /**
   * Le directeur a arrêté l'activité de l'animal (une autre demande, un changement de pièce) : ce qui bouge (une marche, un repos,
   * la balançoire) finit tout de suite, son propre nettoyage s'exécute (onKill) et le visage revient à l'humeur.
   * Jamais le sommeil, jamais un animal qui n'est plus là.
   */
  function cancelActivity() {
    if (mood === 'dead' || sleeping || !current || current.kind === 'sleep') return;
    interrupt();
    setPose(petElement, null);
  }

  /** L'animal peut-il montrer une réaction maintenant ? Pas pendant une action ou le sommeil, pas s'il n'est plus là. */
  const free = () => mood !== 'dead' && !current && !sleeping;

  function setBond(next) {
    bond = { tier: next.tier ?? bond.tier, tendencies: next.tendencies ?? bond.tendencies };
    reactions.configure(bond);
  }

  /** « Réduire les animations » : aucun mouvement, l'animal montre un moment un visage heureux (ou ensommeillé). */
  function reducedTouch(reaction) {
    const shownWithoutMotion = ['welcome', 'comfort', 'sleepy'].includes(reaction);
    if (!shownWithoutMotion || current) return;
    // l'affection : un sourire serein, pas un éclat de rire
    setPose(petElement, reaction === 'sleepy' ? POSE.sleep : 'content');
    const entry = startEntry('play');
    entry.timeline = gsap.delayedCall(1.4, () => finish(entry));
  }

  /** Endormi, une tape ne le réveille pas : seule une oreille bouge un peu. */
  function twitchInSleep() {
    if (!reduced) reactions.asleepTwitch();
  }

  function notice(touchSide) {
    claim();
    if (!free() || reduced) return;
    wanderer.cancel();
    reactions.notice(touchSide);
  }

  function react(reaction, touchSide = 0) {
    if (reaction === 'asleep' || sleeping) {
      twitchInSleep();
      return;
    }
    claim();
    if (!free()) return;
    if (reduced) {
      reducedTouch(reaction);
      return;
    }
    wanderer.cancel();
    reactions.tap(reaction, touchSide);
  }

  /** Renvoie true si l'animal se laisse caresser. */
  function strokeStart(reaction, touchSide = 0, region = 'head') {
    if (reaction === 'asleep' || sleeping) {
      twitchInSleep();
      return false;
    }
    claim();
    if (!free()) return false;
    if (reduced) {
      reducedTouch(reaction);
      return false;
    }
    wanderer.cancel();
    const started = reactions.strokeStart(reaction, touchSide, region);
    // les yeux fermés dans un sourire pendant qu'on le caresse
    if (started && ['welcome', 'comfort'].includes(reaction)) setPose(petElement, 'content');
    return started;
  }

  function strokeEnd(gained) {
    if (petElement.dataset.pose === 'content') setPose(petElement, null);
    return reactions.strokeEnd(gained);
  }

  /** Un moment calme (se reposer sous l'arbre, sur le coussin) : visage serein, une lente respiration, puis comme avant. */
  function relax(milliseconds = 2600) {
    if (!free()) return;
    wanderer.cancel();
    idle.suspend('behaviors');
    setPose(petElement, 'content');
    const entry = startEntry('ambient');
    const endRelax = () => {
      setPose(petElement, null);
      finish(entry);
    };
    const seconds = milliseconds / 1000;
    if (reduced) {
      entry.timeline = gsap.delayedCall(seconds, endRelax);
      return;
    }
    const timeline = gsap.timeline({ onComplete: endRelax });
    entry.timeline = timeline;
    timeline.to(parts.heads, { y: 5, rotation: 3, duration: 0.6, ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto' }, 0);
    timeline.to(parts.bob, { scaleY: 1.03, duration: 0.9, yoyo: true, repeat: 1, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, 0.2);
    timeline.to(parts.heads, { y: 0, rotation: 0, duration: 0.6, ease: 'sine.inOut', svgOrigin: ORIGINS.neck }, seconds);
    speciesOf(parts.species).relax?.(timeline, parts, 0.3);
  }

  /** Une main se pose sur l'animal (appui long) : il la remarque. Rien d'autre pour l'instant. */
  function hold(side = 0, region = 'head') {
    claim();
    if (!free() || reduced) return;
    wanderer.cancel();
    reactions.hold(side, region);
  }

  /** Le pointeur est sur un objet de la pièce : l'animal y jette un œil (`side` de -1 à 1 : où est l'objet par rapport à lui). */
  function glance(side) {
    if (!free() || reduced) return;
    reactions.glance(side);
  }

  function visit(spot) {
    if (!free() || reduced) return;
    wanderer.cancel();
    reactions.visit(spot);
  }

  /** Comme visit, mais attend (6 s au plus) que l'animal ait fini ce qu'il fait, par exemple entrer dans la pièce. */
  async function visitSoon(spot) {
    if (reduced) return;
    const ready = await waitFree(6000, { takeOver: true });
    if (!ready) return;
    visit(spot);
  }

  function greet() {
    if (!free() || reduced) return;
    wanderer.cancel();
    reactions.greet();
  }

  function askAttention() {
    if (!free() || reduced) return;
    wanderer.cancel();
    reactions.askAttention();
  }

  function follow(touchSide) {
    if (free() && !reduced) reactions.follow(touchSide);
  }

  /** Le joueur vient d'ouvrir la pièce : l'animal tourne la tête et fait peut-être un petit bond. */
  function noticeArrival() {
    if (!free() || reduced) return;
    wanderer.cancel();
    arrivalPending = true;
    reactions.noticeArrival();
  }

  function onAutonomy(callback) {
    autonomyHandler = callback;
  }

  function setToys(list, favorite = null) {
    toys = list;
    favoriteToy = favorite;
  }

  function setLife(next) {
    // Le jeu s'ouvre directement dans une pièce (sans passer par sa porte) : l'animal, encore à sa place de départ, va à la
    // place de repos de cette pièce (dans la salle de jeux : pas devant la table).
    const roomChanged = next.room && next.room !== life.room;
    const stillAtStart = Math.hypot(motion.pos.x - SPOTS.home.x, motion.pos.y - SPOTS.home.y) < 2;
    if (roomChanged && !current && !sleeping && stillAtStart) motion.teleport(spotIn(next.room, SPOTS.home));
    life = { ...life, ...next };
    refreshDirt();
  }

  // ---- Attendre que l'animal soit libre ----

  /**
   * Attend (quelques secondes au plus) que l'animal ait fini ce qu'il faisait : une animation de soin, une réaction.
   * Renvoie false s'il ne peut pas (endormi, plus là, toujours occupé).
   * `takeOver` : c'est le joueur qui demande, donc une petite réaction de l'animal (remarquer le joueur à l'arrivée,
   * un coup d'œil) cède tout de suite.
   */
  function waitFree(milliseconds = 8000, { takeOver = false } = {}) {
    return new Promise((resolve) => {
      const startTime = Date.now();
      const check = () => {
        if (mood === 'dead' || sleeping) {
          resolve(false);
          return;
        }
        claim();                                         // une marche de son propre chef cède à ce que demande le joueur
        if (takeOver && free() && reactions.active()) reactions.cancel();
        if (free() && !reactions.active()) {
          resolve(true);
          return;
        }
        if (Date.now() - startTime > milliseconds) {
          resolve(false);
          return;
        }
        setTimeout(check, 150);
      };
      check();
    });
  }

  /** Termine la séance du joueur (balle, brossage, bain) si c'est bien elle qui tient l'animal. */
  function endSession(kind) {
    if (!current || current.kind !== kind) return false;
    const entry = current;
    current = null;
    entry.timeline?.kill();
    resetAfterAction(kind);
    return true;
  }

  // ---- La balle (le jeu de pet/ball/fetch.js) : l'animal court après la balle, l'attrape et la rapporte ----

  /** L'animal va jouer : rien d'autre ne peut commencer entre-temps (comme une action du joueur). */
  async function fetchStart() {
    // Le joueur passe avant le petit bonjour après la porte, comme pour le bain et la brosse (point 14 de
    // docs/conception/historique-des-decisions.md : la balle touchée pendant que l'animal entrait partait environ 6 s
    // plus tard, par surprise, et « retour » ne pouvait pas l'annuler entre-temps).
    const ready = await waitFree(8000, { takeOver: true });
    if (!ready) return false;
    pauseOwnLife();
    startEntry('play');
    return true;
  }

  const { petRect, roomToPx, pxToRoom, bodySize, carryTo } = createGeometry({ parts, motion, isBusy: () => !!current });
  const fetchPos = () => ({ x: motion.pos.x, y: motion.pos.y, s: motion.pos.s });

  /** L'animal court vers un endroit du sol (à la manière de son espèce : bonds, glissade...). Se résout à l'arrivée. */
  function fetchRun(spot, { speed = 300 } = {}) {
    return new Promise((resolve) => {
      const playing = current && current.kind === 'play';
      if (!playing) {
        resolve();
        return;
      }
      if (reduced) {
        motion.teleport(spot);
        resolve();
        return;
      }
      const run = motion.walk(spot, { speed });
      current.timeline = run;
      if (!run.duration()) {
        resolve();
        return;
      }
      run.eventCallback('onComplete', () => resolve());
    });
  }

  const { fetchLook, fetchNotice, fetchCatch, fetchReact } = createFetchMoves({ parts, petElement, isReduced: () => reduced });

  /** La partie est finie : tout revient à la normale (l'animal continue sa vie). */
  function fetchEnd() {
    if (!endSession('play')) return;
    gsap.to(parts.heads, { x: 0, y: 0, rotation: 0, duration: 0.4, svgOrigin: ORIGINS.neck, overwrite: 'auto' });
    if (currentProfile()) resumeIdleLife();
  }

  // ---- La saleté sur le corps (répartie au hasard dans le corps de chaque espèce, voir pet/care/dirt.js) ----

  /** Les taches suivent la propreté envoyée par le serveur ; elles restent les mêmes quelques heures. */
  function refreshDirt(force = false) {
    const spotCount = Math.max(dirtCount(life.stats.cleanliness), 3);
    const period = Math.floor(Date.now() / DIRT_PERIOD_MS);
    const key = `${spotCount}:${period}`;
    if (!force && key === dirtKey) return;
    dirtKey = key;
    buildDirt(petElement, spotCount, hashText(parts.species) + period);
  }

  /** Les taches sont remises comme le dit le serveur (une séance arrêtée, ou un lavage refusé). */
  function restoreDirt() {
    refreshDirt(true);
    petElement.dataset.dirty = life.stats.cleanliness < DIRTY_BELOW ? '1' : '0';
  }

  // ---- Le brossage (la séance de pet/care/groom.js) : l'animal reste devant le tapis et apprécie ----

  /** L'animal va devant le tapis et attend la brosse. Se résout à true quand il y est (false : pas possible maintenant). */
  async function groomStart() {
    // la brosse du joueur passe avant une petite visite (regarder l'étagère)
    const ready = await waitFree(8000, { takeOver: true });
    if (!ready) return false;
    pauseOwnLife();
    const entry = startEntry('clean');
    refreshDirt(true);
    petElement.dataset.dirty = '1';                 // les taches se voient (la séance les enlève une à une)
    return new Promise((resolve) => {
      if (reduced) {
        motion.teleport(SPOTS.front);
        zoomForBrushing();
        resolve(true);
        return;
      }
      entry.timeline = motion.goTo(SPOTS.front, { speed: 110 });
      entry.timeline.eventCallback('onComplete', () => {
        zoomForBrushing();
        setTimeout(() => resolve(true), 550);
      });
    });
  }

  /** Sur un petit écran, l'animal s'approche (plus grand) pour que les taches soient faciles à brosser. */
  function zoomForBrushing() {
    const frameWidth = parts.frame.clientWidth;
    if (frameWidth >= 700) return;
    const closer = frameWidth < 520 ? 1.4 : 1.25;
    gsap.to(parts.wrapper, {
      scale: motion.pos.s * closer,
      duration: reduced ? 0 : 0.5,
      ease: 'sine.inOut',
      transformOrigin: '50% 93%',
    });
  }

  /** La brosse est sur l'animal : il ferme les yeux et se penche vers elle, à la manière de son espèce (side : -1 gauche, 1 droite). */
  function groomRelax(side = 0) {
    if (reduced) {
      setPose(petElement, POSE.clean);
      return;
    }
    if (!groomRelaxTimeline) {
      const timeline = gsap.timeline();
      groomRelaxTimeline = timeline;
      timeline.to(parts.eyes, { scaleY: 0.08, duration: 0.4, ease: 'sine.inOut', transformOrigin: '50% 50%', overwrite: 'auto' }, 0);
      speciesOf(parts.species).relax?.(timeline, parts, 0);
    }
    gsap.to(parts.heads, { x: side * 5, rotation: side * 4, y: 4, duration: 0.5, ease: 'sine.out', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
  }

  function groomUnrelax() {
    if (reduced) {
      setPose(petElement, null);
      return;
    }
    if (groomRelaxTimeline) {
      groomRelaxTimeline.kill();
      groomRelaxTimeline = null;
    }
    gsap.to(parts.eyes, { scaleY: 1, duration: 0.5, ease: 'sine.inOut', transformOrigin: '50% 50%', overwrite: 'auto' });
    gsap.to(parts.heads, { x: 0, y: 0, rotation: 0, duration: 0.5, ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
  }

  /**
   * La séance est finie. `done` : l'animal est propre (l'appelant demande alors au serveur et joue l'animation « clean »).
   * Pas fini (le joueur a arrêté) : tout redevient comme le dit le serveur.
   */
  function groomEnd(done) {
    groomUnrelax();
    // endSession remet aussi l'animal à sa taille normale (motion.apply)
    if (!endSession('clean')) return;
    if (!done) {
      restoreDirt();
      resumeIdleLife();
    }
  }

  // ---- La maison : l'animal suit le joueur de pièce en pièce ----

  /**
   * Le joueur est allé dans une autre pièce. C'est le même animal (même dessin, humeur, caractère) : il apparaît à la porte
   * de la nouvelle pièce et marche jusqu'au milieu, puis remarque le joueur d'un petit mouvement de tête.
   * `fromDoor` : il entre par la porte (au fond de la pièce) ; sinon il arrive par le côté droit de la chambre.
   */
  function enterRoom(roomId, fromDoor = true) {
    claim();
    life = { ...life, room: roomId };                  // les comportements autonomes dépendent de la pièce (autonomy.js)
    if (mood === 'dead') return;
    reactions.cancel();
    interrupt(false);
    wanderer.cancel();
    if (reduced || sleeping) {
      placeInRoomWithoutWalk(roomId);
      return;
    }
    // Il entre par la porte (petit dans l'encadrement, au fond, et il avance), ou, dans la chambre (le centre de la maison,
    // sa porte est à droite), par le côté droit de la pièce.
    const start = fromDoor ? doorwayOf(roomId) : { x: 860, y: 548 };
    motion.teleport(start);
    idle.suspend('behaviors');
    const entry = startEntry('ambient');
    const timeline = gsap.timeline({ onComplete: () => afterEnteringRoom(entry) });
    entry.timeline = timeline;
    timeline.add(motion.goTo(spotIn(roomId, SPOTS.home), { speed: 105, from: start, fromBed: false }), 0.15);
    if (fromDoor) {
      timeline.fromTo(parts.root,
        { scale: DOOR_SCALE, opacity: 0 },
        { scale: 1, opacity: 1, duration: 0.9, ease: 'sine.out', transformOrigin: FEET_ORIGIN, immediateRender: true }, 0.15);
    }
    // Une fois vraiment dans la pièce (sorti de l'encadrement, ou dans le cadre quand il vient du côté de la chambre), la fin de
    // la marche cède au joueur comme une marche de son propre chef : un objet touché, une caresse commencent tout de suite, là
    // où il est (point 14 de docs/conception/historique-des-decisions.md : la balle touchée à l'arrivée attendait toute la
    // marche, 3 à 4 s, sans aucun signe).
    const interruptibleFrom = fromDoor ? 1.1 : 1.5;
    timeline.call(() => { entry.interruptible = true; }, null, interruptibleFrom);
  }

  function placeInRoomWithoutWalk(roomId) {
    motion.teleport(spotIn(roomId, SPOTS.home));
    if (sleeping) return;
    idle.resume();
    wanderer.schedule(true);
  }

  function afterEnteringRoom(entry) {
    if (current !== entry) return;
    current = null;
    resetAfterAction('ambient');
    const next = takePendingMood();
    if (next) {
      applyMood(next.mood, next.dirty);
      return;
    }
    arrivalPending = true;                            // un petit mouvement de tête vers le joueur, puis la vie reprend
    reactions.noticeArrival();
  }

  /**
   * Quitte la pièce par sa porte (les battants sont déjà ouverts) : il marche dans l'encadrement au fond de la pièce, de plus en
   * plus petit avec la distance (il passe vraiment dans l'ouverture), et disparaît dans la lumière du couloir. Se résout quand il
   * est parti ; il reste invisible jusqu'à ce que la pièce suivante le montre (enterRoom).
   */
  async function exitThrough() {
    if (mood === 'dead') return;
    claim();
    pauseOwnLife();
    if (reduced) return;
    const entry = startEntry('ambient');
    await new Promise((resolve) => {
      entry.onKill = resolve;
      const walk = motion.goTo(doorwayOf(life.room), { speed: 120 });
      const walkDuration = Math.max(0.5, walk.duration());
      const timeline = gsap.timeline({ onComplete: resolve });
      entry.timeline = timeline;
      timeline.add(walk, 0);
      timeline.to(parts.root, { scale: DOOR_SCALE, duration: walkDuration, ease: 'sine.in', transformOrigin: FEET_ORIGIN }, 0);
      timeline.to(parts.root, { opacity: 0, duration: 0.3, ease: 'sine.in' }, Math.max(0, walkDuration - 0.25));
    });
  }

  // ---- La balançoire du jardin ----

  /**
   * Il marche jusqu'à côté, saute sur le siège, se balance de plus en plus haut puis ralentit (visage joyeux), et saute en bas.
   * Le siège et l'animal bougent ensemble : un seul angle mène la balançoire (transformation CSS de `el`, autour de `pivot`) et
   * la place de l'animal (le siège est à `length` sous le pivot). Se résout à true s'il s'est balancé, false s'il n'a pas pu
   * (animations réduites, occupé).
   */
  async function swing({ el: swingElement, pivot, length, s: scale, approach }) {
    if (reduced || mood === 'dead') return false;
    const ready = await waitFree(6000, { takeOver: true });
    if (!ready) return false;
    pauseOwnLife();
    const entry = startEntry('play');
    const ride = createSwingRide({ swingElement, pivot, length, scale });
    let cut = false;                                  // annulée en route (le directeur : une autre demande, un changement de pièce)
    await new Promise((resolve) => {
      entry.onKill = () => {
        cut = true;
        resolve();
      };
      entry.timeline = buildSwingTimeline(ride, approach, resolve);
    });
    ride.release();
    if (cut) {
      // coupée en route : jamais laissé en l'air ou sur le siège ; il est par terre là d'où il est monté, le siège droit
      motion.teleport(approach);
      setPose(petElement, null);
      return false;
    }
    if (current === entry) {
      current = null;
      resetAfterAction('play');
      resumeIdleLife();
    }
    return true;
  }

  /**
   * Dessine la balançoire pour un angle donné. Chaque corde tourne autour de son propre nœud (app.css), la planche suit leurs
   * bouts et reste horizontale (un parallélogramme, comme une vraie balançoire), et l'animal est posé sur la planche.
   */
  function createSwingRide({ swingElement, pivot, length, scale }) {
    const degreesToRadians = Math.PI / 180;
    const state = { angle: 0 };
    const ropes = [...swingElement.querySelectorAll('.gar-rope')];
    const board = swingElement.querySelector('.gar-seat');

    const seatAt = (angle) => ({
      x: pivot.x - length * Math.sin(angle * degreesToRadians),
      y: pivot.y + length * Math.cos(angle * degreesToRadians) + 2,
      s: scale,
    });
    const knotOf = (rope) => getComputedStyle(rope).transformOrigin.split(' ').map(parseFloat);

    function drawRope(rope) {
      const placed = scene.placeDrawing(rope, { origin: knotOf(rope), rotation: state.angle });
      if (!placed) rope.style.transform = `rotate(${state.angle.toFixed(2)}deg)`;
    }

    function draw() {
      const radians = state.angle * degreesToRadians;
      ropes.forEach(drawRope);
      const boardX = -length * Math.sin(radians);
      const boardY = -length * (1 - Math.cos(radians));
      if (board && !scene.placeDrawing(board, { x: boardX, y: boardY })) {
        board.style.transform = `translate(${boardX.toFixed(2)}px, ${boardY.toFixed(2)}px)`;
      }
      motion.teleport(seatAt(state.angle));
    }

    /** Arrête le léger balancement de décor pendant que l'animal mène la balançoire. */
    function hold() {
      [...ropes, board].forEach((piece) => {
        if (!piece || scene.holdDrawing(piece)) return;
        piece.style.animation = 'none';
        piece.style.transform = 'none';
      });
    }

    /** Rend la balançoire à son décor. */
    function release() {
      [...ropes, board].forEach((piece) => {
        if (!piece || scene.releaseDrawing(piece)) return;
        piece.style.removeProperty('transform');
        piece.style.removeProperty('animation');
      });
    }

    return { state, seatAt, draw, hold, release };
  }

  function buildSwingTimeline(ride, approach, onComplete) {
    const timeline = gsap.timeline({ onComplete });
    timeline.add(motion.goTo(approach, { speed: 150 }));
    timeline.call(ride.hold);
    timeline.add(motion.hop(ride.seatAt(0)));
    timeline.call(() => setPose(petElement, POSE.play));
    speciesOf(parts.species).joy?.(timeline, parts, '>');
    SWING_AMPLITUDES.forEach((amplitude) => {
      timeline.to(ride.state, { angle: amplitude, duration: 0.75, ease: 'sine.inOut', onUpdate: ride.draw })
        .to(ride.state, { angle: -amplitude, duration: 0.75, ease: 'sine.inOut', onUpdate: ride.draw });
    });
    timeline.to(ride.state, { angle: 0, duration: 0.6, ease: 'sine.out', onUpdate: ride.draw });
    timeline.call(() => setPose(petElement, 'content'));
    timeline.add(motion.hop(approach), '+=0.5');
    timeline.call(() => setPose(petElement, null));
    return timeline;
  }

  // ---- Marcher jusqu'à un endroit ----

  /**
   * Marche jusqu'à un endroit de la pièce (unités de la pièce) et y reste, libre : sert à aller vers une porte avant qu'elle
   * s'ouvre. Se résout quand il y est.
   * `interruptible` : une marche de son propre chef (il explore) : une tape, une caresse ou un autre geste du joueur l'arrête.
   */
  async function walkTo(spot, { interruptible = false } = {}) {
    claim();
    if (reduced) {
      if (mood !== 'dead') motion.teleport(spot);
      return;
    }
    const ready = await waitFree(6000, { takeOver: true });
    if (!ready) return;
    pauseOwnLife();
    const entry = startEntry('ambient', { interruptible });
    const arrived = await new Promise((resolve) => {
      entry.onKill = () => resolve(false);
      entry.timeline = motion.goTo(spot, { speed: interruptible ? 150 : 230 });
      entry.timeline.eventCallback('onComplete', () => resolve(true));
    });
    if (current === entry) {
      current = null;
      resetAfterAction('ambient');
    }
    return arrived;
  }

  // ---- Maladie et soins : symptômes, médicament, bain (le serveur décide, ceci ne fait que montrer) ----

  function stopSymptoms() {
    if (!symptomCall) return;
    symptomCall.kill();
    symptomCall = null;
  }

  /** De temps en temps (de moins en moins en guérissant) un symptôme de son espèce : éternuement, frisson, yeux fatigués. */
  function scheduleSymptom() {
    stopSymptoms();
    if (!illness || reduced || mood === 'dead' || sleeping) return;
    const delay = random(6, 13) + (1 - illness.severity) * 22;
    symptomCall = gsap.delayedCall(delay, () => {
      symptomCall = null;
      // seulement quand il est libre et que la page est visible
      if (illness && free() && !reactions.active() && !document.hidden) showSymptom();
      scheduleSymptom();
    });
  }

  function showSymptom() {
    wanderer.cancel();
    idle.suspend('behaviors');
    const shownCount = (+petElement.dataset.symptoms || 0) + 1;
    petElement.dataset.symptoms = String(shownCount);   // compté : les tests le lisent
    const timeline = playSymptom(illness.kind, parts, 0.4 + 0.6 * illness.severity);
    timeline.eventCallback('onComplete', () => {
      gsap.set(parts.fx.bubbles, { opacity: 0 });
      resumeIdleLifeIfFree();
    });
  }

  /** Le serveur dit si l'animal est malade (type et gravité : 1 vient de tomber malade, 0 presque guéri). */
  function setIllness(info) {
    const next = info && info.active ? { kind: info.kind, severity: info.severity } : null;
    const previous = illness;
    illness = next;
    petElement.dataset.ill = next ? next.kind : '';
    if (!next) {
      stopSymptoms();
      return;
    }
    const kindChanged = !previous || previous.kind !== next.kind;
    if (kindChanged || !symptomCall) scheduleSymptom();
  }

  function recovered() {
    if (reduced || !free()) return;
    wanderer.cancel();
    idle.suspend('behaviors');
    playRecovery(parts).eventCallback('onComplete', resumeIdleLifeIfFree);
  }

  function takeCare(right) {
    if (reduced) {
      setPose(petElement, null);
      return;
    }
    wanderer.cancel();
    idle.suspend('behaviors');
    playTakeCare(parts, right).eventCallback('onComplete', resumeIdleLifeIfFree);
  }

  /** La brosse passe sur l'animal : il répond à la manière de son espèce (voir pet/care/groom-feel.js). Pas plus d'une fois par 0,7 s. */
  function groomFeel(info) {
    if (reduced || Date.now() - lastGroomFeelTime < 700) return;
    lastGroomFeelTime = Date.now();
    const feeling = chooseGroomFeeling({ species: parts.species, tendencies: bond.tendencies, ...info });
    showGroomFeeling(feeling, parts);
  }

  /** Une séance de bain : l'animal est au joueur un moment (rien d'autre ne peut commencer). Se résout à false si ce n'est pas possible. */
  async function bathStart() {
    // le joueur passe avant le petit bonjour après la porte (comme la brosse)
    const ready = await waitFree(8000, { takeOver: true });
    if (!ready) return false;
    stopSymptoms();
    pauseOwnLife();
    startEntry('clean');
    return true;
  }

  /** Amène l'animal à un endroit de la pièce (unités de la pièce) : un saut (dans la baignoire) ou une marche. Se résout à l'arrivée. */
  function bathMove(spot, { hop = false, lift } = {}) {
    return new Promise((resolve) => {
      if (reduced) {
        motion.teleport(spot);
        resolve();
        return;
      }
      const hopOptions = lift ? { lift, duration: 0.85 } : {};
      const move = hop ? motion.hop(spot, hopOptions) : motion.goTo(spot, { fromBed: false });
      if (current) current.timeline = move;
      move.eventCallback('onComplete', resolve);
    });
  }

  function bathReact(kind) {
    if (!reduced) playBathReaction(kind, parts);
  }

  function bathEnd() {
    if (!endSession('clean')) return;
    resumeIdleLife();
    if (illness) scheduleSymptom();
  }

  // ---- Mise en place et nettoyage ----

  /** Le joueur change le réglage « réduire les animations » pendant que la page est ouverte (le système ou les Réglages : motion.js). */
  function onReducedChange() {
    reduced = reducedQuery.matches;
    reactions.cancel();
    interrupt(false);
    wanderer.cancel();
    idle.stop();
    motion.teleport(SPOTS.home);
    if (mood === 'dead') return;
    if (sleeping) enterSleep(true);
    else applyMood(mood, dirty);
  }

  parts.wrapper.classList.add('is-driven');
  petElement.classList.add('is-animated');
  motion.apply();                                     // (un redimensionnement le replace : motion.js surveille les tailles)
  reducedQuery.addEventListener('change', onReducedChange);

  function destroy() {
    wishes.destroy();
    stopSymptoms();
    reactions.cancel();
    interrupt(false);
    wanderer.cancel();
    idle.stop();
    motion.destroy();
    reducedQuery.removeEventListener('change', onReducedChange);
    gsap.set(parts.wrapper, { clearProps: 'all' });
    parts.wrapper.classList.remove('is-driven');
    petElement.classList.remove('is-animated');
  }

  function setFloor(newFloor) {
    floor = newFloor;
    motion.setFloor(newFloor);
  }

  /** L'animal gêne-t-il un objet du joueur (il passe devant la table des souvenirs) ? (room/floor.js KEEP_CLEAR) */
  const inTheWay = () => !!floor?.blocked(motion.pos);

  /** Pour les tests navigateur : pourquoi l'animal se tient là où il est. */
  function debugState() {
    return {
      current: current ? { kind: current.kind, interruptible: !!current.interruptible } : null,
      reaction: reactions.active(),
      behavior: wanderer.doing(),
      resettle: !!resettleCall,
      sleeping,
      pos: { x: Math.round(motion.pos.x), y: Math.round(motion.pos.y) },
      blocked: !!floor?.blocked(motion.pos),
      room: life.room,
    };
  }

  /** Peut-il quitter la pièce maintenant ? Seulement s'il ne fait rien d'autre qu'une activité d'ambiance. */
  const canLeave = () => mood !== 'dead' && !sleeping && (!current || current.kind === 'ambient');

  return {
    // humeur, sommeil, actions
    setMood,
    setSleeping,
    setNightmare,
    playAction,
    destroy,
    // relation et gestes du joueur
    setBond,
    notice,
    react,
    hold,
    release: reactions.release,
    glance,
    strokeStart,
    strokeMove: reactions.strokeMove,
    strokeEnd,
    tierUp: reactions.tierUp,
    visit,
    visitSoon,
    greet,
    askAttention,
    follow,
    noticeArrival,
    relax,
    stopWalk,
    cancelActivity,
    // vie autonome
    onAutonomy,
    setToys,
    setLife,
    onWish: (handler) => { wishHandler = handler; },
    // brossage
    groomStart,
    groomRelax,
    groomUnrelax,
    groomEnd,
    groomFeel,
    restoreDirt,
    // balle
    fetchStart,
    fetchPos,
    fetchRun,
    fetchLook,
    fetchNotice,
    fetchCatch,
    fetchReact,
    fetchEnd,
    // maladie et bain
    setIllness,
    recovered,
    takeCare,
    bathStart,
    bathMove,
    bathReact,
    bathEnd,
    carryTo,
    // déplacements et maison
    walkTo,
    swing,
    enterRoom,
    exitThrough,
    canLeave,
    setFloor,
    inTheWay,
    relayout: () => motion.refresh(),
    // géométrie
    bodySize,
    petRect,
    roomToPx,
    pxToRoom,
    debugState,
  };
}
