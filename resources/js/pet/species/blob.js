// THE BLOB: pure jelly. It breathes deeply, wobbles, squashes and stretches when it moves, bounces when it is happy and
// flattens when it is sad. It has no ears and no tail: all the feelings go through its body.
import gsap from 'gsap';
import { ORIGINS } from '../body/parts.js';
import { jelly, later } from './kit.js';

export default {
  name: 'blob',
  speed: 0.95,
  signature: 'bounce',
  signatureTrait: 'curious',
  breath: 1.6,
  purr: false,                                        // a jelly does not purr
  hop: { height: 46, up: [1.16, 0.9], land: [0.8, 1.15] },        // the jelly stretches and squashes more
  body: { cx: 100, cy: 130, rx: 68, ry: 40 },    // where its body is, in the 200 x 200 drawing: the dirt of the grooming is spread inside it (resources/js/pet/care/dirt.js)
  catchBall: (tl, p, at) => { tl.to(p.bob, { scaleY: 0.78, scaleX: 1.18, duration: 0.12, ease: 'sine.in', svgOrigin: ORIGINS.feet }, at); tl.to(p.bob, { scaleY: 1.12, scaleX: 0.92, duration: 0.14, ease: 'power2.out', svgOrigin: ORIGINS.feet }, at + 0.12); tl.to(p.bob, { scaleY: 1, scaleX: 1, duration: 0.3, ease: 'elastic.out(1,.5)', svgOrigin: ORIGINS.feet }, at + 0.26); },   // it squashes over the ball and bounces back
  curl: { scaleY: 0.74, scaleX: 1.12 },               // it flattens more
  stretch: { scaleY: 1.08, scaleX: 0.96, head: -4 },

  gags: { jiggle: 1, melt: 0.4 },
  gagFns: ({ parts }) => ({
    jiggle: () => gsap.to(parts.bob, { scaleX: 1.07, scaleY: 0.93, duration: 0.1, ease: 'sine.inOut', yoyo: true, repeat: 5, svgOrigin: ORIGINS.feet }),
    melt: () => gsap.to(parts.bob, { scaleX: 1.1, scaleY: 0.86, duration: 1.1, ease: 'sine.inOut', yoyo: true, repeat: 1, svgOrigin: ORIGINS.feet }),   // a slow puddle
  }),

  joy: (tl, p, at) => jelly(tl, p, 1.07, 0.94, at, 0.11, 8),
  stroke: (p, tl, loops) => { loops.push(gsap.to(p.bob, { scaleX: 1.04, scaleY: 0.965, duration: 0.9, ease: 'sine.inOut', yoyo: true, repeat: -1, svgOrigin: ORIGINS.feet })); },
  attention: (tl, p, at) => jelly(tl, p, 1.06, 0.94, at, 0.14, 6),
  relax: (tl, p, at) => jelly(tl, p, 1.04, 0.965, at, 0.9, 4),
  gaze: (tl, p, at) => tl.to(p.rig, { rotation: 3, duration: 1.4, ease: 'sine.inOut', svgOrigin: ORIGINS.feet, overwrite: 'auto' }, at),
  gazeEnd: (tl, p, at) => tl.to(p.rig, { rotation: 0, duration: 0.8, svgOrigin: ORIGINS.feet }, at),
  discover: (tl, p, at) => jelly(tl, p, 1.06, 0.94, at, 0.12, 4),
  rest: (tl, p, at) => { tl.to(p.bob, { scaleX: 1.08, scaleY: 0.88, duration: 1.2, ease: 'sine.inOut', svgOrigin: ORIGINS.feet, overwrite: 'auto' }, at); return true; },   // it flattens
  approach: (tl, p, at) => jelly(tl, p, 1.05, 0.95, at, 0.2, 4),
  surprise: (tl, p, at) => tl.to(p.bob, { scaleX: 0.92, scaleY: 1.12, duration: 0.12, ease: 'power2.out', yoyo: true, repeat: 1, svgOrigin: ORIGINS.feet, overwrite: 'auto' }, at),   // it jumps taller

  // Needs (idle.js): everything goes through the jelly: it melts with sleep, wobbles hopefully when hungry
  yawn: (tl, p, at) => { tl.to(p.bob, { scaleY: 1.1, scaleX: 0.93, duration: 0.6, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, at); jelly(tl, p, 1.04, 0.96, later(at, 1.5), 0.12, 4); },
  doze: (tl, p, at) => { tl.to(p.bob, { scaleX: 1.1, scaleY: 0.88, duration: 1.7, ease: 'sine.in', svgOrigin: ORIGINS.feet, overwrite: 'auto' }, at); },   // it melts
  startle: (tl, p, at) => { tl.to(p.bob, { scaleX: 0.94, scaleY: 1.08, duration: 0.14, ease: 'power2.out', svgOrigin: ORIGINS.feet, overwrite: 'auto' }, at); },
  beg: (tl, p, at) => jelly(tl, p, 1.05, 0.95, at, 0.18, 8),
  sleepTick: (tl, p, at) => jelly(tl, p, 1.03, 0.975, at, 0.6, 2),                          // a slow wobble of the jelly

  flourish: {
    feed:  (tl, p, at) => jelly(tl, p, 1.05, 0.95, at, 0.17, 14),     // jelly chewing
    play:  () => {},                                                   // its hops are already bigger (see play)
    clean: (tl, p, at) => jelly(tl, p, 1.08, 0.93, at, 0.1, 10),
    sleep: () => {},                                                   // it flattens more (see curl)
  },

  /** Squash and stretch: it leaves the floor stretched tall, lands squashed wide, one bounce per step. */
  gait(tl, p, { duration, direction }) {
    const steps = Math.max(2, Math.round(duration / 0.34));
    tl.to(p.bob, { y: -9, scaleY: 1.1, scaleX: 0.93, duration: 0.17, ease: 'power1.out', yoyo: true, repeat: steps * 2 - 1, svgOrigin: ORIGINS.feet }, 0.04);
    tl.to(p.bob, { rotation: direction * 3, duration: Math.min(0.35, duration / 3), ease: 'sine.out', svgOrigin: ORIGINS.feet }, 0);
    tl.to(p.bob, { rotation: 0, duration: 0.3, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, Math.max(0.35, duration - 0.3));
  },
};
