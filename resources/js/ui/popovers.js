// The three small lists of the top bar of the game (pages/game.blade.php): the rooms, the menu of the site, the card of the name.
// One open at a time; a touch outside closes it; Escape / B closes it through the stack of « back » (ui/back.js).
// With the keyboard the first link of the opened list takes the focus; with the mouse, the touch or the paw nothing moves.
import * as backStack from './back.js';

export function createPopovers() {
  const POPOVERS = [['.hud-room', '#room-menu'], ['.hud-menu', '#site-menu'], ['.hud-who', '#who-card']]
    .map(([b, m]) => [document.querySelector(b), document.querySelector(m)]).filter(([b, m]) => b && m);
  let byKeyboard = false;
  document.addEventListener('keydown', () => { byKeyboard = true; }, true);
  document.addEventListener('pointerdown', () => { byKeyboard = false; }, true);
  function closePopovers() { POPOVERS.forEach(([b, m]) => { m.hidden = true; b.setAttribute('aria-expanded', 'false'); }); }
  POPOVERS.forEach(([button, panel]) => button.addEventListener('click', () => {
    const open = panel.hidden;
    closePopovers();
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open && byKeyboard) panel.querySelector('a, button')?.focus({ preventScroll: true });
  }));
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.room-menu, .site-menu, .who-card, .hud-room, .hud-menu, .hud-who')) closePopovers(); });
  // Escape / B (the stack of « back ») closes the open list; the focus goes back to its button only for Tab (the paw and the mouse have
  // nothing to show there: a focus left on the button would draw its tooltip and the selector, audit R5)
  backStack.layer({ name: 'liste', rank: backStack.RANK.POPOVER, isOpen: () => POPOVERS.some(([, m]) => !m.hidden), close: () => {
    const opener = POPOVERS.find(([, m]) => !m.hidden)?.[0];
    closePopovers();
    if (document.documentElement.dataset.input === 'tab') opener?.focus();
    else if (opener?.contains(document.activeElement) || document.activeElement?.closest?.('.room-menu, .site-menu, .who-card')) document.activeElement.blur();
  } });

  return { close: closePopovers };
}
