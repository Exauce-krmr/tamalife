// How each species feels a brushing tool and a gesture. Nothing here changes a number: it only decides HOW the pet shows it
// (the server gives the same cleaning whatever the tool). Each species has its own tastes and its own way of answering:
//   kitty   follows the fur: strokes from the head towards the tail (downward) are a joy, against the fur it flinches; hates the sponge
//   rabbit  likes gentle, slow strokes (ears and back), is startled by a quick hand
//   sprout  delicate: slow strokes on its leaves are a delight, a comb snags them, the sponge feels like rain
//   flame   no water: the dry brush and the cloth make it glow (the sponge is not offered)
//   blob    its surface: the sponge is a delight, quick strokes tickle it
import gsap from 'gsap';
import { ORIGINS } from '../body/parts.js';
import { speciesOf } from '../species/index.js';

/** love | ok | meh | none (none = the tool is not offered to this species) */
const TASTE = {
  kitty: { brush: 'love', comb: 'love', sponge: 'meh', cloth: 'ok' },
  rabbit: { brush: 'love', comb: 'ok', sponge: 'ok', cloth: 'love' },
  sprout: { brush: 'ok', comb: 'meh', sponge: 'love', cloth: 'love' },
  flame: { brush: 'love', comb: 'ok', sponge: 'none', cloth: 'love' },
  blob: { brush: 'ok', comb: 'meh', sponge: 'love', cloth: 'ok' },
};
export const toolTaste = (species, tool) => TASTE[species]?.[tool] ?? 'ok';
export const toolAllowed = (species, tool) => toolTaste(species, tool) !== 'none';

/**
 * info: { species, tool, dx, dy (pixels of the last move), speed (pixels per ms), region 'head' | 'body', tendencies }
 * Returns 'love' | 'ok' | 'meh' | 'tickle' | 'startle'.
 */
export function feel({ species, tool, dx, dy, speed, region, tendencies = {} }) {
  let f = toolTaste(species, tool);
  if (f === 'none') f = 'meh';
  if (species === 'kitty' && Math.abs(dy) > Math.abs(dx) * 0.6 && Math.abs(dy) > 2) f = dy > 0 ? 'love' : 'meh';   // with the fur / against it
  if (species === 'rabbit') { if (speed > 1.4) return 'startle'; if (speed < 0.7 && f !== 'meh') f = 'love'; }
  if (species === 'sprout') { if (speed > 1.4) return 'startle'; if (region === 'head' && speed < 0.9 && f !== 'meh') f = 'love'; }
  if (species === 'blob' && speed > 1.0) return 'tickle';
  if (species === 'flame' && f === 'ok') f = 'love';
  // The personality leans a little (it never makes a care impossible)
  if (f === 'ok' && (tendencies.calm ?? 0) > 0.35) f = 'love';
  if (f === 'love' && (tendencies.independent ?? 0) > 0.45 && Math.random() < 0.35) f = 'ok';
  if (f === 'ok' && (tendencies.playful ?? 0) > 0.4 && speed > 0.8) return 'tickle';
  return f;
}

/** One short answer of the body (a few tenths of a second). Eyes closing / leaning are done by pet-view's groomRelax. */
export function show(f, parts) {
  const sp = speciesOf(parts.species);
  const tl = gsap.timeline();
  const head = (vars, at = 0) => tl.to(parts.heads, { ease: 'sine.inOut', svgOrigin: ORIGINS.neck, overwrite: 'auto', ...vars }, at);
  if (f === 'love') {
    sp.relax?.(tl, parts, 0);
    if (parts.flameBase) tl.to(parts.flameBase, { scale: 1.18, duration: 0.5, ease: 'sine.out', yoyo: true, repeat: 1, svgOrigin: '100 170' }, 0);   // the flame glows
    head({ y: 5, duration: 0.5 });
  } else if (f === 'meh') {
    head({ x: -6, rotation: -5, duration: 0.25 });
    sp.aloof?.(tl, parts);
    head({ x: 0, rotation: 0, duration: 0.45 }, 0.8);
  } else if (f === 'tickle') {
    tl.to(parts.root, { rotation: 3, duration: 0.08, yoyo: true, repeat: 5, transformOrigin: '50% 100%', ease: 'sine.inOut' }, 0);
    sp.surprise?.(tl, parts, 0);
    tl.to(parts.eyes, { scaleY: 0.15, duration: 0.1, yoyo: true, repeat: 3, transformOrigin: '50% 50%' }, 0);
  } else if (f === 'startle') {
    tl.to(parts.root, { y: -9, duration: 0.14, yoyo: true, repeat: 1, ease: 'power2.out', transformOrigin: '50% 100%' }, 0);
    sp.surprise?.(tl, parts, 0);
  } else {
    head({ y: 3, duration: 0.4 });                       // ok: a calm lean
  }
  return tl;
}
