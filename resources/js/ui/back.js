// WHERE « BACK » GOES (docs/conception/refonte-experience.md §3.3): one stack of layers for the whole game. Escape (keyboard) and B (controller)
// call `back()`, and `back()` closes the TOP open layer, and that one only. Nothing else in the game listens to Escape to close itself:
// what opens registers a layer, with the way to close it.
//
//   rank  layer                                                    what back does
//    70   a gesture held (a stroke, a food carried, the brush)     lets it go, without effect
//    60   the keyboard of the game                                 closes it (the field keeps its text)
//    50   a popover, a list, a window (rooms, menu, name, choice)  closes it
//    40   a panel of the scene (fridge, shelf, cabinet, memory)    closes it, nothing used
//    30   an engaged activity (bath, brushing, ball, a game)       stops it cleanly, like « Arrêter »
//    20   a room other than the bedroom                            back to the room one came from
//    10   a screen (login, registration, the name of the pet)      back to the screen before
//
// One press = one action: the repeats of a held Escape are ignored, two calls in the same frame (a controller and a key pressed
// together, two events of one press) count once, and a press while the top layer is still closing is absorbed by it.
export const RANK = { GESTURE: 70, KEYBOARD: 60, POPOVER: 50, PANEL: 40, ACTIVITY: 30, ROOM: 20, SCREEN: 10 };

const layers = new Set();
let order = 0;
let acting = false;

// A « back » that changes the page (a screen, a page of the site): the state « going back » must cross to the next page, which the
// browser may show at once from its cache while the second press of a burst is still coming. It is kept for the visit (sessionStorage)
// with its moment; the page that arrives absorbs the presses of that burst until the passage is over (ARRIVAL ms at most).
const NAV = 'tama:back-nav';
const ARRIVAL = 400;
export function leaving() { try { sessionStorage.setItem(NAV, String(Date.now())); } catch (e) { /* private mode */ } }
function arriving() {
  let t = 0; try { t = +sessionStorage.getItem(NAV) || 0; } catch (e) { /* private mode */ }
  return t > 0 && Date.now() - t < ARRIVAL;
}

/**
 * Registers a layer. `rank`: a number of RANK (or a function, for a layer that changes: the memory game is a panel before the game,
 * an activity during it). `isOpen()`: is it open now. `close(source)`: closes it. `closing()` (optional): true while it closes.
 * Returns a function that removes the layer.
 */
export function layer({ name, rank, isOpen, close, closing = () => false }) {
  const l = { name, rank, isOpen, close, closing, order: ++order };
  layers.add(l);
  return () => layers.delete(l);
}

const rankOf = (l) => (typeof l.rank === 'function' ? l.rank() : l.rank);

/** The open layers, from the top. */
export function stack() {
  return [...layers].filter((l) => { try { return l.isOpen(); } catch (e) { return false; } })
    .sort((a, b) => rankOf(b) - rankOf(a) || b.order - a.order);
}

/** Back: closes the top layer. Returns true when something answered (closed, or absorbed the press). */
export function back(source = 'key') {
  if (acting) return true;                                   // the same press, or a second device in the same frame
  if (arriving()) return true;                               // the burst of a « back » that just changed the page
  const top = stack()[0];
  document.dispatchEvent(new CustomEvent('tama:back', { detail: { source, layer: top?.name ?? null } }));
  if (!top) return false;
  if (top.closing()) return true;                            // it is already closing: this press is absorbed
  acting = true;
  requestAnimationFrame(() => { acting = false; });
  top.close(source);
  return true;
}

// Escape: the one listener of the game. A repeat of a held key does nothing.
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); return; }
  if (back('key')) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);

window.__tamaBack = { back, stack: () => stack().map((l) => l.name) };
