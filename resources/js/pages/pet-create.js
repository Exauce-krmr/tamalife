// Adoption: a casting scene (docs/conception/historique-des-decisions.md, maquette docs/conception/maquettes/1_selection_*.png), in two moments.
//   1. « Choisis ton compagnon »: the five companions live in the room (the idle life of resources/js/pet/body/idle.js). The one in front
//      steps forward in a soft light, the others step back and pale a little. A plate says its name, what it is like, its place in the
//      row (five dots) and ONE action. Changing who is in front: the arrows, the cross of the controller, Tab, a click or a touch on
//      another companion, a swipe on a phone. The one in front is chosen by the action of the plate, or by touching it again.
//      Phones: the one in front is big, its two neighbours peek from the edges.
//   2. « Comment l'appelles-tu ? »: the chosen companion stays and keeps living; its name is written in the plate (the keyboard of the
//      game with a controller, resources/js/ui/vkeyboard.js), « Au hasard » proposes one for every device.
// The server receives the same form as always (name + species). With « reduce motion » nothing moves: the changes are immediate.
import gsap from 'gsap';
import { refreshIcons } from '../shared/icons.js';
import { findParts, ORIGINS } from '../pet/body/parts.js';
import { createIdle } from '../pet/body/idle.js';
import { PROFILES } from '../pet/body/profiles.js';
import { speciesOf } from '../pet/species/index.js';
import * as vkb from '../ui/vkeyboard.js';
import * as backStack from '../ui/back.js';
import { motionQuery } from '../shared/motion.js';

const NAMES = ['Mochi', 'Pistache', 'Caramel', 'Nuage', 'Biscuit', 'Praline', 'Grelot', 'Noisette', 'Câline', 'Pompon', 'Myrtille', 'Galet', 'Plume', 'Cannelle', 'Brindille', 'Sésame'];

const root = document.getElementById('creator');
if (root) {
  const reducedQuery = motionQuery;
  const phoneQuery = window.matchMedia('(max-width: 767px), (max-aspect-ratio: 1/1), (max-height: 520px) and (pointer: coarse)');
  const reduced = () => reducedQuery.matches;
  const stage = document.getElementById('creator-stage');
  const title = document.getElementById('creator-title');
  const speciesInput = document.getElementById('creator-species');
  const nameInput = document.getElementById('creator-input');
  const plate = document.getElementById('creator-plate');
  const plateName = document.getElementById('plate-name');
  const plateDesc = document.getElementById('plate-desc');
  const pickLabel = document.getElementById('creator-pick-label');
  const creatures = [...stage.querySelectorAll('.creature')].map((el) => {
    const svg = el.querySelector('svg.pet-svg');
    svg.classList.add('is-animated');
    const parts = findParts(svg);
    return { el, svg, parts, species: el.dataset.species, kind: el.dataset.kind, desc: el.dataset.desc, idle: createIdle(parts), busy: null, living: false };
  });
  const titles = { choose: title.textContent, name: "Comment l'appelles-tu ?" };
  let current = Math.floor(creatures.length / 2);      // the one in front (the middle one at first)
  let chosen = null;
  let nameTurn = Math.floor(Math.random() * NAMES.length);
  const isPhone = () => root.classList.contains('is-mobile');

  // ---- Life ----
  const startLife = (c) => { if (!reduced() && !c.living) { c.living = true; c.svg.dataset.mood = 'neutral'; c.idle.apply(PROFILES.neutral); } };
  const stopLife = (c) => { if (c.living) { c.living = false; c.idle.stop(); } };
  const near = (i) => Math.min(Math.abs(i - current), creatures.length - Math.abs(i - current)) <= 1;
  const refreshLife = () => creatures.forEach((c, i) => {
    const seen = chosen ? c === chosen : (!isPhone() || near(i));
    if (seen) startLife(c); else stopLife(c);
  });
  /** A gesture on a companion: the one before is stopped where it is (a new one never waits, never piles up). */
  function play(c, build, { mood = 'happy', length = 1 } = {}) {
    if (reduced()) return;
    if (c.busy) c.busy.kill();
    const tl = gsap.timeline({ onComplete: () => { c.busy = null; } });
    c.busy = tl;
    c.svg.dataset.mood = mood;
    build(tl, speciesOf(c.species), c.parts);
    tl.call(() => { if (c !== chosen) c.svg.dataset.mood = 'neutral'; }, null, length);
  }
  const hop = (tl, c, height = 12, times = 1, at = 0) => tl.to(c.svg, { y: -height, duration: 0.18, ease: 'power2.out', yoyo: true, repeat: times * 2 - 1, transformOrigin: '50% 93%' }, at);
  // The presentation of each species when it steps forward: ITS way of moving (the hooks of resources/js/pet/species/*), 1.2 s at most
  const PRESENT = {
    kitty: (tl, sp, p, c) => { hop(tl, c, 10); sp.flourish?.play?.(tl, p, 0.05); },                                        // the ears go up, the tail whips
    sprout: (tl, sp, p, c) => { sp.flourish?.play?.(tl, p, 0); sp.discover?.(tl, p, 0.55); tl.to(c.parts.heads, { rotation: -6, duration: 0.5, yoyo: true, repeat: 1, ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto' }, 0.3); },   // the leaves flap, it turns towards the light
    flame: (tl, sp, p, c) => { hop(tl, c, 8); sp.joy?.(tl, p, 0.05); },                                                     // the flame flares
    blob: (tl, sp, p, c) => { sp.joy?.(tl, p, 0); hop(tl, c, 6, 2, 0.2); },                                                 // it wobbles all over
    rabbit: (tl, sp, p, c) => { sp.surprise?.(tl, p, 0); sp.discover?.(tl, p, 0.25); hop(tl, c, 12, 1, 0.6); },            // the ears snap up, it sniffs, a little bound
  };
  function present(c) { play(c, (tl, sp, p) => (PRESENT[c.species] ?? PRESENT.kitty)(tl, sp, p, c), { length: 1.2 }); }
  /** Joy, bigger: chosen, named, adopted. */
  function react(c, strong = false) {
    play(c, (tl, sp, p) => { sp.surprise?.(tl, p, 0); sp.joy?.(tl, p, 0.1); hop(tl, c, strong ? 26 : 12, strong ? 2 : 1); }, { length: strong ? 1.6 : 0.9 });
  }
  /** The others look at the one in front (their heads turn a little towards it). */
  function glance() {
    if (reduced()) return;
    creatures.forEach((o, i) => {
      if (i === current) { gsap.to(o.parts.heads, { x: 0, rotation: 0, duration: 0.5, ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto' }); return; }
      const side = Math.sign(current - i);
      gsap.to(o.parts.heads, { x: side * 6, rotation: side * 5, duration: 0.6, ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
    });
  }

  // ---- The one in front ----
  /** « La pousse » -> « la pousse » (in « Choisir la pousse »). */
  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  function setCurrent(index, { focus = false, quiet = false } = {}) {
    if (chosen) return;
    const n = creatures.length;
    current = ((index % n) + n) % n;
    creatures.forEach((c, i) => {
      const d = ((i - current + n + Math.floor(n / 2)) % n) - Math.floor(n / 2);   // place relative to the one in front (phone: -1, 0, 1)
      c.el.classList.toggle('is-current', i === current);
      c.el.dataset.side = String(d);
      c.el.setAttribute('aria-pressed', String(i === current));
    });
    const c = creatures[current];
    plate.style.setProperty('--tint', getComputedStyle(c.el).getPropertyValue('--tint'));
    plateName.textContent = c.kind;
    plateDesc.textContent = c.desc;
    pickLabel.textContent = `Choisir ${lower(c.kind)}`;
    plate.querySelectorAll('[data-dot]').forEach((d) => d.classList.toggle('is-on', d.dataset.dot === c.species));
    refreshLife();
    if (!quiet) present(c);
    glance();
    if (focus) c.el.focus({ preventScroll: true });
  }

  creatures.forEach((c, i) => {
    // a click or a touch: on another one, it steps forward; on the one in front, it is chosen
    // (decided when the press starts: the focus a press gives brings the companion in front before the click arrives)
    c.el.addEventListener('pointerdown', () => { c.wasFront = i === current; });
    c.el.addEventListener('click', () => {
      if (chosen || swipeBlock) return;
      const front = c.wasFront ?? i === current;
      c.wasFront = undefined;
      if (!front) setCurrent(i); else choose(c);
    });
    // the keyboard (Tab) or the controller reach a companion: it steps forward
    c.el.addEventListener('focus', () => { if (!chosen && i !== current) setCurrent(i); });
    // the mouse over a companion: it looks at the pointer
    c.el.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || chosen || reduced()) return;
      const r = c.svg.getBoundingClientRect();
      const dx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (innerWidth * 0.25)));
      gsap.to(c.parts.heads, { x: dx * 8, rotation: dx * 5, duration: 0.35, ease: 'sine.out', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
    });
    c.el.addEventListener('pointerleave', () => gsap.to(c.parts.heads, { x: 0, rotation: 0, duration: 0.5, overwrite: 'auto', svgOrigin: ORIGINS.neck }));
  });
  document.getElementById('creator-pick').addEventListener('click', () => { if (!chosen) choose(creatures[current]); });
  // the arrows of a keyboard change the one in front (not while writing its name)
  document.addEventListener('keydown', (e) => {
    if (chosen || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      // (the controller walks the companions itself, by the focus: only a real key here)
      if (!e.isTrusted) return;
      e.preventDefault();
      setCurrent(current + (e.key === 'ArrowRight' ? 1 : -1), { focus: true });
    }
  });

  // ---- Step 2: its name ----
  function choose(c) {
    chosen = c;
    speciesInput.value = c.species;
    document.getElementById('plate-kind').textContent = c.kind;     // (the plate keeps its colour: the one of the companion)
    nameInput.dispatchEvent(new Event('input', { bubbles: true }));   // (a name already written shows on the plate at once)
    root.dataset.step = 'name';
    setStep(3);
    title.textContent = titles.name;
    const others = creatures.filter((o) => o !== c);
    const finish = () => {
      others.forEach((o) => { o.el.hidden = true; stopLife(o); });
      c.el.classList.add('is-chosen');
      c.el.tabIndex = -1;
      if (!reduced()) react(c, true);
      refreshLife();
      refreshIcons();
      // the field is ready: a real keyboard types at once; the controller selects it (A opens the keyboard of the game)
      if (window.matchMedia('(pointer: fine)').matches || window.__tamaPad?.devices?.pointer === 'pad') nameInput.focus({ preventScroll: true });
      if (document.documentElement.classList.contains('pad-active')) window.__tamaPad?.focus?.select(nameInput);
    };
    if (reduced()) { finish(); return; }
    // the others step aside towards the edges as they fade; the chosen one then glides to the centre (finish)
    const out = gsap.timeline({ onComplete: finish });
    others.forEach((o) => { const side = Math.sign(creatures.indexOf(o) - creatures.indexOf(c)) || 1; out.to(o.el, { opacity: 0, x: side * 46, scale: 0.88, duration: 0.42, ease: 'sine.in' }, 0); });
    c.idle.suspend('behaviors');
  }
  // the name written: it shows in big on the plate (the species under it), and the companion answers now and then (never at each
  // letter: a gesture at most every 0.6 s, and only its own small one)
  const kindLine = document.getElementById('plate-kind');
  const kindSub = document.getElementById('plate-kind-sub');
  let lastAnswer = 0;
  nameInput.addEventListener('input', () => {
    if (!chosen) return;
    const v = nameInput.value.trim();
    kindLine.textContent = v || chosen.kind;
    kindSub.textContent = v ? lower(chosen.kind) : '';
    plate.classList.toggle('has-name', !!v);
    const now = performance.now();
    if (v && now - lastAnswer > 600 && !chosen.busy) { lastAnswer = now; play(chosen, (tl, sp, p) => { sp.discover?.(tl, p, 0); hop(tl, chosen, 6); }, { length: 0.7 }); }
  });
  // adopted: a big joy, and the house will welcome it (resources/js/pages/game.js, once)
  root.querySelector('#creator-form').addEventListener('submit', () => {
    try { sessionStorage.setItem('tama:welcome', nameInput.value.trim()); } catch (e) { /* private mode */ }
    if (chosen) react(chosen, true);
  });
  document.getElementById('creator-random').addEventListener('click', () => {
    let name = NAMES[nameTurn++ % NAMES.length];
    if (name === nameInput.value) name = NAMES[nameTurn++ % NAMES.length];
    nameInput.value = name;
    nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    if (chosen) react(chosen);
  });

  function back() {
    const c = chosen;
    if (!c) return;
    vkb.close();
    chosen = null; speciesInput.value = '';
    root.dataset.step = 'choose';
    setStep(2);
    title.textContent = titles.choose;
    creatures.forEach((o) => { gsap.killTweensOf(o.el); gsap.set(o.el, { clearProps: 'opacity,scale,transform' }); o.el.hidden = false; o.el.tabIndex = 0; });
    c.el.classList.remove('is-chosen');
    setCurrent(creatures.indexOf(c), { focus: true, quiet: true });
  }
  document.getElementById('creator-back').addEventListener('click', back);
  // Escape / B (the stack of « back »): from the name, back to the choice of the companion (the keyboard of the game, above, closes first)
  backStack.layer({ name: 'prénom', rank: backStack.RANK.SCREEN, isOpen: () => root.dataset.step === 'name', close: () => back() });
  root.querySelector('#creator-form').addEventListener('submit', () => vkb.close());

  /** The steps of the adoption (components/entry/steps): 2 = the companion, 3 = its name. */
  function setStep(n) {
    root.querySelectorAll('.adopt-steps li').forEach((li) => {
      const i = +li.dataset.stepOf;
      li.classList.toggle('is-now', i === n); li.classList.toggle('is-done', i < n);
      if (i === n) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
      li.querySelector('b').innerHTML = i < n ? '<i data-lucide="check"></i>' : String(i);
    });
    refreshIcons();
  }

  // ---- Phone: a swipe changes the one in front ----
  let swipe = null;
  let swipeBlock = false;          // a swipe that ends on a companion must not count as a touch that chooses it
  root.addEventListener('pointerdown', (e) => { if (isPhone() && !chosen) swipe = { x: e.clientX, y: e.clientY }; });
  root.addEventListener('pointerup', (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x; const dy = e.clientY - swipe.y; swipe = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swipeBlock = true; setTimeout(() => { swipeBlock = false; }, 60);
      // the press that started the swipe is over: a later touch on that companion (now a neighbour) brings it forward, it does not
      // choose it (the mark « it was in front » of that press would else stay, seen on a phone lying on 21 December)
      creatures.forEach((c) => { c.wasFront = undefined; });
      setCurrent(current + (dx < 0 ? 1 : -1));
    }
  });

  // ---- Layout ----
  const applyMode = () => { root.classList.toggle('is-mobile', phoneQuery.matches); refreshLife(); };
  phoneQuery.addEventListener('change', applyMode);
  applyMode();
  setCurrent(current, { quiet: true });
  // the arrival: the five come in one after the other (a small bound), then the one in front presents itself. Nothing waits for it:
  // the player may change or choose from the first image (the entrance is then simply overtaken)
  if (!reduced()) {
    const visible = creatures.filter((c) => getComputedStyle(c.el).opacity !== '0' || !isPhone());
    gsap.timeline()
      .from(visible.map((c) => c.el), { opacity: 0, y: 26, duration: 0.36, ease: 'back.out(1.7)', stagger: 0.08, clearProps: 'opacity,y' })
      .call(() => { const c = creatures[current]; if (!chosen && !c.busy) present(c); });
  }
  // a name refused by the server: back to the name at once (the companion in front is the one of the list)
  if (plate.querySelector('.plate-name-step .entry-error')) choose(creatures[current]);
  refreshIcons();
}
