// WHERE ONE WRITES (docs/conception/refonte-experience.md §3.4, step 3): the context of writing decides when the keyboard of the game is there.
// It is a STATE of the form, not a reaction to each focus / blur:
//   - the controller chooses a field of a form  -> the keyboard slides up, the controller is on its keys at once (writing now);
//   - the selection goes to another field, or to a button of the same form -> the keyboard stays (it only writes elsewhere);
//   - B / Escape (the stack of « back »)         -> the keyboard slides down, the field stays chosen; choosing a field again opens it;
//   - the form is left (another page, the step of the adoption changes) -> the keyboard goes;
//   - another device takes the hand (mouse, keyboard, finger) -> the keyboard goes, gently; a real keyboard types, a phone uses its own;
//   - on a phone, ONE discreet choice « Écrire avec le clavier de TamaLife » under the form gives this keyboard instead (never both).
// It also places the form and the keyboard as ONE block (no jump of the page): the form glides to where the block is centred, the
// keyboard slides up under it; the field written in is always visible above the keyboard.
import * as vkb from './vkeyboard.js';
import { devices } from '../input/mode.js';

const FORMS = '.entry-stack, .casting-plate, .settings-card';
const TEXT = 'input[type="text"], input[type="password"], input:not([type]), input[type="email"], input[type="search"]';
const GAP = 10;                      // px between the form and the keyboard
const MARGIN = 12;                   // px kept free at the top of the screen
const OPTIN = 'tama:vkb-touch';      // the player chose the keyboard of the game on a phone (for the visit)

let formOf = null;                   // the form the keyboard serves
let watching = 0;
const chosenOnTouch = () => { try { return sessionStorage.getItem(OPTIN) === '1'; } catch (e) { return false; } };
const mode = () => devices()?.pointer;

/** The form and the keyboard as one block: the lift of the form (a transform, so the page never reflows) and the top of the keyboard. */
function compose() {
  if (!formOf || !vkb.isOpen()) return;
  const kh = document.getElementById('vkb').offsetHeight;
  // (the lift really applied at this instant, read from the transform: the form may be gliding right now, so its target is not it)
  const t = getComputedStyle(formOf).transform;
  const lift = t && t !== 'none' ? new DOMMatrixReadOnly(t).m42 : 0;
  const r = formOf.getBoundingClientRect();
  const top0 = r.top - lift;                                      // where the form is without its lift
  let top = Math.max(MARGIN, (innerHeight - (r.height + GAP + kh)) / 2);
  let kbTop = top + r.height + GAP;
  let move = top - top0;
  if (kbTop + kh > innerHeight - 6) {                             // a short screen: the keyboard at the bottom...
    kbTop = innerHeight - kh - 6;
    const field = vkb.current().closest('.field') ?? vkb.current();
    if (formOf.matches('.entry-stack')) {
      // ...and the card fits in the room left above it, and scrolls there: every field stays within reach (never under the keyboard)
      formOf.style.maxHeight = `${Math.round(kbTop - GAP - MARGIN)}px`;
      const r2 = formOf.getBoundingClientRect();
      move = MARGIN - (r2.top - lift);
      field.scrollIntoView({ block: 'nearest' });
    } else {
      // (the plate of the adoption: the field written in just above the keyboard)
      const f = field.getBoundingClientRect();
      move = Math.min(top - top0, kbTop - GAP - (f.bottom - lift));
    }
  }
  formOf.style.setProperty('--lift', `${Math.round(move)}px`);
  document.documentElement.style.setProperty('--vkb-top', `${Math.round(kbTop)}px`);
  // the card already shrunk to the room above the keyboard (by an earlier field) fits there now, so the branch above is skipped:
  // the field chosen must still be brought into sight in it (a phone lying, with a controller: 21 December)
  if (formOf.matches('.entry-stack') && formOf.style.maxHeight) (vkb.current().closest('.field') ?? vkb.current()).scrollIntoView({ block: 'nearest' });
}
function release() {
  if (formOf) { formOf.style.setProperty('--lift', '0px'); formOf.style.maxHeight = ''; }
  document.documentElement.style.removeProperty('--vkb-top');
}

/** While the keyboard is open: the form may disappear (a step of the adoption, a page that leaves) — then the keyboard goes. */
function watch() {
  watching = 0;
  if (!vkb.isOpen()) return;
  const f = vkb.current();
  if (!f?.isConnected || !f.getClientRects().length || !f.closest(FORMS)) { vkb.close(); return; }
  watching = requestAnimationFrame(watch);
}

// the field on which the keyboard was closed on purpose (B, Escape): choosing it again by itself does not reopen it, A does
let dismissed = null;

export function openOn(field, { withKeys }) {
  dismissed = null;
  formOf = field.closest(FORMS);
  formOf?.classList.add('is-composing');
  if (vkb.isOpen()) vkb.retarget(field); else vkb.open(field, { withKeys });
  if (withKeys && !vkb.keysChosen()) vkb.enterKeys(null);
  compose();
  if (!watching) watching = requestAnimationFrame(watch);
}

// The selection lands on something: the controller chose it (tama:select, even on a field that already had the focus), or a finger or
// a mouse focused a field (focusin)
document.addEventListener('tama:select', (e) => chosen(e.target));
document.addEventListener('focusin', (e) => chosen(e.target));
function chosen(t) {
  if (t.closest?.('.vkb')) return;
  const form = t.closest?.(FORMS);
  if (!form) { if (vkb.isOpen()) vkb.close(); return; }          // the selection left the form
  if (!t.matches(TEXT)) { dismissed = null; return; }            // a button of the form: the keyboard stays as it is
  if (t === dismissed) return;                                    // (the selection given back to the field the keyboard was closed on)
  dismissed = null;
  if (vkb.isOpen()) {
    // the field the keys write in, chosen again while the controller is on the keys: the keys keep the selection (one state)
    if (vkb.keysChosen() && vkb.current() === t) { vkb.reshow(); return; }
    vkb.retarget(t); formOf = form; compose(); return;
  }
  const m = mode();
  if (m === 'pad') openOn(t, { withKeys: true });
  else if (m === 'touch' && chosenOnTouch()) openOn(t, { withKeys: false });
}

// Another device takes the hand: the keyboard goes (unless a finger chose it on a phone)
let hooked = false;
function hook() {
  if (hooked || !devices()) return;
  hooked = true;
  devices().onChange((now) => {
    if (!vkb.isOpen()) return;
    if (now === 'pad') return;
    if (now === 'touch' && chosenOnTouch()) return;
    vkb.close();
  });
}
document.addEventListener('pointerdown', hook, { capture: true, once: true });
document.addEventListener('keydown', hook, { capture: true, once: true });
window.addEventListener('gamepadconnected', hook, { once: true });

// The keyboard closes (B, Escape, the form left, another device): the block comes apart, the form glides back; with the controller the
// field written in keeps the selection (the pastille goes back to it)
vkb.onChange((open) => {
  if (open) return;
  const form = formOf;
  release();
  form?.classList.remove('is-composing');
  formOf = null;
  const f = document.activeElement;
  if (f?.matches?.(TEXT) && f.closest(FORMS)) {
    dismissed = f;                                                // closed on this field: it keeps the selection, the keyboard stays closed
    if (mode() === 'pad') window.__tamaPad?.focus?.select(f);
  }
});
window.addEventListener('resize', () => compose());

// A phone: the one discreet choice under the form. It gives the keyboard of the game instead of the one of the phone (never both),
// for the visit; chosen again, it gives the phone its keyboard back.
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-vkb-optin]');
  if (!b) return;
  const form = b.closest('form') ?? b.closest(FORMS);               // (its own form: two forms may share one card)
  const field = (form?.contains(document.activeElement) && document.activeElement.matches(TEXT)) ? document.activeElement : form?.querySelector(TEXT);
  if (vkb.isOpen()) {
    try { sessionStorage.removeItem(OPTIN); } catch (err) { /* private mode */ }
    vkb.close();
    b.textContent = 'Écrire avec le clavier de TamaLife';
    return;
  }
  try { sessionStorage.setItem(OPTIN, '1'); } catch (err) { /* private mode */ }
  if (!field) return;
  field.setAttribute('inputmode', 'none');
  field.blur();                                                   // (the keyboard of the phone goes away before ours comes)
  openOn(field, { withKeys: false });
  field.focus({ preventScroll: true });
  b.textContent = 'Revenir au clavier du téléphone';
});
