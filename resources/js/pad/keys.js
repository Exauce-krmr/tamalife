// The keyboard moves the paw in the scene (the five rooms and their activities; docs/conception/historique-des-decisions.md). It is the same paw as the
// controller's: the paw does not know who pushes it.
//
//   arrows, WASD    move the paw freely: slow at first (to aim), quickly faster while held; two keys make a diagonal. The keys are
//                   taken by their PLACE on the keyboard (e.code): on a French AZERTY keyboard they are Z Q S D
//   Enter / Space   the touch of the paw: pressed = a click; held = hold (stroke while moving, carry a food, rub with the brush,
//                   pull the knob of the bath, hold the ball then throw it). ONE press when the key goes down, ONE release when it
//                   comes up: the repeats the system sends while a key stays held are ignored
//   Escape          the stack of « back » (resources/js/ui/back.js): lets go of what the paw holds first, else closes the top layer
//   Tab             stays for accessibility: the paw goes away, the object reached lights up, Enter / Space use it
//
// In a PANEL (a list, the menu, the card of the name, a choice, the game of cards) the arrows move the common selector along the
// structure of the panel, as the cross of the controller does (focus.move); Enter, Escape and Tab keep their usual meaning there.
// Nothing is caught while the player types in a field, nor on the pages of the site (the arrows scroll them).
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };
const SLOW = 0.45;           // the tilt of a "stick" at the first moment a key is held (a short tap moves a little, to aim)
const FAST = 1;              // and after RAMP ms: full speed, the keyboard crosses a room in about a second
const RAMP = 500;

export function createKeys({ paw, devices, scene, panel = () => false, move = () => {}, show, press, release, moved = () => {} }) {
  const held = new Map();    // arrow -> since when it is held
  let touchKey = null;       // the key (Enter or Space) that holds the paw down
  const blocked = new Set(); // keys still down after a cancelled gesture: they must come up before they count again
  let raf = 0; let last = 0;
  const typing = (t) => !!t?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]');

  function frame(now) {
    raf = 0;
    if (!scene() || devices.pointer !== 'keys') { held.clear(); return; }
    const dt = last ? Math.min(50, now - last) : 16;
    last = now;
    let x = 0; let y = 0; let since = Infinity;
    held.forEach((t, k) => { x += ARROWS[k][0]; y += ARROWS[k][1]; since = Math.min(since, t); });
    const len = Math.hypot(x, y);
    const m = len ? SLOW + (FAST - SLOW) * Math.min(1, (now - since) / RAMP) : 0;
    paw.update(len ? { x: x / len * m, y: y / len * m, m } : { x: 0, y: 0, m: 0 }, null, dt, now);
    if (len) moved();
    raf = requestAnimationFrame(frame);       // also when nothing is held: what is under the paw may move (the pet walks)
  }
  const run = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };

  function onDown(e) {
    if (!e.isTrusted || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Tab') { if (touchKey) cancel(); devices.tabUsed(); return; }
    if (blocked.has(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (typing(e.target)) return;
    if (!scene()) {
      // a panel: one step of the selector per press (the system repeats a held arrow: the selector walks on)
      if (ARROWS[e.code] && e.key.startsWith('Arrow') && panel()) { e.preventDefault(); e.stopImmediatePropagation(); move({ x: ARROWS[e.code][0], y: ARROWS[e.code][1] }); }
      return;
    }
    if (ARROWS[e.code]) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!held.has(e.code)) held.set(e.code, performance.now());
      devices.keysUsed();
      if (devices.pointer === 'keys') { show(); run(); }
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && paw.shown && devices.paw) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat || touchKey) return;                       // the system repeats a held key: one gesture only
      if (press()) touchKey = e.key;
      return;
    }
    // (Escape: the stack of « back » lets go of what the paw holds, resources/js/pad/index.js)
  }
  function onUp(e) {
    if (!e.isTrusted) return;
    if (blocked.delete(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (ARROWS[e.code]) { if (held.delete(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); } return; }
    if (e.key === touchKey) { e.preventDefault(); e.stopImmediatePropagation(); touchKey = null; release(false); }
  }
  /** The gesture of the keyboard is abandoned (a change of room, Escape, the window lost the focus): no click, the key must come up. */
  function cancel() {
    if (!touchKey) return;
    blocked.add(touchKey); touchKey = null;
    release(true);
  }
  // a key let go while the window had not the focus never comes up: the gesture is let go, nothing goes on by itself
  const onBlur = () => { held.clear(); if (touchKey) { touchKey = null; release(true); } blocked.clear(); };
  window.addEventListener('keydown', onDown, true);
  window.addEventListener('keyup', onUp, true);
  window.addEventListener('blur', onBlur);

  return {
    get holding() { return !!touchKey; },
    get running() { return !!raf; },
    cancel,
    /** The keyboard drives the paw again (it came back in the scene): the loop runs. */
    wake() { if (devices.pointer === 'keys') run(); },
    destroy() { window.removeEventListener('keydown', onDown, true); window.removeEventListener('keyup', onUp, true); window.removeEventListener('blur', onBlur); cancelAnimationFrame(raf); },
  };
}
