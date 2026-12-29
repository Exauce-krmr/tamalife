// Small tween builders shared by the species (resources/js/pet/species/*.js). Each one adds a tween to a timeline `tl`
// at the position `at` (a number, or a label with an offset: see `later`), and only moves a part the species really has.
import { ORIGINS } from '../body/parts.js';

/** A position relative to a label of the timeline (or a number of seconds). */
export const later = (at, seconds) => (typeof at === 'number' ? at + seconds : `${at}+=${seconds}`);

/**
 * Angle of an ear for the "outwards" value `out` used everywhere (positive = relaxed, falling outwards; negative = perked).
 * The long ears of the rabbit turn much more than the small ears of the kitty, so each species has its own scale
 * (see EAR_SCALE in parts.js): `out` always means about the same feeling, whatever the species.
 */
export function earAngle(p, out) {
  return out * (out < 0 ? p.earScale.perk : p.earScale.relax);
}

/** Ears / leaves / side flames turn outwards by `out` (negative = towards the head). */
export function ears(tl, p, out, at, d = 0.35) {
  const a = earAngle(p, out);
  if (p.earL) tl.to(p.earL, { rotation: -a, duration: d, ease: 'sine.inOut', svgOrigin: ORIGINS.earL[p.species], overwrite: 'auto' }, at);
  if (p.earR) tl.to(p.earR, { rotation: a, duration: d, ease: 'sine.inOut', svgOrigin: ORIGINS.earR[p.species], overwrite: 'auto' }, at);
}

/** One ear only (side -1 left, 1 right) turns by `out`: the rabbit listening, the kitty twitching. */
export function earOne(tl, p, side, out, at, d = 0.25, { yoyo = false, repeat = 0 } = {}) {
  const ear = side < 0 ? p.earL : p.earR;
  if (!ear) return;
  tl.to(ear, { rotation: `+=${side * earAngle(p, out)}`, duration: d, ease: 'sine.inOut', yoyo, repeat, svgOrigin: (side < 0 ? ORIGINS.earL : ORIGINS.earR)[p.species], overwrite: 'auto' }, at);
}

/** Quick back-and-forth of the ears / leaves (an even number of half cycles ends where it started). */
export function flutter(tl, p, angle, at, half = 0.16, halves = 10) {
  const a = angle * (p.earScale.flutter ?? 1);
  if (p.earL) tl.to(p.earL, { rotation: `+=${-a}`, duration: half, ease: 'sine.inOut', yoyo: true, repeat: halves - 1, svgOrigin: ORIGINS.earL[p.species], overwrite: 'auto' }, at);
  if (p.earR) tl.to(p.earR, { rotation: `+=${a}`, duration: half, ease: 'sine.inOut', yoyo: true, repeat: halves - 1, svgOrigin: ORIGINS.earR[p.species], overwrite: 'auto' }, at);
}

/** Size of the flame on the head (flame species only). */
export function flameTo(tl, p, scale, at, d = 0.3, scaleY = scale) {
  if (p.flameBase) tl.to(p.flameBase, { scaleX: scale, scaleY, duration: d, ease: 'sine.inOut', svgOrigin: ORIGINS.flame, overwrite: 'auto' }, at);
}

/** The tail swings to `angle` and back, `halves` half cycles (kitty, rabbit). */
export function tailWag(tl, p, angle, at, dur = 0.17, halves = 10) {
  if (p.tail) tl.to(p.tail, { rotation: angle, duration: dur, ease: 'sine.inOut', yoyo: true, repeat: halves - 1, svgOrigin: ORIGINS.tail[p.species], overwrite: 'auto' }, at);
}

/** The tail goes to `angle` and stays there. */
export function tailTo(tl, p, angle, at, d = 0.8) {
  if (p.tail) tl.to(p.tail, { rotation: angle, duration: d, ease: 'sine.inOut', svgOrigin: ORIGINS.tail[p.species], overwrite: 'auto' }, at);
}

/** The body squashes and stretches like jelly (scale of the walking layer), `halves` half cycles. */
export function jelly(tl, p, sx, sy, at, dur = 0.1, halves = 8) {
  tl.to(p.bob, { scaleX: sx, scaleY: sy, duration: dur, ease: 'sine.inOut', yoyo: true, repeat: halves - 1, svgOrigin: ORIGINS.feet, overwrite: 'auto' }, at);
}

/** The nose twitches (rabbit, kitty): quick small beats around its center. */
export function noseTwitch(tl, p, at, beats = 6) {
  if (p.nose) tl.to(p.nose, { scaleX: 1.22, scaleY: 1.22, y: -1, duration: 0.07, ease: 'sine.inOut', yoyo: true, repeat: beats - 1, svgOrigin: ORIGINS.nose, overwrite: 'auto' }, at);
}
