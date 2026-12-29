// THE SPROUT: a plant. Its leaves flutter and droop, it sways in a wind nobody feels, it turns towards the light, and it
// waddles on its little roots. Slow, gentle, patient.
import gsap from 'gsap';
import { ORIGINS } from '../body/parts.js';
import { ears, flutter, later } from './kit.js';

const rand = gsap.utils.random;

export default {
  name: 'sprout',
  speed: 0.75,
  signature: 'light',
  signatureTrait: 'calm',
  breath: 1,
  hop: { height: 36, up: [1.06, 0.96], land: [0.92, 1.06] },      // small joyful hops
  body: { cx: 100, cy: 124, rx: 60, ry: 48 },    // where its body is, in the 200 x 200 drawing: the dirt of the grooming is spread inside it (resources/js/pet/care/dirt.js)
  catchBall: (tl, p, at) => { ears(tl, p, -16, at, 0.12); ears(tl, p, 0, at + 0.3, 0.3); tl.to(p.bob, { rotation: 6, duration: 0.14, yoyo: true, repeat: 1, svgOrigin: ORIGINS.feet }, at); },   // the leaves sweep the ball in
  curl: { scaleY: 0.82, scaleX: 1.08 },
  stretch: { scaleY: 1.1, scaleX: 0.96, head: -6 },         // it grows taller towards the light

  gags: { sway: 1, unfurl: 0.5 },
  gagFns: ({ parts, headTween, profile, later: wait }) => ({
    sway: () => gsap.to(parts.rig, { rotation: 3.2, duration: 1.1, ease: 'sine.inOut', yoyo: true, repeat: 3, svgOrigin: ORIGINS.feet }),
    unfurl: () => {                                          // the leaves open wide, then fold back
      const tl = gsap.timeline();
      ears(tl, parts, -10, 0, 0.7);
      ears(tl, parts, 0, 1.6, 0.8);
      headTween({ y: profile.headY - 3, duration: 0.8 });
      wait(1.8, () => headTween({ y: profile.headY, duration: 0.8 }));
    },
  }),
  ambient({ parts, p, later: wait, loop }) {                 // the leaves flutter slowly around their resting angle
    [[parts.earL, -1, ORIGINS.earL], [parts.earR, 1, ORIGINS.earR]].forEach(([ear, side, origins]) => {
      if (!ear) return;
      const rest = side * p.earRest;
      wait(0.65, () => loop(gsap.to(ear, { rotation: rest + side * 3.5, duration: rand(1.3, 1.9), ease: 'sine.inOut', yoyo: true, repeat: -1, svgOrigin: origins.sprout })));
    });
  },

  joy: (tl, p, at) => flutter(tl, p, 14, at, 0.18, 6),
  stroke(p, tl, loops) {
    loops.push(gsap.to(p.earL, { rotation: '+=-8', duration: 1.1, ease: 'sine.inOut', yoyo: true, repeat: -1, svgOrigin: ORIGINS.earL.sprout, overwrite: 'auto' }));
    loops.push(gsap.to(p.earR, { rotation: '+=8', duration: 1.3, ease: 'sine.inOut', yoyo: true, repeat: -1, svgOrigin: ORIGINS.earR.sprout, overwrite: 'auto' }));
  },
  attention: (tl, p, at) => flutter(tl, p, 12, at, 0.2, 6),
  relax: (tl, p, at) => ears(tl, p, 14, at, 0.8),
  gaze: (tl, p, at) => ears(tl, p, -14, at, 1.2),             // the leaves turn to the light
  discover: (tl, p, at) => ears(tl, p, -6, at, 0.4),
  rest: (tl, p, at) => ears(tl, p, 24, at, 1.4),               // the leaves fold down
  approach: (tl, p, at) => flutter(tl, p, 10, at, 0.3, 4),
  surprise: (tl, p, at) => { ears(tl, p, -14, at, 0.14); },

  // Needs (idle.js): the leaves droop with sleep and hunger, lift with hope
  yawn: (tl, p, at) => { ears(tl, p, -8, at, 0.4); ears(tl, p, 10, later(at, 1.5), 0.7); },  // the leaves open with the yawn, then fall
  doze: (tl, p, at) => { ears(tl, p, 22, at, 1.6); tl.to(p.rig, { rotation: 4, duration: 1.6, ease: 'sine.in', svgOrigin: ORIGINS.feet, overwrite: 'auto' }, at); },   // it wilts sideways
  startle: (tl, p, at) => { ears(tl, p, -10, at, 0.14); ears(tl, p, 6, later(at, 0.6), 0.6); tl.to(p.rig, { rotation: 0, duration: 0.3, svgOrigin: ORIGINS.feet }, at); },
  beg: (tl, p, at) => { ears(tl, p, 12, at, 0.4); ears(tl, p, -6, later(at, 0.9), 0.4); ears(tl, p, 6, later(at, 1.7), 0.5); },   // drooping leaves lift hopefully
  sleepTick: (tl, p, at) => { flutter(tl, p, 4, at, 0.6, 2); },

  flourish: {
    feed:  (tl, p, at) => ears(tl, p, -8, at),                 // leaves lift
    play:  (tl, p, at) => flutter(tl, p, 24, at),              // leaves flap
    clean: (tl, p, at) => flutter(tl, p, 14, at, 0.09),        // leaves shake off the water
    sleep: (tl, p, at) => ears(tl, p, 19, at, 1.6),            // the leaves fold down over it, like a plant at night
  },

  /** A waddle: it rolls from one root to the other, the leaves swing against the body. */
  gait(tl, p, { duration, direction }) {
    const steps = Math.max(2, Math.round(duration / 0.36));
    tl.to(p.bob, { y: -3, duration: 0.18, ease: 'sine.out', yoyo: true, repeat: steps * 2 - 1, svgOrigin: ORIGINS.feet }, 0.04);
    tl.fromTo(p.bob, { rotation: -4 }, { rotation: 4, duration: 0.36, ease: 'sine.inOut', yoyo: true, repeat: steps - 1, svgOrigin: ORIGINS.feet, immediateRender: false }, 0);
    tl.to(p.bob, { rotation: 0, duration: 0.25, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, Math.max(0.4, duration - 0.25));
    flutter(tl, p, 5, 0, 0.36, steps);
  },
};
