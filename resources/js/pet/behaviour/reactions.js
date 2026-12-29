// Comment l'animal répond quand le joueur le touche : une tape rapide, ou une caresse (un glissement de la souris ou du doigt).
// L'animal ne parle jamais : il répond avec ses yeux, sa tête, ses oreilles, sa queue, sa posture et de petits mouvements.
//
// C'est le SERVEUR qui décide comment l'animal reçoit un toucher (GameEngine::interact renvoie `reaction`) :
//   welcome  content d'être touché          sleepy  fatigué, il ferme à moitié les yeux     comfort  triste, il se blottit
//   needy    affamé, il regarde sa gamelle  weak    malade, il frissonne seulement          aloof    il n'en a pas envie
//   asleep   endormi : seules ses oreilles frémissent (le sommeil n'est pas interrompu)
// Ce fichier ne fait que DESSINER cette réaction, avec de petites différences selon :
//   - l'espèce (species/*.js : queue, feuilles, flamme, gelée, oreilles du lapin)  - le palier d'affection (de plus en plus tendre)
//   - les tendances de caractère (câlin : se penche plus, joueur : bondit, curieux : regarde autour, calme : plus lent)
//
// Entrées : { parts, motion, idle, petElement, onEnd } donnés par pet/view.js ; ensuite configure({ tier, tendencies }).
// Ce qu'il modifie : la tête, les yeux, les oreilles, le corps (root, bob, rig) et les étincelles ; il peut faire marcher
//   l'animal (motion.goTo) pour s'écarter, accueillir le joueur ou aller voir un jouet.
// Sorties : createReactions() renvoie { configure, notice, tap, hold, release, glance, strokeStart, strokeMove, strokeEnd,
//   asleepTwitch, greet, askAttention, visit, follow, tierUp, noticeArrival, cancel, active } ; onEnd() est appelé quand une
//   réaction se termine.
// Propriétés : voir l'en-tête de idle.js. Pendant une réaction, les comportements de repos sont suspendus ; pet/view.js les
//   relance (idle.resume) à la fin, à travers onEnd.
// Dépendances : gsap, parts.js (pivots), motion.js (endroits de la pièce), species/*.js (touches de chaque espèce, earAngle).
import gsap from 'gsap';
import { ORIGINS, FEET_ORIGIN } from '../body/parts.js';
import { SPOTS } from '../body/motion.js';
import { speciesOf } from '../species/index.js';
import { earAngle } from '../species/kit.js';

const random = gsap.utils.random;

/** Les quatre façons de dire « bonjour, je te sens » quand le joueur tape un animal content. */
const WELCOME_VARIANTS = ['look', 'tilt', 'bounce', 'sniff'];

/** Nombre de petits signes de plaisir différents pendant une caresse (voir playPleasureSign). */
const PLEASURE_SIGN_COUNT = 4;

export function createReactions({ parts, motion, idle, petElement, onEnd }) {
  const { root, bob, rig, heads, eyes, earL, earR, species, fx } = parts;
  const speciesHooks = speciesOf(species);

  let tier = 0;                        // palier d'affection, de 0 à 5
  let tendencies = { playful: .2, curious: .2, cuddly: .2, calm: .2, independent: .2 };
  let reactionTimeline = null;         // réaction en cours
  let stroking = null;                 // caresse en cours : { loops: [...] }
  let ending = null;                   // la fin douce d'une caresse ou d'une main posée
  let holding = null;                  // une main est posée sur l'animal (appui long, avant toute caresse)
  let followTimer = null;              // la tête tournée vers le pointeur (palier 4)
  let glanceTimer = null;              // la tête tournée vers l'objet que montre le pointeur
  let lastFollowTime = 0;
  let lastGlanceTime = 0;
  let lastPlayfulWiggleTime = 0;
  let lastWelcomeVariant = null;       // la dernière façon de répondre à une tape (pour varier)

  const turnHead = (vars) => gsap.to(heads, { ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto', ...vars });

  /** Oreilles ou feuilles : `outwardAngle` degrés vers l'extérieur (positif = détendues, négatif = dressées). */
  function moveEars(timeline, outwardAngle, position, duration = 0.4) {
    const angle = earAngle(parts, outwardAngle);
    if (earL) timeline.to(earL, { rotation: -angle, duration, ease: 'sine.inOut', svgOrigin: ORIGINS.earL[species], overwrite: 'auto' }, position);
    if (earR) timeline.to(earR, { rotation: angle, duration, ease: 'sine.inOut', svgOrigin: ORIGINS.earR[species], overwrite: 'auto' }, position);
  }

  /** Le pivot d'une oreille : la gauche et la droite ne tournent pas autour du même point. */
  const earOrigin = (ear) => (ear === earL ? ORIGINS.earL[species] : ORIGINS.earR[species]);

  // Le caractère donne de petits multiplicateurs (environ 0,6 à 1,6), jamais un interrupteur
  const leanAmount = () => Math.max(0.5, Math.min(1.8, 1 + (tendencies.cuddly - 0.2) * 3 - (tendencies.independent - 0.2) * 2));
  const slowness = () => Math.max(0.8, Math.min(1.5, 1 + (tendencies.calm - 0.2) * 1.5));

  const active = () => !!(reactionTimeline || stroking || ending || holding);

  /** Arrête tout ce que ce fichier a lancé et remet le corps au repos (les comportements de repos reviennent plus tard). */
  function cancel() {
    if (followTimer) {
      followTimer.kill();
      followTimer = null;
    }
    if (glanceTimer) {
      glanceTimer.kill();
      glanceTimer = null;
    }
    if (holding) {
      holding.kill();
      holding = null;
    }
    if (reactionTimeline) {
      reactionTimeline.kill();
      reactionTimeline = null;
    }
    if (stroking) {
      stroking.loops.forEach((loop) => loop.kill());
      stroking = null;
    }
    if (ending) {
      ending.kill();
      ending = null;
    }
    gsap.killTweensOf([...heads, ...eyes, root, bob, rig]);
    gsap.set(eyes, { scaleY: 1 });
    gsap.set(root, { clearProps: 'transform' });
    gsap.set(bob, { scaleX: 1, scaleY: 1 });
    gsap.set(rig, { x: 0, rotation: 0 });
  }

  /** La réaction est finie : les comportements de repos (et une humeur reçue entre-temps) reprennent la main. */
  function finishReaction(timeline) {
    if (timeline && reactionTimeline !== timeline) return;
    reactionTimeline = null;
    if (!stroking) onEnd();
  }

  /** Commence une nouvelle réaction : elle devient la réaction en cours et prévient onEnd quand elle se termine. */
  function startReactionTimeline() {
    const timeline = gsap.timeline({ onComplete: () => finishReaction(timeline) });
    reactionTimeline = timeline;
    return timeline;
  }

  function showSparks(count) {
    const sparks = fx.sparks.slice(0, count);
    if (!sparks.length) return;
    gsap.fromTo(sparks,
      { opacity: 0, scale: 0.2, y: 4 },
      {
        opacity: 0.9, scale: 0.8, y: -14, duration: 0.5, ease: 'back.out(2)', stagger: 0.12, yoyo: true, repeat: 1,
        transformOrigin: '50% 50%', immediateRender: false,
        onComplete: () => gsap.set(sparks, { clearProps: 'opacity,transform' }),
      });
  }

  /** Les touches de l'espèce quand l'animal est content d'être touché (la queue remue, les feuilles battent, la flamme grandit...). */
  const speciesJoy = (timeline, position) => speciesHooks.joy?.(timeline, parts, position);

  // ------------------------------------------------------------------
  // Une tape
  // ------------------------------------------------------------------

  /**
   * Réaction rapide à une tape, avant que le serveur ait répondu : l'animal remarque le joueur.
   * touchSide = côté du toucher sur l'animal, de -1 (gauche) à 1 (droite).
   */
  function notice(touchSide = 0) {
    if (active()) return;
    idle.suspend('behaviors');
    reactionTimeline = gsap.timeline({ onComplete: () => finishReaction(reactionTimeline) });
    reactionTimeline.add(turnHead({ x: touchSide * 5, y: -2, rotation: touchSide * 3, duration: 0.2 }));
    speciesHooks.surprise?.(reactionTimeline, parts, 0);       // un petit sursaut, à la manière de son espèce
  }

  /** Choisit au hasard une façon d'accueillir la tape, selon le caractère, jamais deux fois la même de suite. */
  function pickWelcomeVariant() {
    const pool = lastWelcomeVariant
      ? WELCOME_VARIANTS.filter((variant) => variant !== lastWelcomeVariant)
      : WELCOME_VARIANTS;
    const weights = {
      look: 1 + 2 * tendencies.curious,
      tilt: 1 + 2 * tendencies.cuddly,
      bounce: 0.6 + 3 * tendencies.playful + (tier >= 2 ? 0.6 : 0),
      sniff: 0.8 + 1.5 * tendencies.curious,
    };
    let roll = Math.random() * pool.reduce((sum, variant) => sum + weights[variant], 0);
    for (const variant of pool) {
      roll -= weights[variant];
      if (roll <= 0) return variant;
    }
    return pool[0];
  }

  /** Tourne la tête, cligne des yeux ; un animal curieux regarde aussi de l'autre côté. */
  function welcomeLook(timeline, touchSide, slow) {
    timeline.add(turnHead({ x: touchSide * 6, y: -3, rotation: touchSide * 4, duration: 0.3 * slow }), 0);
    moveEars(timeline, -10, 0, 0.25);
    timeline.to(eyes, { scaleY: 0.08, duration: 0.08, yoyo: true, repeat: 1, transformOrigin: '50% 50%' }, 0.55 * slow);
    speciesJoy(timeline, 0.2);
    if (tendencies.curious > 0.28) {
      timeline.add(turnHead({ x: -touchSide * 6, rotation: -touchSide * 3, duration: 0.5 }), 0.9);
      timeline.add(turnHead({ x: 0, y: 0, rotation: 0, duration: 0.5 }), 1.5);
    } else {
      timeline.add(turnHead({ x: 0, y: 0, rotation: 0, duration: 0.5 }), 1.1 * slow);
    }
    moveEars(timeline, 0, 1.2 * slow, 0.4);
  }

  /** Penche la tête vers la main, curieux, et cligne lentement des yeux. */
  function welcomeTilt(timeline, touchSide, slow) {
    timeline.add(turnHead({ x: touchSide * 3, y: 1, rotation: touchSide * 9, duration: 0.35 * slow }), 0);
    moveEars(timeline, -7, 0.05, 0.25);
    timeline.to(eyes, { scaleY: 0.1, duration: 0.3, ease: 'sine.inOut', yoyo: true, repeat: 1, transformOrigin: '50% 50%' }, 0.5 * slow);
    speciesJoy(timeline, 0.4);
    timeline.add(turnHead({ x: 0, y: 0, rotation: 0, duration: 0.6 }), 1.5 * slow);
    moveEars(timeline, 0, 1.6 * slow, 0.4);
  }

  /** Un petit rebond joyeux : il s'écrase, saute, retombe et rebondit encore un peu. */
  function welcomeBounce(timeline) {
    timeline.to(root, { scaleY: 0.92, scaleX: 1.06, duration: 0.1, ease: 'sine.in', transformOrigin: FEET_ORIGIN }, 0);
    timeline.to(root, { y: -18, scaleY: 1.08, scaleX: 0.96, duration: 0.2, ease: 'power2.out' }, 0.1);
    timeline.to(root, { y: 0, scaleY: 1, scaleX: 1, duration: 0.18, ease: 'power2.in' }, 0.3);
    timeline.to(root, { scaleY: 0.95, scaleX: 1.04, duration: 0.08, yoyo: true, repeat: 1 }, 0.48);
    moveEars(timeline, -9, 0.1, 0.2);
    speciesJoy(timeline, 0.15);
    moveEars(timeline, 0, 1, 0.4);
  }

  /** Renifle la main : il se penche en avant ; le nez frémit (ou, sans nez, la joie de son espèce). */
  function welcomeSniff(timeline, touchSide, slow) {
    timeline.add(turnHead({ x: touchSide * 4, y: 5, rotation: touchSide * 3, duration: 0.3 * slow }), 0);
    timeline.to(rig, { rotation: touchSide * 3, duration: 0.4, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, 0);
    if (parts.nose) {
      timeline.to(parts.nose, { scaleX: 1.22, scaleY: 1.22, y: -1, duration: 0.08, yoyo: true, repeat: 9, svgOrigin: ORIGINS.nose }, 0.2);
    } else {
      speciesJoy(timeline, 0.3);
    }
    timeline.add(turnHead({ x: 0, y: 0, rotation: 0, duration: 0.6 }), 1.3 * slow);
    timeline.to(rig, { rotation: 0, duration: 0.6, svgOrigin: ORIGINS.feet }, 1.3 * slow);
  }

  function tapWelcome(timeline, touchSide, slow) {
    const variant = pickWelcomeVariant();
    lastWelcomeVariant = variant;
    if (variant === 'look') welcomeLook(timeline, touchSide, slow);
    else if (variant === 'tilt') welcomeTilt(timeline, touchSide, slow);
    else if (variant === 'bounce') welcomeBounce(timeline);
    else welcomeSniff(timeline, touchSide, slow);
  }

  /** Fatigué : la tête s'incline, les yeux se ferment un moment, les oreilles tombent. */
  function tapSleepy(timeline, touchSide, slow) {
    timeline.add(turnHead({ y: 5, rotation: touchSide * 3, duration: 0.5 * slow }), 0);
    timeline.to(eyes, { scaleY: 0.1, duration: 0.5, ease: 'sine.inOut', transformOrigin: '50% 50%' }, 0.2);
    timeline.to(eyes, { scaleY: 1, duration: 0.5, ease: 'sine.inOut', transformOrigin: '50% 50%' }, 1.1);
    moveEars(timeline, 8, 0, 0.5);
    timeline.add(turnHead({ y: 0, rotation: 0, duration: 0.8 }), 1.2);
    moveEars(timeline, 0, 1.4, 0.5);
  }

  /** Triste : il se blottit contre la main (plus ou moins selon son caractère) et ferme à moitié les yeux. */
  function tapComfort(timeline, touchSide) {
    timeline.to(root, { rotation: touchSide * 3 * leanAmount(), x: touchSide * 3, duration: 0.6, ease: 'sine.inOut', transformOrigin: FEET_ORIGIN }, 0);
    timeline.add(turnHead({ x: touchSide * 4, y: 4, rotation: touchSide * 4, duration: 0.6 }), 0);
    timeline.to(eyes, { scaleY: 0.35, duration: 0.6, transformOrigin: '50% 50%' }, 0.3);
    timeline.to(root, { rotation: 0, x: 0, duration: 0.8, ease: 'sine.inOut' }, 1.6);
    timeline.add(turnHead({ x: 0, y: 0, rotation: 0, duration: 0.8 }), 1.6);
    timeline.to(eyes, { scaleY: 1, duration: 0.6, transformOrigin: '50% 50%' }, 1.8);
  }

  /** Affamé : il regarde sa gamelle (à droite de la pièce) et son ventre gargouille. */
  function tapNeedy(timeline) {
    timeline.add(turnHead({ x: 7, y: 3, rotation: 4, duration: 0.5 }), 0);
    timeline.to(bob, { scaleX: 1.035, scaleY: 0.985, duration: 0.09, yoyo: true, repeat: 7, svgOrigin: ORIGINS.feet }, 0.3);
    moveEars(timeline, 5, 0, 0.4);
    timeline.add(turnHead({ x: 0, y: 0, rotation: 0, duration: 0.6 }), 1.6);
    moveEars(timeline, 0, 1.7, 0.5);
  }

  /** Malade : il frissonne seulement. */
  function tapWeak(timeline) {
    timeline.to(root, { x: 1.6, duration: 0.05, yoyo: true, repeat: 9 }, 0);
    timeline.to(eyes, { scaleY: 0.45, duration: 0.5, transformOrigin: '50% 50%' }, 0);
    moveEars(timeline, 9, 0, 0.5);
    timeline.to(eyes, { scaleY: 1, duration: 0.6, transformOrigin: '50% 50%' }, 1.4);
    moveEars(timeline, 0, 1.5, 0.5);
  }

  /** Distant : il détourne la tête, oreilles en arrière, et fait un petit pas de côté. */
  function tapAloof(timeline, touchSide) {
    timeline.add(turnHead({ x: -touchSide * 8, y: 1, rotation: -touchSide * 5, duration: 0.4 }), 0);
    moveEars(timeline, 11, 0, 0.3);
    timeline.to(root, { x: -touchSide * 5, rotation: -touchSide * 2, duration: 0.5, ease: 'sine.inOut', transformOrigin: FEET_ORIGIN }, 0.1);
    speciesHooks.aloof?.(timeline, parts);
    timeline.to(root, { x: 0, rotation: 0, duration: 0.7, ease: 'sine.inOut' }, 1.5);
    timeline.add(turnHead({ x: 0, y: 0, rotation: 0, duration: 0.7 }), 1.7);
    moveEars(timeline, 0, 1.8, 0.5);
  }

  /** La réaction de l'animal à une tape. */
  function tap(reaction, touchSide = 0) {
    cancel();
    idle.suspend('behaviors');
    const slow = slowness();
    const timeline = startReactionTimeline();
    if (reaction === 'welcome') tapWelcome(timeline, touchSide, slow);
    else if (reaction === 'sleepy') tapSleepy(timeline, touchSide, slow);
    else if (reaction === 'comfort') tapComfort(timeline, touchSide);
    else if (reaction === 'needy') tapNeedy(timeline);
    else if (reaction === 'weak') tapWeak(timeline);
    else tapAloof(timeline, touchSide);
  }

  // ------------------------------------------------------------------
  // Une caresse (glissement de la souris ou du doigt sur l'animal)
  // ------------------------------------------------------------------

  /** S'éloigne de quelques pas : l'animal n'a pas envie d'être dérangé. */
  function walkAway() {
    const onTheRight = motion.pos.x > 400;
    const spot = onTheRight ? SPOTS.rugL : SPOTS.rugR;
    const timeline = startReactionTimeline();
    timeline.add(turnHead({ x: onTheRight ? 8 : -8, rotation: 4, duration: 0.3 }), 0);
    moveEars(timeline, 11, 0, 0.3);
    timeline.add(motion.goTo(spot, { speed: 90 }), 0.4);
    timeline.add(turnHead({ x: 0, y: 0, rotation: 0, duration: 0.5 }), '+=0.1');
    moveEars(timeline, 0, '<', 0.4);
  }

  /**
   * Un petit signe de plaisir pendant la caresse (un soupir, une oreille qui bouge, un frisson, un lent clignement).
   * `sign` : 0 à 3. Renvoie la timeline, à arrêter avec la caresse.
   */
  function playPleasureSign(sign) {
    const timeline = gsap.timeline();
    if (sign === 0) {
      timeline.to(bob, { scaleY: 1.04, scaleX: 0.985, duration: 0.9, ease: 'sine.inOut', yoyo: true, repeat: 1, svgOrigin: ORIGINS.feet });
    } else if (sign === 1) {
      if (earL || earR) {
        const ear = Math.random() < 0.5 ? earL : earR;
        timeline.to(ear, { rotation: '+=6', duration: 0.1, yoyo: true, repeat: 3, ease: 'sine.inOut', svgOrigin: earOrigin(ear) });
      } else {
        timeline.to(bob, { scaleX: 1.03, scaleY: 0.97, duration: 0.2, yoyo: true, repeat: 3, svgOrigin: ORIGINS.feet });
      }
    } else if (sign === 2) {
      timeline.to(rig, { x: '+=1.6', duration: 0.05, yoyo: true, repeat: 7, svgOrigin: ORIGINS.feet });
    } else {
      timeline.to(eyes, { scaleY: 1, duration: 0.5, yoyo: true, repeat: 1, ease: 'sine.inOut', transformOrigin: '50% 50%' });
    }
    return timeline;
  }

  /** De temps en temps un signe de plaisir, jamais le même deux fois de suite, tant que la caresse dure. */
  function schedulePleasureSigns(loops) {
    let lastSign = -1;
    const showSign = () => {
      let sign = Math.floor(random(0, PLEASURE_SIGN_COUNT));
      if (sign === lastSign) sign = (sign + 1) % PLEASURE_SIGN_COUNT;
      lastSign = sign;
      loops.push(playPleasureSign(sign));
    };
    const scheduleNext = () => {
      const call = gsap.delayedCall(random(2.8, 6), () => {
        showSign();
        scheduleNext();
      });
      loops.push(call);
    };
    scheduleNext();
  }

  /** La caresse commence avec la réaction choisie par le serveur. Renvoie false si l'animal refuse (rien à tenir). */
  function strokeStart(reaction, touchSide = 0, region = 'head') {
    cancel();
    idle.suspend('behaviors');
    if (reaction === 'aloof') {
      walkAway();
      return false;
    }
    if (reaction === 'needy' || reaction === 'weak') {
      tap(reaction, touchSide);
      return false;
    }

    const loops = [];
    stroking = { loops };
    const slow = slowness();
    const trusts = tier >= 3 || tendencies.cuddly > 0.3;
    const closedEyes = trusts ? 0.06 : 0.3;            // les yeux tout à fait fermés quand il a confiance
    const timeline = gsap.timeline();
    loops.push(timeline);
    timeline.add(turnHead({ x: touchSide * 4 * leanAmount(), y: 4, rotation: touchSide * 4 * leanAmount(), duration: 0.6 * slow }), 0);
    timeline.to(eyes, { scaleY: reaction === 'sleepy' ? 0.05 : closedEyes, duration: 0.5 * slow, ease: 'sine.inOut', transformOrigin: '50% 50%', overwrite: 'auto' }, 0.1);
    moveEars(timeline, reaction === 'comfort' ? 14 : 9 * leanAmount(), 0, 0.6);
    timeline.to(rig, { rotation: touchSide * 3 * leanAmount(), x: touchSide * 3 * leanAmount(), duration: 0.8, ease: 'sine.inOut', svgOrigin: ORIGINS.feet, overwrite: 'auto' }, 0.1);

    // l'espèce : la façon dont chacune apprécie
    speciesHooks.stroke?.(parts, timeline, loops);

    // Là où est la main : sur la tête, il s'appuie contre elle, oreilles détendues ; sur le corps, il penche tout son corps vers elle
    if (region === 'head') {
      timeline.add(turnHead({ y: 6, rotation: touchSide * 6 * leanAmount(), duration: 0.7 * slow }), 0.1);
    } else {
      timeline.to(rig, { rotation: touchSide * 5 * leanAmount(), x: touchSide * 4 * leanAmount(), duration: 0.9, ease: 'sine.inOut', svgOrigin: ORIGINS.feet, overwrite: 'auto' }, 0.1);
    }

    schedulePleasureSigns(loops);

    // Palier 3 : il ronronne (une très fine vibration). Palier 5 : il frotte sa tête contre la main.
    if (tier >= 3 && speciesHooks.purr !== false) {
      loops.push(gsap.to(bob, { scaleX: 1.008, duration: 0.07, yoyo: true, repeat: -1, svgOrigin: ORIGINS.feet }));
    }
    if (tier >= 5) {
      const rub = touchSide >= 0 ? 4 : -4;
      loops.push(gsap.to(heads, { rotation: `+=${rub}`, duration: 0.9, ease: 'sine.inOut', yoyo: true, repeat: -1, svgOrigin: ORIGINS.neck }));
    }
    return true;
  }

  /** Le doigt bouge : l'animal suit un peu la main avec sa tête. */
  function strokeMove(touchSide, intensity = 0, region = 'head') {
    if (!stroking) return;
    // La tête suit la main ; plus la main va vite, plus l'animal répond (une caresse tendre est lente et calme)
    gsap.to(heads, { x: touchSide * (3 + 3 * intensity) * leanAmount(), duration: 0.5, ease: 'sine.out', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
    // Une main vive fait gigoter un animal joueur (au plus toutes les 4 s) ; un animal calme garde les yeux fermés
    const livelyHand = intensity > 0.75;
    const wiggleRested = Date.now() - lastPlayfulWiggleTime > 4000;
    const likesToPlay = tendencies.playful > 0.25 || tier >= 3;
    if (livelyHand && wiggleRested && likesToPlay) {
      lastPlayfulWiggleTime = Date.now();
      const timeline = gsap.timeline();
      speciesJoy(timeline, 0);
      timeline.to(root, { rotation: touchSide * 4, duration: 0.14, yoyo: true, repeat: 3, ease: 'sine.inOut', transformOrigin: FEET_ORIGIN }, 0);
    }
  }

  /** La caresse finit : les yeux s'ouvrent lentement et l'animal revient à son humeur. `gained` montre quelques étincelles. */
  function strokeEnd(gained) {
    if (!stroking) return;
    stroking.loops.forEach((loop) => loop.kill());
    stroking = null;
    gsap.killTweensOf([...heads, ...eyes, bob, rig]);
    const timeline = gsap.timeline({
      onComplete: () => {
        ending = null;
        if (!reactionTimeline) onEnd();
      },
    });
    ending = timeline;
    timeline.to(eyes, { scaleY: 1, duration: 0.7, ease: 'sine.inOut', transformOrigin: '50% 50%' }, 0);
    timeline.add(turnHead({ x: 0, y: 0, rotation: 0, duration: 0.7 }), 0);
    timeline.to(bob, { scaleX: 1, scaleY: 1, duration: 0.4, svgOrigin: ORIGINS.feet }, 0);
    timeline.to(rig, { rotation: 0, x: 0, duration: 0.6, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, 0);
    moveEars(timeline, 0, 0, 0.6);
    if (gained) showSparks(sparkCountForTier());
    if (tendencies.playful > 0.3) {
      timeline.to(root, { y: -10, duration: 0.15, ease: 'power2.out', yoyo: true, repeat: 1, transformOrigin: FEET_ORIGIN }, 0.6);
    }
  }

  /** Plus le lien est fort, plus il y a d'étincelles. */
  function sparkCountForTier() {
    if (tier >= 5) return 5;
    if (tier >= 3) return 3;
    return 2;
  }

  // ------------------------------------------------------------------
  // L'animal réagit de lui-même à une présence
  // ------------------------------------------------------------------

  /** Endormi : un toucher ne le réveille pas, seule une oreille (ou le corps de la gelée) bouge un peu. */
  function asleepTwitch() {
    if (active()) return;
    const timeline = gsap.timeline();
    if (earL && earR) {
      const ear = Math.random() < 0.5 ? earL : earR;
      timeline.to(ear, { rotation: '+=8', duration: 0.1, yoyo: true, repeat: 3, ease: 'sine.inOut', svgOrigin: earOrigin(ear) });
    }
    timeline.to(bob, { scaleY: 1.03, scaleX: 0.99, duration: 0.5, yoyo: true, repeat: 1, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, 0);
  }

  /** L'animal vient face au joueur : il va devant le tapis, regarde et salue (un petit bond à partir du palier 2). */
  function greet() {
    cancel();
    idle.suspend('behaviors');
    const timeline = startReactionTimeline();
    timeline.add(motion.goTo(SPOTS.front, { speed: 110 }));
    timeline.add(turnHead({ x: 0, y: -4, rotation: 0, duration: 0.4 }));
    moveEars(timeline, -10, '<', 0.3);
    speciesJoy(timeline, '<');
    if (tier >= 2) {
      timeline.to(root, { y: -16, duration: 0.17, ease: 'power2.out', yoyo: true, repeat: 3, transformOrigin: FEET_ORIGIN }, '<0.2');
    }
    timeline.add(turnHead({ y: 0, duration: 0.6 }), '+=0.9');
    moveEars(timeline, 0, '<', 0.5);
  }

  /**
   * Le joueur vient d'ouvrir la pièce : l'animal le remarque. Il tourne la tête vers lui, dresse les oreilles et cligne des yeux.
   * Un animal câlin ou qui fait confiance au joueur (palier 2 et plus) fait aussi un petit bond. Court, puis il retourne à
   * ce qu'il faisait.
   */
  function noticeArrival() {
    cancel();
    idle.suspend('behaviors');
    const timeline = startReactionTimeline();
    timeline.add(turnHead({ x: random(-3, 3), y: -3, rotation: random(-2, 2), duration: 0.5 }), 0.2);
    moveEars(timeline, -9, 0.2, 0.3);
    speciesHooks.attention?.(timeline, parts, 0.3);
    timeline.to(eyes, { scaleY: 0.08, duration: 0.08, yoyo: true, repeat: 1, transformOrigin: '50% 50%' }, 0.9);
    if (tier >= 2 || tendencies.cuddly > 0.3) {
      timeline.to(root, { y: -10, duration: 0.15, ease: 'power2.out', yoyo: true, repeat: 1, transformOrigin: FEET_ORIGIN }, 1.0);
    }
    timeline.add(turnHead({ x: 0, y: 0, rotation: 0, duration: 0.7 }), 1.8);
    moveEars(timeline, 0, 1.9, 0.5);
  }

  /** Il aimerait un peu d'attention : il vient devant, regarde le joueur, bondit doucement, puis reste là. */
  function askAttention() {
    cancel();
    idle.suspend('behaviors');
    const timeline = startReactionTimeline();
    timeline.add(motion.goTo(SPOTS.front, { speed: 100 }));
    timeline.add(turnHead({ x: 0, y: -4, rotation: 0, duration: 0.5 }));
    moveEars(timeline, -12, '<', 0.3);
    timeline.to(root, { y: -12, duration: 0.2, ease: 'power2.out', yoyo: true, repeat: 3, transformOrigin: FEET_ORIGIN }, '+=0.2');
    speciesHooks.attention?.(timeline, parts, '<');
    timeline.add(turnHead({ y: -2, duration: 1.2 }), '+=0.4');
    timeline.add(turnHead({ y: 0, duration: 0.6 }), '+=2.5');
    moveEars(timeline, 0, '<', 0.5);
  }

  /** Palier 4 : l'animal suit le pointeur de la tête, doucement et pas trop souvent (au plus toutes les 3 secondes). */
  function follow(touchSide) {
    if (tier < 4 || active() || Date.now() - lastFollowTime < 3000) return;
    lastFollowTime = Date.now();
    gsap.to(heads, { x: touchSide * 6, rotation: touchSide * 3, duration: 0.7, ease: 'sine.out', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
    followTimer = gsap.delayedCall(1.8, () => {
      followTimer = null;
      gsap.to(heads, { x: 0, rotation: 0, duration: 0.8, ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
    });
  }

  /** Le joueur tape un jouet de la pièce : l'animal y va et regarde, curieux, avec la touche de son espèce. */
  function visit(spotName) {
    cancel();
    idle.suspend('behaviors');
    const timeline = startReactionTimeline();
    timeline.add(motion.goTo(SPOTS[spotName]));
    timeline.add(turnHead({ x: -3, y: 6, rotation: 6, duration: 0.5 }), '+=0.1');
    speciesJoy(timeline, '<');
    timeline.add(turnHead({ x: 0, y: 0, rotation: 0, duration: 0.6 }), '+=1.1');
  }

  /** Un nouveau palier : quelques douces étincelles (rien d'autre ne change tout de suite). */
  function tierUp() {
    showSparks(4);
  }

  // ------------------------------------------------------------------
  // Une main sur l'animal (appui long) et le pointeur sur un objet de la pièce
  // ------------------------------------------------------------------

  /** La main se pose sur l'animal : il la remarque, la regarde, oreilles dressées, yeux doux. Rien n'est compté : une caresse demande un glissement. */
  function hold(side = 0, region = 'head') {
    if (active() && !holding) return;
    cancel();
    idle.suspend('behaviors');
    const timeline = gsap.timeline();
    holding = timeline;
    timeline.add(turnHead({ x: side * 4, y: region === 'head' ? 3 : -1, rotation: side * 3, duration: 0.3 }), 0);
    moveEars(timeline, -6, 0, 0.25);
    timeline.to(eyes, { scaleY: 0.7, duration: 0.4, ease: 'sine.inOut', transformOrigin: '50% 50%' }, 0.1);
  }

  /** La main s'en va sans caresse : il se détend et retourne à ce qu'il faisait. */
  function release() {
    if (!holding) return;
    holding.kill();
    holding = null;
    const timeline = gsap.timeline({
      onComplete: () => {
        if (ending === timeline) ending = null;
        if (!reactionTimeline && !stroking && !holding) onEnd();
      },
    });
    ending = timeline;
    timeline.to(eyes, { scaleY: 1, duration: 0.4, ease: 'sine.inOut', transformOrigin: '50% 50%' }, 0);
    timeline.add(turnHead({ x: 0, y: 0, rotation: 0, duration: 0.5 }), 0);
    moveEars(timeline, 0, 0, 0.4);
  }

  /** Le pointeur est sur un objet de la pièce (gamelle, balle, lit...) : l'animal y jette un œil (jamais s'il est occupé, au plus toutes les 2 s). */
  function glance(side) {
    if (active() || Date.now() - lastGlanceTime < 2000) return;
    lastGlanceTime = Date.now();
    if (glanceTimer) glanceTimer.kill();
    gsap.to(heads, { x: side * 8, rotation: side * 4, y: -1, duration: 0.5, ease: 'sine.out', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
    glanceTimer = gsap.delayedCall(1.6, () => {
      glanceTimer = null;
      gsap.to(heads, { x: 0, rotation: 0, y: 0, duration: 0.7, ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
    });
  }

  function configure(next) {
    if (next.tier != null) tier = next.tier;
    if (next.tendencies) tendencies = { ...tendencies, ...next.tendencies };
  }

  return {
    configure,
    notice,
    tap,
    hold,
    release,
    glance,
    strokeStart,
    strokeMove,
    strokeEnd,
    asleepTwitch,
    greet,
    askAttention,
    visit,
    follow,
    tierUp,
    noticeArrival,
    cancel,
    active,
  };
}
