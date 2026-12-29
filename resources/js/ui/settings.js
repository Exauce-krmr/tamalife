// The Réglages of the game (pages/game.blade.php #settings, opened from the menu): a card with two tabs.
//   Jeu     « Moins d'animations » (a switch: the system setting, or the player's own choice kept in this browser: ../motion.js);
//           the controls of the controller (the window of pad/hints.js).
//   Compte  change the password; log out; delete the account in two steps (the password, then the pseudo typed again).
// The server checks everything (app/controllers/AccountController.php): here we only send, and show its answer next to the form.
// Escape / B closes the card (the stack of « back »); the controller and the keyboard walk it like any panel (pad/focus.js LAYERS).
import { chosenCalm, setChosenCalm } from '../shared/motion.js';
import * as backStack from './back.js';

export function initSettings() {
  const box = document.getElementById('settings');
  if (!box) return { open() {} };
  const opener = document.querySelector('[data-settings-open]');
  const token = () => document.querySelector('meta[name="csrf-token"]')?.content ?? '';

  // ---- the card ----
  function open(tab = 'game') {
    box.hidden = false;
    show(tab);
    requestAnimationFrame(() => box.querySelector(`[data-tab="${tab}"]`)?.focus({ preventScroll: true }));
  }
  function close() {
    box.hidden = true;
    if (document.documentElement.dataset.input === 'tab') opener?.focus();
  }
  function show(tab) {
    box.querySelectorAll('[data-tab]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === tab)));
    box.querySelector('#pane-game').hidden = tab !== 'game';
    box.querySelector('#pane-account').hidden = tab !== 'account';
  }
  opener?.addEventListener('click', () => { document.querySelector('.hud-menu')?.click(); open(); });
  box.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-tab]');
    if (tab) show(tab.dataset.tab);
    if (e.target.closest('[data-settings-close]') || e.target === box) close();
    if (e.target.closest('[data-pad-help]')) close();            // (the window of the controls opens over the game: pad/index.js)
  });
  backStack.layer({ name: 'réglages', rank: backStack.RANK.PANEL, isOpen: () => !box.hidden, close });

  // ---- Jeu: move less ----
  const sw = box.querySelector('[data-setting-calm]');
  const system = window.matchMedia('(prefers-reduced-motion: reduce)');
  const showCalm = () => {
    sw.setAttribute('aria-checked', String(system.matches || chosenCalm()));
    sw.toggleAttribute('aria-disabled', system.matches);
    sw.title = system.matches ? 'Déjà demandé par les réglages de ton appareil' : '';
  };
  sw.addEventListener('click', () => { if (system.matches) return; setChosenCalm(!chosenCalm()); showCalm(); });
  system.addEventListener('change', showCalm);
  showCalm();

  // ---- Compte ----
  async function send(form, url) {
    const msg = form.querySelector('.settings-msg');
    const data = Object.fromEntries(new FormData(form));
    form.querySelectorAll('input').forEach((i) => i.removeAttribute('aria-invalid'));
    msg.textContent = ''; msg.className = 'settings-msg';
    form.querySelector('[type="submit"]').disabled = true;
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token() }, body: JSON.stringify(data) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) {
        msg.textContent = body.error ?? 'Une erreur est survenue, réessaie.'; msg.classList.add('is-error');
        const field = body.field && form.querySelector(`[name="${body.field}"]`);
        if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); }
        return null;
      }
      return body;
    } catch (e) {
      msg.textContent = 'Pas de connexion au serveur.'; msg.classList.add('is-error');
      return null;
    } finally {
      form.querySelector('[type="submit"]').disabled = false;
    }
  }
  const pwd = box.querySelector('[data-account="password"]');
  pwd?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = await send(pwd, '/account/password');
    if (ok) { pwd.reset(); const m = pwd.querySelector('.settings-msg'); m.textContent = ok.message; m.classList.add('is-ok'); }
  });
  const del = box.querySelector('[data-account="delete"]');
  box.querySelector('[data-account-delete-open]')?.addEventListener('click', (e) => {
    e.currentTarget.hidden = true; del.hidden = false; del.querySelector('input')?.focus();
  });
  del?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = await send(del, '/account/delete');
    if (ok) window.location.assign(ok.redirect ?? '/');
  });

  return { open, close };
}
