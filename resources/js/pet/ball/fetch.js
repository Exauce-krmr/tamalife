// The ball game, in the room, with the real pet: "play fetch".
//
//   1. the player taps the ball (or "Jouer"): the ball comes to the front of the room and the pet gets ready
//   2. the player takes the ball and THROWS it: flick it with the mouse or a finger, or tap a place of the floor, or use the
//      arrow keys / Enter. The ball flies, bounces and rolls (the throw is a little different each time)
//   3. the pet runs after it with the way of running of its species, catches it (its own way), and BRINGS IT BACK to the player
//   4. the player throws again, as many times as wished. The session ends when the pet is tired, when the player stops
//      (the cross, Escape) or when nothing happens for a while.
//
// How it is judged: the server opens a "ball" session (MiniGames::start, which refuses a tired, ill or sleeping pet) and, at the end,
// receives { perfect, good, miss } like the old game; it checks them against the time that passed and decides the rewards, the daily
// limits and the effects, exactly as before. Throwing a lot does not give more: the number of coins per session shrinks when sessions
// are repeated and is capped per day, and the browser cannot send more catches than the time allows. Nothing here changes a number.
import gsap from 'gsap';
import { refreshIcons } from '../../shared/icons.js';
import * as backStack from '../../ui/back.js';
import { speciesOf } from '../species/index.js';
import { reducedMotion } from '../../shared/motion.js';

const BASE = { xMin: 110, xMax: 690, yMin: 490, yMax: 566 };      // where the ball may land (room units, the 800 x 600 drawing)
const FLOOR = { ...BASE };                                          // narrowed to what is really visible (a tall room on a phone shows less of the width)
const START = { x: 205, y: 554 };                                   // where the ball of the room lies
const READY = { x: 330, y: 560 };                                   // where it waits for the first throw
const BALL = 40;                                                    // its size in room units
const MIN_SECONDS = 26;                                             // the server wants at least 25 s for a rewarded session
const IDLE_END = 28;                                                // seconds of nothing before the pet lies down and it ends
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = gsap.utils.random;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BALL_SVG = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="#ffb347" stroke="#e08a2e" stroke-width="2"/><path d="M5 18Q20 30 35 18" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><path d="M11 10Q16 6 22 6" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".7"/></svg>';

export function createFetch({ frame, petView, species, getTendencies, getEnergy, begin, finish, onEnd }) {
  const sp = speciesOf(species);
  const reduced = () => reducedMotion();
  let active = false; let status = 'idle'; let ended = false;
  let ball = { x: START.x, y: START.y, z: 0 };
  let el = null; let shadow = null; let layer = null; let exit = null;
  let throws = 0; let maxThrows = 8; const tally = { perfect: 0, good: 0, miss: 0 };
  let startedAt = 0; let idleTimer = null; let carrying = false; let carryDir = 1; let held = null;
  const timers = new Set();

  // ---- Where things are ----
  const resizer = new ResizeObserver(() => {
    const a = petView.pxToRoom(0, 0).x; const b = petView.pxToRoom(frame.clientWidth, 0).x;
    FLOOR.xMin = Math.max(BASE.xMin, a + 40); FLOOR.xMax = Math.min(BASE.xMax, b - 40);
    place();
  });
  const toPx = (x, y, z = 0) => { const p = petView.roomToPx(x, y); return { x: p.x, y: p.y - z * p.k, k: p.k }; };
  function place() {
    if (!el) return;
    const p = toPx(ball.x, ball.y, ball.z);
    const size = Math.max(30, BALL * p.k * (0.92 + 0.12 * clamp((ball.y - FLOOR.yMin) / (FLOOR.yMax - FLOOR.yMin), 0, 1)));   // never too small to touch
    el.style.width = el.style.height = `${size}px`;
    el.style.left = `${p.x - size / 2}px`;
    el.style.top = `${p.y - size * 0.62}px`;
    const g = toPx(ball.x, ball.y, 0);
    const s = clamp(1 - ball.z / 260, 0.45, 1);
    shadow.style.width = `${size * 0.95 * s}px`; shadow.style.height = `${size * 0.28 * s}px`;
    shadow.style.left = `${g.x - size * 0.475 * s}px`; shadow.style.top = `${g.y - size * 0.1}px`;
  }
  const side = () => clamp((ball.x - petView.fetchPos().x) / 220, -1, 1);
  const energyFactor = () => clamp((getEnergy() - 15) / 70, 0.15, 1);       // 0.15 (almost spent) to 1 (full of energy)
  const tend = () => ({ playful: 0.2, independent: 0.2, calm: 0.2, cuddly: 0.2, curious: 0.2, ...getTendencies() });
  const tweenTo = (obj, vars) => new Promise((resolve) => gsap.to(obj, { ...vars, onComplete: resolve }));

  // ---- The ball in the air ----
  /** The ball flies from where it is to `to`, bounces twice and rolls a little. Returns the place where it stops. */
  async function fly(to) {
    const from = { x: ball.x, y: ball.y };
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const dir = { x: (to.x - from.x) / (dist || 1), y: (to.y - from.y) / (dist || 1) };
    const peak = 60 + dist * 0.16 + (ball.z || 0);
    const flightTime = clamp(0.42 + dist / 950, 0.5, 1.05);
    if (reduced()) { ball.x = to.x; ball.y = to.y; ball.z = 0; place(); return { land: to, rest: to, dir, dist }; }
    const t0 = { t: 0 }; const z0 = ball.z;
    await tweenTo(t0, { t: 1, duration: flightTime, ease: 'none', onUpdate() {
      ball.x = from.x + (to.x - from.x) * t0.t; ball.y = from.y + (to.y - from.y) * t0.t;
      ball.z = z0 * (1 - t0.t) + peak * 4 * t0.t * (1 - t0.t); place(); el.style.transform = `rotate(${t0.t * 540}deg)`;
    } });
    let rest = { x: to.x, y: to.y };
    for (const [h, roll, dur] of [[0.34, 22, 0.3], [0.14, 12, 0.22]]) {                       // two bounces, each smaller, rolling on
      const b0 = { t: 0 }; const x0 = ball.x; const y0 = ball.y;
      const nx = clamp(x0 + dir.x * roll, FLOOR.xMin - 30, FLOOR.xMax + 30); const ny = clamp(y0 + dir.y * roll * 0.5, FLOOR.yMin, FLOOR.yMax);
      await tweenTo(b0, { t: 1, duration: dur, ease: 'none', onUpdate() { ball.x = x0 + (nx - x0) * b0.t; ball.y = y0 + (ny - y0) * b0.t; ball.z = peak * h * 4 * b0.t * (1 - b0.t); place(); } });
      rest = { x: nx, y: ny };
    }
    const r = { t: 0 }; const rx = ball.x; const ry = ball.y;
    const fx = clamp(rx + dir.x * 16, FLOOR.xMin - 30, FLOOR.xMax + 30); const fy = clamp(ry + dir.y * 6, FLOOR.yMin, FLOOR.yMax);
    await tweenTo(r, { t: 1, duration: 0.3, ease: 'power2.out', onUpdate() { ball.x = rx + (fx - rx) * r.t; ball.y = ry + (fy - ry) * r.t; ball.z = 0; place(); el.style.transform = `rotate(${720 + r.t * 140}deg)`; } });
    return { land: to, rest: { x: fx, y: fy }, dir, dist };
  }

  // ---- A whole throw: flight, chase, catch, bring back ----
  async function cycle(target) {
    status = 'flying'; clearTimeout(idleTimer); exit.hidden = false;
    throws += 1;
    const e = energyFactor(); const t = tend();
    const p0 = petView.fetchPos();
    petView.fetchNotice(clamp((target.x - p0.x) / 300, -1, 1));
    const flight = fly(target);
    // The pet sets off a moment after the throw (a tired or calm pet a bit later), towards where the ball comes down
    await sleep(reduced() ? 0 : (120 + (1 - e) * 260 + t.calm * 200 + rand(0, 120)));
    const speed = 300 * (sp.speed ?? 1) * (0.7 + 0.5 * e) * (0.9 + t.playful);
    const spot = (x, y, back = 34) => ({ x: clamp(x - (x > petView.fetchPos().x ? back : -back), FLOOR.xMin - 40, FLOOR.xMax + 40), y: clamp(y, FLOOR.yMin - 6, FLOOR.yMax) });
    const watch = setInterval(() => petView.fetchLook(side(), { quick: true }), 140);
    timers.add(watch);
    const goingTo = spot(target.x, target.y);
    const run1 = petView.fetchRun(goingTo, { speed });
    const landed = await flight;
    await run1;
    if (ended) return;
    // Sometimes the ball slips past it (more often when it is tired or calm): it has to turn and run again
    const slip = Math.random() < clamp(0.1 + (1 - e) * 0.18 - t.playful * 0.12 + t.calm * 0.06, 0.03, 0.4);
    let finalRest = landed.rest;
    if (slip) {
      finalRest = { x: clamp(landed.rest.x + landed.dir.x * 70, FLOOR.xMin - 20, FLOOR.xMax + 20), y: clamp(landed.rest.y + landed.dir.y * 20, FLOOR.yMin, FLOOR.yMax) };
      await tweenTo(ball, { x: finalRest.x, y: finalRest.y, duration: reduced() ? 0 : 0.45, ease: 'power2.out', onUpdate: place });
      await petView.fetchReact('shrug');
    }
    clearInterval(watch); timers.delete(watch);
    if (ended) return;
    await petView.fetchRun(spot(finalRest.x, finalRest.y, 26), { speed: speed * 0.8 });
    if (ended) return;
    // A reluctant pet (independent, or already tired) may just not bring the ball back this time
    const refuses = throws >= 2 && Math.random() < clamp(t.independent * 0.3 + (1 - e) * 0.18 - 0.04, 0, 0.35);
    if (refuses) {
      tally.miss += 1;
      await petView.fetchReact('refuse');
      return ready();
    }
    await petView.fetchCatch();
    if (ended) return;
    carrying = true;
    const follow = () => { const p = petView.fetchPos(); ball.x = p.x + carryDir * 12; ball.y = p.y + 3; ball.z = 64 * p.s; place(); };   // held in the mouth
    gsap.ticker.add(follow);
    // It brings the ball back to the player: the front of the room, a little differently each time
    const home = { x: clamp(READY.x + rand(-70, 150), Math.max(220, FLOOR.xMin + 20), Math.min(520, FLOOR.xMax - 20)), y: rand(548, 564) };
    carryDir = home.x >= petView.fetchPos().x ? 1 : -1;
    const stop = Math.random() < t.independent * 0.5 && !reduced();                 // an independent pet drops it a bit short and looks away
    const drop = stop ? { x: clamp(home.x + rand(-120, 120), FLOOR.xMin + 20, FLOOR.xMax - 20), y: rand(524, 548) } : home;
    await petView.fetchRun(drop, { speed: speed * 0.9 });
    gsap.ticker.remove(follow); carrying = false;
    if (ended) return;
    const rest = { x: drop.x + carryDir * 44, y: drop.y + 4 };
    if (!reduced()) await tweenTo(ball, { x: rest.x, y: rest.y, z: 0, duration: 0.25, ease: 'power2.in', onUpdate: place }); else { Object.assign(ball, { x: rest.x, y: rest.y, z: 0 }); place(); }
    // Counted: a good long throw brought back = perfect; a short one, or a slip = good
    if (!slip && landed.dist >= 140) tally.perfect += 1; else tally.good += 1;
    await petView.fetchReact(stop ? 'shrug' : 'joy');
    if (throws >= maxThrows) return end({ natural: true });
    ready();
  }

  function ready() {
    if (ended) return;
    status = 'ready';
    petView.fetchLook(side());
    el.classList.add('is-ready');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => end({ natural: true }), IDLE_END * 1000);     // nobody is throwing any more: the pet lies down
  }

  // ---- The player's gestures ----
  /** A target for a throw: `dx`/`dy` is a direction in room units, `power` a distance. */
  const targetFrom = (dx, dy, power) => {
    const n = Math.hypot(dx, dy) || 1;
    return { x: clamp(ball.x + (dx / n) * power + rand(-14, 14), FLOOR.xMin, FLOOR.xMax), y: clamp(ball.y + (dy / n) * power * 0.35 + rand(-6, 6), FLOOR.yMin, FLOOR.yMax) };
  };
  const go = (target) => { if (status === 'ready' && !ended) { el.classList.remove('is-ready'); cycle(target).catch(() => end({ natural: false })); } };

  function onBallDown(e) {
    if (status !== 'ready') return;
    e.preventDefault(); e.stopPropagation();
    clearTimeout(idleTimer);
    status = 'held'; held = { id: e.pointerId, samples: [{ t: performance.now(), x: e.clientX, y: e.clientY }], x0: e.clientX, y0: e.clientY };
    try { el.setPointerCapture(e.pointerId); } catch (error) { /* gone */ }
    el.classList.add('is-held'); el.classList.remove('is-ready');
  }
  function onBallMove(e) {
    if (status !== 'held' || e.pointerId !== held.id) return;
    const f = frame.getBoundingClientRect();
    const r = petView.pxToRoom(e.clientX - f.left, e.clientY - f.top);
    ball.x = clamp(r.x, FLOOR.xMin - 20, FLOOR.xMax + 20); ball.y = clamp(r.y + 12, FLOOR.yMin - 40, FLOOR.yMax); ball.z = 26; place();
    held.samples.push({ t: performance.now(), x: e.clientX, y: e.clientY });
    if (held.samples.length > 8) held.samples.shift();
    petView.fetchLook(side(), { quick: true });
  }
  function onBallUp(e) {
    if (status !== 'held' || e.pointerId !== held.id) return;
    el.classList.remove('is-held');
    const s = held.samples; const a = s[Math.max(0, s.length - 6)]; const b = s[s.length - 1];
    const dt = Math.max(16, b.t - a.t);
    const vx = (b.x - a.x) / dt; const vy = (b.y - a.y) / dt;
    const speed = Math.hypot(vx, vy); const moved = Math.hypot(b.x - held.x0, b.y - held.y0);
    held = null;
    ball.z = 0;
    if (speed < 0.12 && moved < 10) {                                         // a tap on the ball: a gentle toss in front of it
      status = 'ready'; return go(targetFrom(rand(-1, 1), -0.5, 150));
    }
    status = 'ready';
    go(targetFrom(vx, vy, clamp(90 + speed * 330, 110, 560)));                // a flick: the faster, the farther
  }
  function onFloor(e) {                                                       // a tap on the floor: throw there
    if (status !== 'ready' || e.target === el) return;
    const f = frame.getBoundingClientRect();
    const r = petView.pxToRoom(e.clientX - f.left, e.clientY - f.top);
    go({ x: clamp(r.x + rand(-12, 12), FLOOR.xMin, FLOOR.xMax), y: clamp(r.y + rand(-6, 6), FLOOR.yMin, FLOOR.yMax) });
  }
  function onKey(e) {
    if (status !== 'ready') return;
    // (the paw of the keyboard throws like the mouse: on the floor, or the ball held then let go; Enter alone, without the paw, throws
    // somewhere for a player who uses Tab)
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go({ x: rand(FLOOR.xMin + 40, FLOOR.xMax - 40), y: rand(FLOOR.yMin, FLOOR.yMax) }); }
  }

  // ---- Start and end ----
  async function start() {
    if (active) return { ok: false };
    if (!(await petView.fetchStart())) return { ok: false, reason: 'busy' };
    const answer = await begin();                                             // the server refuses a tired, ill or sleeping pet
    if (!answer.ok) { petView.fetchEnd(); return answer; }
    active = true; ended = false; status = 'idle'; startedAt = Date.now();
    resizer.observe(frame);
    const t = tend();
    maxThrows = clamp(Math.round((getEnergy() - 12) / 8 + t.playful * 3 - t.calm * 2), 5, 11);    // a tired pet plays for a shorter time
    const roomEl = frame.querySelector('#room-ball');
    roomEl?.setAttribute('display', 'none');                                   // the ball of the room is the one that is thrown
    layer = document.createElement('div'); layer.className = 'fetch-layer'; frame.appendChild(layer);
    shadow = document.createElement('span'); shadow.className = 'play-ball-shadow'; frame.appendChild(shadow);
    el = document.createElement('div'); el.className = 'play-ball'; el.innerHTML = BALL_SVG; frame.appendChild(el);
    exit = document.createElement('button'); exit.type = 'button'; exit.className = 'groom-exit'; exit.setAttribute('aria-label', 'Arrêter de jouer'); exit.dataset.tip = 'Arrêter de jouer quand tu veux';
    exit.innerHTML = '<i data-lucide="x"></i><span>Arrêter</span>'; frame.appendChild(exit); refreshIcons();
    exit.addEventListener('click', () => end({ natural: false, early: true }));
    el.addEventListener('pointerdown', onBallDown); el.addEventListener('pointermove', onBallMove);
    el.addEventListener('pointerup', onBallUp); el.addEventListener('pointercancel', onBallUp);
    layer.addEventListener('pointerup', onFloor);
    document.addEventListener('keydown', onKey);
    ball = { x: START.x, y: START.y, z: 0 }; place();
    const ready0 = { x: clamp(READY.x, FLOOR.xMin + 10, FLOOR.xMax - 10), y: READY.y };
    await tweenTo(ball, { x: ready0.x, y: ready0.y, duration: reduced() ? 0 : 0.6, ease: 'none', onUpdate() { ball.z = 70 * Math.sin(Math.PI * (gsap.getProperty(ball, 'x') - START.x) / ((ready0.x - START.x) || 1)); place(); } });
    ball.z = 0; place();
    petView.fetchNotice(side());
    ready();
    return { ok: true };
  }

  // Escape / B (the stack of « back »): the game stops at once, like « Arrêter »
  backStack.layer({ name: 'balle', rank: backStack.RANK.ACTIVITY, isOpen: () => active && !ended, close: () => end({ natural: false, early: true }) });

  /** Ends the session. `early`: the player stopped it (no waiting). Otherwise the pet winds down, the time is made up if needed. */
  async function end({ natural, early = false }) {
    if (ended || !active) return;
    ended = true; clearTimeout(idleTimer);
    document.removeEventListener('keydown', onKey);
    timers.forEach(clearInterval); timers.clear();
    status = 'ended';
    let result = null;
    if (!early) {                                                               // a natural end: it pants, then rests next to the ball
      await petView.fetchReact(natural && throws >= maxThrows ? 'tired' : 'rest');
      const wait = MIN_SECONDS * 1000 - (Date.now() - startedAt);
      if (wait > 0) await sleep(Math.min(wait, 12000));                          // a real session lasts at least this long (the server checks)
    }
    const seconds = (Date.now() - startedAt) / 1000;
    if (seconds >= MIN_SECONDS - 0.5 && tally.perfect + tally.good > 0) result = await finish({ ...tally });
    gsap.to([el, shadow], { opacity: 0, duration: reduced() ? 0 : 0.4 });
    await sleep(reduced() ? 0 : 420);
    resizer.disconnect(); Object.assign(FLOOR, BASE);
    el.remove(); shadow.remove(); layer.remove(); exit.remove();
    frame.querySelector('#room-ball')?.removeAttribute('display');
    petView.fetchEnd();
    active = false;
    onEnd(result);
  }

  return { start, stop: () => end({ natural: false, early: true }), isActive: () => active };
}
