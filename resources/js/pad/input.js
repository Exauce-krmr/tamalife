// Reading the controllers, with Gamepads.js (npm `gamepads`): the library polls the Gamepad API, follows the pads that come and go, and
// sends the edges of the buttons (buttonpress / buttonrelease) and the moves of the sticks. This file only adds what the game needs:
//   - ONE loop for the whole page, and only while useful: it runs while at least one pad is known AND the page is shown, and stops by
//     itself when the last pad leaves (the library's own endless loop, Gamepads.start(), is not used: we call Gamepads.poll());
//   - several pads: the one used last is the ACTIVE one (a press, or a stick pushed past half way); the others are ignored;
//   - a pad that leaves and comes back is a new pad: a button already held at that moment is not a press (the library starts from the
//     values it finds);
//   - each frame, onFrame(controls, now, info, edges): the logical controls (map.js read) and the buttons pressed / released since the
//     last frame, by their name in the game (a, b, lb...).
// The browser exposes a pad only after a first press on it (privacy rule of the browsers). If the API is missing or refused (old
// browser, permissions policy), `supported` is false and nothing else happens.
import Gamepads from 'gamepads';
import { read, familyOf, BUTTONS } from './map.js';

const ACTIVITY = 0.5;
/** Index of a button (W3C standard places; most other pads use the same order for the first sixteen) -> its name in the game. */
const NAME_OF = BUTTONS;
// the two sticks (axes 0-1 and 2-3). The library keys its listeners by THIS array: the same one must be given to add and to remove.
const LEFT_STICK = [0, 1];
const RIGHT_STICK = [2, 3];

export function createPadInput({ onConnect = () => {}, onDisconnect = () => {}, onActive = () => {}, onFrame = () => {} } = {}) {
  let supported = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function' && Gamepads.supported;
  let raf = 0;
  let activeIndex = null;
  let frames = 0;                   // frames read (the tests check that there is only one loop)
  let edges = { pressed: new Set(), released: new Set() };
  const pads = new Map();           // index -> the library's Gamepad

  const info = (pad) => ({ index: pad.gamepad.index, id: pad.gamepad.id, family: familyOf(pad.gamepad.id), standard: pad.getMapping() === 'standard' });

  function activate(pad) {
    const index = pad.gamepad.index;
    if (index === activeIndex) return;
    activeIndex = index;
    edges = { pressed: new Set(), released: new Set() };   // what the previous pad did is forgotten
    onActive(info(pad), read(pad.gamepad));
  }

  const handlers = new Map();       // the library's Gamepad -> our listeners on it (removed by destroy: a new reader starts clean)

  function onPadConnect(e) {
    const pad = e.gamepad;
    if (handlers.has(pad)) return;
    pads.set(pad.gamepad.index, pad);
    pad.joystickDeadzone = ACTIVITY;                        // (only to wake a pad up: the paw has its own round dead zone, stick.js)
    const h = {
      press: (ev) => {
        if (pad.gamepad.index !== activeIndex) activate(pad);
        const name = NAME_OF[ev.index]; if (name) edges.pressed.add(name);
      },
      release: (ev) => {
        if (pad.gamepad.index !== activeIndex) return;
        const name = NAME_OF[ev.index]; if (name) edges.released.add(name);
      },
      wake: (ev) => { if (ev.horizontalValue || ev.verticalValue) activate(pad); },
    };
    handlers.set(pad, h);
    pad.addEventListener('buttonpress', h.press);
    pad.addEventListener('buttonrelease', h.release);
    pad.addEventListener('joystickmove', h.wake, LEFT_STICK);
    pad.addEventListener('joystickmove', h.wake, RIGHT_STICK);
    onConnect(info(pad));
    if (activeIndex === null) activate(pad);
  }
  function forgetPad(pad) {
    const h = handlers.get(pad); if (!h) return;
    pad.removeEventListener('buttonpress', h.press);
    pad.removeEventListener('buttonrelease', h.release);
    pad.removeEventListener('joystickmove', h.wake, LEFT_STICK);
    pad.removeEventListener('joystickmove', h.wake, RIGHT_STICK);
    handlers.delete(pad);
  }
  function onPadDisconnect(e) {
    const pad = e.gamepad; const index = pad.gamepad.index;
    forgetPad(pad);
    pads.delete(index);
    if (activeIndex === index) { activeIndex = null; const next = pads.values().next().value; if (next) activate(next); }
    onDisconnect({ index, id: pad.gamepad.id, family: familyOf(pad.gamepad.id), left: pads.size });
  }

  function poll() {
    try { Gamepads.poll(); } catch (error) { supported = false; stop(); }   // SecurityError (permissions policy): not supported
  }

  let empty = 0;                    // frames in a row without any pad (the first frames after a gamepadconnected may still see none)
  function frame(now) {
    raf = 0;
    if (document.hidden) return;                          // started again by visibilitychange
    poll();
    if (!pads.size) { if (++empty < 30) raf = requestAnimationFrame(frame); return; }   // nothing left: the loop ends here
    empty = 0;
    const pad = pads.get(activeIndex);
    frames += 1;
    if (pad) { const e = edges; edges = { pressed: new Set(), released: new Set() }; onFrame(read(pad.gamepad), now, info(pad), e); }
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (raf || !supported || document.hidden) return;
    raf = requestAnimationFrame(frame);
  }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  // the browser's own events only wake the loop up: the pad is read at the next frame, never inside the event (a pad that arrives with
  // a button already held is then known WITH it held: not a press). Some browsers never send them: the polling sees the pads anyway.
  const onConnected = () => { start(); };
  const onDisconnected = () => { poll(); };
  const onVisible = () => { if (document.hidden) stop(); else { poll(); start(); } };

  if (supported) {
    Gamepads.addEventListener('connect', onPadConnect);
    Gamepads.addEventListener('disconnect', onPadDisconnect);
    window.addEventListener('gamepadconnected', onConnected);
    window.addEventListener('gamepaddisconnected', onDisconnected);
    document.addEventListener('visibilitychange', onVisible);
    Object.values(Gamepads.gamepads).forEach((pad) => onPadConnect({ gamepad: pad }));   // pads the library already follows
    poll(); start();                                      // a pad already known to the browser (used on a previous page)
  }

  return {
    get supported() { return supported; },
    get running() { return !!raf; },
    get connected() { return pads.size; },
    get frames() { return frames; },
    destroy() {
      stop();
      [...handlers.keys()].forEach(forgetPad);
      Gamepads.removeEventListener('connect', onPadConnect);
      Gamepads.removeEventListener('disconnect', onPadDisconnect);
      window.removeEventListener('gamepadconnected', onConnected);
      window.removeEventListener('gamepaddisconnected', onDisconnected);
      document.removeEventListener('visibilitychange', onVisible);
    },
  };
}
