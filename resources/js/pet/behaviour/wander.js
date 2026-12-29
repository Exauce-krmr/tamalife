// The timer and the simple walks of the pet in the room: now and then it goes to a place it likes (the toys, the window,
// the bowl...), looks at it for a moment, then stays still again. WHAT it does and WHEN is decided by autonomy.js
// (a weighted choice that includes "do nothing", long quiet moments and the other behaviors); this file runs the result.
import gsap from 'gsap';
import { ORIGINS } from '../body/parts.js';
import { SPOTS, spotIn } from '../body/motion.js';

const rand = gsap.utils.random;

/** What the pet looks at when it arrives (head only, in drawing units and degrees). */
const LOOK = {
  toys:    { x: -3, y: 6, rotation: 6, hold: 1.0 },
  window:  { x: 0, y: -5, rotation: -3, hold: 1.6 },
  bowl:    { x: 5, y: 4, rotation: 3, hold: 1.0 },
  bedEdge: { x: -6, y: 1, rotation: -3, hold: 0.9 },
};

export function createWanderer({ parts, motion, getProfile, isFree, getBias = () => ({}), autonomy, onCancel = () => {}, getRoom = () => null }) {
  let timer = null;      // waiting before the next choice
  let walk = null;       // behavior in progress (a walk or a special behavior)
  let current = null;    // its choice { name, detail }
  let last = 'home';     // never go twice to the same place in a row
  let interrupted = null; // a behavior that a touch or an action cut short: the pet may take it up again

  function pickSpot(weights) {
    const bias = getBias();                                   // the personality gives small preferences
    const w = (name) => weights[name] * (bias[name] ?? 1);
    const names = Object.keys(weights).filter((name) => name !== last);
    let roll = Math.random() * names.reduce((sum, name) => sum + w(name), 0);
    for (const name of names) {
      roll -= w(name);
      if (roll <= 0) return name;
    }
    return names[0];
  }

  function lookAt(name, profile) {
    const look = LOOK[name];
    const tl = gsap.timeline();
    if (!look) return tl;
    tl.to(parts.heads, { x: look.x, y: profile.headY + look.y, rotation: look.rotation, duration: 0.5, ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
    tl.to(parts.heads, { x: 0, y: profile.headY, rotation: 0, duration: 0.6, ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto' }, `+=${look.hold}`);
    return tl;
  }

  function schedule(first = false) {
    if (timer) timer.kill();
    const profile = getProfile();
    if (!profile) return;
    // A behavior that was cut short by the player is sometimes taken up again a few seconds later
    if (interrupted && Date.now() - interrupted.at < 120000 && Math.random() < 0.5) {
      const again = interrupted.choice;
      interrupted = null;
      timer = gsap.delayedCall(rand(6, 10), () => go(again));
      return;
    }
    interrupted = null;
    timer = gsap.delayedCall(first ? rand(6, 10) : autonomy.delay(profile), () => go());
  }

  function finish() {
    walk = null;
    current = null;
    schedule();
  }

  function go(forced = null) {
    const profile = getProfile();
    if (!profile || !isFree() || document.hidden) return schedule();
    const choice = forced ?? autonomy.choose();
    if (choice.name === 'quiet') return schedule();             // nothing for now: calm moments are part of life

    if (choice.name === 'stroll') {
      const name = pickSpot(profile.poi);
      const spot = spotIn(getRoom(), SPOTS[name]);   // (the playroom: never in front of the table)
      last = name;
      if (Math.hypot(spot.x - motion.pos.x, (spot.y - motion.pos.y) * 2) < 30) return schedule();   // already there
      current = choice;
      walk = gsap.timeline({ onComplete: finish });
      walk.add(motion.goTo(spot, { speed: profile.wander.speed * autonomy.walkSpeed }));
      walk.add(lookAt(name, profile), '+=0.1');
      return;
    }

    current = choice;
    autonomy.begin();
    walk = autonomy.build(choice);
    walk.eventCallback('onComplete', () => { autonomy.end(); finish(); });
  }

  /** Stops the behavior and the timer (the position stays where the pet is). */
  function cancel() {
    if (timer) { timer.kill(); timer = null; }
    if (walk) {
      walk.kill();
      walk = null;
      motion.settle();
      if (current && current.name !== 'stroll' && current.name !== 'quiet') interrupted = { choice: current, at: Date.now() };
      current = null;
      onCancel();
    }
  }

  return { schedule, cancel, doing: () => current?.name ?? null };
}
