// The farewell (pages/game.blade.php #dead-overlay): shown when the server says the pet has left. It says what they lived together
// (days, affection, memories), turns the needs off (nothing to care for any more: they would only meet a refusal) and puts the
// selection on the adoption, so a keyboard or a controller can go on at once (pad/focus.js keeps it as a layer).
let shown = false;

export function showFarewell(state) {
  const box = document.getElementById('dead-overlay');
  if (!box) return;
  const bond = state.bond ?? {};
  const memories = box.querySelector('[data-farewell-memories]');
  if (memories) memories.textContent = String(bond.memories?.length ?? 0);
  const tier = box.querySelector('[data-farewell-bond]');
  if (tier) tier.textContent = bond.tier_name ? `Affection : ${bond.tier_name}` : 'Une affection naissante';
  box.classList.remove('hidden');
  document.querySelector('.hud-needs')?.setAttribute('inert', '');
  if (!shown) { shown = true; requestAnimationFrame(() => box.querySelector('[data-farewell-adopt]')?.focus({ preventScroll: true })); }
}
