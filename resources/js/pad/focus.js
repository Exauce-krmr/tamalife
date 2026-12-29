// The PANELS (and the pages of the site): what the controller selects, and what "confirm" and "back" do. The scene (the rooms and
// their activities) is not here: there the paw points (paw.js). It reuses what the keyboard already does in TamaLife:
//   confirm = the key Enter on the selected element (a room of the list, a card of the game...), and, like a real key, a click on a
//             button or a link when nothing handled the Enter itself.
//   back    = the key Escape (every window, list, panel and activity of the game already closes with it).
// A grid (the cards of the game of memory: [data-pad-grid]) is walked by its rows and columns, never by a surprise jump.
// The selection is the real focus of the page (screen readers follow it) plus a mark [data-pad-focus] for the visible ring.
//
// The "layer" decides where the selection may go: an open list, a panel, a game or a dialog keeps it inside (a modal stays a modal);
// otherwise the whole page. The first layer of LAYERS that is on screen wins.
import { pick, first } from './spatial.js';
import * as pastille from '../ui/selection.js';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [role="button"]';
export const LAYERS = [
  '#pad-help:not([hidden])',
  '#settings:not([hidden])',
  '.entry.has-panel ~ .entry-stack',                                 // a card of the entrance: a modal, the paths behind are out of reach
  '#who-card:not([hidden])', '#room-menu:not([hidden])', '#site-menu:not([hidden])',
  '#picker:not(.hidden)',
  '#arena',
  '#dead-overlay:not(.hidden)',
];
const NATIVE_CLICK = 'button, a[href], summary, [role="button"], [role="tab"], input[type="checkbox"], input[type="radio"], input[type="submit"], input[type="button"]';

export function layer() {
  for (const sel of LAYERS) {
    const el = document.querySelector(sel);
    if (el && visible(el)) return el;
  }
  return document.body;
}

export function visible(el) {
  if (!el.isConnected) return false;
  if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true })) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  return getComputedStyle(el).visibility !== 'hidden';
}

/** What can be selected in the layer: visible, not disabled, not inside an inert or hidden part, not the helpers of the pad itself. */
export function candidates(root = layer()) {
  // (a food that is out stays selectable: the game says why it cannot be used, as with the mouse)
  // ([data-pad-skip]: the small buttons of a field, its eye and its key, reached with Y and A on the field itself)
  return [...root.querySelectorAll(FOCUSABLE)].filter((el) => !el.closest('[inert], [aria-hidden="true"], .pad-hand, [data-pad-skip]') && visible(el));
}

let marked = null;
export const current = () => (marked?.isConnected ? marked : null);

/** Selects an element: real focus (no jump of the page), the visible mark, and the element is brought into view if it is not. */
export function select(el) {
  if (!el) return null;
  if (marked && marked !== el) marked.removeAttribute('data-pad-focus');
  marked = el;
  el.setAttribute('data-pad-focus', '');
  el.focus({ preventScroll: true });
  pastille.show(el);                                                 // the one sign of the selection (resources/js/ui/selection.js)
  // « the controller chose this » — even when it already had the focus (no focusin then): the context of writing listens to it
  el.dispatchEvent(new CustomEvent('tama:select', { bubbles: true }));
  const r = el.getBoundingClientRect();
  if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  else {
    // inside a scrolling box (a list, the room that pans on a phone): only that box moves
    const box = el.closest('.room-cell');
    if (box) {
      const b = box.getBoundingClientRect();
      if (r.left < b.left || r.right > b.right) box.scrollBy({ left: r.left + r.width / 2 - (b.left + b.width / 2), behavior: 'smooth' });
    }
    // a card of the entrance that scrolls (a short screen, the keyboard of the game under it): an element cut by its edge is brought
    // into its visible part, never left under the keyboard (a phone lying, with a controller: 21 December)
    const card = el.closest('.entry-stack');
    if (card) {
      const c = card.getBoundingClientRect();
      if (r.top < c.top || r.bottom > c.bottom) el.scrollIntoView({ block: 'nearest' });
    }
  }
  return el;
}
export function unmark() { marked?.removeAttribute('data-pad-focus'); marked = null; pastille.hide(); }
/** The game moved the focus itself (a list that opens, the fridge, the end of a game): the ring follows it, nothing else. */
export function mark(el) {
  if (!el || el === marked || el === document.body) return;
  if (marked) marked.removeAttribute('data-pad-focus');
  marked = el; el.setAttribute('data-pad-focus', '');
  pastille.show(el);
}

/**
 * One step in a direction {x, y}. With nothing selected yet (or a selection outside the open layer), the first step selects
 * the preferred element of the layer ([data-pad-first], the pet in the room) or the one in the middle.
 */
export function move(dir) {
  const root = layer();
  const list = candidates(root);
  if (!list.length) return null;
  const active = document.activeElement;
  // the page put the focus on its first field itself (a form): the first step of the controller selects it, it does not skip it
  if (!current() && active?.matches?.('[data-pad-first]') && list.includes(active)) return select(active);
  const from = list.includes(active) ? active : list.includes(current()) ? current() : null;
  if (!from) {
    // the preferred first selection: a marked element, or the pet in the room (the game page)
    let preferred = list.findIndex((el) => el.matches('[data-pad-first], #game #pet'));
    // a page of the site: the first thing of its content that is on screen (not the navigation bar)
    if (preferred < 0 && root === document.body) preferred = list.findIndex((el) => { const r = el.getBoundingClientRect(); return el.closest('main') && r.top >= 0 && r.bottom <= innerHeight; });
    const area = root === document.body ? { left: 0, top: 0, width: innerWidth, height: innerHeight } : root.getBoundingClientRect();
    return select(list[first(area, list.map((el) => el.getBoundingClientRect()), preferred)]);
  }
  const grid = from.closest('[data-pad-grid]');
  if (grid) { const next = inGrid(grid, from, dir, list); if (next !== undefined) return next ? select(next) : null; }
  const pool = list.filter((el) => el !== from);
  const i = pick(from.getBoundingClientRect(), pool.map((el) => el.getBoundingClientRect()), dir);
  return i === null ? null : select(pool[i]);
}

/** One step from a rectangle that is not a candidate (a key of the game keyboard): the nearest element of the page in that direction. */
export function moveFrom(rect, dir, root = layer()) {
  const list = candidates(root);
  const i = pick(rect, list.map((el) => el.getBoundingClientRect()), dir);
  return i === null ? null : select(list[i]);
}

/**
 * One step in a grid: the cards are put in rows by their place on screen; left / right go along the row (and on to the next one at
 * its end), up / down keep the column (the nearest card of the row above or below). Leaving the grid at its edge: the other things
 * of the panel (`undefined`: the usual search by direction).
 */
function inGrid(grid, from, dir, list) {
  const cells = list.filter((el) => grid.contains(el)).map((el) => ({ el, r: el.getBoundingClientRect() }));
  const rows = [];
  cells.sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left).forEach((c) => {
    const row = rows.find((r) => Math.abs(r[0].r.top - c.r.top) < c.r.height / 2);
    if (row) row.push(c); else rows.push([c]);
  });
  rows.forEach((r) => r.sort((a, b) => a.r.left - b.r.left));
  const y = rows.findIndex((r) => r.some((c) => c.el === from));
  if (y < 0) return undefined;
  const x = rows[y].findIndex((c) => c.el === from);
  if (dir.x) {
    const next = rows[y][x + dir.x] ?? (dir.x > 0 ? rows[y + 1]?.[0] : rows[y - 1]?.at(-1));
    return next ? next.el : null;
  }
  const row = rows[y + dir.y];
  if (!row) return undefined;
  const cx = from.getBoundingClientRect().left;
  return row.reduce((best, c) => (Math.abs(c.r.left - cx) < Math.abs(best.r.left - cx) ? c : best)).el;
}

const key = (target, k, type = 'keydown') => {
  const e = new KeyboardEvent(type, { key: k, code: k, bubbles: true, cancelable: true, composed: true });
  target.dispatchEvent(e);
  return e;
};

/** Confirm on the selection: what the key Enter does there. Returns the element used (or null). */
export function activate() {
  const el = current() || (document.activeElement !== document.body ? document.activeElement : null);
  if (!el || !el.isConnected) return null;
  if (el.matches('input[type="text"], input:not([type]), textarea, input[type="password"], input[type="email"], input[type="number"]')) return null;
  const e = key(el, 'Enter');
  key(el, 'Enter', 'keyup');
  if (!e.defaultPrevented && el.matches(NATIVE_CLICK)) el.click();
  return el;
}

// (« back » is no longer an Escape sent to the focus: it is the stack of resources/js/ui/back.js, shared with the keyboard)
