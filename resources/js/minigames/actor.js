// The pet inside a mini-game: a copy of the drawing of the pet of the room, with the same breathing, blinking,
// ears, tail, flame or leaves (the idle behaviors of resources/js/pet/body/idle.js), and a few reactions for the games.
// It is a copy: the pet of the room is not touched and goes on living behind the game.
import gsap from 'gsap';
import { findParts, setPose, ORIGINS, FEET_ORIGIN } from '../pet/body/parts.js';
import { createIdle } from '../pet/body/idle.js';
import { PROFILES } from '../pet/body/profiles.js';
import { speciesOf } from '../pet/species/index.js';
import { earAngle } from '../pet/species/kit.js';

const MOVING = '.pet-bob, .pet-rig, .pet-head-back, .pet-head-front, .eyes, .pet-tail, .pet-ear-l, .pet-ear-r, .pet-flame-base, .pet-ear-flame, .pet-nose, .pet-foot, .mouth, .dirt, .fx-bubble, .fx-crumb, .fx-spark, .fx-z';

/**
 * @param source     the <svg id="pet"> of the room (copied)
 * @param container  where the actor is placed (position: relative or absolute)
 * @param size       width in pixels
 * @param reduced    "reduce motion": no animation of the pet (only its faces change)
 */
export function createActor(source, container, { size = 120, reduced = false } = {}) {
  const box = document.createElement('div');
  box.className = 'absolute left-0 top-0 select-none';
  box.style.width = `${size}px`;
  box.style.pointerEvents = 'none';

  const svg = source.cloneNode(true);
  ['id', 'tabindex', 'style', 'aria-label'].forEach((a) => svg.removeAttribute(a));
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('w-full');
  svg.querySelectorAll(MOVING).forEach((el) => { el.removeAttribute('style'); el.removeAttribute('transform'); });   // the copy starts at rest
  delete svg.dataset.pose;
  box.appendChild(svg);
  container.appendChild(box);

  const parts = findParts(svg);
  const idle = createIdle(parts);
  const mood = svg.dataset.mood === 'dead' ? 'neutral' : svg.dataset.mood;
  const { root, bob, heads, eyes, species, fx } = parts;
  const { earL, earR } = parts;
  const sp = speciesOf(species);
  const timelines = new Set();
  const track = (tl) => { timelines.add(tl); tl.eventCallback('onComplete', () => { timelines.delete(tl); idle.resume(); }); return tl; };

  /** The pet lives (breathes, blinks...) unless the motion is reduced. */
  function start() {
    if (!reduced && PROFILES[mood]) idle.apply(PROFILES[mood]);
  }

  /** The pet watches something on its left (-1) or right (1). */
  function look(side = 0) {
    if (reduced) return;
    gsap.to(heads, { x: side * 8, rotation: side * 4, y: -1, duration: 0.35, ease: 'sine.out', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
  }

  /** Puts the box (its top-left corner) at x, y in the container. */
  function place(x, y) { gsap.set(box, { x, y }); }

  const ears = (tl, out, at, d = 0.3) => {
    const a = earAngle(parts, out);
    if (earL) tl.to(earL, { rotation: -a, duration: d, ease: 'sine.inOut', svgOrigin: ORIGINS.earL[species], overwrite: 'auto' }, at);
    if (earR) tl.to(earR, { rotation: a, duration: d, ease: 'sine.inOut', svgOrigin: ORIGINS.earR[species], overwrite: 'auto' }, at);
  };

  /** Each species is happy in its own way (species/*.js). */
  const joy = (tl, at) => sp.joy?.(tl, parts, at);

  function sparks(count) {
    const list = fx.sparks.slice(0, count);
    if (reduced || !list.length) return;
    gsap.fromTo(list, { opacity: 0, scale: 0.2, y: 4 }, { opacity: 0.9, scale: 0.8, y: -14, duration: 0.45, ease: 'back.out(2)', stagger: 0.1, yoyo: true, repeat: 1, transformOrigin: '50% 50%', immediateRender: false, onComplete: () => gsap.set(list, { clearProps: 'opacity,transform' }) });
  }

  /** A success: a hop (higher for a big one), ears up, the species touch. */
  function cheer(big = false) {
    if (reduced) return;
    idle.suspend('behaviors');
    const tl = track(gsap.timeline());
    tl.to(root, { y: big ? -22 : -12, duration: 0.17, ease: 'power2.out', yoyo: true, repeat: big ? 3 : 1, transformOrigin: FEET_ORIGIN }, 0);
    ears(tl, -10, 0, 0.2);
    joy(tl, 0.05);
    ears(tl, 0, big ? 0.9 : 0.5, 0.3);
    if (big) sparks(3);
  }

  /** A mistake (nothing serious): a small shake of the head, ears down for a moment. */
  function oops() {
    if (reduced) return;
    idle.suspend('behaviors');
    const tl = track(gsap.timeline());
    tl.to(heads, { rotation: 6, duration: 0.09, yoyo: true, repeat: 3, ease: 'sine.inOut', svgOrigin: ORIGINS.neck }, 0);
    ears(tl, 9, 0, 0.2);
    ears(tl, 0, 0.7, 0.3);
  }

  /** The pet is being brushed: eyes closed, head leaning towards the brush, calm tail / leaves. side: -1 (left) to 1 (right). */
  let relaxed = false;
  function relax(side = 0) {
    if (reduced) { setPose(svg, 'cleaning'); relaxed = true; return; }
    if (!relaxed) {
      relaxed = true;
      idle.suspend('behaviors');
      gsap.to(eyes, { scaleY: 0.08, duration: 0.4, ease: 'sine.inOut', transformOrigin: '50% 50%', overwrite: 'auto' });
      const tl = gsap.timeline();
      ears(tl, 10, 0, 0.5);
      sp.relax?.(tl, parts, 0);
    }
    gsap.to(heads, { x: side * 5, rotation: side * 4, y: 4, duration: 0.5, ease: 'sine.out', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
  }

  /** The brushing stops: the eyes open slowly and the pet goes back to its normal behavior. */
  function unrelax() {
    if (!relaxed) return;
    relaxed = false;
    if (reduced) { setPose(svg, null); return; }
    gsap.to(eyes, { scaleY: 1, duration: 0.6, ease: 'sine.inOut', transformOrigin: '50% 50%', overwrite: 'auto' });
    gsap.to(heads, { x: 0, y: 0, rotation: 0, duration: 0.6, ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
    idle.resume();
  }

  /** The last happy face (end of a game): the species touch and a few sparks, then it stays happy. */
  function proud() {
    unrelax();
    setPose(svg, 'joy');
    if (reduced) return;
    idle.suspend('behaviors');
    const tl = track(gsap.timeline());
    tl.to(root, { y: -16, duration: 0.18, ease: 'power2.out', yoyo: true, repeat: 3, transformOrigin: FEET_ORIGIN }, 0);
    ears(tl, -10, 0, 0.25);
    joy(tl, 0.05);
    sparks(4);
  }

  /** Tilts the whole pet while it runs (chasing the ball, carrying the basket). */
  function lean(angle) {
    if (reduced) return;
    gsap.to(root, { rotation: angle, duration: 0.15, ease: 'sine.out', transformOrigin: FEET_ORIGIN, overwrite: 'auto' });
  }

  function destroy() {
    timelines.forEach((t) => t.kill());
    timelines.clear();
    idle.stop();
    gsap.killTweensOf([box, root, bob, heads, eyes, ...fx.sparks]);
    box.remove();
  }

  start();
  return { box, svg, size, place, cheer, oops, relax, unrelax, proud, lean, look, destroy };
}
