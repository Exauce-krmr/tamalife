// The keyboard of the game (docs/conception/refonte-experience.md §3.4, step 3): to write a pseudo, a password or a name WITH A CONTROLLER (a
// real keyboard types; a phone uses its own keyboard, unless the player asks for this one). AZERTY, three planes of the same shape:
// small letters, capitals (⇧ or LB), digits and signs (123 or RB).
//
//   who opens it   the context of writing (resources/js/ui/text-entry.js): a field chosen with the controller, or the one discreet
//                  choice « Écrire avec le clavier de TamaLife » on a phone. Never a key in each field.
//   built ONCE     the keys are created once and only their labels change (a plane, the capitals): it is never destroyed or rebuilt,
//                  not when a key is pressed, not when the field changes, so it cannot blink
//   the field      keeps the real focus: its caret stays visible, a real keyboard still types in it; on a phone the keyboard of the
//                  system is held back while this one is open (inputmode none): never two keyboards
//   the keys       a mouse or a finger tap them; the controller walks them in a grid (left / right loop on the row, up / down keep
//                  the column; up from the first row leaves the keyboard for the form above) and the key chosen carries the pastille
//   Valider        the next field (the keyboard stays), the form sent from the last one
//   ⌫ / X          erase the letter before the caret
//   B / Escape     close the keyboard (the field keeps its text): a layer of the stack of « back » (resources/js/ui/back.js)
// Nothing typed is ever written anywhere else than in the field (no log, no storage).
import { layer, RANK } from './back.js';
import * as pastille from './selection.js';
import { reducedMotion } from '../shared/motion.js';

// the three planes have the same shape (the same keys in the same places): only their labels change
const ROWS = {
  lower: [
    ['a', 'z', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
    ['q', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm'],
    ['shift', 'w', 'x', 'c', 'v', 'b', 'n', '_', '-', 'back'],
    ['plane', '.', '@', 'space', 'enter'],
  ],
  signs: [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
    ['!', '?', '#', '&', '*', '+', '=', '/', ':', "'"],
    ['shift', '(', ')', ',', ';', '%', '€', '_', '-', 'back'],
    ['plane', '.', '@', 'space', 'enter'],
  ],
};
const WIDE = [[], [], { 0: 1.3, 9: 1.3 }, { 0: 1.6, 3: 4.2, 4: 2.6 }];
// the shortcut of the controller on a key: a small pill on it, only while the controller has the hand (no line of help anywhere)
const PAD_KEY = { shift: 'lb', plane: 'rb', back: 'x', enter: 'menu' };
const TEXT_FIELDS = 'input[type="text"], input[type="password"], input:not([type]), input[type="email"], input[type="search"]';

let root = null;
let keys = [];               // keys[row][col] = the button
let field = null;            // the input written in
let plane = 'lower';
let caps = false;            // the capitals, for one letter
let picked = null;           // [row, col] of the key chosen by the controller (null: the controller is on the form, or none)
let column = null;           // the remembered horizontal place, while going up and down
let shown = false;
let glyph = () => '';        // the symbol of a button of the controller in use (given by resources/js/pad/)
const listeners = new Set();
const reduced = () => reducedMotion();

const keyOf = (r, c) => ROWS[plane][r][c];
const labelOf = (k) => ({ shift: '⇧', back: '⌫', plane: plane === 'lower' ? '123' : 'abc', space: '', enter: 'Valider' }[k] ?? (caps ? k.toUpperCase() : k));
const ariaOf = (k) => ({ shift: 'Majuscules', back: 'Effacer', plane: plane === 'lower' ? 'Chiffres et signes' : 'Lettres', space: 'Espace', enter: 'Valider' }[k] ?? null);

function build() {
  if (root) return;
  root = document.createElement('div');
  root.id = 'vkb';
  root.className = 'vkb';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Clavier du jeu');
  root.hidden = true;
  root.dataset.padSkip = '';               // (its keys are walked by the keyboard itself, never by the focus of the page)
  keys = ROWS.lower.map((row, r) => {
    const line = document.createElement('div');
    line.className = 'vkb-row';
    root.appendChild(line);
    return row.map((k, c) => {
      const b = document.createElement('button');
      b.type = 'button'; b.tabIndex = -1; b.className = 'vkb-key';
      b.dataset.r = r; b.dataset.c = c;
      b.style.setProperty('--w', WIDE[r][c] ?? 1);
      line.appendChild(b);
      return b;
    });
  });
  document.body.appendChild(root);
  // a mouse or a finger taps a key: the field keeps its focus (and the phone does not open its own keyboard)
  root.addEventListener('pointerdown', (e) => { if (e.target.closest('.vkb-key')) e.preventDefault(); });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.vkb-key');
    if (!b) return;
    hit(keyOf(+b.dataset.r, +b.dataset.c));
  });
  // the end of the slide down: hidden for good (the state decides, never a delay)
  root.addEventListener('transitionend', (e) => { if (e.target === root && !shown) root.hidden = true; });
  labels();
}

/** Writes the labels of the current plane on the keys that exist (nothing is created or removed). */
function labels() {
  keys.forEach((row, r) => row.forEach((b, c) => {
    const k = keyOf(r, c);
    const special = k.length > 1 && !/^\d$/.test(k);
    b.dataset.key = k;
    b.classList.toggle('is-special', special);
    b.classList.toggle('is-enter', k === 'enter');
    b.classList.toggle('is-on', k === 'shift' && caps);
    b.classList.toggle('is-quiet', k === 'shift' && plane !== 'lower');      // (no capitals among the signs)
    const pill = PAD_KEY[k] ? `<span class="vkb-pill" aria-hidden="true">${glyph(PAD_KEY[k])}</span>` : '';
    b.innerHTML = `<span class="vkb-label">${labelOf(k)}</span>${pill}`;
    const name = ariaOf(k);
    if (name) b.setAttribute('aria-label', name); else b.removeAttribute('aria-label');
  }));
}
function emit() { listeners.forEach((fn) => fn(isOpen())); }

/** Writes in the field at the caret (or replaces the selected text), within its maxlength, as a real key would. */
function insert(text) {
  if (!field) return;
  const max = field.maxLength > 0 ? field.maxLength : Infinity;
  const v = field.value;
  const s = field.selectionStart ?? v.length;
  const e = field.selectionEnd ?? s;
  if (v.length - (e - s) + text.length > max) return;
  field.value = v.slice(0, s) + text + v.slice(e);
  field.setSelectionRange(s + text.length, s + text.length);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}
function erase() {
  if (!field) return;
  const v = field.value;
  let s = field.selectionStart ?? v.length;
  const e = field.selectionEnd ?? s;
  if (s === e) { if (s === 0) return; s -= 1; }
  field.value = v.slice(0, s) + v.slice(e);
  field.setSelectionRange(s, s);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

/** The fields of the form that can be written in, in order. */
const fieldsOf = (form) => [...(form?.querySelectorAll(TEXT_FIELDS) ?? [])].filter((el) => !el.disabled && el.getClientRects().length);

function validate() {
  const form = field?.form;
  const list = fieldsOf(form);
  const next = list[list.indexOf(field) + 1];
  if (next) { retarget(next, { focus: true }); return; }
  const f = field;
  close();
  if (form) { if (form.requestSubmit) form.requestSubmit(); else form.submit(); }
  else f?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
}

function hit(k) {
  if (!field) return;
  if (k === 'shift') { if (plane === 'lower') { caps = !caps; labels(); } return; }
  if (k === 'plane') { setPlane(plane === 'lower' ? 'signs' : 'lower'); return; }
  if (k === 'back') { erase(); return; }
  if (k === 'space') { insert(' '); return; }
  if (k === 'enter') { validate(); return; }
  insert(caps ? k.toUpperCase() : k);
  if (caps) { caps = false; labels(); }
}
function setPlane(p) { plane = p; caps = false; labels(); }

export function isOpen() { return !!root && shown && !!field; }
export const current = () => (isOpen() ? field : null);
export const keysChosen = () => isOpen() && picked !== null;

function holdBack(input) {
  if (!('vkbMode' in input.dataset)) input.dataset.vkbMode = input.getAttribute('inputmode') ?? '';
  input.setAttribute('inputmode', 'none');
  input.closest('.field')?.classList.add('is-writing');
}
function giveBack(input) {
  const mode = input.dataset.vkbMode;
  if (mode) input.setAttribute('inputmode', mode); else input.removeAttribute('inputmode');
  delete input.dataset.vkbMode;
  input.closest('.field')?.classList.remove('is-writing');
}

/** The field written in changes; the keyboard stays as it is (never closed and opened again). */
export function retarget(input, { focus = false } = {}) {
  if (!input?.matches?.(TEXT_FIELDS) || input === field) { if (focus) input?.focus({ preventScroll: true }); return; }
  if (field) giveBack(field);
  field = input;
  holdBack(field);
  if (focus || document.activeElement !== field) field.focus({ preventScroll: true });
  const end = field.value.length;
  try { field.setSelectionRange(end, end); } catch (e) { /* (a field without a caret) */ }
  if (shown) emit();                       // (during an opening, the opening tells it once, when the keyboard is really there)
}

/** Opens the keyboard on a field (it slides up). `withKeys`: the controller is on the keys at once (else it stays on the form). */
export function open(input, { withKeys = false } = {}) {
  if (!input?.matches?.(TEXT_FIELDS)) return;
  build();
  retarget(input);
  plane = 'lower'; caps = false; labels();
  if (!shown) {
    shown = true;
    root.hidden = false;
    document.documentElement.classList.add('has-vkb');
    document.documentElement.style.setProperty('--vkb-h', `${root.offsetHeight}px`);
    void root.offsetWidth;                                           // (the slide starts from below)
    root.classList.add('is-shown');
  }
  if (withKeys) chooseKey(picked ?? [0, 4]); else picked = null;
  emit();
}
export function close() {
  if (!root || !shown) return;
  shown = false;
  root.classList.remove('is-shown');
  if (reduced()) root.hidden = true;                                 // (no slide: at once)
  document.documentElement.classList.remove('has-vkb');
  if (picked) pastille.hide();
  if (field) giveBack(field);
  field = null; picked = null; column = null;
  emit();
}
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function setGlyph(fn) { glyph = fn; if (root) labels(); }

function chooseKey([r, c]) {
  picked = [r, c];
  pastille.show(keys[r][c]);
}

// ---- What the controller does while it is on the keys (resources/js/pad/index.js) ----

/** One step in the grid of the keys. Returns false when « up » leaves the first row (the form above takes the selection). */
export function move(dir) {
  if (!isOpen()) return true;
  if (!picked) { chooseKey([0, 4]); return true; }
  let [r, c] = picked;
  const centre = (el) => { const b = el.getBoundingClientRect(); return b.left + b.width / 2; };
  if (dir.x) {
    const n = keys[r].length;
    c = (c + dir.x + n) % n;
    column = centre(keys[r][c]);
  } else if (dir.y) {
    if (r + dir.y < 0) { leaveKeys(); return false; }
    if (r + dir.y >= keys.length) return true;                       // the last row: nothing below
    if (column === null) column = centre(keys[r][c]);
    r += dir.y;
    c = keys[r].reduce((best, el, i) => (Math.abs(centre(el) - column) < Math.abs(centre(keys[r][best]) - column) ? i : best), 0);
  }
  chooseKey([r, c]);
  return true;
}
/** The controller comes down from the form onto the keys: the key under the place it comes from. */
export function enterKeys(x) {
  if (!isOpen()) return;
  const row = keys[0];
  const c = x == null ? 4 : row.reduce((best, el, i) => {
    const b = el.getBoundingClientRect(); const bb = row[best].getBoundingClientRect();
    return Math.abs(b.left + b.width / 2 - x) < Math.abs(bb.left + bb.width / 2 - x) ? i : best;
  }, 0);
  column = x;
  chooseKey([0, c]);
}
/** The pastille back on the key chosen (the field it writes in was chosen again while the controller is on the keys). */
export function reshow() { if (isOpen() && picked) pastille.show(keys[picked[0]][picked[1]]); }
/** The controller leaves the keys for the form (the keyboard stays open). */
export function leaveKeys() { picked = null; column = null; }
/** The rectangle of the key chosen (where the selection comes from when it leaves the keys). */
export const pickedRect = () => (picked ? keys[picked[0]][picked[1]].getBoundingClientRect() : null);

/** A: the key chosen. */
export function press() {
  if (!isOpen() || !picked) return;
  const el = keys[picked[0]][picked[1]];
  el.classList.add('is-pressed');
  el.addEventListener('animationend', () => el.classList.remove('is-pressed'), { once: true });
  hit(keyOf(picked[0], picked[1]));
}
/** X: erase the letter before the caret. */
export function eraseOne() { if (isOpen()) erase(); }
export const shift = () => { if (isOpen()) { if (plane !== 'lower') setPlane('lower'); caps = !caps; labels(); } };
export const togglePlane = () => { if (isOpen()) setPlane(plane === 'lower' ? 'signs' : 'lower'); };
export const enter = () => { if (isOpen()) validate(); };
/** The caret moves in the text (the right stick). */
export function caret(step) {
  if (!isOpen()) return;
  const p = Math.max(0, Math.min(field.value.length, (field.selectionStart ?? field.value.length) + step));
  field.setSelectionRange(p, p);
}

// Escape and B close it (one layer of the stack of « back »)
layer({ name: 'clavier', rank: RANK.KEYBOARD, isOpen, close });

window.__tamaKeyboard = { open, close, isOpen, move, press, eraseOne, shift, togglePlane, enter, caret, retarget,
  get picked() { return picked; }, get plane() { return plane; }, get node() { return root; }, get field() { return field; } };
