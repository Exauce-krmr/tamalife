// THE KITTY: pointed ears that twitch, a tail that says everything, stretches, a low prowl. Calm, precise, a little aloof.
import gsap from 'gsap';
import { ORIGINS } from '../body/parts.js';
import { ears, earOne, tailWag, tailTo, noseTwitch, later } from './kit.js';

const rand = gsap.utils.random;

export default {
  name: 'kitty',
  speed: 1.0,
  signature: 'pounce',
  breath: 1,
  hop: { height: 46, up: [1.08, 0.94], land: [0.88, 1.08] },
  body: { cx: 100, cy: 122, rx: 56, ry: 44 },    // where its body is, in the 200 x 200 drawing: the dirt of the grooming is spread inside it (resources/js/pet/care/dirt.js)
  catchBall: (tl, p, at) => { tl.to(p.bob, { scaleY: 0.82, scaleX: 1.1, duration: 0.14, ease: 'sine.in', svgOrigin: ORIGINS.feet }, at); tl.to(p.bob, { y: -26, scaleY: 1.1, scaleX: 0.93, duration: 0.18, ease: 'power2.out', svgOrigin: ORIGINS.feet }, at + 0.14); tl.to(p.bob, { y: 0, scaleY: 1, scaleX: 1, duration: 0.16, ease: 'power2.in', svgOrigin: ORIGINS.feet }, at + 0.32); tailWag(tl, p, 26, at, 0.1, 6); },      // it crouches, then pounces on the ball
  curl: { scaleY: 0.82, scaleX: 1.08 },            // curls up on the bed
  stretch: { scaleY: 0.9, scaleX: 1.1, head: 6, love: 0.9 },  // a cat stretches low, like a bow
  signatureTrait: 'playful',

  gags: { stretchLow: 0.5, tailFlick: 0.7, wash: 0.35 },
  gagFns: ({ parts, headTween, profile, later: wait }) => ({
    stretchLow: () => gsap.to(parts.bob, { scaleY: 0.92, scaleX: 1.07, duration: 0.8, ease: 'sine.inOut', yoyo: true, repeat: 1, svgOrigin: ORIGINS.feet }),
    tailFlick: () => gsap.to(parts.tail, { rotation: 26, duration: 0.14, ease: 'sine.inOut', yoyo: true, repeat: 5, svgOrigin: ORIGINS.tail.kitty, overwrite: 'auto' }),
    wash: () => {                                   // licks a paw: the head dips and goes back and forth
      headTween({ y: profile.headY + 8, rotation: 8, duration: 0.5 });
      wait(0.6, () => headTween({ rotation: 4, duration: 0.18, yoyo: true, repeat: 5 }));
      wait(2.4, () => headTween({ y: profile.headY, rotation: 0, duration: 0.6 }));
    },
  }),
  behaviors({ parts, p, later: wait }) {            // a quick ear flick, one ear at a time
    const next = () => wait(rand(...p.earTwitch), () => {
      const tl = gsap.timeline();
      earOne(tl, parts, Math.random() < 0.5 ? -1 : 1, 7, 0, 0.08, { yoyo: true, repeat: 3 });
      if (Math.random() < 0.3) noseTwitch(tl, parts, 0.1, 4);
      next();
    });
    next();
  },

  joy: (tl, p, at) => tailWag(tl, p, 24, at, 0.15, 8),
  stroke: (p, tl, loops) => { loops.push(gsap.to(p.tail, { rotation: 24, duration: 0.45, ease: 'sine.inOut', yoyo: true, repeat: -1, svgOrigin: ORIGINS.tail.kitty, overwrite: 'auto' })); },
  attention: (tl, p, at) => tailWag(tl, p, 22, at, 0.2, 8),
  relax: (tl, p, at) => tailWag(tl, p, 22, at, 0.45, 10),
  gaze: (tl, p, at, hold) => tailWag(tl, p, 14, later(at, hold * 0.4), 0.25, 6),    // the tip of the tail twitches
  discover: (tl, p, at) => ears(tl, p, -6, at, 0.3),
  rest: (tl, p, at) => tailTo(tl, p, 26, at, 1.2),                                  // the tail curls round
  approach: (tl, p, at) => tailWag(tl, p, 20, at, 0.5, 6),
  surprise: (tl, p, at) => { ears(tl, p, -10, at, 0.12); noseTwitch(tl, p, at, 4); },

  // Needs (idle.js): the way a kitty yawns, dozes off, begs; and its small signs while asleep (actions.js)
  yawn: (tl, p, at) => { ears(tl, p, 8, at, 0.4); ears(tl, p, 0, later(at, 1.6), 0.5); tailTo(tl, p, 18, at, 0.8); },     // ears lean back, tail stretches
  doze: (tl, p, at) => { ears(tl, p, 7, at, 1.4); tailTo(tl, p, 24, at, 1.6); },
  startle: (tl, p, at) => { ears(tl, p, -6, at, 0.12); ears(tl, p, 0, later(at, 0.5), 0.5); },
  beg: (tl, p, at) => { ears(tl, p, -5, at, 0.3); tl.to(p.tail, { rotation: -16, duration: 0.5, ease: 'sine.inOut', svgOrigin: ORIGINS.tail.kitty, overwrite: 'auto' }, at); noseTwitch(tl, p, later(at, 0.4), 4); tailWag(tl, p, 10, later(at, 0.9), 0.3, 4); },   // tail up like a question mark, ears forward
  sleepTick: (tl, p, at) => { earOne(tl, p, Math.random() < 0.5 ? -1 : 1, 6, at, 0.08, { yoyo: true, repeat: 3 }); tailWag(tl, p, 34, later(at, 1.2), 0.5, 2); },   // an ear flicks in its sleep, the tip of the tail moves

  flourish: {
    feed:  (tl, p, at) => ears(tl, p, -6, at),                                     // ears forward
    play:  (tl, p, at) => { ears(tl, p, -10, at); tailWag(tl, p, 28, at, 0.17, 10); },   // tail whips
    clean: (tl, p, at) => { ears(tl, p, 12, at); ears(tl, p, 0, later(at, 1.8), 0.4); }, // ears flat while it shakes
    sleep: (tl, p, at) => { ears(tl, p, 6, at, 1.2); tailTo(tl, p, 30, at, 1.2); },      // ears only a little relaxed (flat ears look angry), the tail wraps around
  },

  /** A prowl: low, smooth, one soft bounce per step, the tail follows. */
  gait(tl, p, { duration, direction, steps }) {
    tl.to(p.bob, { y: -3, duration: 0.2, ease: 'sine.inOut', yoyo: true, repeat: Math.max(2, Math.round(duration / 0.2)) - 1, svgOrigin: ORIGINS.feet }, 0.04);
    tl.to(p.bob, { rotation: direction * 2, duration: Math.min(0.4, duration / 3), ease: 'sine.out', svgOrigin: ORIGINS.feet }, 0);
    tl.to(p.bob, { rotation: 0, duration: 0.3, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, Math.max(0.35, duration - 0.3));
    tailTo(tl, p, -direction * 10, 0, 0.4);
  },
};
