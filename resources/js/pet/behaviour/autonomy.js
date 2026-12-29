// The life of the pet in its room when nobody touches it.
//
// This file is the BRAIN of the autonomous behaviors (wander.js only runs the timer and the simple walks):
//   - choose()  picks what the pet does next, with weights that depend on its MOOD and needs (tired, hungry, dirty, ill...),
//               its PERSONALITY tendencies (playful, curious, cuddly, calm, independent), its SPECIES, the TIME OF DAY (the
//               light of the room), its AFFECTION tier, the toys it owns (and its favorite), and the decorations that are new.
//               "Doing nothing" is a possible choice and a frequent one: a pet that moves all the time is not alive, it is busy.
//   - variety:  a behavior that just happened is much less likely again, each behavior has a cooldown, and a RARE behavior
//               becomes more likely the longer it has not been seen (so the rare ones can always be discovered).
//   - delay()   how long to wait before the next choice: longer when tired, ill, calm or at night, shorter when playful or
//               happy, and now and then a long quiet spell.
//   - build()   the animation of the chosen behavior. Durations and intensities vary from one time to the next.
// It reuses the walks (motion.js), the species touches (actions.js) and the idle behaviors (idle.js), which are suspended
// while a behavior plays and come back after it. A player action, a touch, the sleep or the death always win (pet/view.js).
//
// Species (species/*.js): each one has its own speed of walking, its own touches in the behaviors below (ears, flame,
// jelly...) and one SIGNATURE gesture (rare, built in SIGNATURE_BUILD).
import gsap from 'gsap';
import { ORIGINS, FEET_ORIGIN } from '../body/parts.js';
import { SPOTS } from '../body/motion.js';
import { flourish, toyFx, POSE } from './actions.js';
import { speciesOf } from '../species/index.js';
import { earAngle } from '../species/kit.js';

const rand = gsap.utils.random;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Seconds that must pass before a behavior can happen again, and whether it is a rare one (more likely when not seen for long). */
const META = {
  playAlone:    { cooldown: 90 },
  windowGaze:   { cooldown: 110, rare: true },
  discover:     { cooldown: 120, rare: true },
  inspectDecor: { cooldown: 60,  rare: true },
  restAt:       { cooldown: 100 },
  approach:     { cooldown: 140 },
  invitePlay:   { cooldown: 200, rare: true },
  bowlVisit:    { cooldown: 90 },
  shakeOff:     { cooldown: 120 },
  stretch:      { cooldown: 150 },
  signature:    { cooldown: 300, rare: true },
};

export function createAutonomy({ parts, motion, idle, setPose, getContext, onEvent, onStart = () => {} }) {
  const { root, bob, rig, heads, eyes, tail, earL, earR, flameBase, species, ball, fx } = parts;
  const sp = speciesOf(species);
  const style = { speed: sp.speed ?? 1 };
  const history = [];              // names of the last behaviors, newest last
  const lastAt = {};               // when each behavior last happened
  const inspected = new Set();     // decorations already inspected during this visit

  const head = (vars) => gsap.to(heads, { ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto', ...vars });
  const ears = (tl, out, at, d = 0.3) => {
    const a = earAngle(parts, out);
    if (earL) tl.to(earL, { rotation: -a, duration: d, ease: 'sine.inOut', svgOrigin: ORIGINS.earL[species], overwrite: 'auto' }, at);
    if (earR) tl.to(earR, { rotation: a, duration: d, ease: 'sine.inOut', svgOrigin: ORIGINS.earR[species], overwrite: 'auto' }, at);
  };
  const eyesTo = (tl, scaleY, at, d = 0.4) => tl.to(eyes, { scaleY, duration: d, ease: 'sine.inOut', transformOrigin: '50% 50%', overwrite: 'auto' }, at);
  const lookTo = (tl, vars, at, d = 0.5) => tl.add(head({ duration: d, ...vars }), at);

  // ------------------------------------------------------------------
  // What to do next
  // ------------------------------------------------------------------

  /** Weight of each possible behavior in the current situation (0 = not now). */
  function weights(ctx) {
    const t = ctx.tendencies;
    const s = ctx.stats;
    const { mood } = ctx;
    const calm = t.calm, play = t.playful, cur = t.curious, cud = t.cuddly, ind = t.independent;
    const period = ctx.period || 'day';
    const night = period === 'night', sunset = period === 'sunset', morning = period === 'morning';
    const tired = mood === 'tired' || s.energy < 35;
    const sick = mood === 'sick';
    const sad = mood === 'sad', happy = mood === 'happy';
    const hungry = s.hunger < 40;
    const dirty = s.cleanliness < 40;
    const active = !tired && !sick;
    const hasToys = ctx.toys.length > 0;
    const todo = Object.entries(ctx.recentDecor || {}).filter(([, item]) => !inspected.has(item));
    const signature = sp.signature;

    const w = {
      quiet: Math.max(1.6, 1.5 + 2.2 * calm + (tired ? 1.2 : 0) + (sick ? 3 : 0) + (night ? 0.9 : 0) - 1.3 * play),   // even the most playful pet has calm moments
      stroll: (0.9 + 1.4 * cur + 0.7 * ind - 1.1 * calm) * (active ? 1 : 0.4),
      playAlone: active ? 0.4 + 2.4 * play + 0.8 * ind + (ctx.favorite ? 0.6 : 0) + (happy ? 0.5 : 0) + (hasToys ? 0.3 : 0) - 1.4 * calm - (night ? 0.7 : 0) : 0,
      windowGaze: sick ? 0.3 : 0.4 + 1.2 * cur + 0.9 * calm + (sunset ? 0.9 : 0) + (night ? 0.5 : 0) + (sad ? 0.6 : 0),
      discover: active ? 0.2 + 1.8 * cur - 0.5 * calm - (night ? 0.2 : 0) : 0,
      inspectDecor: active && todo.length ? 0.9 + 1.6 * cur : 0,
      restAt: 0.3 + 2.0 * calm + (tired ? 1.5 : 0) + (sick ? 1.3 : 0) + (night ? 0.9 : 0) + (sad ? 0.3 : 0) - 0.8 * play,
      approach: ctx.tier >= 1 && !sick ? 0.15 + 1.8 * cud - 0.9 * ind + (sunset ? 0.3 : 0) : 0,
      invitePlay: ctx.tier >= 1 && active ? 0.1 + 1.6 * play * (1 - 0.5 * ind) - (night ? 0.2 : 0) : 0,
      bowlVisit: hungry && !sick ? 1.2 + (s.hunger < 30 ? 1.2 : 0) : 0,
      shakeOff: dirty ? 0.8 : 0,
      stretch: 0.3 + (sp.stretch?.love ?? 0.2) + (morning ? 0.9 : 0) + (tired ? 0.2 : 0),
      signature: signature && active ? 0.18 + ({ playful: play, curious: cur, calm }[sp.signatureTrait] ?? play) * 0.5
        + (signature === 'light' ? (night ? -0.15 : 0.3) : 0) + (signature === 'crackle' && night ? 0.2 : 0) : 0,
    };
    // Away from the bedroom the pet has no toys, no bed and no new decoration around it: only what fits anywhere (and the bowl in the kitchen)
    if (ctx.room && ctx.room !== 'bedroom') {
      ['playAlone', 'discover', 'inspectDecor', 'invitePlay'].forEach((k) => { w[k] = 0; });
      if (ctx.room !== 'kitchen') w.bowlVisit = 0;
    }
    Object.keys(w).forEach((k) => { w[k] = Math.max(0, w[k]); });
    return w;
  }

  /** Picks the next behavior: { name, detail } (name 'stroll' = a simple walk, 'quiet' = nothing for now). */
  function choose() {
    const ctx = getContext();
    const w = weights(ctx);
    const now = Date.now();
    const lastName = history[history.length - 1];
    const recent = history.slice(-3);

    Object.keys(w).forEach((name) => {
      if (name === 'quiet') return;
      const meta = META[name];
      const ago = (now - (lastAt[name] ?? now - 600000)) / 1000;           // never seen yet: counts as seen 10 minutes ago
      if (meta && ago < meta.cooldown) w[name] = 0;
      if (name === lastName) w[name] *= 0.15;                               // not the same thing twice in a row
      else if (recent.includes(name)) w[name] *= 0.5;
      if (meta?.rare) w[name] *= 1 + Math.min(3, ago / 600);                // a rare one that was not seen for a long time becomes likelier
    });

    const names = Object.keys(w).filter((n) => w[n] > 0);
    let roll = Math.random() * names.reduce((sum, n) => sum + w[n], 0);
    let name = names[0];
    for (const n of names) { roll -= w[n]; if (roll <= 0) { name = n; break; } }

    history.push(name);
    if (history.length > 8) history.shift();
    lastAt[name] = now;
    const detail = name === 'inspectDecor' ? pickDecor(ctx) : undefined;
    onStart(name, detail);                                                  // for observers (see the 'pet:behavior' event of pet/view.js)
    return { name, detail };
  }

  function pickDecor(ctx) {
    const todo = Object.entries(ctx.recentDecor || {}).filter(([, item]) => !inspected.has(item));
    const [slot, item] = todo[Math.floor(Math.random() * todo.length)];
    inspected.add(item);
    return { slot, item };
  }

  /** Seconds to wait before the next choice (a long quiet spell now and then). */
  function delay(profile) {
    const ctx = getContext();
    const t = ctx.tendencies;
    let d = rand(...profile.wander.every) * 3;                              // neutral pet: about 54 to 96 seconds between two choices
    if (['tired', 'sad', 'sick'].includes(ctx.mood)) d *= 1.5;
    if (ctx.mood === 'happy') d *= 0.85;
    d *= clamp(1 + (t.calm - 0.2) * 2.2 - (t.playful - 0.2) * 0.9, 0.75, 2);   // a calm pet is slower, a playful one quicker (never busy all the time)
    if (ctx.period === 'night') d *= 1.35;
    if (Math.random() < 0.3) d *= rand(1.8, 2.8);                           // a quiet spell
    return clamp(d, 20, 240);
  }

  // ------------------------------------------------------------------
  // The behaviors
  // ------------------------------------------------------------------

  /** Where to go to play: a toy of the shop (the favorite and the toys that match its personality first) or the toys of the room. */
  function pickToy(ctx) {
    const t = ctx.tendencies;
    const options = ctx.toys.map((toy) => ({ toy, w: (toy.key === ctx.favorite ? 4 : 1) * (1 + 1.5 * (t[toy.trait] ?? 0.2)) }));
    options.push({ toy: null, w: ctx.toys.length ? 0.8 : 1 });                                  // the free toys of the room
    let roll = Math.random() * options.reduce((s, o) => s + o.w, 0);
    for (const o of options) { roll -= o.w; if (roll <= 0) return o.toy; }
    return null;
  }

  const BUILD = {
    /** It goes to a toy and plays alone. A playful or happy pet hops more, a calm one only a little. */
    playAlone() {
      const ctx = getContext();
      const toy = pickToy(ctx);
      const spot = toy ? SPOTS[toy.spot] : SPOTS.toys;
      const hops = Math.round(clamp(1 + 3 * ctx.tendencies.playful + (ctx.mood === 'happy' ? 1 : 0) + rand(-0.5, 0.5), 1, 4));
      const tl = gsap.timeline();
      tl.add(motion.goTo(spot, { speed: 120 * style.speed }));
      tl.call(() => setPose(POSE.play));
      tl.addLabel('play');
      flourish('play', parts, tl, 'play');
      for (let i = 0; i < hops; i++) {
        const side = i % 2 ? -1 : 1;
        tl.to(root, { y: -rand(22, 32), rotation: side * 6, duration: 0.24, ease: 'power1.out', transformOrigin: FEET_ORIGIN })
          .to(root, { y: 0, rotation: 0, duration: 0.2, ease: 'power1.in' });
      }
      if (toy) toyFx(tl, toy.element(), toy.key, toy.origin, 'play+=0.1');
      else if (ball) tl.to(ball, { y: -30, duration: 0.3, ease: 'sine.out', yoyo: true, repeat: 3 }, 'play+=0.1');
      tl.call(() => { setPose(null); onEvent('toy', toy ? toy.key : ''); });
      tl.add(motion.goTo(SPOTS.home, { from: spot, fromBed: false }), `+=${rand(0.3, 0.9)}`);
      return tl;
    },

    /** It goes under the window and watches outside. Longer at sunset and at night. Each species watches in its own way. */
    windowGaze() {
      const { period } = getContext();
      const hold = period === 'night' ? rand(7, 11) : period === 'sunset' ? rand(6, 9) : rand(4, 7);
      const tl = gsap.timeline();
      tl.add(motion.goTo(SPOTS.window, { speed: 100 * style.speed }));
      tl.addLabel('gaze', '+=0.2');
      lookTo(tl, { x: 0, y: -6, rotation: -2 }, 'gaze', 0.8);
      ears(tl, -7, 'gaze', 0.4);
      sp.gaze?.(tl, parts, 'gaze', hold);                                                      // each species watches in its own way
      eyesTo(tl, 0.1, `gaze+=${hold * 0.5}`, 0.15).to(eyes, { scaleY: 1, duration: 0.15, transformOrigin: '50% 50%' });   // a slow blink
      lookTo(tl, { x: rand(2, 4), y: -5, rotation: 2 }, `gaze+=${hold * 0.7}`, 1.2);
      lookTo(tl, { x: 0, y: 0, rotation: 0 }, `gaze+=${hold}`, 0.8);
      sp.gazeEnd?.(tl, parts, `gaze+=${hold}`);
      tl.call(() => onEvent('window'));
      return tl;
    },

    /** It sniffs around a corner of the room: a small discovery (curious pets do it more). */
    discover() {
      const spot = [SPOTS.rugL, SPOTS.rugR, SPOTS.front, SPOTS.bedEdge][Math.floor(Math.random() * 4)];
      const tl = gsap.timeline();
      tl.add(motion.goTo(spot, { speed: 105 * style.speed }));
      lookTo(tl, { x: 0, y: 9, rotation: 4 }, '+=0.1', 0.5);
      lookTo(tl, { x: rand(-5, -2) }, '+=0.3', 0.5);
      lookTo(tl, { x: rand(2, 5) }, '+=0.2', 0.6);
      sp.discover?.(tl, parts, '<');
      tl.call(() => onEvent('discover'));
      lookTo(tl, { x: 0, y: -2, rotation: 0 }, '+=0.4', 0.5);
      lookTo(tl, { y: 0 }, '+=0.6', 0.5);
      return tl;
    },

    /** A decoration has just been installed: the pet goes to have a look at it (where it is in the room). */
    inspectDecor({ slot, item }) {
      const where = {
        rug:        { spot: SPOTS.rugR,    look: { x: 0, y: 9, rotation: 4 } },            // sniffs the new rug
        curtains:   { spot: SPOTS.window,  look: { x: 0, y: -6, rotation: 0 } },
        bedding:    { spot: SPOTS.bedEdge, look: { x: -6, y: 1, rotation: -4 } },
        frame:      { spot: SPOTS.bedEdge, look: { x: -5, y: -6, rotation: -3 } },
        hanging:    { spot: SPOTS.bedEdge, look: { x: -4, y: -7, rotation: -3 } },
        wall_right: { spot: SPOTS.window,  look: { x: 6, y: -6, rotation: 3 } },
        corner:     { spot: SPOTS.toyBear, look: { x: -6, y: 5, rotation: -4 } },
      }[slot] ?? { spot: SPOTS.home, look: { x: 0, y: 0, rotation: 0 } };
      const tl = gsap.timeline();
      tl.add(motion.goTo(where.spot, { speed: 100 * style.speed }));
      lookTo(tl, where.look, '+=0.2', 0.6);
      ears(tl, -8, '<', 0.3);
      lookTo(tl, { x: where.look.x * 0.4, y: where.look.y * 0.6 }, `+=${rand(1.5, 2.5)}`, 0.8);
      tl.call(() => onEvent('decor', item));
      lookTo(tl, { x: 0, y: 0, rotation: 0 }, `+=${rand(0.8, 1.4)}`, 0.7);
      return tl;
    },

    /** It rests somewhere (the rug, in front of the bed, near the corner): eyes closed for a while, body low. It does not sleep. */
    restAt() {
      const ctx = getContext();
      const spots = [SPOTS.home, SPOTS.bedEdge, SPOTS.rugL];
      if ((ctx.decor || {}).corner) spots.push(SPOTS.toyBear);                             // near the piece of furniture of the corner
      const spot = spots[Math.floor(Math.random() * spots.length)];
      const hold = rand(8, 15) * (1 + (ctx.tendencies.calm - 0.2));
      const tl = gsap.timeline();
      tl.add(motion.goTo(spot, { speed: 80 * style.speed }));
      tl.addLabel('rest', '+=0.3');
      eyesTo(tl, 0.1, 'rest', 1);
      lookTo(tl, { x: 0, y: 6, rotation: 3 }, 'rest', 1);
      ears(tl, 16, 'rest', 1);
      const handled = sp.rest?.(tl, parts, 'rest');                                             // flame: burns low, jelly: flattens
      if (!handled) tl.to(bob, { scaleY: 0.93, scaleX: 1.04, duration: 1.2, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, 'rest');     // settles low (the breathing of the rig goes on)
      tl.call(() => onEvent('rest'), null, `rest+=${hold * 0.5}`);
      eyesTo(tl, 1, `rest+=${hold}`, 0.8);
      lookTo(tl, { x: 0, y: 0, rotation: 0 }, `rest+=${hold}`, 0.8);
      tl.to(bob, { scaleX: 1, scaleY: 1, duration: 0.8, svgOrigin: ORIGINS.feet }, `rest+=${hold}`);
      return tl;
    },

    /** It comes to the front of the rug and looks at the player (a cuddly pet more often). */
    approach() {
      const t = getContext().tendencies;
      const tl = gsap.timeline();
      tl.add(motion.goTo(SPOTS.front, { speed: 100 * style.speed }));
      lookTo(tl, { x: 0, y: -4, rotation: t.cuddly > 0.3 ? 4 : 0 }, '+=0.1', 0.5);
      ears(tl, -10, '<', 0.3);
      sp.approach?.(tl, parts, '<');
      tl.call(() => onEvent('approach'));
      lookTo(tl, { y: 0, rotation: 0 }, `+=${rand(3, 6)}`, 0.7);
      return tl;
    },

    /** A playful pet comes and proposes a game: it looks at its toys, then at the player, and hops. */
    invitePlay() {
      const tl = gsap.timeline();
      tl.add(motion.goTo(SPOTS.front, { speed: 115 * style.speed }));
      lookTo(tl, { x: -6, y: 2, rotation: -4 }, '+=0.1', 0.4);          // towards its toys (on the left)
      lookTo(tl, { x: 0, y: -4, rotation: 0 }, '+=0.5', 0.4);           // towards the player
      tl.to(root, { y: -14, duration: 0.18, ease: 'power2.out', yoyo: true, repeat: 3, transformOrigin: FEET_ORIGIN }, '+=0.1');
      flourish('play', parts, tl, '<');
      lookTo(tl, { x: -6, y: 2, rotation: -4 }, '+=0.6', 0.4);
      lookTo(tl, { x: 0, y: 0, rotation: 0 }, '+=1.2', 0.6);
      return tl;
    },

    /** Hungry: it goes to its bowl and looks at it (its stomach rumbles). */
    bowlVisit() {
      const tl = gsap.timeline();
      tl.add(motion.goTo(SPOTS.bowl, { speed: 110 * style.speed }));
      lookTo(tl, { x: 5, y: 6, rotation: 3 }, '+=0.2', 0.5);
      tl.to(bob, { scaleX: 1.035, scaleY: 0.985, duration: 0.09, yoyo: true, repeat: 7, svgOrigin: ORIGINS.feet }, '<0.3');
      lookTo(tl, { x: 0, y: 0, rotation: 0 }, `+=${rand(1.5, 2.8)}`, 0.6);
      return tl;
    },

    /** Dirty: it shakes itself, uncomfortable. */
    shakeOff() {
      const tl = gsap.timeline();
      tl.to(root, { rotation: 7, duration: 0.07, ease: 'sine.inOut', yoyo: true, repeat: Math.round(rand(7, 11)), transformOrigin: FEET_ORIGIN });
      ears(tl, 8, '<', 0.2);
      tl.to(root, { rotation: 0, duration: 0.15 });
      return tl;
    },

    /** A stretch (cats like it most, and everyone a little more in the morning). */
    stretch() {
      const st = { scaleY: 1.07, scaleX: 0.97, head: -5, ...sp.stretch };
      const tl = gsap.timeline();
      lookTo(tl, { y: st.head, rotation: 0 }, 0, 0.7);
      tl.to(bob, { scaleY: st.scaleY, scaleX: st.scaleX, duration: 0.9, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, 0);
      tl.to(bob, { scaleY: 1, scaleX: 1, duration: 0.7, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, `+=${rand(0.4, 1)}`);
      lookTo(tl, { y: 0 }, '<', 0.6);
      return tl;
    },

    /** The signature gesture of the species (rare). */
    signature() {
      const kind = sp.signature;
      return (SIGNATURE_BUILD[kind] ?? SIGNATURE_BUILD.lookAround)(kind);
    },
  };

  const emitSignature = (kind) => onEvent('signature', kind);
  const SIGNATURE_BUILD = {
    /** Cat: crouches low, tail twitching, then pounces on its toy. */
    pounce(kind) {
      const tl = gsap.timeline();
      tl.add(motion.goTo(SPOTS.toys, { speed: 120 * style.speed }));
      tl.to(root, { scaleY: 0.82, scaleX: 1.08, duration: 0.6, ease: 'sine.inOut', transformOrigin: FEET_ORIGIN });
      lookTo(tl, { x: -3, y: 7, rotation: 3 }, '<', 0.5);
      ears(tl, -4, '<', 0.3);
      if (tail) tl.to(tail, { rotation: 22, duration: 0.18, ease: 'sine.inOut', yoyo: true, repeat: 7, svgOrigin: ORIGINS.tail[species], overwrite: 'auto' }, '<0.1');
      tl.to(root, { y: -30, scaleY: 1.1, scaleX: 0.94, duration: 0.2, ease: 'power2.out', transformOrigin: FEET_ORIGIN }, '+=0.2');
      tl.to(root, { y: 0, scaleY: 1, scaleX: 1, duration: 0.18, ease: 'power2.in' });
      if (ball) tl.to(ball, { y: -34, duration: 0.3, ease: 'sine.out', yoyo: true, repeat: 3 }, '<');
      tl.call(() => emitSignature(kind));
      tl.add(motion.goTo(SPOTS.home, { from: SPOTS.toys, fromBed: false }), '+=0.6');
      return tl;
    },
    /** Blob: a few big jelly bounces across the rug. */
    bounce(kind) {
      const tl = gsap.timeline();
      const from = SPOTS.rugL;
      tl.add(motion.goTo(from, { speed: 120 }));
      tl.add(motion.goTo(SPOTS.rugR, { speed: 70, from }), '+=0.2');
      for (let i = 0; i < 4; i++) {
        tl.to(root, { y: -34, scaleY: 1.18, scaleX: 0.88, duration: 0.26, ease: 'power1.out', transformOrigin: FEET_ORIGIN }, i === 0 ? '<' : '>')
          .to(root, { y: 0, scaleY: 0.78, scaleX: 1.18, duration: 0.2, ease: 'power1.in' })
          .to(root, { scaleY: 1, scaleX: 1, duration: 0.18, ease: 'back.out(3)' });
      }
      tl.call(() => emitSignature(kind));
      tl.add(motion.goTo(SPOTS.home, { from: SPOTS.rugR, fromBed: false }), '+=0.5');
      return tl;
    },
    /** Sprout: turns its leaves to the light of the window and sways. */
    light(kind) {
      const tl = gsap.timeline();
      tl.add(motion.goTo(SPOTS.window, { speed: 80 }));
      lookTo(tl, { x: 0, y: -7, rotation: 0 }, '+=0.2', 0.8);
      ears(tl, -22, '<', 1.2);
      tl.to(rig, { rotation: 3.5, duration: 1.4, ease: 'sine.inOut', yoyo: true, repeat: 3, svgOrigin: ORIGINS.feet, overwrite: 'auto' }, '<');
      tl.call(() => emitSignature(kind), null, '+=1');
      ears(tl, 0, '+=1.5', 1);
      lookTo(tl, { y: 0 }, '<', 0.8);
      tl.to(rig, { rotation: 0, duration: 0.6, svgOrigin: ORIGINS.feet }, '<');
      return tl;
    },
    /** Flame: crackles, with a few sparks. */
    crackle(kind) {
      const tl = gsap.timeline();
      for (let i = 0; i < 3; i++) {
        tl.to(flameBase, { scaleX: 1.25, scaleY: 1.5, duration: 0.22, ease: 'power2.out', yoyo: true, repeat: 1, svgOrigin: ORIGINS.flame, overwrite: 'auto' }, i * 0.6);
      }
      tl.to(root, { x: 1.8, duration: 0.04, yoyo: true, repeat: 9 }, 0.1);
      const sparks = fx.sparks.slice(0, 4);
      if (sparks.length) tl.fromTo(sparks, { opacity: 0, scale: 0.2, y: 6 }, { opacity: 0.9, scale: 0.8, y: -18, duration: 0.5, ease: 'back.out(2)', stagger: 0.15, yoyo: true, repeat: 1, transformOrigin: '50% 50%', immediateRender: false }, 0.2);
      tl.call(() => { gsap.set(sparks, { clearProps: 'opacity,transform' }); emitSignature(kind); }, null, '+=0.2');
      return tl;
    },
    /** Rabbit: it freezes, its ears shoot up, and it thumps the floor with a hind foot (the other keeps still). */
    thump(kind) {
      const tl = gsap.timeline();
      const foot = parts.feet[1];
      tl.add(motion.goTo(SPOTS.rugR, { speed: 130 * style.speed }));
      tl.to(bob, { scaleY: 1.07, scaleX: 0.96, duration: 0.3, ease: 'sine.out', svgOrigin: ORIGINS.feet }, '+=0.2');   // sits up, alert
      ears(tl, -6, '<', 0.12);
      lookTo(tl, { x: 3, y: -5, rotation: 2 }, '<', 0.3);
      if (foot) {
        tl.to(foot, { y: -10, duration: 0.07, ease: 'power1.out', yoyo: true, repeat: 5, svgOrigin: '148 181' }, '+=0.4');   // three quick thumps
        tl.to(root, { y: -3, duration: 0.07, yoyo: true, repeat: 5, transformOrigin: FEET_ORIGIN }, '<');
      }
      tl.call(() => emitSignature(kind));
      tl.to(bob, { scaleY: 1, scaleX: 1, duration: 0.5, svgOrigin: ORIGINS.feet }, '+=0.5');
      lookTo(tl, { x: 0, y: 0, rotation: 0 }, '<', 0.6);
      ears(tl, 0, '<', 0.5);
      tl.add(motion.goTo(SPOTS.home, { from: SPOTS.rugR, fromBed: false }), '+=0.3');
      return tl;
    },
    /** Default (a species without a signature): a short look around. */
    lookAround() {
      const tl = gsap.timeline();
      lookTo(tl, { x: -6, rotation: -3 }, 0, 0.5);
      lookTo(tl, { x: 6, rotation: 3 }, '+=0.6', 0.8);
      lookTo(tl, { x: 0, rotation: 0 }, '+=0.6', 0.6);
      return tl;
    },
  };

  /** The animation of a behavior. */
  function build(choice) {
    return BUILD[choice.name](choice.detail);
  }

  /** While a behavior plays the simple idle behaviors (gags, head drift, blinks) are suspended; they come back after it. */
  const begin = () => idle.suspend('behaviors');
  const end = () => idle.resume();

  return { choose, delay, build, begin, end, walkSpeed: style.speed, inspected };
}
