// Script loaded on ALL pages: style, icons, shop buttons.
// (The page entrance animation is pure CSS, see [data-anim] in resources/css/app.css.)
import '../../css/app.css';
import gsap from 'gsap';
import { refreshIcons } from '../shared/icons.js';
import { toast, postJson } from '../shared/ui.js';
import { initPad } from '../pad/index.js';
import { initOrientation } from '../ui/orientation.js';

refreshIcons();
// Controllers (Xbox, PlayStation, PC pads): the whole game can be played with one, see resources/js/pad/index.js
initPad();
// Phones: landscape only; held upright they show « Tourne ton téléphone pour jouer » (resources/js/ui/orientation.js)
initOrientation();

// A game is not a document: a slide across the room, the dock or the adoption scene must not select text or drag a picture.
// Fields (name, password) and anything marked .selectable keep their normal behavior; the keyboard is not touched.
const PLAY_AREA = '.game-screen, .scene, .arena, .place-body';
document.addEventListener('selectstart', (e) => {
  const t = e.target instanceof Element ? e.target : e.target.parentElement;
  if (t && t.closest(PLAY_AREA) && !t.closest('input, textarea, select, [contenteditable], .selectable')) e.preventDefault();
});
document.addEventListener('dragstart', (e) => {
  if (e.target instanceof Element && e.target.closest(PLAY_AREA) && !e.target.closest('input, textarea, [contenteditable]')) e.preventDefault();
});

// Shop: click on "buy" => the server checks the price, the stock of the player and updates the database.
// A consumable can be bought again (its counter goes up); a toy or a decoration is bought once (the button becomes "Possédé").
document.querySelectorAll('[data-buy]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const key = btn.dataset.buy;
    try {
      const data = await postJson('/shop/buy', { item: key });
      toast(data.message);
      (data.events || []).forEach((e) => { if (e.type === 'memory') toast(`Nouveau souvenir : ${e.memory.title}`, 'ok', { icon: 'book-heart' }); });
      document.querySelectorAll('[data-coins]').forEach((el) => (el.textContent = data.coins));
      if (btn.dataset.category === 'consumable') {
        const owned = document.querySelector(`[data-owned="${key}"]`);
        if (owned) {
          owned.textContent = data.inventory[key] ?? 0;
          gsap.fromTo(owned, { scale: 1.8 }, { scale: 1, duration: 0.4, ease: 'back.out(3)' });
        }
      } else {
        const state = document.querySelector(`[data-state="${key}"]`);
        state.innerHTML = '<span class="inline-flex items-center gap-1 rounded-full bg-teal/30 px-3 py-1 text-sm font-extrabold text-teal-deep"><i data-lucide="check" class="size-4"></i>Possédé</span>';
        refreshIcons();
        return;                    // the button is gone
      }
    } catch (e) {
      toast(e.message, 'error');
    }
    btn.disabled = false;
  });
});
