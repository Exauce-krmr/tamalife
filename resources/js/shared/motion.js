// ONE answer to "should the game move less?": the system setting (prefers-reduced-motion) OR the player's own choice in the
// Réglages of the game menu (resources/js/ui/settings.js, kept in this browser). Every module asks here instead of reading the
// media query itself, so the choice of the player reaches the pet, the rooms, the doors, the games and the paw alike.
// The CSS side: <html data-calm> (set before the first paint by the layouts) stops the CSS animations and transitions (app.css).
const query = window.matchMedia('(prefers-reduced-motion: reduce)');
const KEY = 'tama.calm';

export const chosenCalm = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };

/** True when the game must keep still: the system asks it, or the player chose it. */
export const reducedMotion = () => query.matches || chosenCalm();

/** The same thing in the shape of a MediaQueryList (`matches`, and a 'change' when either the system or the player changes it). */
export const motionQuery = {
  get matches() { return reducedMotion(); },
  addEventListener(type, fn) { query.addEventListener(type, fn); window.addEventListener('tama:motion', fn); },
  removeEventListener(type, fn) { query.removeEventListener(type, fn); window.removeEventListener('tama:motion', fn); },
};

/** The player's choice (Réglages): kept, applied to the CSS at once, and told to the modules that listen. */
export function setChosenCalm(on) {
  try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (e) { /* private mode: this visit only */ }
  document.documentElement.toggleAttribute('data-calm', on);
  window.dispatchEvent(new Event('tama:motion'));
}
