// Custom tooltips (French, short, state-aware).
//
//   - Any element with a `title` or `data-tip` gets one: the native title is moved to `data-tip` on first contact,
//     so existing labels (zones, dock, doors) work without changing them one by one.
//   - Desktop: appears after a short delay on hover or keyboard focus, never while something is held or dragged.
//   - Touch: a long press (about half a second) shows it for a few seconds and swallows the click that would follow.
//   - `hint(key, target, text)`: a first-contact explanation, shown once ever (localStorage), gone at the first touch.
//   - The bubble never takes pointer events and is placed away from the pet when it can.
const DELAY = 450;
const LONG_PRESS = 520;
const TOUCH_SHOWN = 2800;
const SEEN_KEY = 'tamalife:hints';

let bubble = null;
let current = null;
let timer = 0;
let hideTimer = 0;
let pressTimer = 0;
let swallowClick = false;

const seen = (() => { try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')); } catch (e) { return new Set(); } })();
const remember = (key) => { seen.add(key); try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen])); } catch (e) { /* private mode */ } };

function ensure() {
  if (bubble) return bubble;
  bubble = document.createElement('div');
  bubble.className = 'tip'; bubble.setAttribute('role', 'tooltip'); bubble.id = 'tip'; bubble.hidden = true;
  document.body.appendChild(bubble);
  return bubble;
}

/** Takes the text of an element (and keeps the native title out of the way so there is only one bubble). */
function textOf(el) {
  if (el.hasAttribute('title')) {
    const t = el.getAttribute('title');
    el.removeAttribute('title');
    if (t) el.dataset.tip = t;
  }
  const fn = el.dataset.tipFn && window.__tipTexts?.[el.dataset.tipFn];
  return (fn ? fn(el) : el.dataset.tip) || '';
}

/** Area of the overlap of two rectangles. */
const overlap = (a, b) => (b ? Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) : 0);

/**
 * Chooses where the bubble goes: above, below, to the right or to the left of its target, whichever stays entirely on the screen
 * and hides the least of the pet (and of the target itself); then it is pushed back inside the screen if it still sticks out.
 */
function place(target, className = '') {
  const b = ensure();
  b.className = `tip ${className}`.trim();
  const r = target.getBoundingClientRect();
  const w = b.offsetWidth; const h = b.offsetHeight;
  const vw = document.documentElement.clientWidth; const vh = window.innerHeight;
  const M = 8; const G = 8;
  const pet = target.closest('.room-pet') ? null : document.querySelector('.room-pet .pet-svg')?.getBoundingClientRect();
  const centerX = r.left + r.width / 2 - w / 2; const centerY = r.top + r.height / 2 - h / 2;
  const options = [
    { x: centerX, y: r.top - h - G }, { x: centerX, y: r.bottom + G },
    { x: r.right + G, y: centerY }, { x: r.left - w - G, y: centerY },
  ];
  const toasts = document.querySelector('.toast-stack')?.getBoundingClientRect();
  const cost = (o) => {
    const box = { left: o.x, top: o.y, right: o.x + w, bottom: o.y + h };
    const out = Math.max(0, M - box.left) + Math.max(0, box.right - (vw - M)) + Math.max(0, M - box.top) + Math.max(0, box.bottom - (vh - M));
    return out * 1000 + overlap(box, pet) + overlap(box, r) * 2 + overlap(box, toasts) * 3;
  };
  const best = options.reduce((a, o) => (cost(o) < cost(a) ? o : a));
  const x = Math.max(M, Math.min(vw - w - M, best.x));
  const y = Math.max(M, Math.min(vh - h - M, best.y));
  b.style.left = `${Math.round(x)}px`; b.style.top = `${Math.round(y)}px`;
}

export function show(target, text, className = '') {
  if (!text) return;
  const b = ensure();
  clearTimeout(timer); clearTimeout(hideTimer);
  b.textContent = text; b.hidden = false; b.style.left = '-999px';
  place(target, className);
  b.classList.add('is-on');
  current = target;
  target.setAttribute('aria-describedby', 'tip');
}

export function hide() {
  clearTimeout(timer); clearTimeout(hideTimer);
  if (bubble) { bubble.hidden = true; bubble.classList.remove('is-on'); }
  current?.removeAttribute('aria-describedby');
  current = null;
}

/** First contact: one short sentence next to an element, once for ever, until the first touch anywhere. */
export function hint(key, target, text, { after = 600, lasts = 6000 } = {}) {
  if (!target || seen.has(key)) return;
  // never at the same time as another message: it waits while a notification (the welcome of a new pet, for example) or another
  // bubble is shown, then comes alone; after 15 s of waiting it gives up and will be shown on a later visit
  // (nor behind the screen « Tourne ton téléphone », components/ui/rotate-gate.blade.php: it would be placed for a page not shown)
  const busy = () => (bubble && !bubble.hidden) || !!document.querySelector('.toast-stack .toast') || getComputedStyle(document.querySelector('.rotate-gate') ?? document.body).display === 'flex';
  let waited = 0;
  const attempt = () => {
    if (seen.has(key) || !target.isConnected || target.offsetParent === null) return;
    if (busy()) { waited += 500; if (waited <= 15000) setTimeout(attempt, 500); return; }
    show(target, text, 'is-hint');
    remember(key);
    hideTimer = setTimeout(hide, lasts);
  };
  setTimeout(attempt, after);
}

const targetOf = (e) => e.target.closest?.('[data-tip], [data-tip-fn], [title]');

export function initTips() {
  // the screen turns (a phone from upright to lying): a bubble placed for the other layout would float away from its target
  window.matchMedia('(orientation: portrait)').addEventListener('change', hide);
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    // the paw of the controller says its own short word over the objects of the room and the pet: no second text there
    if (document.documentElement.classList.contains('pad-cursor') && e.target.closest?.('.room-zone, #pet')) return;
    const el = targetOf(e);
    if (!el || el === current) return;
    hide();
    const text = textOf(el);
    if (!text) return;
    timer = setTimeout(() => show(el, textOf(el)), DELAY);
  });
  document.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse' && targetOf(e)) hide(); });
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') { hide(); return; }
    hide();
    const el = targetOf(e);
    clearTimeout(pressTimer);
    if (!el || !textOf(el)) return;
    pressTimer = setTimeout(() => {
      swallowClick = true; show(el, textOf(el)); hideTimer = setTimeout(hide, TOUCH_SHOWN);
      setTimeout(() => { swallowClick = false; }, 900);
    }, LONG_PRESS);
  }, true);
  const cancelPress = () => clearTimeout(pressTimer);
  document.addEventListener('pointerup', cancelPress, true);
  document.addEventListener('pointercancel', cancelPress, true);
  document.addEventListener('scroll', hide, true);
  document.addEventListener('click', (e) => { if (swallowClick) { e.stopPropagation(); e.preventDefault(); swallowClick = false; } }, true);
  // (a selection made with a controller shows its tip too: the pad has no hover, the tip is how it learns what a thing does)
  document.addEventListener('focusin', (e) => { const el = targetOf(e); if (el && (e.target.matches?.(':focus-visible') || document.documentElement.classList.contains('pad-active'))) show(el, textOf(el)); });
  document.addEventListener('focusout', hide);
  // « back » (Escape, B) hides a tooltip too, but a tooltip is not a layer: the same press also closes what is open
  document.addEventListener('tama:back', hide);
}
