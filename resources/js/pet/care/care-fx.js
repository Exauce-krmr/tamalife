// The body language of the sickness and of the bath: small timelines built from the parts of the pet and the hooks of its species
// (resources/js/pet/species/*.js), so each species answers in its own manner. No word, no bubble.
import gsap from 'gsap';
import { ORIGINS, FEET_ORIGIN, facePose } from '../body/parts.js';
import { speciesOf } from '../species/index.js';

const rand = gsap.utils.random;
const mist = (parts, tl, at) => {                       // a few droplets (a sneeze, a splash): the pictures used by the cleaning
  if (!parts.fx.bubbles.length) return;
  tl.fromTo(parts.fx.bubbles, { opacity: 0.95, x: 0, y: 0 }, { opacity: 0, x: () => rand(-18, 18), y: () => rand(-26, -8), duration: 0.6, ease: 'sine.out', stagger: 0.04, immediateRender: false }, at);
};

/**
 * A symptom of the sickness. kind: cold (sneezes) | chill (shivers) | weary (tired eyes). a = intensity 0.4 to 1 (it goes down as the pet recovers).
 */
export function symptom(kind, parts, a = 1) {
  const sp = speciesOf(parts.species);
  const tl = gsap.timeline();
  const head = (vars, at = 0) => tl.to(parts.heads, { ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto', ...vars }, at);
  if (kind === 'cold') {                                  // wind-up, then the sneeze
    head({ y: 5 * a, rotation: -3, duration: 0.4 });
    tl.to(parts.eyes, { scaleY: 0.1, duration: 0.15 }, 0.25);
    head({ y: -6 * a, rotation: 5, duration: 0.09, ease: 'power3.out' }, 0.45);
    tl.to(parts.root, { y: -5 * a, duration: 0.1, yoyo: true, repeat: 1, transformOrigin: FEET_ORIGIN }, 0.45);
    sp.surprise?.(tl, parts, 0.45);
    if (parts.flameBase) tl.to(parts.flameBase, { scale: 0.7, duration: 0.1, yoyo: true, repeat: 1, svgOrigin: '100 170' }, 0.45);
    if (parts.fx.sparks.length && parts.species === 'flame') tl.fromTo(parts.fx.sparks, { opacity: 1, y: 0 }, { opacity: 0, y: -24, duration: 0.5, stagger: 0.05, immediateRender: false }, 0.45);
    else mist(parts, tl, 0.47);
    tl.to(parts.eyes, { scaleY: 1, duration: 0.2 }, 0.7);
    head({ y: 0, rotation: 0, duration: 0.5 }, 0.7);
  } else if (kind === 'chill') {                          // a shiver
    tl.to(parts.root, { x: 2 * a, duration: 0.05, yoyo: true, repeat: 17, ease: 'none', transformOrigin: FEET_ORIGIN }, 0);
    tl.to(parts.root, { x: 0, duration: 0.1 });
    tl.to(parts.eyes, { scaleY: 0.5, duration: 0.2, yoyo: true, repeat: 1, transformOrigin: '50% 50%' }, 0);
    if (parts.flameBase) tl.to(parts.flameBase, { scale: 0.75, duration: 0.45, yoyo: true, repeat: 1, svgOrigin: '100 170' }, 0);
    sp.aloof?.(tl, parts);
  } else {                                                // weary: slow eyes, a slump, a yawn
    tl.to(parts.eyes, { scaleY: 0.3, duration: 0.7, ease: 'sine.inOut', transformOrigin: '50% 50%' }, 0);
    head({ y: 8 * a, rotation: 3, duration: 1.0 }, 0);
    tl.to(parts.root, { scaleY: 0.96, duration: 1.0, ease: 'sine.inOut', transformOrigin: FEET_ORIGIN }, 0);
    sp.relax?.(tl, parts, 0.3);
    tl.to(parts.eyes, { scaleY: 1, duration: 0.8 }, 2.0);
    head({ y: 0, rotation: 0, duration: 0.8 }, 2.0);
    tl.to(parts.root, { scaleY: 1, duration: 0.8 }, 2.0);
  }
  return tl;
}

/** A recovery: a happy shake, the joy of its species and a few sparks. */
export function recovered(parts) {
  const sp = speciesOf(parts.species);
  const tl = gsap.timeline();
  tl.to(parts.root, { y: -14, duration: 0.18, yoyo: true, repeat: 3, ease: 'power2.out', transformOrigin: FEET_ORIGIN }, 0);
  sp.joy?.(tl, parts, 0);
  tl.call(() => facePose(parts, 'joy'), null, 0);
  tl.call(() => facePose(parts, 'content'), null, 0.9);
  tl.call(() => facePose(parts, null), null, 2.4);
  if (parts.fx.sparks.length) tl.fromTo(parts.fx.sparks, { opacity: 1, y: 0 }, { opacity: 0, y: -30, duration: 0.8, stagger: 0.08, immediateRender: false }, 0.1);
  return tl;
}

/** Medicine taken: a gulp (head back, eyes shut), then a sigh of relief. right = it was the care that suits the symptom. */
export function takeCare(parts, right) {
  const sp = speciesOf(parts.species);
  const tl = gsap.timeline();
  tl.to(parts.heads, { y: -5, rotation: -4, duration: 0.3, ease: 'sine.out', svgOrigin: ORIGINS.neck, overwrite: 'auto' }, 0);
  tl.to(parts.eyes, { scaleY: 0.1, duration: 0.2, transformOrigin: '50% 50%' }, 0.1);
  tl.to(parts.root, { y: 4, scaleY: 0.96, duration: 0.2, yoyo: true, repeat: 1, transformOrigin: FEET_ORIGIN }, 0.5);   // gulp
  tl.to(parts.eyes, { scaleY: 1, duration: 0.3 }, 0.9);
  tl.to(parts.heads, { y: 0, rotation: 0, duration: 0.5, svgOrigin: ORIGINS.neck, overwrite: 'auto' }, 0.9);
  sp.relax?.(tl, parts, 1.0);
  tl.call(() => facePose(parts, 'content'), null, 1.0);                        // relief: eyes closed, a smile
  tl.call(() => facePose(parts, null), null, 2.6);
  if (right && parts.fx.sparks.length) tl.fromTo(parts.fx.sparks, { opacity: 1, y: 0 }, { opacity: 0, y: -26, duration: 0.7, stagger: 0.06, immediateRender: false }, 1.0);
  return tl;
}

/**
 * The pet in the bath. kind: water (looks at it) | cold (shivers) | hot (recoils) | ok (relaxes) | foam | rinse | dry | done
 */
export function bathReact(kind, parts) {
  const sp = speciesOf(parts.species);
  const tl = gsap.timeline();
  const head = (vars, at = 0) => tl.to(parts.heads, { ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto', ...vars }, at);
  if (kind === 'water') { head({ y: 7, rotation: 4, duration: 0.5 }); head({ y: 0, rotation: 0, duration: 0.6 }, 1.4); }
  else if (kind === 'cold') { tl.to(parts.root, { x: 2, duration: 0.05, yoyo: true, repeat: 11, ease: 'none', transformOrigin: FEET_ORIGIN }, 0); tl.to(parts.root, { x: 0, duration: 0.1 }); sp.aloof?.(tl, parts); }
  else if (kind === 'hot') { tl.to(parts.root, { y: -12, scaleY: 1.05, duration: 0.14, yoyo: true, repeat: 1, ease: 'power2.out', transformOrigin: FEET_ORIGIN }, 0); sp.surprise?.(tl, parts, 0); head({ x: -5, duration: 0.2 }); head({ x: 0, duration: 0.5 }, 0.7); }
  else if (kind === 'ok') { tl.to(parts.eyes, { scaleY: 0.12, duration: 0.5, transformOrigin: '50% 50%' }, 0); sp.relax?.(tl, parts, 0); head({ y: 4, duration: 0.6 }); }
  else if (kind === 'foam') { mist(parts, tl, 0); sp.joy?.(tl, parts, 0.1); tl.to(parts.root, { rotation: 2, duration: 0.1, yoyo: true, repeat: 3, transformOrigin: FEET_ORIGIN }, 0); }
  else if (kind === 'rinse') { tl.to(parts.eyes, { scaleY: 0.1, duration: 0.2, transformOrigin: '50% 50%' }, 0); head({ x: 4, rotation: 3, duration: 0.15, yoyo: true, repeat: 3 }); mist(parts, tl, 0.1); }
  else if (kind === 'dry') { tl.to(parts.root, { rotation: 2.5, duration: 0.09, yoyo: true, repeat: 7, transformOrigin: FEET_ORIGIN }, 0); tl.to(parts.eyes, { scaleY: 0.12, duration: 0.3, transformOrigin: '50% 50%' }, 0); sp.relax?.(tl, parts, 0); }
  else { return recovered(parts); }                       // done
  tl.to(parts.eyes, { scaleY: 1, duration: 0.3, transformOrigin: '50% 50%' }, '>0.4');
  return tl;
}
