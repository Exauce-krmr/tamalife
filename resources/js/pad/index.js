// TamaLife with a controller and with the keyboard. Loaded by app.js on every page. The game itself is not changed: the paw sends the
// events of a mouse (hand.js), the panels use what the keyboard already does (focus.js).
//
//   input.js    reads the pads (Gamepad API), one loop, only while a pad is there and the page is shown
//   map.js      buttons by their place (standard layout) and the symbols of each family of pads
//   stick.js    dead zones, steps and repeats of the directions, edges of the buttons
//   devices.js  DETECTION: which way the player points (mouse, finger, paw by the pad, paw by the arrows, Tab)
//   paw.js      the paw: THE pointer of the scene for the controller and the keyboard (through hand.js)
//   keys.js     the keyboard moves the paw (arrows, Enter / Space, Escape)
//   spatial.js  which element is in the direction pushed (the panels, the pages)
//   focus.js    selection in a panel or a page, confirm (= Enter), back (= Escape)
//   hints.js    symbols of the buttons, the note « Manette prête », the window of the controls (on purpose only)
//
// Two situations (docs/conception/conception-globale.md §3):
//   SCENE   the five rooms and their activities (fridge, board, shelf, cabinet, bath, brush, ball, stroke): the player points at the
//           world. One pointer at a time: the mouse, a finger, or the paw (controller or arrows). The objects light up themselves.
//   PANEL   a list, the menu, the card of the name, a choice, the game of cards, the window of the controls: the player chooses in a
//           structure (the cross / the stick move the selection, A confirms, B closes). The pages of the site work the same way.
//
// The controls (the window « Commandes » of the menu and the page À propos show them with the symbols of the pad in use):
//   scene   left stick: the paw (speed follows the tilt) · cross: small steps · A: touch, held: hold / stroke / drag ·
//           B: let go, close, stop · LB/RB: rooms · Menu: menu · View: the controls · right stick: the room pans (phone)
//   panel   cross / stick: choose · A: confirm · B: close · LB/RB: sections of a page · right stick: scroll
import { createPadInput } from './input.js';
import { createNav, radial } from './stick.js';
import { createHints, glyphSvg } from './hints.js';
import { createPaw } from './paw.js';
import { createKeys } from './keys.js';
import { createDevices } from './devices.js';
import * as focus from './focus.js';
import * as vkb from '../ui/vkeyboard.js';
import * as textEntry from '../ui/text-entry.js';
import * as backStack from '../ui/back.js';
import * as pastille from '../ui/selection.js';
import { hide as hideTip } from '../ui/tips.js';

// (the buttons the game listens to: a, b, x, y, lb, rb, view, menu — their presses come from Gamepads.js, pad/input.js)
const ROOM_COOLDOWN = 700;          // two room changes need two deliberate presses
const ROOM_SETTLE = 650;            // after a change of room, no touch counts until the new room is on screen
const TWIN_MS = 250;                // a mouse click or an Enter and a pad press this close on the same thing are ONE action
const SEEN_PADS = 'tamalife.pads';  // pads already announced in this tab (a page change is not a new connection)

const SCENE_HELP = [
  [['ls'], 'Déplacer la patte (plus tu inclines, plus elle va vite)'],
  [['dpad'], 'Petits pas précis'],
  [['a'], 'Toucher ; maintenir pour caresser, prendre, porter, frotter'],
  [['b'], 'Lâcher ce que tu tiens, fermer, arrêter'],
  [['lb', 'rb'], 'Pièce précédente, pièce suivante'],
  [['menu'], 'Menu du jeu'],
  [['view'], 'Cette fenêtre'],
];
const PAGE_HELP = [
  [['dpad', 'ls'], 'Choisir un bouton, un lien, une carte'],
  [['a'], 'Valider'],
  [['b'], 'Retour, fermer'],
  [['y'], 'Afficher le mot de passe (sur son champ)'],
  [['lb', 'rb'], 'Sections de la page'],
  [['rs'], 'Faire défiler'],
  [['menu'], 'Menu'],
  [['view'], 'Cette fenêtre'],
];

export function initPad() {
  if (window.__tamaPad) return window.__tamaPad;
  const html = document.documentElement;
  const onGame = () => !!document.getElementById('game');
  const frameEl = () => document.querySelector('.room-frame');
  const hints = createHints();
  // the symbol of the touch next to the paw: the button of the controller in use, or the key Entrée when the keyboard moves the paw
  const ENTER = '<svg class="pad-glyph is-pill" viewBox="0 0 52 24" style="width:2.9em" aria-label="Entrée" role="img"><rect x=".8" y="3" width="50.4" height="18" rx="6" fill="#fffaf1" stroke="#4a3426" stroke-width="1.6"/><text x="26" y="16.2" text-anchor="middle" font-size="10.5" font-weight="900" fill="#4a3426" font-family="Nunito, sans-serif">Entrée</text></svg>';
  let devices = null;
  const paw = createPaw({ glyph: (k) => (k === 'a' && devices?.pointer === 'keys' ? ENTER : glyphSvg(hints.family, k)) });
  let keys = null;
  devices = createDevices({ holding: () => paw.pressed });
  const nav = createNav();
  const step = createNav({ delay: 0, rate: 16 });                     // the cross moves the paw by small regular steps
  let pawPlaced = false;
  let pawArrive = true;                                               // its small jump: when the paw starts (again) to point
  let lastCtx = '';
  let lastRoomMove = 0;
  let settledAt = 0;                                                  // no touch before (a change of room)
  let aBlocked = false;                                               // A still down after a cancelled gesture: it must come up first
  let rel = null;                                                     // where the paw is in the room, in proportions (kept from room to room)
  let lastNow = 0;
  let lastCaret = 0;
  let lastTrusted = { t: 0, el: null };
  let lastPad = { t: 0, el: null };
  const padPoints = () => devices.pointer === 'pad';
  vkb.setGlyph((k) => glyphSvg(hints.family, k));

  // ---- The situation ----
  function context() {
    if (vkb.keysChosen()) return 'keyboard';                          // the controller is on the keys of the game keyboard
    if (hints.helpOpen) return 'panel';
    if (!onGame()) return 'page';
    if (focus.layer() !== document.body) return 'panel';             // a list, the menu, a choice, the game of cards, a dialog
    return 'scene';
  }
  const inScene = () => context() === 'scene';

  // ---- Presence: what is seen follows the way the player points ----
  devices.onChange((now, was) => {
    // the pastille follows the hand: a finger or the mouse take it away (the mouse shows it again by hovering a panel); the controller
    // and the keyboard show it again on what they had chosen
    if (now === 'touch' || now === 'mouse') pastille.hide();
    else if ((now === 'pad' || now === 'keys') && focus.current() && context() !== 'scene') pastille.show(focus.current());
    html.classList.toggle('pad-active', now === 'pad');               // the selection of the panels, for the controller only
    if (devices.paw) {
      // what the mouse left lit (it rests over an object, unmoved) belongs to the mouse: one pointer, one hover
      hideTip();
      document.querySelectorAll('.is-lit').forEach((el) => el.classList.remove('is-lit'));
      if (inScene()) showPaw();
      keys?.wake();
      return;
    }
    if (was === 'pad' || was === 'keys') { paw.leave(); pawArrive = true; syncCursor(); }   // the paw fades away where it was
  });
  // the system cursor is hidden while the paw is on screen, and only then (never two pointers, never none)
  const syncCursor = () => html.classList.toggle('pad-cursor', paw.shown && !paw.leaving);

  document.addEventListener('keydown', (e) => {
    if (e.isTrusted && (e.key === 'Enter' || e.key === ' ')) lastTrusted = { t: performance.now(), el: e.target };
  }, true);
  // A real click right after a pad press on the same thing (some drivers send both) is swallowed: one action only
  document.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    const t = performance.now();
    if (t - lastPad.t < TWIN_MS && lastPad.el && (lastPad.el === e.target || lastPad.el.contains(e.target))) { e.stopImmediatePropagation(); e.preventDefault(); return; }
    lastTrusted = { t, el: e.target };
  }, true);

  // ---- The paw in the scene ----
  /** The part of the room on screen (a phone shows a part of the room, that pans): the place of the paw is kept in it. */
  function seen() {
    const f = frameEl()?.getBoundingClientRect();
    if (!f) return null;
    const c = document.querySelector('.room-cell')?.getBoundingClientRect() || f;
    const left = Math.max(f.left, c.left); const top = Math.max(f.top, c.top);
    return { left, top, width: Math.min(f.right, c.right) - left, height: Math.min(f.bottom, c.bottom) - top };
  }
  /** Where the paw goes back in the room: the same place, in proportions of the part of the room on screen. */
  function placeInRoom() {
    const v = seen();
    if (!v || !rel) return null;
    const m = paw.size * 0.4;
    return {
      x: Math.max(v.left + m, Math.min(v.left + v.width - m, v.left + rel.x * v.width)),
      y: Math.max(v.top + m, Math.min(v.top + v.height - m, v.top + rel.y * v.height)),
    };
  }
  function remember() {
    const v = seen();
    if (!v || !paw.shown) return;
    const { x, y } = paw.position;
    if (x >= v.left && x <= v.left + v.width && y >= v.top && y <= v.top + v.height) rel = { x: (x - v.left) / v.width, y: (y - v.top) / v.height };
  }
  function showPaw() {
    if (paw.shown && !paw.leaving) return;
    let at;
    if (!pawPlaced) {
      // the first time: on the pet (or on what Tab had reached)
      const from = document.activeElement?.closest?.('.room-frame .room-zone, #pet') || document.querySelector('#pet .pet-rig');
      const r = from?.getBoundingClientRect();
      if (r?.width) at = { x: r.left + r.width / 2, y: r.top + r.height * 0.55 };
    }
    paw.show(at, { arrive: pawArrive });
    pawPlaced = true; pawArrive = false; syncCursor();
    if (document.activeElement && document.activeElement !== document.body && document.activeElement.closest('.room-frame, #game')) document.activeElement.blur();
  }
  /** The touch of the paw (A, Enter, Space). Refused while a room is changing. */
  function press() {
    if (performance.now() < settledAt || !paw.shown) return false;
    paw.press(); return true;
  }
  function release(cancel) { paw.release(cancel); remember(); devices.settle(); }

  // A change of room: what the paw held is let go WITHOUT a click, the key or the button still down must come up before it counts,
  // nothing is touched until the new room is on screen, and the paw is put back at the same place of the room.
  let roomOf = frameEl()?.dataset.room;
  const roomWatch = new MutationObserver(() => {
    const now = frameEl()?.dataset.room;
    if (now === roomOf) return;
    roomOf = now;
    settledAt = performance.now() + ROOM_SETTLE;
    if (paw.pressed) { keys?.cancel(); if (paw.pressed) paw.release(true); aBlocked = true; }
    if (paw.shown) requestAnimationFrame(() => { const at = placeInRoom(); if (at) paw.place(at); });
  });
  if (frameEl()) roomWatch.observe(frameEl(), { attributes: true, attributeFilter: ['data-room'] });
  document.addEventListener('room:leaving', () => {
    settledAt = performance.now() + ROOM_SETTLE + 600;               // the fade of the house lasts 0.6 s
    remember();
    if (paw.pressed) { keys?.cancel(); if (paw.pressed) paw.release(true); aBlocked = true; }
  });

  // The window loses the focus (another window, a notification) or is hidden: the browser stops giving the state of the controller, so a
  // button held then never comes up. What the paw held is let go WITHOUT a click, and A must come up before it counts again.
  const letGo = () => { if (paw.pressed && !keys?.holding) { paw.release(true); aBlocked = true; } };
  window.addEventListener('blur', letGo);
  document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); });

  keys = createKeys({ paw, devices, scene: inScene, panel: () => context() === 'panel', move: (dir) => focus.move(dir), show: showPaw, press, release: (cancel) => release(cancel), moved: remember });

  /** A change of situation: the paw goes away in a panel (it comes back where it was), a panel gets its first element selected. */
  function enter(ctx, from) {
    if (ctx === 'scene') {
      // back in the scene: the focus the game gave back to a button (after a panel) is let go, or the browser would draw its
      // form ring there; the paw points, nothing is "selected"
      focus.unmark();
      if (devices.paw) { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); showPaw(); keys.wake(); }
      return;
    }
    if (from === 'scene') {
      if (paw.pressed) { keys.cancel(); if (paw.pressed) paw.release(true); }
      remember(); paw.hide(); syncCursor();
      if (padPoints() && ctx === 'panel' && !focus.layer().contains(document.activeElement)) focus.move({ x: 0, y: 1 });
    }
  }
  // the situation also changes without the controller (a panel opened with the mouse, the keyboard): checked a few times a second
  const watch = setInterval(() => { const c = context(); if (c !== lastCtx) { enter(c, lastCtx); lastCtx = c; } }, 120);

  // ---- Actions of the panels and pages ----
  /** Y on a password field: its eye (shows or hides what is written). */
  const eye = (input) => input?.closest?.('.field')?.querySelector('.field-eye')?.click();
  function confirm() {
    const target = focus.current() || document.activeElement;
    // a field: A opens the keyboard of the game on it (a controller has no other way to write)
    if (target?.matches?.('input[type="text"], input[type="password"], input:not([type]), input[type="email"]') && focus.visible(target)) { textEntry.openOn(target, { withKeys: true }); return; }
    const t = performance.now();
    if (t - lastTrusted.t < TWIN_MS && target && (lastTrusted.el === target || target.contains?.(lastTrusted.el))) return;   // already done by the mouse / the key
    const el = focus.activate();
    if (el) lastPad = { t, el };
    else if (!focus.current()) focus.move({ x: 0, y: 1 });             // nothing selected yet: the first press selects
  }
  /** B: the stack of « back » (resources/js/ui/back.js), like Escape: the top layer, and that one only. */
  const goBack = () => backStack.back('pad');
  // the layers of the controller itself: the paw holding something (a gesture), the window of the controls
  backStack.layer({ name: 'geste de la patte', rank: backStack.RANK.GESTURE, isOpen: () => paw.pressed,
    close: () => { keys.cancel(); if (paw.pressed) release(true); aBlocked = true; } });
  backStack.layer({ name: 'commandes', rank: backStack.RANK.POPOVER, isOpen: () => hints.helpOpen, close: () => hints.closeHelp() });
  // a page of the site (shop, bag, journal...): back to the page before, or the game
  if (!onGame() && !document.getElementById('entry') && !document.getElementById('creator')) {
    // (the page leaves a few frames later: until then it is « closing », and a second press is absorbed instead of going back twice)
    let leaving = false;
    window.addEventListener('pageshow', () => { leaving = false; });   // (back on this page from the cache of the browser)
    backStack.layer({ name: 'page', rank: backStack.RANK.SCREEN, isOpen: () => true, closing: () => leaving, close: () => {
      leaving = true; backStack.leaving();
      const same = document.referrer && new URL(document.referrer).origin === location.origin;
      if (same) history.back(); else location.href = '/game';
    } });
  }
  function changeRoom(stepBy) {
    const doors = [...document.querySelectorAll('#room-menu [data-room-go]')];
    if (!doors.length || performance.now() - lastRoomMove < ROOM_COOLDOWN) return;
    const i = doors.findIndex((d) => d.classList.contains('is-current'));
    const next = doors[i + stepBy];
    if (!next) return;                                                // the ends do not wrap: no surprise jump from the garden to the bedroom
    lastRoomMove = performance.now();
    next.click();                                                     // the same path as the list of the rooms (refused while asleep or busy)
  }
  function section(stepBy) {
    // a place of the game (shop, bag, album): its sections are tabs (resources/js/pages/place.js), LB / RB go from one to the next
    const tabs = [...document.querySelectorAll('.place-tab[data-tab]')];
    if (tabs.length) {
      const now = Math.max(0, tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true'));
      const next = tabs[(now + stepBy + tabs.length) % tabs.length];
      next.click();
      const panel = document.getElementById(next.getAttribute('aria-controls'));
      focus.select(focus.candidates().find((el) => panel?.contains(el)) ?? next);
      return;
    }
    const heads = [...document.querySelectorAll('main h2, main h1, .card h2')].filter((h) => focus.visible(h));
    if (heads.length < 2) return;
    const y = innerHeight * 0.25;
    const i = heads.findIndex((h) => h.getBoundingClientRect().top > y + 4);
    const now = i < 0 ? heads.length - 1 : Math.max(0, i - 1);
    const target = heads[Math.max(0, Math.min(heads.length - 1, now + stepBy))];
    target.scrollIntoView({ block: 'start', behavior: 'smooth' });
    const after = focus.candidates().find((el) => target.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (after) setTimeout(() => focus.select(after), 250);
  }
  function scroll(v, dt) {
    if (!v.m) return;
    const speed = 900 * Math.pow(v.m, 1.5) * (dt / 1000);
    const cell = document.querySelector('.room-cell');
    if (cell && cell.scrollWidth > cell.clientWidth + 2 && Math.abs(v.x) > Math.abs(v.y)) { cell.scrollBy({ left: v.x / v.m * speed, behavior: 'instant' }); return; }
    const box = focus.current()?.closest('.arena-area, .pad-help-card, .place-panel, main') ?? document.querySelector('.place-panel');
    const scroller = box && box.scrollHeight > box.clientHeight + 2 && (box.tagName !== 'MAIN' || box.classList.contains('place-panel')) ? box : document.scrollingElement;
    scroller.scrollBy({ top: v.y / v.m * speed, left: 0 });
  }
  /** The window of the controls (also the entry « Commandes » of the menu of the game). */
  function openHelp() {
    hints.toggleHelp(onGame() ? SCENE_HELP : PAGE_HELP);
    if (hints.helpOpen && padPoints()) focus.select(document.querySelector('.pad-help-close'));
  }
  const openMenu = () => {
    const menu = document.querySelector('.hud-menu');
    if (menu) { menu.click(); focus.select(document.querySelector('#site-menu a')); }
    else focus.select([...document.querySelectorAll('.place-home')].find((a) => focus.visible(a)));   // (a place of the game: the way home)
  };

  // ---- Each frame of the active pad ----
  // e: the buttons pressed / released since the last frame (edges given by Gamepads.js, pad/input.js)
  function onFrame(c, now, p, e) {
    const dt = lastNow ? Math.min(50, now - lastNow) : 16;
    lastNow = now;
    const stick = radial(c.lx, c.ly, 0.15);
    // (measured on the raw tilt: a light push of 30 % already wakes the controller up)
    const used = e.pressed.size || Math.hypot(c.lx, c.ly) > 0.25 || Math.hypot(c.rx, c.ry) > 0.4 || c.up || c.down || c.left || c.right;
    if (used) devices.padUsed();
    if (e.released.has('a')) { aBlocked = false; devices.settle(); }   // a device that waited for the end of a gesture takes over now
    if (!padPoints()) return;                                         // another way of pointing is in use: the controller waits its turn

    if (e.pressed.has('view')) openHelp();
    const ctx = context();
    if (ctx !== lastCtx) { enter(ctx, lastCtx); lastCtx = ctx; }
    if (ctx === 'scene') {
      if (!paw.shown || paw.leaving) showPaw();
      paw.update(stick, step.update({ ...c, lx: 0, ly: 0 }, now), dt, now);
      remember();
      if (e.pressed.has('a') && !aBlocked) press();
      if (e.released.has('a') && paw.pressed && !keys.holding) release(false);
      if (e.pressed.has('b')) goBack();                               // drop what is held, else close / stop / the room before (the stack)
      if (e.pressed.has('lb')) changeRoom(-1);
      if (e.pressed.has('rb')) changeRoom(1);
      if (e.pressed.has('menu') && !hints.helpOpen) openMenu();
      scroll(radial(c.rx, c.ry, 0.2), dt);
      return;
    }
    // the keyboard of the game: the directions walk its keys, A types, X erases, B closes (the stack of « back »), LB capitals, RB digits
    // and signs, Menu validates, Y shows the password, the right stick moves the caret in the text
    if (ctx === 'keyboard') {
      const d = nav.update(c, now);
      // up from the first row: back to the form above (the keyboard stays open, it writes in the field chosen last)
      if (d && !vkb.move(d)) {
        const r = vkb.pickedRect?.() ?? { left: innerWidth / 2, top: innerHeight, width: 1, height: 1 };
        const form = vkb.current()?.closest('.entry-stack, .casting-plate');
        focus.moveFrom(r, d, form ?? focus.layer());              // (the form the keyboard serves: the selection never leaves it this way)
      }
      if (e.pressed.has('a')) vkb.press();
      if (e.pressed.has('b')) backStack.back('pad');
      if (e.pressed.has('x')) vkb.eraseOne();
      if (e.pressed.has('lb')) vkb.shift();
      if (e.pressed.has('rb')) vkb.togglePlane();
      if (e.pressed.has('menu')) vkb.enter();
      if (e.pressed.has('y')) eye(vkb.current());
      if (Math.abs(c.rx) > 0.6 && now - lastCaret > 160) { lastCaret = now; vkb.caret(Math.sign(c.rx)); }
      return;
    }
    // a panel, a page: the selection follows the structure. The keyboard of the game open under a form: down from the bottom of the
    // form goes onto its keys; X, LB, RB and Menu keep their meaning for writing (erase, capitals, signs, Valider)
    const dir = nav.update(c, now);
    if (dir) {
      const before = focus.current();
      const el = focus.move(dir);
      if (vkb.isOpen() && dir.y > 0 && (!el || !el.closest('.entry-stack, .casting-plate'))) {
        if (el && before) focus.select(before);
        const r = (before ?? vkb.current())?.getBoundingClientRect();
        vkb.enterKeys(r ? r.left + r.width / 2 : null);
      }
    }
    if (vkb.isOpen()) {
      if (e.pressed.has('x')) vkb.eraseOne();
      if (e.pressed.has('lb')) vkb.shift();
      if (e.pressed.has('rb')) vkb.togglePlane();
      if (e.pressed.has('menu')) { vkb.enter(); return; }
    }
    if (e.pressed.has('a')) confirm();
    if (e.pressed.has('b')) goBack();
    if (e.pressed.has('y')) eye(document.activeElement);
    if (ctx === 'page') { if (e.pressed.has('lb')) section(-1); if (e.pressed.has('rb')) section(1); }
    if (e.pressed.has('menu') && !hints.helpOpen && ctx === 'page') openMenu();
    scroll(radial(c.rx, c.ry, 0.2), dt);
  }

  /** « Manette prête » only for a controller newly plugged in during this visit (not for each page, nor a device change). */
  function announce(p) {
    let seen = [];
    try { seen = JSON.parse(sessionStorage.getItem(SEEN_PADS) || '[]'); } catch (e) { /* private mode */ }
    if (seen.includes(p.id)) return;
    try { sessionStorage.setItem(SEEN_PADS, JSON.stringify([...seen, p.id])); } catch (e) { /* private mode */ }
    hints.ready();
  }
  function forget(p) {
    try { sessionStorage.setItem(SEEN_PADS, JSON.stringify(JSON.parse(sessionStorage.getItem(SEEN_PADS) || '[]').filter((id) => id !== p.id))); } catch (e) { /* private mode */ }
  }

  const input = createPadInput({
    onConnect: (p) => { hints.setFamily(p.family); html.classList.add('has-pad'); announce(p); },
    onDisconnect: (p) => {
      forget(p);
      if (!p.left) {
        html.classList.remove('has-pad');
        if (paw.pressed && !keys.holding) paw.release(true);
        if (padPoints()) { paw.hide(); syncCursor(); pawArrive = true; }
        devices.padGone();
      }
    },
    onActive: (p) => { hints.setFamily(p.family); nav.reset(); },
    onFrame,
  });
  hints.fillPage();
  // the selection of a panel follows the focus when the game moves it itself (a list that opens, a game that starts or ends)
  document.addEventListener('focusin', (e) => {
    if (!(e.target instanceof Element)) return;
    if (context() !== 'scene') { if (padPoints()) focus.mark(e.target); return; }
    // in the scene the paw points: a focus the game gives itself (the first food of the fridge, a tool) must not look selected
    if (devices.paw && e.target.closest('.room-frame')) e.target.blur();
  });
  // « Commandes de la manette » in the Réglages (components/ui/settings-panel.blade.php): the window of the controls
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-pad-help]')) { if (document.querySelector('#site-menu')?.hidden === false) document.querySelector('.hud-menu')?.click(); openHelp(); } });

  window.__tamaPad = {
    input, hints, focus, paw, devices, keys,
    get device() { return devices.pointer; },
    get context() { return context(); },
    get roomPlace() { return rel; },
    destroy() { input.destroy(); devices.destroy(); hints.destroy(); paw.destroy(); keys.destroy(); clearInterval(watch); roomWatch.disconnect(); window.__tamaPad = null; },
  };
  return window.__tamaPad;
}
