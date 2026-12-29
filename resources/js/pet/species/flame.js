// THE FLAME: its mood is the size of its flame (big when happy, small when sad). It flickers all the time, flares when it
// is excited, crackles, and glides instead of walking. Warm, restless, a bit shy of water.
import gsap from 'gsap';
import { ORIGINS } from '../body/parts.js';
import { flutter, flameTo, later, earAngle } from './kit.js';

export default {
  name: 'flame',
  speed: 1.25,
  signature: 'crackle',
  signatureTrait: 'playful',
  breath: 0.8,
  hop: { height: 50, up: [1.1, 0.93], land: [0.95, 1.04] },       // light and airy
  body: { cx: 100, cy: 128, rx: 44, ry: 46 },    // where its body is, in the 200 x 200 drawing: the dirt of the grooming is spread inside it (resources/js/pet/care/dirt.js)
  catchBall: (tl, p, at) => { flameTo(tl, p, 1.35, at, 0.12, 1.5); flameTo(tl, p, 1, at + 0.4, 0.4); tl.to(p.bob, { y: -14, duration: 0.14, ease: 'power2.out', yoyo: true, repeat: 1, svgOrigin: ORIGINS.feet }, at); },   // the flame flares as it reaches the ball
  curl: { scaleY: 0.82, scaleX: 1.08 },
  stretch: { scaleY: 1.12, scaleX: 0.96, head: -5 },

  gags: { flare: 1, flicker: 0.6 },
  gagFns: ({ parts, profile }) => ({
    flare: () => gsap.to(parts.flameBase, { scaleY: profile.flame.scale * 1.4, scaleX: profile.flame.scale * 1.12, duration: 0.2, ease: 'power2.out', yoyo: true, repeat: 1, svgOrigin: ORIGINS.flame, overwrite: 'auto' }),
    flicker: () => {                                          // the side flames dance for a moment
      const tl = gsap.timeline();
      flutter(tl, parts, 10, 0, 0.12, 8);
    },
  }),
  ambient({ parts, p, loop, later: wait }) {                               // the flame on top flickers; its size follows the mood
    loop(gsap.to(parts.flame, { scaleY: 1.07, scaleX: 0.96, skewX: 3, duration: p.flame.flicker, ease: 'sine.inOut', yoyo: true, repeat: -1, svgOrigin: ORIGINS.flame }));
    gsap.to(parts.flameBase, { scaleX: p.flame.scale, scaleY: p.flame.scale, duration: 0.8, ease: 'sine.inOut', svgOrigin: ORIGINS.flame, overwrite: 'auto' });
    // the two side flames flicker out of step, at their resting angle
    [[parts.earL, -1, ORIGINS.earL], [parts.earR, 1, ORIGINS.earR]].forEach(([ear, side, origins], i) => {
      if (!ear) return;
      const rest = side * earAngle(parts, p.earRest);
      wait(0.65 + i * 0.15, () => loop(gsap.to(ear, { rotation: rest + side * 5, duration: p.flame.flicker * (1.4 + i * 0.4), ease: 'sine.inOut', yoyo: true, repeat: -1, svgOrigin: origins.flame })));
    });
  },

  joy: (tl, p, at) => { flameTo(tl, p, 1.2, at, 0.25, 1.4); flameTo(tl, p, 1, later(at, 0.6), 0.4); flutter(tl, p, 12, at, 0.12, 6); },
  stroke: (p, tl) => flameTo(tl, p, 0.88, 0.2, 0.8, 0.9),     // a calm glow
  aloof: (tl, p) => flameTo(tl, p, 0.75, 0, 0.4),
  attention: (tl, p, at) => flameTo(tl, p, 1.2, at, 0.4, 1.3),
  relax: (tl, p, at) => flameTo(tl, p, 0.88, at, 0.8, 0.9),
  gaze: (tl, p, at) => flameTo(tl, p, 1.12, at, 1, 1.2),      // it leans towards the light
  rest: (tl, p, at) => { flameTo(tl, p, 0.6, at, 1.2); return true; },          // it burns low
  approach: (tl, p, at) => flameTo(tl, p, 1.1, at, 0.5, 1.2),
  surprise: (tl, p, at) => { flameTo(tl, p, 1.25, at, 0.15, 1.5); flameTo(tl, p, 1, later(at, 0.7), 0.5); },

  // Needs (idle.js): the flame is the energy: it sinks low with sleep, flickers small and hopeful when hungry
  yawn: (tl, p, at) => { flameTo(tl, p, 1.15, at, 0.4, 1.25); flameTo(tl, p, 0.75, later(at, 1.5), 0.6); },
  doze: (tl, p, at) => { flameTo(tl, p, 0.55, at, 1.7); },                                  // it almost goes out...
  startle: (tl, p, at) => { flameTo(tl, p, 1.2, at, 0.12, 1.35); flameTo(tl, p, 0.8, later(at, 0.5), 0.6); },   // ...and flares back up
  beg: (tl, p, at) => { flameTo(tl, p, 0.95, at, 0.3, 1.1); flutter(tl, p, 8, at, 0.2, 6); },
  sleepTick: (tl, p, at) => { flameTo(tl, p, 0.62, at, 1.2, 0.68); flameTo(tl, p, 0.5, later(at, 1.4), 1.2); },   // the embers glow in its breath

  flourish: {
    feed:  (tl, p, at) => flameTo(tl, p, 1.2, at),                                          // the flame grows with the meal
    play:  (tl, p, at) => { flameTo(tl, p, 1.4, at, 0.25); flameTo(tl, p, 1, later(at, 1.7), 0.5); },
    clean: (tl, p, at) => { flameTo(tl, p, 0.6, at); flameTo(tl, p, 1, later(at, 1.8), 0.5); },   // it shrinks away from the water
    sleep: (tl, p, at) => flameTo(tl, p, 0.5, at, 0.9),                                     // it burns low
  },

  /** A glide: it hovers a little above the floor, rolls like a wave and leans into the move; the flame trails behind. */
  gait(tl, p, { duration, direction }) {
    const waves = Math.max(2, Math.round(duration / 0.5));
    tl.to(p.bob, { y: -6, duration: 0.25, ease: 'sine.inOut', yoyo: true, repeat: waves * 2 - 1, svgOrigin: ORIGINS.feet }, 0);
    tl.to(p.bob, { rotation: direction * 5, duration: Math.min(0.4, duration / 3), ease: 'sine.out', svgOrigin: ORIGINS.feet }, 0);
    tl.to(p.bob, { rotation: 0, duration: 0.35, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, Math.max(0.4, duration - 0.35));
    if (p.flameBase) {
      tl.to(p.flameBase, { skewX: -direction * 10, duration: Math.min(0.4, duration / 3), ease: 'sine.out', svgOrigin: ORIGINS.flame }, 0);
      tl.to(p.flameBase, { skewX: 0, duration: 0.4, ease: 'sine.inOut', svgOrigin: ORIGINS.flame }, Math.max(0.4, duration - 0.35));
    }
  },
};
