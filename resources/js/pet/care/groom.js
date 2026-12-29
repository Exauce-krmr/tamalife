// Grooming, in the room, on the real pet. "Nettoyer" does not press a button for the pet: the player brushes it.
//
//   1. the pet comes to the front of the rug; spots of dirt show on its body (resources/js/pet/care/dirt.js: random places,
//      inside the body of its species, as many as it is dirty)
//   2. a brush follows the hand (mouse button held, or a finger on the pet): rubbing a spot wears it away little by little
//      (soap bubbles rise), the pet closes its eyes and leans into the brush in the manner of its species
//   3. when the last spot is gone the pet shows it is clean (the usual "clean" animation) and ONLY THEN the browser asks the
//      server for the action: the server decides what it gives (cleanliness, soap used, coins...), exactly as the old button did.
//      A session that is stopped (cross, Escape) asks for nothing and changes nothing.
// The brush never changes any number by itself: it is the picture of the gesture.
import { refreshIcons } from '../../shared/icons.js';
import * as backStack from '../../ui/back.js';
import { reducedMotion } from '../../shared/motion.js';

const BRUSH = `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="19" y="2" width="10" height="26" rx="5" fill="#c58a50" stroke="#a9724a" stroke-width="2"/><rect x="10" y="26" width="28" height="12" rx="4" fill="#6bbfb0" stroke="#26756a" stroke-width="2"/><path d="M14 38V44M20 38V45M26 38V45M32 38V44M36 38V43" stroke="#f3e4cf" stroke-width="2.5" stroke-linecap="round"/></svg>`;

export function createGroom({ frame, petElement, petView, onDone, onCancel }) {
  let tool = { key: 'brush', art: BRUSH };         // the tool in hand (pet/care/groom-feel.js knows how each species feels it)
  let progress = null; let total = 1; let lastRub = 0;
  let layer = null; let brush = null; let spots = []; let pressed = false; let last = null; let lastBubble = 0; let active = false; let finished = false;
  let layerWatch = null;            // keeps the touch layer over the pet when the room changes size
  /** The touch layer covers the pet (and a margin) only: the page scrolls normally everywhere else. */
  function placeLayer() {
    if (!layer) return;
    const f = frame.getBoundingClientRect(); const r = petElement.getBoundingClientRect();
    layer.style.cssText = `left:${r.left - f.left - r.width * 0.2}px;top:${r.top - f.top - r.height * 0.3}px;width:${r.width * 1.4}px;height:${r.height * 1.45}px`;
  }
  const reduced = () => reducedMotion();

  const rel = (x, y) => { const f = frame.getBoundingClientRect(); return { x: x - f.left, y: y - f.top }; };
  const center = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: Math.max(8, r.width / 2) }; };

  function bubble(x, y) {
    if (reduced() || Date.now() - lastBubble < 90) return;
    lastBubble = Date.now();
    const b = document.createElement('span');
    b.className = 'groom-bubble';
    const p = rel(x, y);
    const size = 10 + Math.random() * 14;
    b.style.cssText = `left:${p.x + (Math.random() - 0.5) * 30}px;top:${p.y - 10}px;width:${size}px;height:${size}px`;
    frame.appendChild(b);
    setTimeout(() => b.remove(), 900);
  }

  function moveBrush(e) {
    if (!brush) return;
    const p = rel(e.clientX, e.clientY);
    const lift = e.pointerType === 'touch' ? 62 : 6;          // a finger must not hide the brush: it floats above it
    brush.style.transform = `translate(${p.x - 24}px, ${p.y - 44 - (lift - 6)}px) rotate(${pressed ? -12 : 0}deg)`;
    brush.hidden = false;
  }

  /** Rubbing: the distance travelled over a spot wears it away (about seven times its width in total). */
  function rub(e) {
    // The brush floats above a finger (see moveBrush): the part that works is the tip of the brush, not the finger
    const tip = { x: e.clientX, y: e.clientY + (e.pointerType === 'touch' ? -52 : 4) };
    const prev = last;
    const moved = last ? Math.hypot(tip.x - last.x, tip.y - last.y) : 0;
    last = tip;
    const pet = petElement.getBoundingClientRect();
    const onPet = tip.x > pet.left - 10 && tip.x < pet.right + 10 && tip.y > pet.top - 10 && tip.y < pet.bottom + 10;
    if (onPet) petView.groomRelax(Math.max(-1, Math.min(1, (tip.x - (pet.left + pet.width / 2)) / (pet.width / 2))));
    if (!moved) return;
    const nowMs = Date.now();
    if (onPet && prev) petView.groomFeel({ tool: tool.key, dx: tip.x - prev.x, dy: tip.y - prev.y, speed: moved / Math.max(1, nowMs - (lastRub || nowMs - 16)), region: (tip.y - pet.top) / pet.height < 0.45 ? 'head' : 'body' });
    lastRub = nowMs;
    spots.forEach((s) => {
      if (s.done) return;
      const c = center(s.el);
      // the brush works around its tip, the finger is above it on a touch screen, so the point tested is the pointer itself
      if (Math.hypot(tip.x - c.x, tip.y - c.y) > c.r + 22) return;
      s.amount -= moved / Math.max(110, c.r * 2 * 7);
      bubble(tip.x, tip.y);
      if (progress) progress.style.width = `${Math.round(100 * (1 - spots.reduce((a, o) => a + (o.done ? 0 : Math.max(0, o.amount)), 0) / total))}%`;
      if (s.amount <= 0) {
        s.done = true;
        s.el.setAttribute('display', 'none');
        for (let i = 0; i < 3; i++) bubble(c.x, c.y);
        remaining -= 1;
        if (remaining <= 0) finish();
      } else {
        s.el.setAttribute('opacity', (0.92 * s.amount + 0.08).toFixed(2));
        s.el.setAttribute('r', (s.r0 * (0.4 + 0.6 * s.amount)).toFixed(1));
      }
    });
  }
  let remaining = 0;

  function cleanup() {
    active = false;
    layerWatch?.disconnect(); layerWatch = null;
    layer?.remove(); brush?.remove(); frame.querySelector('.groom-exit')?.remove(); frame.querySelector('.groom-progress')?.remove(); progress = null;
    layer = brush = null;
  }

  async function finish() {
    if (finished) return;
    finished = true;
    pressed = false;
    await new Promise((r) => setTimeout(r, reduced() ? 100 : 500));
    cleanup();
    petView.groomEnd(true);
    onDone();
  }

  function cancel() {
    if (!active) return;
    cleanup();
    petView.groomEnd(false);
    onCancel();
  }
  // Escape / B (the stack of « back »): the brushing stops cleanly, nothing is cleaned
  backStack.layer({ name: 'brossage', rank: backStack.RANK.ACTIVITY, isOpen: () => active, close: () => cancel() });

  /** Starts the session. Resolves false if the pet cannot be groomed now. */
  async function start(chosen = null) {
    if (active) return false;
    if (chosen) tool = chosen;
    if (!(await petView.groomStart())) return false;
    spots = [...petElement.querySelectorAll('.dirt circle')].map((el) => ({ el, amount: 1, done: false, r0: +el.getAttribute('r') }));
    if (!spots.length) { petView.groomEnd(true); onDone(); return true; }
    remaining = spots.length; total = spots.length; active = true; finished = false;

    // The touch layer covers the pet (and a margin) only: the page scrolls normally everywhere else
    layer = document.createElement('div');
    layer.className = 'groom-layer';
    placeLayer();
    // if the room changes size meanwhile (a phone turned, the room that stops panning), the layer follows the pet
    layerWatch?.disconnect();
    layerWatch = new ResizeObserver(() => requestAnimationFrame(placeLayer));
    layerWatch.observe(frame);
    frame.appendChild(layer);
    brush = document.createElement('div');
    brush.className = 'groom-brush'; brush.innerHTML = tool.art; brush.hidden = true;
    frame.appendChild(brush);
    const exit = document.createElement('button');
    exit.type = 'button'; exit.className = 'groom-exit'; exit.setAttribute('aria-label', 'Arrêter le toilettage'); exit.dataset.tip = 'Arrêter : rien n\'est dépensé, rien ne change';
    exit.innerHTML = '<i data-lucide="x"></i><span>Arrêter</span>';
    exit.addEventListener('click', cancel);
    frame.appendChild(exit);
    const bar = document.createElement('div');                        // how much is clean already
    bar.className = 'groom-progress'; bar.setAttribute('aria-hidden', 'true'); bar.innerHTML = '<i></i>';
    frame.appendChild(bar); progress = bar.firstElementChild;
    refreshIcons();
    document.dispatchEvent(new CustomEvent('groom:started'));

    layer.addEventListener('pointerdown', (e) => { pressed = true; last = { x: e.clientX, y: e.clientY }; try { layer.setPointerCapture(e.pointerId); } catch (error) { /* gone */ } moveBrush(e); });
    layer.addEventListener('pointermove', (e) => { moveBrush(e); if (pressed) rub(e); });
    const up = (e) => { pressed = false; last = null; petView.groomUnrelax(); try { layer.releasePointerCapture(e.pointerId); } catch (error) { /* gone */ } };
    layer.addEventListener('pointerup', up);
    layer.addEventListener('pointercancel', up);
    // the window loses the focus while the brush rubs: it is lifted (the button coming up elsewhere is never heard)
    const lift = () => { if (pressed && active) up({ pointerId: undefined }); };
    window.addEventListener('blur', lift);
    document.addEventListener('visibilitychange', () => { if (document.hidden) lift(); });
    layer.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pressed) brush.hidden = true; });
    return true;
  }

  return { start, cancel, isActive: () => active };
}
