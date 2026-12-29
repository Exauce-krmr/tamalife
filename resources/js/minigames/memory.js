// Memory, in the world of TamaLife. Find the pairs of pictures (the same little drawings as the dreams of the pet).
// Easy 4 pairs, medium 6, hard 8. Two cards are turned over at a time; a pair stays visible; a wrong pair turns back after a
// moment, or at once if you touch another card (no waiting). The server gives a seed: the cards are always shuffled the same way
// for a given game. The browser counts { completed, pairs, moves }; the server checks them (at least one move per pair, plausible
// time...) and decides the reward, exactly as before.
//
// The pet watches the game (it turns its head towards the card you touch), is happy for a pair, shakes its head at a mistake, and is
// proud at the end. The cards take the space that is really there: the grid picks the number of columns that gives the largest
// cards for the width AND the height of the screen (phone, tablet, desktop, portrait or landscape).
import gsap from 'gsap';
import { CARD_ART, artSvg } from '../pet/bubbles/dream-art.js';

/** Small deterministic random generator (the same seed always gives the same cards). */
function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BACK = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="38" r="11" fill="#d9ccff" stroke="#b3a2ea" stroke-width="2"/><circle cx="16" cy="26" r="5.5" fill="#d9ccff" stroke="#b3a2ea" stroke-width="2"/><circle cx="26" cy="15" r="5.5" fill="#d9ccff" stroke="#b3a2ea" stroke-width="2"/><circle cx="38" cy="15" r="5.5" fill="#d9ccff" stroke="#b3a2ea" stroke-width="2"/><circle cx="48" cy="26" r="5.5" fill="#d9ccff" stroke="#b3a2ea" stroke-width="2"/></svg>';

export function create({ area, makeActor, session, settings, reduced, hud, onEnd }) {
  const pairs = settings.pairs;
  const random = mulberry32(session.seed);
  const shuffle = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const chosen = shuffle(CARD_ART).slice(0, pairs);
  const deck = shuffle([...chosen, ...chosen]);

  // Layout: the pet on one side (left in landscape, above in portrait), the cards in the rest of the space
  const wrap = document.createElement('div');
  wrap.className = 'mem-wrap';
  area.appendChild(wrap);
  const stagePet = document.createElement('div');
  stagePet.className = 'mem-pet';
  wrap.appendChild(stagePet);
  const actor = makeActor(120);
  stagePet.appendChild(actor.box);
  const board = document.createElement('div');
  board.className = 'mem-board';
  wrap.appendChild(board);
  const grid = document.createElement('div');
  grid.className = 'mem-grid';
  grid.dataset.padGrid = '';                       // the controller walks it by rows and columns (pad/focus.js)
  board.appendChild(grid);

  const cards = deck.map(([key, color], i) => {
    const b = document.createElement('button');
    b.className = 'mem-card';
    b.setAttribute('aria-label', 'Carte face cachée');
    b.innerHTML = `<span class="inner"><span class="face back">${BACK}</span><span class="face front" style="background:${color}">${artSvg(key)}</span></span>`;
    b.addEventListener('click', () => flip(i));
    b.addEventListener('pointerenter', () => look(i));
    grid.appendChild(b);
    return { el: b, key, open: false, done: false };
  });

  hud.innerHTML = `<span id="m-found" class="mem-chip">Paires : 0 / ${pairs}</span><span id="m-moves" class="mem-chip">Essais : 0</span>`;
  const foundEl = hud.querySelector('#m-found');
  const movesEl = hud.querySelector('#m-moves');

  // ---- The space: the number of columns that gives the biggest cards for the room that is available ----
  function layout() {
    const W = board.clientWidth; const H = board.clientHeight;
    const n = deck.length; const gap = Math.max(8, Math.min(18, W * 0.02));
    let best = { size: 0, cols: 4 };
    for (let cols = 2; cols <= n; cols++) {
      const rows = Math.ceil(n / cols);
      const size = Math.min((W - gap * (cols - 1)) / cols, (H - gap * (rows - 1)) / rows);
      if (size > best.size) best = { size, cols };
    }
    const size = Math.floor(Math.min(best.size, Math.max(190, Math.min(300, H * 0.3))));   // on a big screen the cards may grow too
    grid.style.cssText = `grid-template-columns: repeat(${best.cols}, ${size}px); gap: ${gap}px;`;
    // The pet: as big as the room beside / above the board allows
    const portrait = wrap.clientWidth < wrap.clientHeight * 1.05;
    const petSize = Math.round(Math.max(84, Math.min(portrait ? wrap.clientHeight * 0.2 : wrap.clientWidth * 0.24, 340)));
    actor.box.style.width = `${petSize}px`;
    actor.place(0, 0);
    stagePet.style.setProperty('--pet', `${petSize}px`);
  }
  const resizer = new ResizeObserver(layout);
  resizer.observe(wrap);
  layout();
  const look = (i) => actor.look(((i % 4) - 1.5) / 1.5 * 0.9);

  let first = null;
  let pending = null;           // wrong pair shown: { a, b, timer }
  let moves = 0;
  let found = 0;
  let over = false;

  const show = (c, on) => {
    c.open = on;
    c.el.classList.toggle('is-open', on);
    c.el.setAttribute('aria-label', on ? 'Carte retournée' : 'Carte face cachée');
  };

  function closePending() {
    if (!pending) return;
    clearTimeout(pending.timer);
    show(pending.a, false);
    show(pending.b, false);
    pending = null;
  }

  function flip(i) {
    const c = cards[i];
    if (over || c.done || c.open) return;
    closePending();                              // a wrong pair does not make you wait: it turns back as soon as you play
    show(c, true);
    look(i);
    if (!first) { first = c; return; }

    const a = first;
    first = null;
    moves += 1;
    movesEl.textContent = `Essais : ${moves}`;
    if (a.key === c.key) {                      // a pair: it stays visible, a soft pop
      a.done = c.done = true;
      a.el.classList.add('is-matched'); c.el.classList.add('is-matched');
      found += 1;
      foundEl.textContent = `Paires : ${found} / ${pairs}`;
      if (found === pairs) {
        over = true;
        actor.proud();
        // the end: the cards hop one after the other, then the result
        if (!reduced) gsap.fromTo(cards.map((k) => k.el), { y: 0 }, { y: -10, duration: 0.18, yoyo: true, repeat: 1, ease: 'sine.inOut', stagger: 0.06 });
        setTimeout(() => onEnd({ completed: true, pairs, moves }), reduced ? 300 : 1300);
      } else if (found === Math.ceil(pairs / 2)) actor.cheer(true);               // half way: a bigger "yes"
      else actor.cheer(false);
    } else {                                    // not a pair: it turns back soon, the pet shakes its head
      actor.oops();
      pending = { a, b: c, timer: setTimeout(closePending, 800) };
    }
  }

  return {
    destroy() {
      over = true;
      resizer.disconnect();
      closePending();
      wrap.remove();
    },
  };
}
