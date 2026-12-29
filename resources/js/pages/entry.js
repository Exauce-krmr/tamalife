// The entrance of the house (docs/conception/refonte-experience.md §12, step 3): the home and its two panels, « Adopter mon compagnon » (a new
// account: the first step of an adoption) and « Retrouver mon compagnon » (log in).
//   - the panels open, close and switch IN PLACE: no page is loaded, nothing flashes. Opening: the veil fades in, the card rises a
//     little. Switching: the card changes its height smoothly while the two forms cross-fade. The address follows (history), and the
//     back of the browser, Escape and B close or switch back the same way;
//   - the companion of the entrance lives (the idle life of resources/js/pet/body/idle.js) and looks at the mouse;
//   - the eye of a password shows it (mouse, finger, Y with the controller);
//   - an error said by the server: a small shake of the card, the field to correct chosen. The pseudo is kept by the server.
// The forms stay real forms sent to the server as before.
import gsap from 'gsap';
import { refreshIcons } from '../shared/icons.js';
import { findParts, ORIGINS } from '../pet/body/parts.js';
import { createIdle } from '../pet/body/idle.js';
import { PROFILES } from '../pet/body/profiles.js';
import * as vkb from '../ui/vkeyboard.js';
import * as backStack from '../ui/back.js';
import { reducedMotion } from '../shared/motion.js';

const root = document.getElementById('entry');
if (root) {
  const reduced = () => reducedMotion();
  const stack = document.querySelector('[data-panel-stack]');
  const panelOf = (kind) => document.getElementById(`panel-${kind}`);
  let shownKind = root.dataset.panel || null;
  root.querySelector('.entry-paths')?.toggleAttribute('inert', !!shownKind);

  // ---- the companion of the entrance ----
  const svg = document.querySelector('#entry .entry-pet svg.pet-svg');
  if (svg) {
    svg.classList.add('is-animated');
    const parts = findParts(svg);
    const idle = createIdle(parts);
    if (!reduced()) { svg.dataset.mood = 'happy'; idle.apply(PROFILES.happy ?? PROFILES.neutral); }
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || reduced()) return;
      const r = svg.getBoundingClientRect();
      const dx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (innerWidth * 0.4)));
      const dy = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (innerHeight * 0.4)));
      gsap.to(parts.heads, { x: dx * 6, y: dy * 3, rotation: dx * 4, duration: 0.4, ease: 'sine.out', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
      gsap.to(parts.eyes, { x: dx * 3, y: dy * 2, duration: 0.35, overwrite: 'auto' });
    });
  }

  // ---- the panels, in place ----
  /** The field the controller or the keyboard starts on in a panel. */
  const firstField = (p) => p.querySelector('[data-pad-first]') ?? p.querySelector('.field-input');
  function focusFirst(p) {
    const input = document.documentElement.dataset.input;
    if (input === 'pad') { window.__tamaPad?.focus?.select(firstField(p)); return; }
    if (window.matchMedia('(pointer: fine)').matches) firstField(p)?.focus({ preventScroll: true });
  }
  /** Shows a panel (or none), from the state there is now. `push`: the address follows (not when the history itself moved). */
  function show(kind, { push = true } = {}) {
    if (!stack || kind === shownKind) return;
    vkb.close();                                                   // (writing belongs to one form)
    const from = shownKind ? panelOf(shownKind) : null;
    const to = kind ? panelOf(kind) : null;
    if (push) history.pushState({ panel: kind }, '', kind ? `/${kind}` : '/');
    document.title = kind === 'register' ? 'Adopter mon compagnon — TamaLife' : kind === 'login' ? 'Retrouver mon compagnon — TamaLife' : 'TamaLife — un compagnon qui vit avec toi';
    shownKind = kind;
    root.dataset.panel = kind ?? '';
    root.classList.toggle('has-panel', !!kind);
    root.querySelector('.entry-paths')?.toggleAttribute('inert', !!kind);   // (behind the veil: out of reach of every device)
    if (from && to) {
      // one card, two contents: its height glides from one to the other while they cross-fade
      const h0 = stack.offsetHeight;
      to.hidden = false; to.classList.add('is-coming');
      from.classList.add('is-going');
      const h1 = to.offsetHeight;
      stack.style.height = `${h0}px`;
      stack.classList.add('is-switching');                          // (no scroll bar while the height glides)
      void stack.offsetWidth;
      stack.style.height = `${h1}px`;
      const done = () => {
        if (shownKind !== kind) return;                            // (switched again meanwhile: the next switch finishes it)
        from.hidden = true; from.classList.remove('is-going'); to.classList.remove('is-coming');
        stack.style.height = ''; stack.classList.remove('is-switching');
      };
      if (reduced()) done(); else stack.addEventListener('transitionend', function end(e) { if (e.target !== stack || e.propertyName !== 'height') return; stack.removeEventListener('transitionend', end); done(); });
      focusFirst(to);
    } else if (to) {
      document.querySelectorAll('.entry-panel').forEach((p) => { if (p !== to) { p.hidden = true; p.classList.remove('is-going', 'is-coming'); } });
      to.hidden = false;
      focusFirst(to);
    } else if (from) {
      // the card fades away with the veil; it is hidden at the end of that fade
      const hideIt = () => { if (shownKind === null) from.hidden = true; };
      if (reduced()) hideIt(); else stack.addEventListener('transitionend', function end(e) { if (e.target !== stack || e.propertyName !== 'opacity') return; stack.removeEventListener('transitionend', end); hideIt(); });
      const path = document.querySelector(`.entry-path[data-entry-open="${from.dataset.panel}"]`) ?? document.querySelector('.entry-path');
      if (document.documentElement.dataset.input === 'pad') window.__tamaPad?.focus?.select(path); else document.activeElement?.blur?.();
    }
    refreshIcons();
  }
  document.addEventListener('click', (e) => {
    const open = e.target.closest?.('[data-entry-open]');
    const sw = e.target.closest?.('[data-entry-switch]');
    const close = e.target.closest?.('[data-entry-close]');
    if (!stack || !(open || sw || close)) return;
    e.preventDefault();
    show(open ? open.dataset.entryOpen : sw ? sw.dataset.entrySwitch : null);
  });
  window.addEventListener('popstate', () => {
    const p = location.pathname.replace('/', '');
    show(p === 'login' || p === 'register' ? p : null, { push: false });
  });

  // ---- the fields ----
  document.querySelectorAll('.field').forEach((f) => {
    const input = f.querySelector('.field-input');
    const eye = f.querySelector('.field-eye');
    eye?.addEventListener('click', () => {
      const showIt = input.type === 'password';
      input.type = showIt ? 'text' : 'password';
      eye.setAttribute('aria-pressed', String(showIt));
      eye.setAttribute('aria-label', showIt ? 'Cacher le mot de passe' : 'Afficher le mot de passe');
      eye.innerHTML = `<i data-lucide="${showIt ? 'eye-off' : 'eye'}"></i>`;
      refreshIcons();
    });
  });
  // a password shown is hidden again before the form leaves; one sending only
  document.querySelectorAll('.entry-panel').forEach((form) => form.addEventListener('submit', () => {
    vkb.close();
    form.querySelectorAll('.field.is-secret .field-input').forEach((i) => { i.type = 'password'; });
    form.querySelector('.entry-go')?.setAttribute('disabled', '');
  }));

  // ---- an error of the server: a small shake of the card, the field to correct chosen ----
  const opened = shownKind ? panelOf(shownKind) : null;
  if (opened?.querySelector('.entry-error') && !reduced()) gsap.fromTo(stack, { x: -8 }, { x: 0, duration: 0.45, ease: 'elastic.out(1.4, 0.3)', clearProps: 'x' });
  if (opened && window.matchMedia('(pointer: fine)').matches) firstField(opened)?.focus({ preventScroll: true });

  // ---- Escape / B: the open panel closes in place (the keyboard of the game, above, closes first) ----
  backStack.layer({ name: 'écran', rank: backStack.RANK.SCREEN, isOpen: () => !!shownKind, close: () => show(null) });

  // transitions only once the page is shown (a page loaded with a panel open shows it at once, without sliding in)
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('is-ready')));
  refreshIcons();
}
