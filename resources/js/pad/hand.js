// The hand of the controller: a pointer drawn on the screen, moved with the left stick, that "presses" with the confirm button.
// It sends the SAME Pointer Events as a mouse (pointerType 'mouse', pointerId 1) to what is under it, so every gesture of the game
// works without a second implementation: stroking the pet, brushing it, the six steps of the bath, carrying a food to the board,
// cutting the apple, throwing the ball. While the button is held, the moves go to the element that was pressed (like a captured
// pointer), and a release on the same element is also a click (like a real mouse).
const HAND = `<svg viewBox="0 0 32 32" aria-hidden="true"><g fill="#fffaf1" stroke="#4a3426" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><rect x="9" y="7" width="4.2" height="13" rx="2.1"/><rect x="13.2" y="5" width="4.2" height="15" rx="2.1"/><rect x="17.4" y="6" width="4.2" height="14" rx="2.1"/><rect x="21.6" y="8.5" width="4" height="12" rx="2"/><path d="M9 16.5c-1.8-1.6-4.2-1.4-4.6.4-.3 1.5.8 2.7 2 4l3.2 4.2c1.6 2.1 3.6 3.4 6.6 3.4h2.6c3.8 0 6.8-3 6.8-6.8V15.5H9Z"/></g></svg>`;
const SPEED = 1150;                // pixels per second at full tilt (a slight push moves slowly: the response is curved)

/** options: `art` (another drawing), `className`, `centred` (the drawing is centred on the point that touches, like the paw). */
export function createHand({ art = HAND, className = 'pad-hand', centred = false } = {}) {
  const el = document.createElement('div');
  el.className = className;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = art;
  el.hidden = true;
  let x = innerWidth / 2; let y = innerHeight / 2;
  let pressed = null;              // { target, x, y } while the button is held
  let over = null;                 // the element under the hand (for the hover effects)
  let bounds = null;               // where the point may go (the paw keeps its drawing on screen), by default the whole screen
  const clampX = (v) => Math.max(bounds?.left ?? 2, Math.min(bounds?.right ?? innerWidth - 2, v));
  const clampY = (v) => Math.max(bounds?.top ?? 2, Math.min(bounds?.bottom ?? innerHeight - 2, v));

  const under = () => {
    const t = document.elementFromPoint(x, y);
    return t && !t.closest('.pad-hand') ? t : document.body;
  };
  const send = (type, target, buttons) => {
    const bubbles = type !== 'pointerenter' && type !== 'pointerleave';
    target.dispatchEvent(new PointerEvent(type, {
      bubbles, cancelable: true, composed: true, clientX: x, clientY: y, screenX: x, screenY: y,
      pointerId: 1, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons, pressure: buttons ? 0.5 : 0,
    }));
  };
  function draw() { el.style.transform = centred ? `translate(${x}px, ${y}px)` : `translate(${x - 8}px, ${y - 4}px)`; el.classList.toggle('is-pressed', !!pressed); }

  function hover() {
    const t = under();
    if (t === over) return;
    if (over?.isConnected) { send('pointerout', over, 0); send('pointerleave', over, 0); }
    over = t;
    send('pointerover', t, 0); send('pointerenter', t, 0);
  }

  return {
    el,
    get shown() { return !el.hidden; },
    get pressed() { return !!pressed; },
    get position() { return { x, y }; },
    set bounds(b) { bounds = b; },
    /** Puts the point somewhere without a gesture (a change of room): kept inside its bounds. */
    place(at) { x = clampX(at.x); y = clampY(at.y); if (!el.hidden) { draw(); hover(); } },
    /** Shows the hand at a point (by default where it was, kept inside the screen). */
    show(at) {
      if (!el.isConnected) document.body.appendChild(el);
      if (at) { x = at.x; y = at.y; }
      x = clampX(x); y = clampY(y);
      el.hidden = false; draw(); hover();
    },
    hide() { if (pressed) this.release(true); el.hidden = true; if (over?.isConnected) send('pointerleave', over, 0); over = null; },
    /** Moves the hand by the stick vector {x, y} (already out of its dead zone) for dt milliseconds. */
    move(v, dt) {
      const m = Math.hypot(v.x, v.y);
      if (!m) return;
      const k = SPEED * Math.pow(m, 1.6) / m * (dt / 1000);
      this.moveBy(v.x * k, v.y * k);
    },
    moveBy(dx, dy) {
      x = clampX(x + dx); y = clampY(y + dy);
      draw();
      if (pressed) send('pointermove', pressed.target.isConnected ? pressed.target : under(), 1);
      else { hover(); send('pointermove', under(), 0); }
    },
    press() {
      if (pressed) return;
      const target = under();
      pressed = { target, x, y };
      send('pointerdown', target, 1);
      draw();
    },
    /** Releases the button; `cancel`: the gesture is abandoned (pointercancel, no click). */
    release(cancel = false) {
      if (!pressed) return;
      const p = pressed; pressed = null;
      const target = p.target.isConnected ? p.target : under();
      send(cancel ? 'pointercancel' : 'pointerup', target, 0);
      const now = under();
      if (!cancel && (now === p.target || p.target.contains(now))) {
        p.target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0 }));
      }
      draw();
    },
    destroy() { el.remove(); },
  };
}
