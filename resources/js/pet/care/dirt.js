// The dirt on the body of the pet. It is drawn INSIDE the pet drawing (the `.dirt` group), so it moves and scales with it.
// Its places are not fixed: they are spread at random inside the BODY of each species (`body` in species/*.js: an ellipse in
// the 200 x 200 drawing), with a minimum distance between two spots, so a flame, a jelly and a rabbit are all dirty on
// their own bodies. The number of spots depends on how dirty the pet is (the server's cleanliness).
import { speciesOf } from '../species/index.js';

const NS = 'http://www.w3.org/2000/svg';
const TONES = ['#7a5230', '#8a6038', '#6b4628', '#94693f'];

/** How many spots for this cleanliness (0 to 100): none when clean enough, up to 7 when very dirty. */
export const dirtCount = (cleanliness) => (cleanliness >= 90 ? 0 : Math.max(2, Math.min(7, Math.round((100 - cleanliness) / 11))));

/** A small seeded random generator (the same seed gives the same spots: they do not move when the page is refreshed). */
function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Fills the `.dirt` group of the pet drawing with `count` spots. Returns the circles. */
export function buildDirt(svg, count, seed = 1) {
  const group = svg.querySelector('.dirt');
  if (!group) return [];
  const { body } = speciesOf(svg.dataset.species);
  const b = body ?? { cx: 100, cy: 128, rx: 60, ry: 42 };
  const rand = seeded(seed);
  const spots = [];
  for (let tries = 0; spots.length < count && tries < 200; tries++) {
    const angle = rand() * Math.PI * 2;
    const dist = Math.sqrt(rand()) * 0.86;                                     // uniform inside the ellipse, a little inside the edge
    const x = b.cx + Math.cos(angle) * b.rx * dist;
    const y = b.cy + Math.sin(angle) * b.ry * dist;
    if (spots.some((s) => Math.hypot(s.x - x, s.y - y) < 20)) continue;       // not on top of each other
    if (Math.abs(y - 110) < 13 && Math.abs(x - 100) < 44) continue;            // not over the eyes
    spots.push({ x, y, r: 6 + rand() * 4, tone: TONES[Math.floor(rand() * TONES.length)] });
  }
  group.replaceChildren(...spots.map((s) => {
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', s.x.toFixed(1)); c.setAttribute('cy', s.y.toFixed(1)); c.setAttribute('r', s.r.toFixed(1));
    c.setAttribute('fill', s.tone); c.setAttribute('opacity', '.92');
    c.setAttribute('stroke', '#120a24'); c.setAttribute('stroke-width', '1.5');
    return c;
  }));
  return [...group.children];
}
