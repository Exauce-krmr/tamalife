// Les animations des actions du joueur. Chaque fonction de construction renvoie UNE timeline GSAP :
// son propriétaire (pet/view.js) peut la tuer à tout moment pour interrompre l'action.
//
//   feed       -> va à la gamelle, mange, retourne au milieu de la pièce
//   play       -> va aux jouets, saute de joie (la balle rebondit aussi), revient
//   clean      -> des bulles et une joyeuse secousse, la saleté disparaît
//   sleepOnBed -> (pas une action du joueur : le sommeil dure aussi longtemps que le dit le serveur) va au lit et dort
//   wakeUp     -> le réveil lent ; pet/view.js le fait suivre du saut hors du lit et du retour au milieu de la pièce
//
// Entrées : le contexte donné par pet/view.js { parts, motion, setPose, revealClean, toy, food, resumeIdle }.
// Ce qu'il modifie : les transformations du <svg> (root), de la bouche, des effets (.fx-*), de la balle de la pièce,
//   d'un jouet de la boutique et du tas de nourriture ; le visage montré passe par setPose (data-pose).
// Sorties : POSE, flourish, toyFx, sleepOnBed, wakeUp et buildAction (une timeline par action).
// Dépendances : gsap, parts.js (pivots), motion.js (endroits de la pièce, marche), species/*.js (les touches de chaque
//   espèce, à travers `flourish` et les autres crochets), scene/objects.js (le tas de nourriture dessiné dans la pièce).
import gsap from 'gsap';
import { ORIGINS, FEET_ORIGIN } from '../body/parts.js';
import { SPOTS, BED } from '../body/motion.js';
import { speciesOf } from '../species/index.js';
import * as scene from '../../scene/objects.js';

const random = gsap.utils.random;

/** Nom du visage montré pendant chaque action (voir data-pose dans app.css). */
export const POSE = { feed: 'eating', play: 'joy', clean: 'cleaning', sleep: 'sleeping' };

/** Le saut par défaut de l'animation de jeu : hauteur en pixels, [scaleY, scaleX] en l'air et à l'atterrissage. */
const HOP = { height: 46, up: [1.07, 0.95], land: [0.9, 1.08] };

/** Une position de timeline décalée de quelques secondes, qu'elle soit un nombre ou une étiquette. */
const after = (position, seconds) => (typeof position === 'number' ? position + seconds : `${position}+=${seconds}`);

// ---- Les touches de chaque espèce (resources/js/pet/species/*.js) : des oreilles qui se dressent, des feuilles qui battent,
// une flamme qui grandit, un corps de gelée qui tremble, un nez qui frémit. Une espèce ne bouge jamais une partie qu'elle n'a pas. ----

export function flourish(action, parts, timeline, position) {
  speciesOf(parts.species).flourish?.[action]?.(timeline, parts, position);
}

// ---- Manger ----

/** La nourriture vient d'être versée dans la gamelle : l'animal la remarque d'abord. */
function noticeFood(timeline, parts) {
  timeline.to(parts.heads, { x: 8, y: -2, rotation: 4, duration: 0.3, ease: 'sine.out', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
  speciesOf(parts.species).attention?.(timeline, parts, 0.05);
  timeline.to(parts.heads, { x: 0, y: 0, rotation: 0, duration: 0.3, ease: 'sine.inOut', svgOrigin: ORIGINS.neck }, '+=0.35');
}

/** Il renifle le repas ; un aliment qu'il aime moins lui fait faire une petite secousse de la tête. */
function sniffFood(timeline, parts, taste) {
  timeline.to(parts.heads, { y: 9, x: 2, rotation: 3, duration: 0.35, ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
  speciesOf(parts.species).surprise?.(timeline, parts, '<0.05');      // le nez frémit, les oreilles bougent : il renifle
  if (taste === 'meh') {
    timeline.to(parts.heads, { x: -4, rotation: -7, duration: 0.14, ease: 'sine.inOut', yoyo: true, repeat: 3, svgOrigin: ORIGINS.neck });
  }
  timeline.to(parts.heads, { x: 0, y: 0, rotation: 0, duration: 0.3, ease: 'sine.inOut', svgOrigin: ORIGINS.neck }, '+=0.15');
}

/** Les plongées de la tête dans la gamelle, la mastication, les miettes et le tas qui baisse. */
function eatFromBowl(timeline, parts, food, taste) {
  const { root, mouth, fx } = parts;
  const dips = taste === 'meh' ? 3 : 7;
  const dipDuration = taste === 'meh' ? 0.5 : 0.34;
  timeline.addLabel('eating');
  if (food?.pile) {
    // le tas baisse pendant qu'il mange
    timeline.add(scene.to(food.pile, { scaleY: 0.05, scaleX: 0.92, duration: (dips + 1) * dipDuration, ease: 'none' }), 'eating');
  }
  flourish('feed', parts, timeline, 'eating');
  timeline.to(root, { y: 12, scaleY: 0.95, duration: dipDuration, ease: 'sine.inOut', yoyo: true, repeat: dips, transformOrigin: FEET_ORIGIN }, 'eating');
  if (mouth) {
    // la mastication
    timeline.to(mouth, { scaleY: 0.3, duration: 0.17, ease: 'sine.inOut', yoyo: true, repeat: dips * 2 - 1, transformOrigin: '50% 50%' }, 'eating');
  }
  timeline.fromTo(fx.crumbs,
    { opacity: 1, x: 0, y: 0 },
    { opacity: 0, x: () => random(-22, 22), y: 26, duration: 0.7, ease: 'sine.in', stagger: 0.45, immediateRender: false },
    'eating+=0.3');
}

/**
 * Va à la gamelle et mange. Il renifle d'abord le repas : à quel point il aime cet aliment (un goût purement visuel, voir
 * foodTaste dans game.js) change seulement COMMENT il mange. Un aliment adoré est mangé avec joie, un aliment qu'il aime
 * moins est mangé lentement, après une petite secousse de la tête.
 */
function feed({ parts, motion, setPose, food }) {
  const { root } = parts;
  const taste = food?.taste ?? 'ok';
  const timeline = gsap.timeline();
  if (food) noticeFood(timeline, parts);
  timeline.add(motion.goTo(SPOTS.bowl));
  if (food) sniffFood(timeline, parts, taste);
  timeline.call(() => setPose(POSE.feed));
  timeline.to(root, { rotation: 6, duration: 0.3, ease: 'power2.out', transformOrigin: FEET_ORIGIN });   // se penche vers la gamelle
  eatFromBowl(timeline, parts, food, taste);
  timeline.call(() => setPose('content'));                                                              // repu : les yeux fermés dans un sourire
  if (food?.pile) {
    timeline.call(() => {
      scene.hideDrawing(food.pile);
      food.pile.setAttribute('display', 'none');
    });
  }
  timeline.to(root, { rotation: 0, y: 0, scaleY: 1, duration: 0.3, ease: 'power2.out' });
  // un petit bond content (deux pour un aliment adoré), avec la joie de son espèce
  timeline.to(root, { y: -14, duration: 0.16, ease: 'power2.out', yoyo: true, repeat: taste === 'love' ? 3 : 1 });
  if (taste === 'love') speciesOf(parts.species).joy?.(timeline, parts, '<');
  timeline.call(() => setPose(null), null, '+=0.5');
  timeline.add(motion.goTo(SPOTS.home, { speed: 100, from: SPOTS.bowl, fromBed: false }), '+=0');
  return timeline;
}

// ---- Jouer ----

/**
 * Ce que fait un jouet de la boutique quand l'animal joue avec (un jouet qui n'est pas un dessin de la pièce garde le rebond).
 * `prop` est le jouet dans la pièce (un groupe SVG), `origin` son centre (« x y » en unités de la pièce) pour les rotations.
 */
export function toyFx(timeline, prop, key, origin, position) {
  if (!prop) return;
  if (key === 'top') {
    // la toupie tourne
    timeline.to(prop, { rotation: 720, duration: 1.7, ease: 'power1.out', svgOrigin: origin }, position);
    timeline.set(prop, { rotation: 0 });
  } else if (key === 'console') {
    // la console s'allume : une petite pulsation
    timeline.to(prop, { scale: 1.12, duration: 0.22, ease: 'sine.inOut', yoyo: true, repeat: 5, svgOrigin: origin }, position);
  } else if (key === 'bear') {
    // l'ours en peluche est secoué
    timeline.to(prop, { rotation: 9, duration: 0.2, ease: 'sine.inOut', yoyo: true, repeat: 5, svgOrigin: origin }, position);
  } else {
    // les balles rebondissent
    timeline.to(prop, { y: -34, duration: 0.32, ease: 'sine.out', yoyo: true, repeat: 3 }, position);
  }
}

/**
 * Un saut de joie, penché d'un côté (`side` : 1 ou -1). power1 : le saut part vite mais sans à-coup ; il atterrit écrasé
 * puis reprend sa forme avec un petit rebond.
 */
function joyHop(root, hopStyle, side) {
  return gsap.timeline()
    .to(root, { y: -hopStyle.height, scaleY: hopStyle.up[0], scaleX: hopStyle.up[1], rotation: side * 8, duration: 0.26, ease: 'power1.out', transformOrigin: FEET_ORIGIN })
    .to(root, { y: 0, scaleY: hopStyle.land[0], scaleX: hopStyle.land[1], rotation: 0, duration: 0.2, ease: 'power1.in' })
    .to(root, { scaleY: 1, scaleX: 1, duration: 0.16, ease: 'back.out(3)' });
}

function play({ parts, motion, setPose, toy }) {
  const { root, ball, fx } = parts;
  const spot = toy ? SPOTS[toy.spot] : SPOTS.toys;                       // un jouet de la boutique : l'animal y va
  const hopStyle = { ...HOP, ...speciesOf(parts.species).hop };          // chaque espèce bondit et atterrit à sa façon
  const timeline = gsap.timeline();
  timeline.add(motion.goTo(spot));
  timeline.call(() => setPose(POSE.play));
  timeline.addLabel('hops');
  flourish('play', parts, timeline, 'hops');
  timeline.add(joyHop(root, hopStyle, 1)).add(joyHop(root, hopStyle, -1)).add(joyHop(root, hopStyle, 1));
  if (toy) {
    toyFx(timeline, toy.element, toy.key, toy.origin, 'hops+=0.1');
  } else if (ball) {
    // la balle de la pièce rebondit deux fois
    timeline.to(ball, { y: -36, duration: 0.32, ease: 'sine.out', yoyo: true, repeat: 3 }, 'hops+=0.1');
  }
  timeline.fromTo(fx.sparks,
    { opacity: 0, scale: 0.2, rotation: 0 },
    { opacity: 1, scale: 1, rotation: 40, duration: 0.3, ease: 'back.out(2)', stagger: 0.12, yoyo: true, repeat: 1, transformOrigin: '50% 50%', immediateRender: false },
    'hops');
  timeline.call(() => setPose(null));
  timeline.add(motion.goTo(SPOTS.home, { from: spot, fromBed: false }), '+=0.25');
  return timeline;
}

// ---- Se laver ----

function clean({ parts, motion, setPose, revealClean }) {
  const { root, dirt, fx } = parts;
  const timeline = gsap.timeline();
  if (motion.onBed()) timeline.add(motion.goTo(SPOTS.home));            // réveillé sur le lit : il descend d'abord
  timeline.addLabel('wash');
  timeline.call(() => setPose(POSE.clean));
  flourish('clean', parts, timeline, 'wash');
  // une joyeuse secousse
  timeline.to(root, { rotation: 7, duration: 0.12, ease: 'sine.inOut', yoyo: true, repeat: 7, transformOrigin: FEET_ORIGIN }, 'wash');
  timeline.fromTo(fx.bubbles,
    { opacity: 0, scale: 0.3, y: 16 },
    { opacity: 1, scale: 1, y: -22, duration: 0.7, ease: 'sine.out', stagger: 0.09, transformOrigin: '50% 50%', immediateRender: false },
    'wash');
  // les bulles éclatent
  timeline.to(fx.bubbles, { opacity: 0, scale: 1.4, duration: 0.25, stagger: 0.05, transformOrigin: '50% 50%' }, after('wash', 1.0));
  if (dirt) {
    timeline.to(dirt, { opacity: 0, duration: 0.6 }, after('wash', 0.5));
    timeline.call(() => {
      revealClean();
      gsap.set(dirt, { clearProps: 'opacity' });
    }, null, after('wash', 1.1));
  }
  timeline.fromTo(fx.sparks,
    { opacity: 0, scale: 0.2 },
    { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(2)', stagger: 0.1, yoyo: true, repeat: 1, transformOrigin: '50% 50%', immediateRender: false },
    after('wash', 1.0));
  timeline.to(root, { y: -14, duration: 0.15, ease: 'power2.out', yoyo: true, repeat: 1 }, after('wash', 1.5));
  timeline.call(() => setPose(null), null, after('wash', 2.1));
  return timeline;
}

// ---- Dormir et se réveiller ----

/**
 * Les Z qui montent l'un après l'autre, puis une longue pause : ils sont un signe discret, pas une boucle qui s'agite.
 * Répété sans fin.
 */
function floatingZ(letters) {
  const timeline = gsap.timeline({ repeat: -1 });
  letters.forEach((letter, index) => {
    const start = index * 0.6;
    timeline.fromTo(letter,
      { opacity: 0, y: 8, scale: 0.6 },
      { opacity: 1, y: -14, scale: 1, duration: 1.1, ease: 'sine.out', transformOrigin: '50% 50%', immediateRender: false },
      start)
      .to(letter, { opacity: 0, duration: 0.5 }, start + 1.1);
  });
  timeline.to({}, { duration: 4.5 });
  return timeline;
}

/**
 * De temps en temps un petit signe de son espèce pendant qu'il dort (une oreille qui bouge, le nez, les braises, un
 * tremblement), jamais en rythme. Null si l'espèce n'en a pas.
 */
function sleepTicks(parts) {
  const speciesHooks = speciesOf(parts.species);
  if (!speciesHooks.sleepTick) return null;
  const timeline = gsap.timeline({ repeat: -1, repeatDelay: 7 });
  timeline.to({}, { duration: gsap.utils.random(3, 6) });
  speciesHooks.sleepTick(timeline, parts, '>');
  return timeline;
}

/**
 * L'animal DORT sur le lit et y reste jusqu'à ce que le serveur dise qu'il est réveillé (fin du sommeil, ou le joueur le réveille).
 * Il marche jusqu'au lit et se roule en boule, puis respire lentement et les Z montent, sans fin.
 * `instant` : la page a été ouverte pendant qu'il dormait déjà, il est donc simplement là (pas de marche).
 */
export function sleepOnBed({ parts, motion, setPose }, { instant = false } = {}) {
  const { root, rig, fx } = parts;
  const timeline = gsap.timeline();
  if (instant) motion.teleport(BED);
  else timeline.add(motion.goTo(BED));
  timeline.call(() => setPose(POSE.sleep));
  timeline.addLabel('asleep');
  // il se roule en boule (le corps de gelée s'aplatit davantage)
  const curlDuration = instant ? 0.01 : 0.8;
  const curled = speciesOf(parts.species).curl ?? { scaleY: 0.82, scaleX: 1.08 };
  timeline.to(root, { scaleY: curled.scaleY, scaleX: curled.scaleX, rotation: -4, duration: curlDuration, ease: 'sine.inOut', transformOrigin: FEET_ORIGIN }, 'asleep');
  flourish('sleep', parts, timeline, 'asleep');
  timeline.add(floatingZ(fx.zzz), 'asleep+=2');
  // des respirations lentes, profondes et VISIBLES : le corps monte (et s'affine un peu) toutes les 3,4 s environ, la tête suit
  timeline.fromTo(rig,
    { scaleY: 1, scaleX: 1 },
    { scaleY: 1.045, scaleX: 0.985, duration: 1.7, ease: 'sine.inOut', yoyo: true, repeat: -1, svgOrigin: ORIGINS.feet, immediateRender: false },
    'asleep');
  timeline.to(parts.heads, { y: 8, rotation: 5, duration: 1.8, ease: 'sine.inOut', svgOrigin: ORIGINS.neck }, 'asleep');   // la tête se pose, lourde
  const ticks = sleepTicks(parts);
  if (ticks) timeline.add(ticks, 'asleep+=3');
  return timeline;
}

/**
 * Le réveil quand le joueur interrompt le sommeil : l'animal se déroule lentement, ouvre les yeux, s'étire, puis reprend sa
 * posture normale avant que l'action suivante commence (environ 1,6 seconde).
 */
export function wakeUp({ parts, setPose, resumeIdle }) {
  const { root, rig, eyes, fx } = parts;
  const timeline = gsap.timeline();
  timeline.to(fx.zzz, { opacity: 0, duration: 0.2 }, 0);                                                    // les Z s'effacent
  timeline.to(rig, { scaleY: 1, scaleX: 1, duration: 0.4, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, 0);  // la lente respiration du sommeil s'arrête
  timeline.to(root, { scaleY: 0.92, scaleX: 1.04, rotation: -2, duration: 0.45, ease: 'sine.inOut', transformOrigin: FEET_ORIGIN }, 0);   // se déroule lentement
  timeline.call(() => setPose(null), null, 0.5);                                                            // les yeux s'ouvrent...
  timeline.fromTo(eyes,
    { scaleY: 0.1 },
    { scaleY: 1, duration: 0.35, ease: 'power1.out', transformOrigin: '50% 50%', immediateRender: false },
    0.5);                                                                                                   // ...doucement
  timeline.to(root, { scaleY: 1.1, scaleX: 0.95, rotation: 0, duration: 0.45, ease: 'power2.out', transformOrigin: FEET_ORIGIN }, 0.7);   // s'étire
  // les oreilles, la queue et la flamme reprennent l'attitude de l'humeur pendant qu'il s'étire
  timeline.call(resumeIdle, null, 0.8);
  timeline.to(root, { scaleY: 1, scaleX: 1, duration: 0.35, ease: 'back.out(2)' }, 1.3);                   // posture normale
  return timeline;
}

const BUILDERS = { feed, play, clean };

export const buildAction = (action, context) => BUILDERS[action](context);
