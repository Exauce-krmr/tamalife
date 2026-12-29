// What an AWAKE pet would like, shown now and then as a small picture above its head (the same bubble as the dreams):
//   hungry -> its favorite food on a plate        tired -> a pillow and the moon
// The pet never speaks: the bubble is a picture only. Touching it leads to what it asks for (onTap: the kitchen, the bed).
// When: a few seconds after the need appears, then at most every 40 to 80 s, about 3.5 s each time, and only when nothing
// else is going on (no action, no panel open, no bath, no game, not asleep, not in a hidden tab, never over a dream).
// The SERVER decides the mood; this file only reads it. Nothing here changes the game.
import gsap from 'gsap';
import { wishSvg } from './dream-art.js';

const KIND = { hungry: 'food', tired: 'sleep' };
const rand = gsap.utils.random;
export const WISH_TIMING = { first: [4, 8], every: [40, 80], retry: [3, 5], shown: 3.6 };

export function createWishes({ wrapper, species, canShow, onTap = () => {} }) {
  let mood = null;
  let timer = null;
  let shown = null;

  function hide() {
    if (!shown) return;
    const el = shown; shown = null;
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 700);
  }

  function show(kind) {
    const el = document.createElement('div');
    el.className = 'dream wish';
    el.dataset.kind = 'wish';
    el.dataset.wish = kind;
    el.innerHTML = `<i class="dream-dot"></i><i class="dream-dot"></i><i class="dream-dot"></i><button type="button" class="dream-bubble" aria-label="${kind === 'food' ? 'Il a faim : aller au frigo' : 'Il a sommeil : aller au lit'}">${wishSvg(kind, species)}</button>`;
    // touching the picture leads to what it asks for (the kitchen, the bed); it never strokes the pet
    const bubble = el.querySelector('.dream-bubble');
    bubble.addEventListener('pointerdown', (e) => e.stopPropagation());
    bubble.addEventListener('click', (e) => { e.stopPropagation(); hide(); onTap(kind); });
    wrapper.appendChild(el);
    shown = el;
    wrapper.dataset.wishes = String((+wrapper.dataset.wishes || 0) + 1);      // (counted: the tests look at it)
    setTimeout(() => { if (shown === el) hide(); }, WISH_TIMING.shown * 1000);
  }

  function schedule(seconds) {
    clearTimeout(timer);
    timer = setTimeout(tick, seconds * 1000);
  }

  function tick() {
    const kind = KIND[mood];
    if (!kind) return;
    if (!shown && !document.hidden && !wrapper.querySelector('.dream:not(.wish)') && canShow(kind)) {
      show(kind);
      schedule(rand(...WISH_TIMING.every));
    } else schedule(rand(...WISH_TIMING.retry));        // busy right now (walking, an action, a panel...): try again a little later
  }

  /** The mood shown by the pet changed: a new need is told soon, an old one is forgotten. */
  function setMood(next) {
    if (next === mood) return;
    mood = next;
    hide();
    clearTimeout(timer);
    if (KIND[mood]) schedule(rand(...WISH_TIMING.first));
  }

  const destroy = () => { clearTimeout(timer); hide(); };
  return { setMood, hide, destroy };
}
