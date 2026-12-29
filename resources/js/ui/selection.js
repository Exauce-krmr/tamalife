// WHAT IS SELECTED (docs/conception/refonte-experience.md §3.2 and §4): ONE sun pastille for the whole game. It lies UNDER the element chosen
// (inside the panel that holds it, below its content), takes its shape, glides from one element to the next, and carries the small
// paw of the game. It never repaints the element: a dark button stays dark, a coral button stays coral, a cream card stays cream (the
// pastille shows around it as a soft sun halo; under a transparent row of a list it fills the row).
//
// Who moves it:
//   - the controller and the arrows of the keyboard: resources/js/pad/focus.js (select / unmark);
//   - Tab: the focus, when the keyboard has the hand;
//   - the mouse, IN A PANEL, by hovering: the same pastille (never a second sign);
//   - a finger: nothing (it touches directly).
// In the scene (the rooms and their activities) there is no pastille: the paw points and the object glows.
import { devices } from '../input/mode.js';
import { reducedMotion } from '../shared/motion.js';

// Where the pastille lies: in the container that gathers the elements one chooses between (a list, a row of cards, the keyboard), so
// that it glides inside it and nothing of the panel covers it. Named containers first; otherwise the nearest ancestor that holds at
// least two choices; at worst the body.
const HOSTS = '.vkb, .room-menu, .site-menu, .entry-panel, .casting-plate';
// what can be chosen in a panel with the mouse (the scene is excluded: its objects glow)
const PICKABLE = 'a[href], button:not(:disabled), [role="button"], input:not([type="hidden"]), select, textarea';
const GLIDE = 160;                        // ms, the pastille glides to the next element
const PAD_SMALL = 5;                      // px, the pastille is a little bigger than the element (a halo around an opaque one)...
const PAD_BIG = 8;                        // ...and a little more around a big card (so that its halo is seen at once)

let pick = null; let paw = null;
let target = null; let host = null;
let glideUntil = 0; let raf = 0; let last = '';
const reduced = () => reducedMotion();

function build() {
  if (pick) return;
  pick = document.createElement('div');
  pick.className = 'pick';
  pick.setAttribute('aria-hidden', 'true');
  paw = document.createElement('span');
  paw.className = 'pick-paw';
  pick.appendChild(paw);
}

function hostOf(el) {
  const named = el.closest(HOSTS);
  if (named) return named;
  for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
    const choices = [...a.querySelectorAll(PICKABLE)].filter((x) => x.getClientRects().length);
    if (choices.length >= 2) return a;
  }
  return document.body;
}

/** Is this element in the scene (a room, an activity), where the paw and the glow are used instead? */
const inScene = (el) => (!!el.closest('.room-frame') && !el.closest('.arena, .room-picker, #dead-overlay')) || el.matches('.creature');   // (the companions of the casting: they step forward and glow)

function place(animate) {
  const r = target.getBoundingClientRect();
  const h = host.getBoundingClientRect();
  const PAD = r.height > 80 ? PAD_BIG : PAD_SMALL;
  const x = r.left - h.left - host.clientLeft + (host === document.body ? window.scrollX : host.scrollLeft) - PAD;
  const y = r.top - h.top - host.clientTop + (host === document.body ? window.scrollY : host.scrollTop) - PAD;
  const w = r.width + PAD * 2; const hgt = r.height + PAD * 2;
  const key = `${Math.round(x)},${Math.round(y)},${Math.round(w)},${Math.round(hgt)}`;
  if (key === last) return;
  last = key;
  pick.classList.toggle('is-gliding', animate && !reduced());
  pick.style.transform = `translate(${x}px, ${y}px)`;
  pick.style.width = `${w}px`; pick.style.height = `${hgt}px`;
  const radius = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 12;
  pick.style.borderRadius = `${Math.min(radius + PAD, hgt / 2)}px`;
  // the paw: beside the element, on the left (on a key of the game keyboard: bottom right)
  pick.classList.toggle('is-key', target.classList.contains('vkb-key'));
  // no room on the left (a button against the edge of the room, which cuts what goes beyond): the paw goes on the right
  const edge = (target.closest('.room-frame') ?? document.documentElement).getBoundingClientRect().left;
  pick.classList.toggle('is-right', r.left - 22 < Math.max(0, edge));
}

/** Each frame while it is shown: it follows its element (a panel that opens, a list that scrolls); it goes when the element goes. */
function follow() {
  raf = 0;
  if (!target) return;
  const gone = !target.isConnected || !target.getClientRects().length || getComputedStyle(target).visibility === 'hidden';
  if (gone) { hide(); return; }
  if (performance.now() > glideUntil) place(false);
  raf = requestAnimationFrame(follow);
}

/** Shows the pastille under an element (glides from where it was when it stays in the same panel). */
export function show(el) {
  if (!el || inScene(el)) { hide(); return; }
  build();
  if (target === el && pick.classList.contains('is-on')) return;          // already there: nothing restarts
  const newHost = hostOf(el);
  const sameHost = newHost === host && pick.isConnected && pick.classList.contains('is-on');
  target?.classList.remove('is-picked');
  target = el; el.classList.add('is-picked');
  if (!sameHost) {
    host = newHost;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.classList.add('pick-host');
    // the LAST child of the container: the rank of every element before it is unchanged (a rule or a script that counts the cards,
    // :nth-child, the delays of [data-anim]...); it is painted after the backgrounds of the container (the room behind the memory
    // game) and below the choices themselves (raised by the rule .pick-host of app.css); it does not move while the selection goes from
    // one choice to another of the same container, so it can glide
    if (pick.parentElement !== host || host.lastElementChild !== pick) host.appendChild(pick);
    last = '';
    pick.classList.remove('is-on');
    place(false);
    void pick.offsetWidth;                                              // (the fade starts from where it already is)
  } else {
    glideUntil = performance.now() + GLIDE + 20;
    place(true);
  }
  pick.classList.add('is-on');
  if (!raf) raf = requestAnimationFrame(follow);
}

/** Hides it (a fade; the next element chosen makes it appear again where it is). */
export function hide() {
  target?.classList.remove('is-picked');
  target = null;
  pick?.classList.remove('is-on');
  if (raf) { cancelAnimationFrame(raf); raf = 0; }
}
export const current = () => target;

// ---- the mouse in a panel: the same pastille follows the hover ----
// (the browser tells « the mouse is over this » BEFORE « the mouse moved »: the element hovered is remembered, and shown as soon as the
// state says the mouse has the hand, never by a delay)
let hovered = null;
const inPanel = (el) => !!el && !inScene(el) && !!el.closest('.room-menu, .site-menu, .who-card, .room-picker, .arena, .pad-help-card, #dead-overlay, .casting-plate, .settings-card');
const mouseHand = () => { const p = devices()?.pointer; return p === 'mouse' || p == null; };
document.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse') return;
  const el = e.target.closest?.(PICKABLE);
  hovered = inPanel(el) ? el : null;
  if (hovered && mouseHand()) show(hovered);
}, true);
let watching = false;
function watchHand() {
  if (watching || !devices()) return;
  watching = true;
  devices().onChange((now) => { if (now === 'mouse' && hovered?.isConnected && hovered.matches(':hover')) show(hovered); });
}
document.addEventListener('pointermove', watchHand, { capture: true, once: true });
// it stays on the last element while the mouse crosses the gaps of the panel, and goes when the mouse leaves the panel
document.addEventListener('pointerout', (e) => {
  if (e.pointerType !== 'mouse' || !mouseHand() || !target || !host) return;
  const to = e.relatedTarget;
  if (!to || !host.contains(to)) { hovered = null; hide(); }
}, true);
// ---- Tab: the focus shows the pastille (only when the keyboard has the hand: a click never draws it) ----
document.addEventListener('focusin', (e) => {
  const mode = devices()?.pointer;
  if ((mode === 'tab' || mode === 'keys') && e.target.matches?.(PICKABLE)) show(e.target);
});
document.addEventListener('focusout', (e) => { if (e.target === target && devices()?.pointer === 'tab') requestAnimationFrame(() => { if (document.activeElement !== target) hide(); }); });
