// WHO HAS THE HAND (docs/conception/refonte-experience.md §3.1): the one source of truth for the device the player uses now. Everything that
// is seen (the paw, the cursor, the selection, the glow, the tooltips, the keyboard of the game) READS this state; nothing else
// decides on its own which device is in use. The state is also published on <html data-input="mouse|touch|keys|tab|pad">.
//
//   'mouse'  the mouse                 'touch'  a finger
//   'pad'    the controller (its paw, its selection)      'keys'   the arrows of the keyboard (the paw in a room, the selection elsewhere)
//   'tab'    the focus of Tab (no pointer drawn)           null     nothing yet
//
// Who takes over:
//   - a controller: any button, the cross, a stick beyond its dead zone (padUsed, from resources/js/pad/index.js);
//   - the mouse: a click, or a REAL move: the pointer is at least 12 px (straight line) away from where it was in the last 600 ms.
//     A tremor (a table that shakes, a hand resting on the mouse) moves back and forth around one point and never gets that far,
//     however long it lasts; a slow deliberate move gets there (60 px/s: ~200 ms), a normal or fast one at once (audit §10: the former
//     rule, 24 px travelled within 250 ms, ignored the slow moves of a player who wanted the hand back);
//   - the keyboard: the arrows and Tab (keysUsed, tabUsed). Letters typed in a field never change the device;
//   - a finger: a touch.
// A change never cuts what the player is doing: while something is held (a stroke with the paw, a mouse button down), the new device
// waits until it is released, then takes over at once. Only real events count (`isTrusted`): the paw itself sends mouse events.
//
// Also here, because it is about the hand and not about a screen: a key held down never repeats a confirmation (the system repeats
// Enter and Space on a button: the list of the rooms opened and closed in a loop, audit R7). Only directions repeat.
const AWAY = 12;                 // px away (straight line) from a recent position...
const WINDOW = 600;              // ...of the last 600 ms, for the mouse to take over

let instance = null;

export function createDevices({ holding = () => false } = {}) {
  if (instance) { if (holding) instance.setHolding(holding); return instance; }
  let isHolding = holding;
  let pointer = null;
  let pending = null;
  let mouseDown = false;
  let trail = [];                // recent positions of the mouse: [time, x, y]
  const listeners = new Set();
  const html = document.documentElement;

  function set(p) {
    const was = pointer;
    pointer = p; pending = null; trail = [];
    if (p) html.dataset.input = p; else delete html.dataset.input;
    if (p !== was) listeners.forEach((f) => f(p, was));
  }
  /** A device asks for the hand. It waits while something is held by the other one. */
  function want(p) {
    if (p === pointer) { pending = null; return; }
    if (isHolding() || (mouseDown && p !== 'mouse')) { pending = p; return; }
    set(p);
  }
  /** Something was released: a device that was waiting takes over now. */
  function settle() { if (pending && !isHolding() && !mouseDown) set(pending); }

  const onMove = (e) => {
    if (!e.isTrusted || e.pointerType !== 'mouse' || pointer === 'mouse') return;
    const now = e.timeStamp;
    trail = trail.filter(([t]) => now - t <= WINDOW);
    if (trail.some(([, x, y]) => Math.hypot(e.clientX - x, e.clientY - y) >= AWAY)) { want('mouse'); return; }
    trail.push([now, e.clientX, e.clientY]);
  };
  const onDown = (e) => {
    if (!e.isTrusted) return;
    if (e.pointerType === 'mouse') mouseDown = true;
    want(e.pointerType === 'mouse' ? 'mouse' : 'touch');
  };
  const onUp = (e) => { if (!e.isTrusted) return; if (e.pointerType === 'mouse') mouseDown = false; settle(); };
  // a held Enter / Space on a button: the first press acts, the repeats of the system do nothing
  const onKey = (e) => {
    if (!e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
    const t = e.target;
    if (t?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
    if (t?.closest?.('button, a[href], [role="button"], summary')) { e.preventDefault(); e.stopImmediatePropagation(); }
  };
  document.addEventListener('pointermove', onMove, { capture: true, passive: true });
  document.addEventListener('pointerdown', onDown, { capture: true, passive: true });
  document.addEventListener('pointerup', onUp, { capture: true, passive: true });
  document.addEventListener('pointercancel', onUp, { capture: true, passive: true });
  window.addEventListener('keydown', onKey, true);

  instance = {
    get pointer() { return pointer; },
    get pending() { return pending; },
    setHolding(fn) { isHolding = fn; },
    /** The controller was used (a button, a stick pushed). */
    padUsed() { want('pad'); },
    /** The arrows of the keyboard moved the paw or the selection. */
    keysUsed() { want('keys'); },
    /** Tab moved the focus (the paw goes away: the object reached lights up instead). */
    tabUsed() { want('tab'); },
    /** The paw is moved by the controller or the keyboard. */
    get paw() { return pointer === 'pad' || pointer === 'keys'; },
    /** The controller is gone: it points no more. */
    padGone() { if (pointer === 'pad' || pending === 'pad') set(null); },
    settle,
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
    destroy() {
      document.removeEventListener('pointermove', onMove, true); document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('pointerup', onUp, true); document.removeEventListener('pointercancel', onUp, true);
      window.removeEventListener('keydown', onKey, true);
      instance = null;
    },
  };
  return instance;
}

/** The state, for any module (null before resources/js/pad/ has started it). */
export const devices = () => instance;
