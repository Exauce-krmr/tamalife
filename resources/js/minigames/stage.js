// The arena: the screen of the optional mini-games (grooming left it: it is now done in the room, see pet/care/groom.js). It opens over the room (no page change), shows the menu, runs the
// chosen game, asks the server for the result and shows it. The server decides the reward (app/services/MiniGames.php):
// this file only draws and sends what the game counted.
//
//   menu  ->  game (resources/js/minigames/<game>.js)  ->  result  ->  menu or the room
//
// Each game is a module with create({ area, makeActor, session, settings, reduced, hud, onEnd }) that returns { destroy() }
// and calls onEnd(result) when the game is over.
import gsap from 'gsap';
import { refreshIcons } from '../shared/icons.js';
import * as backStack from '../ui/back.js';
import { toast, postJson, COIN_SVG } from '../shared/ui.js';
import { createActor } from './actor.js';
import * as memory from './memory.js';
import { motionQuery } from '../shared/motion.js';

const GAMES = {
  memory: { module: memory, icon: 'sparkles',   name: 'Jeu de mémoire',          desc: "Retrouve les paires de cartes. À toi de choisir la difficulté.",         time: 'environ 1 minute' },
};
const LEVELS = [['easy', 'Facile'], ['medium', 'Moyen'], ['hard', 'Difficile']];
const RATINGS = {
  great: ['Superbe partie !', 'text-leaf-deep'], good: ['Bien joué !', 'text-teal-deep'],
  ok: ['Pas mal du tout !', 'text-sky-deep'], try: ["On réessaie quand tu veux", 'text-muted'],
};
const STATS = { happiness: 'Bonheur', energy: 'Énergie', cleanliness: 'Propreté' };

export function createArena({ petElement, getState, onState }) {
  const reducedQuery = motionQuery;
  let root = null;          // the overlay
  let frame = null;         // the room frame (when the game is played in it)
  let embedded = false;     // played in the room frame (true) or over the whole screen (false)
  let area = null;          // the play area
  let actors = [];          // the pet copies of the current screen
  let game = null;          // the running game { destroy }
  let busy = false;         // a request is running
  let last = null;          // the last game started { key, level }

  const clean = () => {
    if (game) { game.destroy(); game = null; }
    actors.forEach((a) => a.destroy());
    actors = [];
    area.replaceChildren();
  };
  const makeActor = (size) => {
    const actor = createActor(petElement, area, { size, reduced: reducedQuery.matches });
    actors.push(actor);
    return actor;
  };

  function build() {
    root = document.createElement('div');
    root.id = 'arena';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Jeu de mémoire');
    // The game is played in the playroom. On a screen with room enough, it is played IN the room frame (the playroom stays visible around
    // the table); on a small one (a phone) it takes the whole screen, over a copy of the playroom drawing.
    frame = document.querySelector('.room-frame');
    embedded = !!frame && frame.dataset.room === 'playroom' && frame.clientWidth >= 640 && frame.clientHeight >= 400;
    root.className = `scene arena ${embedded ? 'is-embedded' : 'is-full'}`;
    root.innerHTML = `
      <div class="arena-backdrop" aria-hidden="true"></div>
      <div class="arena-table" aria-hidden="true"></div>
      <button id="arena-close" class="scene-back arena-back" aria-label="Retour à la salle de jeux" data-tip="Retour à la salle de jeux : la partie en cours est abandonnée"><i data-lucide="arrow-left"></i><span>Retour</span></button>
      <h2 id="arena-title" class="arena-title"><span>Jeu de mémoire</span></h2>
      <div id="arena-area" class="arena-area"></div>`;
    if (embedded) {
      frame.appendChild(root);
      frame.classList.add('is-gaming');
    } else {
      const bg = document.querySelector('.room-back[data-room-layer="playroom"]')?.cloneNode(true);
      if (bg) {
        bg.removeAttribute('data-room-layer');
        bg.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));      // a copy: its ids must not shadow the real drawing
        bg.classList.add('arena-bg');
        root.querySelector('.arena-backdrop').appendChild(bg);
      }
      document.body.appendChild(root);
    }
    area = root.querySelector('#arena-area');
    root.querySelector('#arena-close').addEventListener('click', close);
    refreshIcons();
  }

  const title = (text) => { root.querySelector('#arena-title span').textContent = text; };

  // ---- Menu ----

  /** Why the pet cannot play now (the server checks again, this only explains before the click). */
  function unavailable(key) {
    const { pet, activity, minigames } = getState();
    if (!pet.alive) return `${pet.name} n'est plus là.`;
    if (activity.type === 'sleep') return `${pet.name} dort.`;
    if (pet.health < 30) return `${pet.name} est trop faible pour ce jeu.`;
    if (pet.energy < minigames.energy_min[key]) return `${pet.name} est trop fatigué pour ce jeu.`;
    return null;
  }

  function showMenu() {
    clean();
    root.classList.remove('is-playing');
    title('Jeu de mémoire');
    const { pet, minigames } = getState();
    const reason = unavailable('memory');
    const buttons = LEVELS.map(([lv, label], i) => `<button data-game="memory" data-level="${lv}" class="arena-level" ${reason ? 'disabled' : ''} style="--n:${[4, 6, 8][i]}">
        <span class="arena-cards" aria-hidden="true">${'<i></i>'.repeat([4, 6, 8][i])}</span><span class="arena-level-name">${label}</span><span class="arena-level-pairs">${[4, 6, 8][i]} paires</span></button>`).join('');
    const limit = minigames.coins_left <= 0 ? `<p class="arena-note">Plus de pièces à gagner aujourd'hui avec les jeux : joue juste pour le plaisir.</p>` : '';
    area.innerHTML = `<div class="arena-menu">${reason ? `<p class="arena-note arena-warn">${reason}</p>` : ''}<div class="arena-levels">${buttons}</div>${limit}</div>`;
    area.querySelectorAll('[data-game]').forEach((b) => b.addEventListener('click', () => start(b.dataset.game, b.dataset.level || '')));
    const actor = createActor(petElement, area.querySelector('.arena-menu'), { size: 130, reduced: reducedQuery.matches });
    actors.push(actor);
    actor.box.classList.add('arena-menu-pet');
    refreshIcons();
    root.querySelector('#arena-close').focus();
  }

  // ---- Playing ----

  async function start(key, level) {
    if (busy) return;
    busy = true;
    try {
      const session = await postJson('/minigame/start', { game: key, level });
      last = { key, level: session.level };
      clean();
      title(GAMES[key].name);
      root.classList.add('is-playing');        // during the game the title makes room for the counters
      const hud = document.createElement('div');
      hud.className = 'pointer-events-none absolute right-3 top-2 z-10 flex items-center gap-2 text-sm font-extrabold';
      area.appendChild(hud);
      game = GAMES[key].module.create({
        area, makeActor, session, settings: session.settings, reduced: reducedQuery.matches, hud, name: getState().pet.name,
        onEnd: (counted) => finish(session, counted),
      });
    } catch (e) {
      toast(e.message, 'error');
      if (e.status === 401) window.location.href = '/login';
      if (area.querySelector('[data-game]') === null) showMenu();
    }
    busy = false;
  }

  async function finish(session, counted) {
    if (game) { game.destroy(); game = null; }
    let answer = null;
    let error = null;
    try {
      answer = await postJson('/minigame/finish', { token: session.token, result: counted });
      onState(answer);                       // the room shows the new state (coins, stats, memories) right away
    } catch (e) {
      error = e.message;
    }
    showResult(answer, error);
  }

  // ---- Result ----

  function showResult(answer, error) {
    clean();
    root.classList.remove('is-playing');
    const g = GAMES[last.key];
    title(g.name);
    const name = getState().pet.name;
    let body;
    if (error) {
      body = `<h3 class="text-2xl text-muted">La partie n'a pas été comptée</h3><p class="mt-2 text-sm text-ink/85">${error}</p>`;
    } else {
      const r = answer.result;
      const [heading, color] = RATINGS[r.rating];
      const effects = Object.entries(r.effects).filter(([k]) => STATS[k]).map(([k, v]) => `<li class="flex justify-between gap-6"><span>${STATS[k]}</span><span class="font-extrabold ${v > 0 ? 'text-leaf-deep' : 'text-muted'}">${v > 0 ? '+' : ''}${v}</span></li>`).join('');
      const rewards = [
        `<li class="flex justify-between gap-6"><span>Score</span><span class="font-extrabold">${Math.round(r.quality * 100)} / 100</span></li>`,
        `<li class="flex items-center justify-between gap-6"><span>Pièces</span><span class="flex items-center gap-1 font-extrabold text-sun-deep">${COIN_SVG}+${r.coins}</span></li>`,
        r.food ? `<li class="flex justify-between gap-6"><span>Friandises</span><span class="font-extrabold text-leaf-deep">+${r.food}</span></li>` : '',
      ].join('');
      const note = r.limited ? `<p class="mt-3 text-sm text-muted">Plus de pièces à gagner pour le moment : rejoue pour le plaisir.</p>` : '';
      body = `<h3 class="text-3xl ${color}">${heading}</h3>
        <ul class="mt-4 w-full max-w-xs space-y-1 text-left text-sm">${rewards}${effects}</ul>${note}`;
    }
    area.innerHTML = `<div class="arena-result">
      <div id="arena-actor" class="relative" style="width:clamp(120px,22vmin,200px);height:clamp(120px,22vmin,200px)"></div>${body}
      <div class="mt-2 flex flex-wrap justify-center gap-3">
        <button id="arena-again" class="btn" style="--btn:#b3a2ea"><i data-lucide="play" class="size-5"></i>Rejouer</button>
        <button id="arena-menu" class="btn btn-soft"><i data-lucide="sparkles" class="size-5"></i>Autre niveau</button>
        <button id="arena-room" class="btn btn-soft"><i data-lucide="x" class="size-5"></i>Retour à la salle de jeux</button>
      </div></div>`;
    const holder = area.querySelector('#arena-actor');
    const actor = createActor(petElement, holder, { size: Math.round(Math.max(120, Math.min(200, Math.min(window.innerWidth, window.innerHeight) * 0.22))), reduced: reducedQuery.matches });
    actors.push(actor);
    actor.place(0, 0);
    if (!error && answer.result.quality >= 0.5) actor.proud();
    else if (!error) actor.cheer(false);
    area.querySelector('#arena-again').addEventListener('click', () => start(last.key, last.level));
    area.querySelector('#arena-menu').addEventListener('click', showMenu);
    area.querySelector('#arena-room').addEventListener('click', close);
    refreshIcons();
    area.querySelector('#arena-again').focus();
    root.setAttribute('aria-label', `Résultat : ${name}`);
  }

  // ---- Open / close ----

  function open() {
    if (root) return;
    build();
    if (!embedded) document.body.style.overflow = 'hidden';
    gsap.fromTo(root, { opacity: 0 }, { opacity: 1, duration: reducedQuery.matches ? 0 : 0.2 });
    showMenu();
  }

  function close() {
    if (!root) return;
    clean();
    root.remove();
    frame?.classList.remove('is-gaming');
    root = area = frame = null;
    document.body.style.overflow = '';
    onState(null);            // back to the room: ask the server for a fresh state
  }

  // Escape / B (the stack of « back »): the table of the memory game closes
  backStack.layer({ name: 'mémoire', rank: backStack.RANK.PANEL, isOpen: () => !!root, close: () => close() });

  return { open, close, isOpen: () => !!root };
}
