// Sticks and held directions, without any DOM (tested by tests/js/pad.test.mjs).
//
//   radial(x, y, dead)   a round dead zone (a worn stick that rests at 0.15 does nothing), rescaled so the response starts at 0 past it
//   createNav()          turns the cross and the left stick into navigation STEPS: one step at once, then after a pause a step every
//                        ~130 ms while it is held (like a key held on a keyboard). Diagonals are kept (8 directions); a change of
//                        direction steps at once. The stick needs a clear push to start (0.5) and must come back near the centre (0.3)
//                        to stop: a stick that hovers around the threshold does not flicker.
//   (the edges of the buttons, pressed / released, come from Gamepads.js: resources/js/pad/input.js)

export const NAV_ON = 0.5;
export const NAV_OFF = 0.3;
export const REPEAT_DELAY = 380;
export const REPEAT_RATE = 130;

export function radial(x, y, dead = 0.2) {
  const m = Math.hypot(x, y);
  if (m <= dead) return { x: 0, y: 0, m: 0 };
  const k = Math.min(1, (m - dead) / (1 - dead));
  return { x: (x / m) * k, y: (y / m) * k, m: k };
}

/** One of 8 directions (0 = right, then clockwise every 45°) for a vector, or -1 for none. */
export function sector(x, y) {
  if (!x && !y) return -1;
  const a = Math.atan2(y, x);                                   // y down
  return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
}
const UNIT = Array.from({ length: 8 }, (_, i) => ({ x: Math.round(Math.cos(i * Math.PI / 4) * 1000) / 1000, y: Math.round(Math.sin(i * Math.PI / 4) * 1000) / 1000 }));
export const dirOf = (s) => (s < 0 ? null : UNIT[s]);

export function createNav({ delay = REPEAT_DELAY, rate = REPEAT_RATE } = {}) {
  let engaged = false;            // the stick is pushed
  let current = -1;               // the direction held
  let next = 0;                   // when the next repeated step is due
  return {
    /**
     * c: the logical controls of this frame (map.js read), now: ms. Returns a direction {x, y} when a step must happen, else null.
     * The cross wins over the stick when both are used.
     */
    update(c, now) {
      let x = (c.right ? 1 : 0) - (c.left ? 1 : 0); let y = (c.down ? 1 : 0) - (c.up ? 1 : 0);
      if (!x && !y) {
        const m = Math.hypot(c.lx, c.ly);
        engaged = engaged ? m >= NAV_OFF : m >= NAV_ON;
        if (engaged) { x = c.lx; y = c.ly; }
      }
      const s = sector(x, y);
      if (s < 0) { current = -1; return null; }
      if (s !== current) { current = s; next = now + delay; return dirOf(s); }
      if (now >= next) { next = now + rate; return dirOf(s); }
      return null;
    },
    reset() { engaged = false; current = -1; },
  };
}
