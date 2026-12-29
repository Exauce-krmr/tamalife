// THE RABBIT: its ears say everything and move on their own (up when it is attentive, turned towards a sound when it
// listens, falling when it is relaxed, snapping upright when it is surprised). It hops instead of walking, twitches its
// nose, thumps the floor with a hind foot and curls into a ball to rest.
import gsap from 'gsap';
import { ORIGINS } from '../body/parts.js';
import { ears, earOne, tailWag, noseTwitch, later, earAngle } from './kit.js';

const rand = gsap.utils.random;

export default {
  name: 'rabbit',
  speed: 1.3,
  signature: 'thump',
  signatureTrait: 'curious',
  breath: 1.15,
  hop: { height: 54, up: [1.1, 0.93], land: [0.86, 1.1] },        // it springs high and lands crouched
  body: { cx: 100, cy: 130, rx: 58, ry: 44 },    // where its body is, in the 200 x 200 drawing: the dirt of the grooming is spread inside it (resources/js/pet/care/dirt.js)
  catchBall: (tl, p, at) => { tl.to(p.bob, { y: -30, scaleY: 1.1, scaleX: 0.94, duration: 0.2, ease: 'power2.out', svgOrigin: ORIGINS.feet }, at); tl.to(p.bob, { y: 0, scaleY: 0.9, scaleX: 1.07, duration: 0.16, ease: 'power2.in', svgOrigin: ORIGINS.feet }, at + 0.2); tl.to(p.bob, { scaleY: 1, scaleX: 1, duration: 0.12 }, at + 0.36); ears(tl, p, -3, at, 0.12); noseTwitch(tl, p, at + 0.3, 4); },   // it hops onto the ball, ears up
  curl: { scaleY: 0.8, scaleX: 1.1 },                 // curled up into a ball
  stretch: { scaleY: 1.1, scaleX: 0.95, head: -6 },   // it stands on its hind feet for a moment

  gags: { listen: 1, noseTwitch: 1.2, groom: 0.35, standUp: 0.3 },
  gagFns: ({ parts, headTween, profile, later: wait }) => ({
    // it listens: one ear turns towards a sound, the head follows a little, then everything goes back
    listen: () => {
      const side = Math.random() < 0.5 ? -1 : 1;
      const tl = gsap.timeline();
      earOne(tl, parts, side, -5, 0, 0.25);
      earOne(tl, parts, side, 6, 1.4, 0.4);
      headTween({ x: side * 4, rotation: side * 3, duration: 0.4 });
      wait(1.5, () => headTween({ x: 0, rotation: 0, y: profile.headY, duration: 0.6 }));
    },
    noseTwitch: () => { const tl = gsap.timeline(); noseTwitch(tl, parts, 0, 10); },
    // it washes its face: the head dips, both ears fall forward and sway
    groom: () => {
      const tl = gsap.timeline();
      ears(tl, parts, 9, 0, 0.4);
      ears(tl, parts, 0, 2.2, 0.5);
      headTween({ y: profile.headY + 9, duration: 0.5 });
      wait(0.5, () => headTween({ rotation: 5, duration: 0.2, yoyo: true, repeat: 7 }));
      wait(2.2, () => headTween({ y: profile.headY, rotation: 0, duration: 0.6 }));
    },
    // it stands up a little to look further
    standUp: () => {
      gsap.to(parts.bob, { scaleY: 1.07, scaleX: 0.96, duration: 0.5, ease: 'sine.inOut', yoyo: true, repeat: 1, repeatDelay: 1.1, svgOrigin: ORIGINS.feet });
      headTween({ y: profile.headY - 4, duration: 0.5 });
      wait(2.2, () => headTween({ y: profile.headY, duration: 0.6 }));
    },
  }),
  ambient({ parts, p, later: wait, loop }) {            // the nose never really stops, and the ears breathe with it
    const sniff = () => wait(rand(1.6, 4), () => { const tl = gsap.timeline(); noseTwitch(tl, parts, 0, 6); sniff(); });
    sniff();
    [[parts.earL, -1, ORIGINS.earL], [parts.earR, 1, ORIGINS.earR]].forEach(([ear, side, origins], i) => {
      if (!ear) return;
      const rest = side * earAngle(parts, p.earRest);   // the resting angle set by idle.js (mood)
      wait(0.7, () => loop(gsap.to(ear, { rotation: rest + side * 1.6, duration: rand(2, 3) + i * 0.4, ease: 'sine.inOut', yoyo: true, repeat: -1, svgOrigin: origins.rabbit })));
    });
  },

  joy: (tl, p, at) => { tailWag(tl, p, 20, at, 0.12, 8); ears(tl, p, -2, at, 0.2); noseTwitch(tl, p, at, 6); },
  stroke(p, tl, loops) {                                 // the ears go down on its back and the nose slows down
    loops.push(gsap.to(p.tail, { rotation: 14, duration: 0.5, ease: 'sine.inOut', yoyo: true, repeat: -1, svgOrigin: ORIGINS.tail.rabbit, overwrite: 'auto' }));
    loops.push(gsap.to(p.nose, { scaleX: 1.12, scaleY: 1.12, duration: 0.6, ease: 'sine.inOut', yoyo: true, repeat: -1, svgOrigin: ORIGINS.nose }));
  },
  attention: (tl, p, at) => { ears(tl, p, -3, at, 0.2); noseTwitch(tl, p, at, 8); },
  relax: (tl, p, at) => ears(tl, p, 12, at, 0.8),
  gaze: (tl, p, at) => { ears(tl, p, -3, at, 0.4); noseTwitch(tl, p, later(at, 0.6), 10); },
  discover: (tl, p, at) => noseTwitch(tl, p, at, 12),     // it sniffs
  rest: (tl, p, at) => { noseTwitch(tl, p, at, 3); },    // the ears fall along its back (generic), the nose slows down
  approach: (tl, p, at) => { ears(tl, p, -3, at, 0.3); noseTwitch(tl, p, at, 6); },
  surprise: (tl, p, at) => { ears(tl, p, -6, at, 0.1); noseTwitch(tl, p, at, 6); },   // the ears snap upright

  // Needs (idle.js): the long ears say it: they fall when it is sleepy, the nose works hard when it is hungry
  yawn: (tl, p, at) => { ears(tl, p, 10, at, 0.5); ears(tl, p, 3, later(at, 1.6), 0.6); },
  doze: (tl, p, at) => { ears(tl, p, 14, at, 1.6); },                                       // both ears slowly fall
  startle: (tl, p, at) => { ears(tl, p, -6, at, 0.12); ears(tl, p, 3, later(at, 0.6), 0.6); noseTwitch(tl, p, at, 4); },   // and snap back up
  beg: (tl, p, at) => { tl.to(p.bob, { scaleY: 1.07, scaleX: 0.96, duration: 0.4, ease: 'sine.out', yoyo: true, repeat: 1, repeatDelay: 0.7, svgOrigin: ORIGINS.feet }, at); ears(tl, p, -3, at, 0.3); noseTwitch(tl, p, at, 14); },   // stands up a little, nose busy
  sleepTick: (tl, p, at) => { noseTwitch(tl, p, at, 3); earOne(tl, p, -1, 4, later(at, 1), 0.3, { yoyo: true, repeat: 1 }); },

  flourish: {
    feed:  (tl, p, at) => { ears(tl, p, 2, at, 0.3); noseTwitch(tl, p, at, 12); },    // the nose goes fast while it nibbles
    play:  (tl, p, at) => { ears(tl, p, -2, at, 0.2); tailWag(tl, p, 24, at, 0.14, 10); },
    clean: (tl, p, at) => { ears(tl, p, 10, at, 0.2); ears(tl, p, 0, later(at, 1.8), 0.4); },   // the ears flap against the water
    sleep: (tl, p, at) => { ears(tl, p, 13, at, 1.6); },                                     // the ears fold back along its body
  },

  /** Small hops: it crouches, springs, lands on its front paws, hind feet last. The ears trail behind. */
  gait(tl, p, { duration, direction }) {
    const hops = Math.max(2, Math.round(duration / 0.5));
    for (let i = 0; i < hops; i++) {
      const t = 0.04 + i * (duration / hops);
      tl.to(p.bob, { scaleY: 0.92, scaleX: 1.05, duration: 0.08, ease: 'sine.in', svgOrigin: ORIGINS.feet }, t);
      tl.to(p.bob, { y: -17, scaleY: 1.08, scaleX: 0.96, duration: 0.17, ease: 'power2.out', svgOrigin: ORIGINS.feet }, t + 0.08);
      tl.to(p.bob, { y: 0, scaleY: 1, scaleX: 1, duration: 0.16, ease: 'power2.in', svgOrigin: ORIGINS.feet }, t + 0.25);
      ears(tl, p, 4, t + 0.08, 0.15);                  // the ears fly back when it jumps...
      ears(tl, p, 0, t + 0.25, 0.2);                   // ...and come back when it lands
    }
    tl.to(p.bob, { rotation: direction * 3, duration: Math.min(0.35, duration / 3), ease: 'sine.out', svgOrigin: ORIGINS.feet }, 0);
    tl.to(p.bob, { rotation: 0, duration: 0.3, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, Math.max(0.35, duration - 0.3));
  },
};
