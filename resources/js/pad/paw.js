// The paw: the pointer of the scene (the five rooms and their activities) for the controller AND the arrows of the keyboard
// (docs/conception/historique-des-decisions.md). A paw drawn for TamaLife, moved freely; A or Enter / Space is the click (held: hold, stroke, drag, rub).
// It sends the same Pointer Events as a mouse through hand.js, so the game needs no second implementation.
//
//   speed        curved with the tilt of the stick (precise when pushed a little, about a room width per second at full tilt)
//   aim assist   - over something usable the paw slows down (it lingers instead of overshooting)
//                - pushed gently near something usable, it is drawn towards its EDGE (never its centre), at most 140 px/s,
//                  less and less with the distance; never when the stick rests (the paw never moves by itself), never while the
//                  button is held (rubbing, stroking and throwing stay free)
//   word         a small pill [button] + verb next to the paw, only over an object of the room, the pet, the ball
//   rest         after 5 s without moving it fades to half; it comes back at the first touch of the stick
import { drawingOf } from '../shared/svg-file.js';
import pawFile from '../../svg/ui/paw-pointer.svg?raw';
import { createHand } from './hand.js';
import { reducedMotion } from '../shared/motion.js';

// A paw seen from below: the big pad is the point that touches (the paw is drawn around it)
const PAW = `<svg class="paw-art" viewBox="-32 -32 64 64" aria-hidden="true">${drawingOf(pawFile)}</svg>`;

const ASSIST_REACH = 1.5;          // reach of the attraction, in sizes of the paw
const ASSIST_SPEED = 140;          // px/s at most
const ASSIST_BELOW = 0.6;          // only while the stick is pushed less than this
const LINGER = 0.5;                // speed factor over something usable
const MAX_STEP = 40;               // px per frame, whatever happens (no jump)
const FADE_AFTER = 5000;

/** What can be used under / near the paw: the objects of the room on screen, what an activity puts in the room (a food of the
 * fridge, a tool, a step of the bath, the ball, a button « Arrêter »), the needs and the buttons of the top bar. */
const TARGETS = '.room-zone, .room-frame button:not(:disabled), .room-frame [role="button"], .need:not(:disabled), .hud-top button, .sleep-tag button, .wish, .play-ball';
/** The things the paw marks itself (the objects of the room light up by the same path as under the mouse: zones.js). */
const MARKED = '.need, .hud-top button, .sleep-tag button';
/** The verbs of what an activity puts in the room (the objects of the room declare theirs: zones.js, `verb`). */
const VERBS = [['.food-chip', 'Prendre'], ['.prep-plate', 'Servir'], ['.bath-token', 'Prendre'], ['.tool-chip, .product-chip, .cure-chip', 'Prendre'],
  ['.groom-exit, .kitchen-exit, .bath-exit', 'Arrêter'], ['.sleep-tag-wake', 'Réveiller']];

export function createPaw({ glyph }) {
  const hand = createHand({ art: PAW, className: 'pad-hand pad-paw', centred: true });
  const word = document.createElement('div');
  word.className = 'pad-ui paw-word';
  word.setAttribute('aria-hidden', 'true');
  word.hidden = true;
  let targets = []; let targetsAt = 0;
  let lastMove = 0; let size = 44;
  let wordKey = '';
  let leaving = 0;                  // the paw fades away (the mouse took over)
  let marked = null;                // the thing under the paw shows it, like under the mouse (a synthetic pointer gives no :hover)
  const reduced = () => reducedMotion();
  const asleep = () => { const n = document.getElementById('sleep-note'); return !!n && !n.classList.contains('hidden'); };

  function resize() {
    const f = document.querySelector('.room-frame')?.getBoundingClientRect();
    size = Math.round(Math.max(42, Math.min(72, (f?.width || 900) * 0.057)));      // 54 px on a room of 949 px (1280x800)
    hand.el.style.setProperty('--paw', `${size}px`);
    // the point goes nearly everywhere: near the right edge and the bottom the drawing turns around it (see turn()), so only the last
    // strip where even the turned drawing would be cut is left out (on a phone the room pans there anyway)
    hand.bounds = { left: 2, top: 2, right: innerWidth - size * 0.38, bottom: innerHeight - size * 0.22 };
    word.style.setProperty('--paw', `${size}px`);                  // the word grows with the paw (big screens)
  }

  /** The usable things on screen, with their rectangles (refreshed four times a second: things move, the pet walks). */
  function list(now) {
    if (now - targetsAt < 250) return targets;
    targetsAt = now;
    const els = [...document.querySelectorAll(TARGETS)].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(el).visibility !== 'hidden'; });
    targets = els.map((el) => ({ el, r: el.getBoundingClientRect() }));
    const pet = document.querySelector('#pet .pet-rig') || document.getElementById('pet');
    if (pet) { const r = pet.getBoundingClientRect(); if (r.width > 2) targets.push({ el: document.getElementById('pet'), r: { left: r.left + r.width * 0.12, right: r.right - r.width * 0.12, top: r.top + r.height * 0.08, bottom: r.bottom, width: r.width * 0.76, height: r.height * 0.92 } }); }
    return targets;
  }
  const inside = (r, x, y, pad = 0) => x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
  /** What A would touch NOW: the element really under the paw (the pet stands above the objects, the ball above the pet), if usable. */
  function hovered() {
    const { x, y } = hand.position;
    const el = document.elementFromPoint(x, y);
    if (!el || el.closest('.pad-hand, .paw-word')) return null;
    const usable = el.closest(TARGETS);
    if (usable) return { el: usable };
    const pet = el.closest('#pet');
    return pet ? { el: pet } : null;
  }

  /** The verb of the small pill, or '' (the needs and the buttons of the top bar keep their own tooltip). */
  function verbOf(t) {
    if (!t) return '';
    const el = t.el;
    if (el.id === 'pet') return 'Caresser';
    if (el.matches('.play-ball')) return 'Prendre et lancer';
    if (el.matches('.sleep-tag button')) return 'Réveiller';
    if (el.matches('.wish')) return el.dataset.wish === 'food' ? 'Nourrir' : 'Coucher';
    if (el.matches('.room-zone') && el.closest('.room-frame.is-occupied')) return '';   // (the pet cannot do it now: no verb)
    const zone = el.dataset.zone;
    if (zone === 'bed') return asleep() ? 'Réveiller…' : 'Coucher';
    if (zone?.startsWith('toy:')) return 'Jouer';
    if (el.dataset.verb) return el.dataset.verb;
    return VERBS.find(([sel]) => el.matches(sel))?.[1] || '';
  }
  function showWord(t) {
    let verb = verbOf(t);
    // during the ball game the floor itself is usable: a click throws the ball there
    if (!verb && document.querySelector('.fetch-layer')) { const fl = document.querySelector('.fetch-layer').getBoundingClientRect(); if (inside(fl, hand.position.x, hand.position.y)) verb = 'Lancer ici'; }
    const key = verb && !hand.pressed && !hand.el.classList.contains('is-faded') ? verb + glyph('a') : '';
    if (key !== wordKey) {
      wordKey = key;
      if (!key) { word.hidden = true; word.classList.remove('is-on'); }
      else { word.innerHTML = `${glyph('a')}<span>${verb}</span>`; word.hidden = false; requestAnimationFrame(() => word.classList.add('is-on')); }
    }
    if (!word.hidden) {
      // beside the paw (which hangs below and right of the point it touches), never over the thing pointed at
      const { x, y } = hand.position; const w = word.offsetWidth || 120; const h = word.offsetHeight || 30;
      const right = x + size * 0.7 + w < innerWidth - 8;
      word.style.transform = `translate(${right ? x + size * 0.7 : x - size * 0.42 - w}px, ${y + size * 0.3 - h / 2}px)`;
    }
    hand.el.classList.toggle('is-over', !!t);
    const el = t && !hand.pressed && t.el.matches?.(MARKED) ? t.el : null;
    if (el !== marked) { marked?.removeAttribute('data-paw-over'); marked = el; el?.setAttribute('data-paw-over', ''); }
  }

  /** Near the right edge or the bottom the drawing turns around its point: never cut, never in the way of reaching an object. */
  function turn() {
    const { x, y } = hand.position;
    hand.el.classList.toggle('is-flip-x', x > innerWidth - size * 0.66);
    hand.el.classList.toggle('is-flip-y', y > innerHeight - size * 0.82);
  }
  /** Nearest point of a rectangle from (x, y). */
  const nearest = (r, x, y) => ({ x: Math.max(r.left, Math.min(r.right, x)), y: Math.max(r.top, Math.min(r.bottom, y)) });

  return {
    el: hand.el,
    get shown() { return hand.shown; },
    get pressed() { return hand.pressed; },
    get position() { return hand.position; },
    get size() { return size; },
    /** Shows the paw (at a point, or where it was). `arrive`: the small jump of its first appearance. */
    show(at, { arrive = false } = {}) {
      if (!word.isConnected) document.body.appendChild(word);
      resize();
      if (leaving) { clearTimeout(leaving); leaving = 0; hand.el.classList.remove('is-leaving'); }
      const was = hand.shown;
      hand.show(at); turn();
      lastMove = performance.now(); hand.el.classList.remove('is-faded');
      if (!was && arrive && !reduced()) { hand.el.classList.remove('is-arriving'); void hand.el.offsetWidth; hand.el.classList.add('is-arriving'); }
    },
    hide() {
      if (leaving) { clearTimeout(leaving); leaving = 0; }
      hand.hide(); word.hidden = true; word.classList.remove('is-on'); wordKey = ''; hand.el.classList.remove('is-over', 'is-leaving'); marked?.removeAttribute('data-paw-over'); marked = null;
    },
    get leaving() { return !!leaving; },
    /** Another way of pointing took over: the paw fades away where it was (0.3 s, long enough to be seen), its word goes at once. */
    leave(done = () => {}) {
      if (!hand.shown || leaving) return;
      word.hidden = true; word.classList.remove('is-on'); wordKey = '';
      if (reduced()) { this.hide(); done(); return; }
      hand.el.classList.add('is-leaving');
      leaving = setTimeout(() => { leaving = 0; this.hide(); done(); }, 300);
    },
    /** Puts the paw at a point without any gesture (a change of room), kept on screen. */
    place(at) { resize(); hand.place(at); turn(); },
    press() { hand.press(); showWord(null); },
    release(cancel = false) { hand.release(cancel); },
    /**
     * One frame. stick: {x, y, m} out of its dead zone; nudge: a small step of the cross {x, y} or null; dt in ms.
     */
    update(stick, nudge, dt, now) {
      if (!hand.shown) return;
      resize();
      const over = hovered();
      let dx = 0; let dy = 0;
      if (stick.m) {
        const f = document.querySelector('.room-frame')?.getBoundingClientRect();
        const full = Math.max(700, Math.min(1600, (f?.width || 1000) * 1.05));          // px/s at full tilt
        let speed = full * Math.pow(stick.m, 1.8);
        if (over && !hand.pressed) speed *= LINGER;
        dx = (stick.x / stick.m) * speed * dt / 1000; dy = (stick.y / stick.m) * speed * dt / 1000;
        // the gentle pull towards the edge of the nearest usable thing IN THE DIRECTION PUSHED (never sideways or backwards: the help
        // must never fight the player), and never more than half the player's own speed
        if (!hand.pressed && stick.m < ASSIST_BELOW && !over) {
          const { x, y } = hand.position; const reach = size * ASSIST_REACH;
          const ux = stick.x / stick.m; const uy = stick.y / stick.m;
          let best = null; let bd = Infinity;
          list(now).forEach((t) => {
            const p = nearest(t.r, x, y); const d = Math.hypot(p.x - x, p.y - y);
            if (d < 0.5 || d >= reach || ((p.x - x) * ux + (p.y - y) * uy) / d < 0.5) return;   // outside a cone of 60°
            if (d < bd) { bd = d; best = p; }
          });
          if (best) {
            const k = Math.min(ASSIST_SPEED * (1 - bd / reach), speed * 0.5) * dt / 1000;
            dx += (best.x - x) / bd * Math.min(k, bd); dy += (best.y - y) / bd * Math.min(k, bd);
          }
        }
      }
      if (nudge) { dx += nudge.x * size * 0.07; dy += nudge.y * size * 0.07; }   // about 3 px a frame: slow and regular
      const step = Math.hypot(dx, dy);
      if (step > MAX_STEP) { dx *= MAX_STEP / step; dy *= MAX_STEP / step; }
      if (step > 0.01) {
        hand.moveBy(dx, dy);
        lastMove = now; hand.el.classList.remove('is-faded');
        // a phone: the room pans when the paw pushes against the edge of its cell
        const cell = document.querySelector('.room-cell');
        if (cell && cell.scrollWidth > cell.clientWidth + 2) {
          const c = cell.getBoundingClientRect(); const { x } = hand.position;
          const left = c.left + 28; const right = c.right - 28;
          if ((x < left && dx < 0) || (x > right && dx > 0)) cell.scrollBy({ left: dx * 1.5, behavior: 'instant' });   // (smooth scrolls would cancel each other frame after frame)
        }
      } else if (now - lastMove > FADE_AFTER && !hand.pressed) hand.el.classList.add('is-faded');
      turn();
      showWord(hovered());
    },
    destroy() { hand.destroy(); word.remove(); },
  };
}
