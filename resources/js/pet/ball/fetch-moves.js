// The body language of the ball game (pet/ball/fetch.js drives the game, pet/view.js decides when the pet is free to play).
// Only gestures of the drawing: no state of the pet, no rule. With reduced motion only the face changes.
import gsap from 'gsap';
import { setPose, ORIGINS, FEET_ORIGIN } from '../body/parts.js';
import { speciesOf } from '../species/index.js';
import { POSE } from '../behaviour/actions.js';

export function createFetchMoves({ parts, petElement, isReduced }) {
  /** The head follows something at `side` (-1 left, 1 right) of the pet: the ball. */
  function fetchLook(side, { quick = false } = {}) {
    if (isReduced()) return;
    gsap.to(parts.heads, { x: side * 8, y: -2, rotation: side * 4, duration: quick ? 0.15 : 0.4, ease: 'sine.out', svgOrigin: ORIGINS.neck, overwrite: 'auto' });
  }

  /** The ball is thrown: the pet's ears (leaves, flame) go up, it gets ready. */
  function fetchNotice(side = 0) {
    if (isReduced()) { setPose(petElement, POSE.play); return; }
    const tl = gsap.timeline();
    fetchLook(side, { quick: true });
    speciesOf(parts.species).attention?.(tl, parts, 0);
    tl.to(parts.bob, { scaleY: 0.94, scaleX: 1.03, duration: 0.12, yoyo: true, repeat: 1, svgOrigin: ORIGINS.feet }, 0);
  }

  /** It reaches the ball: the catch of its species. */
  function fetchCatch() {
    return new Promise((resolve) => {
      if (isReduced()) { resolve(); return; }
      const tl = gsap.timeline({ onComplete: resolve });
      const sp = speciesOf(parts.species);
      if (sp.catchBall) sp.catchBall(tl, parts, 0); else tl.to(parts.bob, { y: -16, duration: 0.15, yoyo: true, repeat: 1, svgOrigin: ORIGINS.feet }, 0);
      tl.to({}, { duration: 0.15 });                                   // a beat, then it takes the ball
    });
  }

  /** The happy (or tired, or reluctant) body language around the game. kind: 'joy' | 'tired' | 'rest' | 'refuse' | 'shrug' */
  function fetchReact(kind) {
    if (isReduced()) { setPose(petElement, kind === 'joy' ? POSE.play : null); return Promise.resolve(); }
    return new Promise((resolve) => {
      const tl = gsap.timeline({ onComplete: resolve });
      const sp = speciesOf(parts.species);
      if (kind === 'joy') {
        tl.to(parts.root, { y: -18, duration: 0.17, ease: 'power2.out', yoyo: true, repeat: 1, transformOrigin: FEET_ORIGIN }, 0);
        sp.joy?.(tl, parts, 0);
      } else if (kind === 'tired') {                                  // panting: fast small breaths, ears down, head low
        tl.to(parts.heads, { y: 7, rotation: 0, duration: 0.5, svgOrigin: ORIGINS.neck, overwrite: 'auto' }, 0);
        tl.to(parts.bob, { scaleY: 1.05, scaleX: 0.97, duration: 0.22, yoyo: true, repeat: 7, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, 0);
        sp.relax?.(tl, parts, 0);
        tl.to({}, { duration: 0.3 });
      } else if (kind === 'rest') {                                   // it settles down next to the ball
        tl.to(parts.bob, { scaleY: 0.9, scaleX: 1.05, duration: 0.8, ease: 'sine.inOut', svgOrigin: ORIGINS.feet }, 0);
        tl.to(parts.heads, { y: 5, rotation: 3, duration: 0.8, svgOrigin: ORIGINS.neck, overwrite: 'auto' }, 0);
        sp.relax?.(tl, parts, 0);
      } else if (kind === 'refuse') {                                 // it turns away, a step aside
        tl.to(parts.heads, { x: -8, rotation: -5, duration: 0.35, svgOrigin: ORIGINS.neck, overwrite: 'auto' }, 0);
        tl.to(parts.root, { x: -6, rotation: -2, duration: 0.5, ease: 'sine.inOut', transformOrigin: FEET_ORIGIN }, 0.1);
        tl.to(parts.root, { x: 0, rotation: 0, duration: 0.6, ease: 'sine.inOut' }, 1.4);
        tl.to(parts.heads, { x: 0, rotation: 0, duration: 0.5, svgOrigin: ORIGINS.neck }, 1.6);
      } else {                                                         // shrug: shakes its head, a small wiggle
        tl.to(parts.heads, { rotation: 6, duration: 0.1, yoyo: true, repeat: 3, ease: 'sine.inOut', svgOrigin: ORIGINS.neck }, 0);
        tl.to(parts.heads, { rotation: 0, duration: 0.2, svgOrigin: ORIGINS.neck }, 0.45);
      }
    });
  }

  return { fetchLook, fetchNotice, fetchCatch, fetchReact };
}
