// Ce que fait l'animal quand le joueur ne fait rien : il respire, cligne des yeux, bouge la tête et les oreilles,
// remue la queue, change d'appui et joue de petits gags spontanés. Les nombres viennent de profiles.js.
//
// Qui possède quelle propriété (pour que deux animations ne se disputent jamais la même) :
//   rig   : scaleX/scaleY (respiration) et x/rotation (changement d'appui)
//   bob   : y/rotation (marche, voir motion.js) et scaleX/scaleY (gags)
//   root  : x/y/rotation/scale du <svg> entier (gags et animations des actions)
//   heads : x/y/rotation (regarder autour)          eyes : scaleY (clignements)
//   tail, ears, flame, nose : rotation / échelle
// Ce qui est propre à une espèce (oreilles qui frémissent, flamme qui vacille, nez...) vit dans species/*.js.
//
// Entrées : les parties de l'animal (parts.js) ; ensuite un profil d'humeur (profiles.js) donné par apply() ou remember().
// Ce qu'il modifie : les transformations des parties ci-dessus, data-gag (le gag en cours, lu par les tests) et data-pose
//   (visages « yawn » et « doze », à travers facePose).
// Sorties : createIdle() renvoie { apply, suspend, resume, stop, remember, setGuard }.
// Dépendances : gsap, parts.js (pivots, facePose), species/*.js (crochets ambient, behaviors, gagFns, gags, yawn, doze,
//   startle, beg, breath) et earAngle de species/kit.js.
import gsap from 'gsap';
import { ORIGINS, FEET_ORIGIN, facePose } from './parts.js';
import { speciesOf } from '../species/index.js';
import { earAngle } from '../species/kit.js';

const random = gsap.utils.random;

/** Tire au sort une clé de { nom: poids }. */
function pickWeighted(weights) {
  const names = Object.keys(weights);
  let roll = Math.random() * names.reduce((sum, name) => sum + weights[name], 0);
  for (const name of names) {
    roll -= weights[name];
    if (roll <= 0) return name;
  }
  return names[0];
}

/** Un côté au hasard : -1 (gauche) ou 1 (droite). */
const randomSide = () => (Math.random() < 0.5 ? -1 : 1);

/** Paupières : elles se ferment vers le haut de l'œil, pas vers son centre. */
const LIDS = { transformOrigin: '50% 20%' };

export function createIdle(parts) {
  const { root, bob, rig, heads, eyes, tail, earL, earR, flame, flameBase, nose, species } = parts;
  const speciesHooks = speciesOf(species);
  let profile = null;
  let pendingCalls = [];     // minuteries en attente des comportements (clignement, gags...)
  let loops = [];            // tweens sans fin (respiration, queue, oreilles)
  let lastGag = null;        // le dernier geste spontané (le suivant en est un autre)
  let gagTimeline = null;    // le gag qui a son propre visage (bâillement, assoupissement, mendier) : tué et son visage retiré quand une action commence
  let guard = () => false;   // dit quand l'animal ne doit pas commencer un gag à visage (endormi, action en cours) : réglé par pet/view.js

  function scheduleCall(seconds, callback) {
    const call = gsap.delayedCall(seconds, callback);
    pendingCalls.push(call);
    return call;
  }

  function keepLoop(tween) {
    loops.push(tween);
    return tween;
  }

  // (immediateRender : le tween est initialisé tout de suite, à partir de là où est la tête, donc rien ne bouge encore. Sans
  // cela, un autre tween de la tête lancé dans la même image (l'accueil à l'arrivée) prenait ses x / y / rotation avant sa
  // première image : laissé avec seulement svgOrigin, GSAP essayait de l'initialiser à CHAQUE image, en relisant chaque fois la
  // transformation calculée de la tête : une mise en page forcée par image tant que la page restait ouverte (mesuré : 60 mises
  // en page par seconde au repos, un tiers du processeur d'un téléphone).)
  const tweenHead = (vars) => gsap.to(heads, { ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto', immediateRender: true, ...vars });

  // ---- Mouvements continus (ils continuent pendant la plupart des animations d'action) ----

  /** La respiration : le corps se pose sur l'échelle de l'humeur, puis gonfle et se dégonfle sans fin. */
  function startBreathing(moodProfile) {
    const baseScaleY = moodProfile.bodyScaleY;
    const amplitude = moodProfile.breath.amp * (speciesHooks.breath ?? 1);
    const { period } = moodProfile.breath;
    keepLoop(gsap.to(rig, {
      scaleX: 1, scaleY: baseScaleY, duration: 0.5, ease: 'sine.inOut', svgOrigin: ORIGINS.feet, overwrite: 'auto',
      onComplete() {
        keepLoop(gsap.to(rig, {
          scaleY: baseScaleY * (1 + amplitude), scaleX: 1 - amplitude * 0.6, duration: period / 2,
          ease: 'sine.inOut', yoyo: true, repeat: -1, svgOrigin: ORIGINS.feet,
        }));
      },
    }));
  }

  function startTail(moodProfile) {
    if (!tail) return;
    const { amp: amplitude, period } = moodProfile.tail;
    const origin = ORIGINS.tail[species];
    keepLoop(gsap.to(tail, {
      rotation: -amplitude, duration: 0.4, svgOrigin: origin, overwrite: 'auto',
      onComplete() {
        keepLoop(gsap.to(tail, { rotation: amplitude, duration: period / 2, ease: 'sine.inOut', yoyo: true, repeat: -1, svgOrigin: origin }));
      },
    }));
  }

  function startEars(moodProfile) {
    // l'oreille gauche tourne dans un sens, la droite dans l'autre (l'échelle de l'espèce fait voyager plus loin une longue oreille)
    const angle = earAngle(parts, moodProfile.earRest);
    if (earL) gsap.to(earL, { rotation: -angle, duration: 0.6, svgOrigin: ORIGINS.earL[species], overwrite: 'auto' });
    if (earR) gsap.to(earR, { rotation: angle, duration: 0.6, svgOrigin: ORIGINS.earR[species], overwrite: 'auto' });
    speciesHooks.ambient?.({ parts, p: moodProfile, later: scheduleCall, loop: keepLoop });
    tweenHead({ x: 0, y: moodProfile.headY, rotation: 0, duration: 0.6 });
  }

  // ---- Gags à visage : un seul à la fois ----

  /** Un gag à visage ne commence jamais par-dessus un autre visage (sommeil, repas...) ni quand l'animal est occupé ou endormi. */
  const blocked = () => !!root.dataset.pose || guard() || !profile;

  /** Un gag qui peut montrer son propre visage : un à la fois, tué (et son visage retiré) par resetBehaviors. */
  function startOwnedGag(name) {
    gagTimeline?.kill();
    root.dataset.gag = name;                                           // ce qui se joue (les tests le filment et le vérifient)
    gagTimeline = gsap.timeline({
      onComplete: () => {
        gagTimeline = null;
        delete root.dataset.gag;
      },
    });
    return gagTimeline;
  }

  /** Retire le visage d'un gag, seulement s'il est toujours celui qui est montré (une action ou le sommeil ont pu mettre le leur). */
  function clearOwnPose(pose) {
    if (root.dataset.pose === pose) facePose(parts, null);
  }

  /** Le haut de la bouche qui bâille : elle s'ouvre vers le bas à partir de là. */
  function mouthTop(mouth) {
    const box = mouth.getBBox();
    return `${box.x + box.width / 2} ${box.y}`;
  }

  // ---- Comportements (ils s'arrêtent pendant une animation d'action) ----

  const blink = (slow) => gsap.to(eyes, { scaleY: 0.08, duration: slow ? 0.15 : 0.07, ease: 'power1.in', yoyo: true, repeat: 1, transformOrigin: '50% 50%', overwrite: 'auto' });

  function sigh() {
    gsap.to(bob, { scaleY: 0.95, duration: 1.1, ease: 'sine.inOut', yoyo: true, repeat: 1, svgOrigin: ORIGINS.feet });
    tweenHead({ y: profile.headY + 3, duration: 1.1 });
    scheduleCall(2.4, () => tweenHead({ y: profile.headY, duration: 0.8 }));
  }

  /**
   * Un vrai bâillement (environ 2,6 s). Il prend son souffle (tête en arrière, le corps s'étire), la bouche s'ouvre PETIT À PETIT
   * les yeux plissés, tient, se ferme, et le visage fatigué revient avec une petite secousse de la tête. La bouche ronde ouverte
   * n'existe qu'ici (et pendant le repas). L'espèce ajoute sa touche (yawn : oreilles, feuilles, flamme, gelée).
   */
  function yawn() {
    if (blocked()) return;
    const timeline = startOwnedGag('yawn');
    const mouth = root.querySelector('.face-yawn .mouth');
    // il inspire
    timeline.to(heads, { y: profile.headY - 3, rotation: -4, duration: 0.5, ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto' }, 0);
    timeline.to(bob, { scaleY: 1.03, scaleX: 0.99, duration: 0.5, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, 0);
    timeline.call(() => facePose(parts, 'yawn'), null, 0.45);
    if (mouth) openYawningMouth(timeline, mouth);
    timeline.to(heads, { y: profile.headY - 7, rotation: -7, duration: 0.7, ease: 'sine.inOut', svgOrigin: ORIGINS.neck }, 0.6);   // la tête part en arrière
    timeline.to(bob, { scaleY: 1.06, scaleX: 0.975, duration: 0.7, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, 0.6);             // un petit étirement
    speciesHooks.yawn?.(timeline, parts, 0.5);
    timeline.call(() => clearOwnPose('yawn'), null, 2.3);
    timeline.to(heads, { y: profile.headY, rotation: 0, duration: 0.6, ease: 'sine.inOut', svgOrigin: ORIGINS.neck }, 2.3);
    timeline.to(bob, { scaleY: 1, scaleX: 1, duration: 0.5, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, 2.3);
    timeline.to(heads, { rotation: 2.5, duration: 0.09, ease: 'sine.inOut', yoyo: true, repeat: 3, svgOrigin: ORIGINS.neck }, 2.95);   // il se secoue
  }

  /** La bouche s'ouvre peu à peu, de plus en plus grand, puis se ferme. */
  function openYawningMouth(timeline, mouth) {
    timeline.fromTo(mouth,
      { scaleY: 0.12, scaleX: 0.7 },
      { scaleY: 0.55, scaleX: 0.85, duration: 0.35, ease: 'sine.out', svgOrigin: mouthTop(mouth), immediateRender: false },
      0.45)
      .to(mouth, { scaleY: 1, scaleX: 1, duration: 0.55, ease: 'sine.inOut', svgOrigin: mouthTop(mouth) }, 0.8)       // de plus en plus grand
      .to(mouth, { scaleY: 0.15, scaleX: 0.75, duration: 0.45, ease: 'sine.in', svgOrigin: mouthTop(mouth) }, 1.85);  // se ferme
  }

  /**
   * Le regard glisse vers le bas et la tête commence à pencher... puis il se reprend (un clignement, la tête se relève).
   * C'est le « je lutte contre le sommeil » d'un animal fatigué qui ne s'assoupit pas encore tout à fait.
   */
  function droop() {
    if (blocked()) return;
    const timeline = startOwnedGag('droop');
    const side = randomSide();
    timeline.to(eyes, { y: 1.8, scaleY: 0.82, duration: 1.6, ease: 'sine.inOut', transformOrigin: '50% 20%', overwrite: 'auto' }, 0);
    timeline.to(heads, { y: profile.headY + 5, rotation: side * 5, duration: 1.8, ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto' }, 0);
    // un clignement pour se réveiller
    timeline.to(eyes, { scaleY: 0.1, duration: 0.12, ease: 'power1.in', transformOrigin: '50% 20%' }, 2.0)
      .to(eyes, { y: 0, scaleY: 1, duration: 0.25, ease: 'power1.out', transformOrigin: '50% 20%' }, 2.12);
    timeline.to(heads, { y: profile.headY, rotation: 0, duration: 0.5, ease: 'sine.out', svgOrigin: ORIGINS.neck }, 2.05);
  }

  /**
   * Il pique du nez, environ 4 s : il lutte (les yeux se ferment à moitié, se rouvrent), puis les yeux se ferment, la tête
   * tombe lentement, le corps s'affaisse... et la plupart du temps il se réveille en sursaut ; parfois il revient doucement.
   * Pas de Z : il ne dort pas.
   */
  function doze() {
    if (blocked()) return;
    const timeline = startOwnedGag('doze');
    const side = randomSide();
    timeline.to(eyes, { scaleY: 0.45, duration: 0.6, ease: 'sine.inOut', overwrite: 'auto', ...LIDS }, 0);                  // lourdes...
    timeline.to(heads, { y: profile.headY + 4, rotation: side * 3, duration: 0.8, ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto' }, 0);
    timeline.to(eyes, { scaleY: 0.8, duration: 0.3, ease: 'sine.out', ...LIDS }, 0.75);                                    // ...il lutte
    timeline.to(heads, { y: profile.headY + 2, rotation: side * 1, duration: 0.35, ease: 'sine.out', svgOrigin: ORIGINS.neck }, 0.75);
    timeline.to(eyes, { scaleY: 0.08, duration: 0.8, ease: 'sine.in', ...LIDS }, 1.25);                                    // ...et perd
    timeline.call(() => {
      facePose(parts, 'doze');
      gsap.set(eyes, { scaleY: 1 });
    }, null, 2.05);
    timeline.to(heads, { y: profile.headY + 12, rotation: side * 8, duration: 1.7, ease: 'sine.in', svgOrigin: ORIGINS.neck }, 1.3);
    timeline.to(bob, { scaleY: 0.965, scaleX: 1.02, duration: 1.7, ease: 'sine.in', svgOrigin: ORIGINS.feet }, 1.3);
    speciesHooks.doze?.(timeline, parts, 1.3);
    const jerksAwake = Math.random() < 0.75;
    if (jerksAwake) wakeWithAStart(timeline, side);
    else wakeSlowly(timeline);
  }

  /** Il se réveille en sursaut, puis cligne des yeux, surpris. */
  function wakeWithAStart(timeline, side) {
    timeline.call(() => clearOwnPose('doze'), null, 3.1);
    timeline.fromTo(eyes, { scaleY: 0.3 }, { scaleY: 1, duration: 0.2, ease: 'power2.out', immediateRender: false, ...LIDS }, 3.1);
    timeline.to(heads, { y: profile.headY - 3, rotation: -side * 2, duration: 0.16, ease: 'power2.out', svgOrigin: ORIGINS.neck }, 3.1);
    timeline.to(bob, { scaleY: 1.02, scaleX: 0.99, duration: 0.16, ease: 'power2.out', svgOrigin: ORIGINS.feet }, 3.1);
    speciesHooks.startle?.(timeline, parts, 3.1);
    timeline.to(eyes, { scaleY: 0.1, duration: 0.08, yoyo: true, repeat: 1, ...LIDS }, 3.5);
    timeline.to(heads, { y: profile.headY, rotation: 0, duration: 0.8, ease: 'sine.inOut', svgOrigin: ORIGINS.neck }, 3.4);
    timeline.to(bob, { scaleY: 1, scaleX: 1, duration: 0.6, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, 3.4);
  }

  /** Il revient doucement. */
  function wakeSlowly(timeline) {
    timeline.call(() => clearOwnPose('doze'), null, 3.4);
    timeline.fromTo(eyes, { scaleY: 0.1 }, { scaleY: 1, duration: 0.7, ease: 'sine.out', immediateRender: false, ...LIDS }, 3.4);
    timeline.to(heads, { y: profile.headY, rotation: 0, duration: 1.1, ease: 'sine.inOut', svgOrigin: ORIGINS.neck }, 3.4);
    timeline.to(bob, { scaleY: 1, scaleX: 1, duration: 1, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, 3.4);
    speciesHooks.startle?.(timeline, parts, 3.6);
  }

  /** Il mendie à manger : il lève les yeux vers le joueur, la tête un peu penchée, et se balance d'un pied sur l'autre. */
  function beg() {
    const timeline = startOwnedGag('beg');
    const side = randomSide();
    timeline.to(heads, { x: 0, y: profile.headY - 4, rotation: side * 7, duration: 0.5, ease: 'sine.out', svgOrigin: ORIGINS.neck, overwrite: 'auto' }, 0);
    timeline.to(rig, { rotation: side * 3, duration: 0.45, ease: 'sine.inOut', yoyo: true, repeat: 3, svgOrigin: ORIGINS.feet, overwrite: 'auto' }, 0.2);
    speciesHooks.beg?.(timeline, parts, 0.2);
    timeline.to(heads, { y: profile.headY, rotation: 0, duration: 0.6, ease: 'sine.inOut', svgOrigin: ORIGINS.neck }, 2.1);
  }

  function nod() {
    tweenHead({ y: profile.headY + 7, rotation: 4, duration: 0.9 });
    scheduleCall(1.5, () => tweenHead({ y: profile.headY, rotation: 0, duration: 1.0 }));
  }

  function lookAround() {
    tweenHead({ x: -6, rotation: -3, duration: 0.5 });
    scheduleCall(1.3, () => tweenHead({ x: 6, rotation: 3, duration: 0.9 }));
    scheduleCall(2.7, () => tweenHead({ x: 0, rotation: 0, y: profile.headY, duration: 0.6 }));
  }

  /** La gamelle est à droite de la pièce. */
  function lookBowl() {
    tweenHead({ x: 7, rotation: 3, duration: 0.6 });
    scheduleCall(1.9, () => tweenHead({ x: 0, rotation: 0, duration: 0.7 }));
  }

  /** Petites animations spontanées. Chacune commence et finit dans la pose de repos. Les poids viennent de profiles.js. */
  const GAGS = {
    hop:     () => gsap.to(root, { y: -16, duration: 0.16, ease: 'power2.out', yoyo: true, repeat: 3, transformOrigin: FEET_ORIGIN }),
    wiggle:  () => gsap.to(root, { rotation: 5, duration: 0.12, ease: 'sine.inOut', yoyo: true, repeat: 5, transformOrigin: FEET_ORIGIN }),
    shake:   () => gsap.to(root, { rotation: 7, duration: 0.07, ease: 'sine.inOut', yoyo: true, repeat: 9, transformOrigin: FEET_ORIGIN }),
    scratch: () => gsap.to(root, { rotation: 6, y: 3, duration: 0.1, ease: 'sine.inOut', yoyo: true, repeat: 7, transformOrigin: FEET_ORIGIN }),
    shiver:  () => gsap.to(root, { x: 1.6, duration: 0.04, yoyo: true, repeat: 11 }),
    rumble:  () => gsap.to(bob, { scaleX: 1.035, scaleY: 0.985, duration: 0.09, yoyo: true, repeat: 7, svgOrigin: ORIGINS.feet }),
    stretch: () => gsap.to(bob, { scaleY: 1.06, scaleX: 0.97, duration: 0.7, ease: 'sine.inOut', yoyo: true, repeat: 1, svgOrigin: ORIGINS.feet }),
    sigh,
    yawn,
    droop,
    doze,
    beg,
    nod,
    lookAround,
    lookBowl,
  };

  /** Les gags de cette espèce (voir species/*.js). */
  function speciesGags() {
    const context = {
      parts,
      headTween: tweenHead,
      get profile() { return profile; },
      later: scheduleCall,
    };
    return speciesHooks.gagFns?.(context) ?? {};
  }

  /** Les gags vifs de l'espèce (une flamme qui grandit, une gelée qui tremble) sont plus rares quand il est fatigué ou malade. */
  function weightedSpeciesGags(moodProfile) {
    const factor = moodProfile.speciesGags ?? 1;
    const entries = Object.entries(speciesHooks.gags ?? {});
    return Object.fromEntries(entries.map(([name, weight]) => [name, weight * factor]));
  }

  /** Choisit et joue un gag ; jamais le même geste deux fois de suite (un bâillement après un bâillement fait mécanique). */
  function playRandomGag(moodProfile) {
    const allGags = { ...GAGS, ...speciesGags() };
    const pool = { ...moodProfile.gags, ...weightedSpeciesGags(moodProfile) };
    if (lastGag && Object.keys(pool).length > 1) delete pool[lastGag];
    lastGag = pickWeighted(pool);
    allGags[lastGag]?.();
  }

  // Les minuteries qui se relancent elles-mêmes. Quand un gag à visage (bâillement, assoupissement) possède les yeux et la
  // tête, le clignement, la dérive de la tête et le gag suivant attendent leur tour.

  function scheduleBlink(moodProfile) {
    scheduleCall(random(...moodProfile.blink), () => {
      if (gagTimeline) {
        scheduleBlink(moodProfile);
        return;
      }
      blink(moodProfile.slowBlink);
      if (Math.random() < 0.18) scheduleCall(0.25, () => blink(false));   // parfois un double clignement
      scheduleBlink(moodProfile);
    });
  }

  function scheduleHeadDrift(moodProfile) {
    const drift = moodProfile.drift;
    scheduleCall(random(...drift.every), () => {
      if (gagTimeline) {
        scheduleHeadDrift(moodProfile);
        return;
      }
      tweenHead({
        x: random(-drift.amp, drift.amp),
        y: moodProfile.headY + random(-1.5, 1.5),
        rotation: random(-drift.rot, drift.rot),
        duration: random(0.9, 1.6),
      });
      scheduleHeadDrift(moodProfile);
    });
  }

  function scheduleGag(moodProfile) {
    scheduleCall(random(...moodProfile.gagEvery), () => {
      if (!gagTimeline) playRandomGag(moodProfile);
      scheduleGag(moodProfile);
    });
  }

  /** Un léger changement de posture de temps en temps. */
  function scheduleWeightShift() {
    scheduleCall(random(10, 18), () => {
      gsap.to(rig, { x: random(-3, 3), rotation: random(-1.8, 1.8), duration: 1.3, ease: 'sine.inOut', svgOrigin: ORIGINS.feet, overwrite: 'auto' });
      scheduleWeightShift();
    });
  }

  function startBehaviors(moodProfile) {
    scheduleBlink(moodProfile);
    scheduleHeadDrift(moodProfile);
    scheduleGag(moodProfile);
    scheduleWeightShift();
    speciesHooks.behaviors?.({ parts, p: moodProfile, later: scheduleCall });
  }

  // ---- Contrôle ----

  function killPendingCalls() {
    pendingCalls.forEach((call) => call.kill());
    pendingCalls = [];
  }

  function killLoops() {
    loops.forEach((loop) => loop.kill());
    loops = [];
  }

  /** Lance (ou change pour) le comportement d'une humeur. */
  function apply(newProfile) {
    killPendingCalls();
    killLoops();
    profile = newProfile;
    startBreathing(profile);
    startTail(profile);
    startEars(profile);
    startBehaviors(profile);
  }

  /** Arrête les comportements et remet la tête, les yeux et le corps au repos. */
  function resetBehaviors() {
    killPendingCalls();
    if (gagTimeline) {
      gagTimeline.kill();
      gagTimeline = null;
    }
    delete root.dataset.gag;
    if (['yawn', 'doze'].includes(root.dataset.pose)) facePose(parts, null);
    gsap.set(eyes, { y: 0 });
    gsap.killTweensOf([...heads, ...eyes, root]);
    gsap.killTweensOf(bob, 'scaleX,scaleY');
    gsap.set(eyes, { scaleY: 1 });
    gsap.set(root, { clearProps: 'transform' });
    gsap.set(bob, { scaleX: 1, scaleY: 1 });
    if (profile) tweenHead({ x: 0, y: profile.headY, rotation: 0, duration: 0.25 });
  }

  /** Niveau 'behaviors' : la respiration et la queue continuent. Niveau 'all' : complètement immobile (sommeil, mort). */
  function suspend(level) {
    resetBehaviors();
    if (level !== 'all') return;
    killLoops();
    // tout revient au repos en un quart de seconde (pas de saut brusque), puis les transformations sont effacées
    const resting = [rig, tail, earL, earR, flame, flameBase, nose].filter(Boolean);
    gsap.killTweensOf(resting);
    gsap.to(resting, {
      rotation: 0, scaleX: 1, scaleY: 1, skewX: 0, x: 0, duration: 0.25, ease: 'sine.out', overwrite: 'auto',
      onComplete() {
        gsap.set(resting, { clearProps: 'transform' });
      },
    });
  }

  function resume() {
    if (profile) apply(profile);
  }

  /** Garde l'attitude d'une nouvelle humeur sans rien lancer (l'animal dort : elle sert à son réveil). */
  function remember(newProfile) {
    profile = newProfile;
  }

  function stop() {
    suspend('all');
    profile = null;
  }

  /** `isBlocked` dit quand l'animal ne doit pas commencer un gag à visage (endormi, action en cours) : réglé par pet/view.js. */
  function setGuard(isBlocked) {
    guard = isBlocked;
  }

  return { apply, suspend, resume, stop, remember, setGuard };
}
