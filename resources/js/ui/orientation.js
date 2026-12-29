// Phones are played in landscape only (decision of 21 December).
//
// The screen « Tourne ton téléphone pour jouer » (components/ui/rotate-gate.blade.php) is shown by CSS alone, so it is right from the
// first paint and follows every turn of the phone. This module only does what CSS cannot:
//   - lock the landscape when the browser allows it: only in full screen or in an installed app (everywhere else the browsers
//     refuse, and the screen of rotation takes over);
//   - while that screen is shown, the keys (a keyboard or a pad paired with the phone) do nothing in the hidden page.
const GATE = '(orientation: portrait) and (max-width: 599px) and (pointer: coarse)';
const PHONE = '(max-width: 599px) and (pointer: coarse), (max-height: 599px) and (pointer: coarse)';

export function initOrientation() {
  const gated = window.matchMedia(GATE);
  const lock = () => {
    const allowed = document.fullscreenElement || window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
    if (!allowed || !window.matchMedia(PHONE).matches) return;
    try { screen.orientation?.lock?.('landscape')?.catch?.(() => {}); } catch (e) { /* not supported: the screen of rotation is there */ }
  };
  lock();
  document.addEventListener('fullscreenchange', lock);
  document.addEventListener('keydown', (e) => { if (gated.matches) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}
