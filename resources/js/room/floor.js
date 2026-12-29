// The floor of a room: where the pet may stand, how deep it is, and where it stands to use an object (docs/conception/historique-des-decisions.md §4).
//
// Everything is in room units (the 800 x 600 drawing). The pet walks in a band of the floor (FLOOR of pet/body/motion.js); the drawings are
// in two fixed layers, behind the pet (back) and in front of it (front). That is coherent as long as every back object stands further
// than the band (its base is above it) and every front object nearer (its base below it): measured by tests/browser/rooms/placements.mjs.
//
// The place of the pet for an object is COMPUTED, not written by hand: among the places of the band, the nearest one where
//   - its feet are on the floor and not in an obstacle (the water of the pond);
//   - the object stays visible (the pet covers at most `cover` of it) and the pet stays visible (front objects cover little of it);
//   - it stands beside the object, at its depth (as near its base as the band allows), turned towards it.
// The body of the pet is measured (each species has its own size), so a bigger pet stands a little further away.
import { FLOOR, PLAYROOM_REST } from '../pet/body/motion.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * What each object needs (only what differs from the general rule).
 *   cover    how much of the object the pet may hide (default 0.3: it stays clearly visible)
 *   side     the side where the pet prefers to stand (-1 left, 1 right; default: the side of the middle of the room)
 *   gap      the distance it keeps from the object (default 6)
 *   on       it goes ON the object (the cushion), its feet at `on` units above its base
 *   reach    the object moves and needs room on one side (the train rolls 70 to the right)
 *   standoff per species: a flame keeps away from the water
 */
export const OBJECTS = {
  pond: { side: 1, gap: 4, standoff: { flame: 50 } },
  tree: { cover: 0.6, side: 1, gap: -60 },       // under its long branch: the pet may stand in front of a part of its trunk and leaves
  flowers: { side: 1, gap: 0 },
  mushrooms: { side: 1 },
  can: { side: -1 },
  horse: { side: -1 },
  train: { side: 1, reach: { right: 70 } },
  letters: { side: 1 },
  cushion: { on: 34 },
  butterfly: { cover: 1 },
};
/** Flat drawings of the floor where the feet may NOT go (water). The rugs, the mat and the path are walked on. */
const OBSTACLES = { garden: [{ name: 'pond', inset: 8 }] };
/**
 * Objects the player uses that the pet must never stand in front of (it may walk past them): the memory table of the playroom.
 * A stop there would make a touch meant for the table a caress (stabilisation, 21 December). Every destination of every walk goes
 * through fix() below, so no behavior (a stroll, coming to the front, a greeting, the window, a step aside) can end there; a pet
 * stopped there by the player (a caress while it walked past) goes back to a free place as soon as it is free (pet/view.js resettle).
 *   margin: around the drawing, like its zone of touch (room/zones.js): the pet may not touch it at all (a tail over its edge took a
 *           touch meant for the table, 21 December)
 *   rest:  where it goes instead (the place of rest of the room, checked to hide no object and to stay out of the way to the door)
 */
export const KEEP_CLEAR = { playroom: [{ name: 'table', margin: 6, rest: PLAYROOM_REST }] };

/** The band of the floor (the same in every room for now: FLOOR of pet/body/motion.js). */
export const band = () => ({ ...FLOOR });

/**
 * A floor for one room. `boxOf(sel)` gives the box of a drawing in room units, `body()` the size of the pet at scale 1 (w, h, and dx:
 * the left of its body from its feet), `scaleAt(y)` its scale at a depth.
 */
export function createFloor({ room, boxOf, body, scaleAt, species, objects }) {
  const b = band();

  /** The body of the pet standing at (x, y): a box in room units. */
  function bodyAt(x, y) {
    const s = scaleAt(y); const m = body();
    return { x1: x + m.dx * s, x2: x + (m.dx + m.w) * s, y1: y - m.h * s, y2: y };
  }
  const area = (r) => Math.max(0, r.x2 - r.x1) * Math.max(0, r.y2 - r.y1);
  const overlap = (a, c) => area({ x1: Math.max(a.x1, c.x1), x2: Math.min(a.x2, c.x2), y1: Math.max(a.y1, c.y1), y2: Math.min(a.y2, c.y2) });

  /** The obstacles of the room now (their boxes, a little inset: the feet may touch the bank). */
  function obstacles() {
    return (OBSTACLES[room()] ?? []).map(({ name, inset }) => {
      const o = boxOf(name); if (!o) return null;
      return { x1: o.x1 + inset, x2: o.x2 - inset, y1: o.y1, y2: o.y2 + inset * 0.5 };
    }).filter(Boolean);
  }
  /** Are the feet of the pet in an obstacle? (its feet are about the middle 45 % of its body) */
  const FEET = 0.22;
  function inObstacleBox(o, x, y) {
    const r = bodyAt(x, y); const half = (r.x2 - r.x1) * FEET;
    return y >= o.y1 && y <= o.y2 && x + half >= o.x1 && x - half <= o.x2;
  }
  function inObstacle(x, y) { return obstacles().some((o) => inObstacleBox(o, x, y)); }

  /** Does the pet standing at (x, y) hide an object the player uses (KEEP_CLEAR)? Only its drawn body takes a touch (app.css). */
  function blocks(x, y) {
    return (KEEP_CLEAR[room()] ?? []).some(({ name, margin = 0 }) => {
      const o = boxOf(name); if (!o || !area(o)) return false;
      return overlap(bodyAt(x, y), { x1: o.x1 - margin, x2: o.x2 + margin, y1: o.y1 - margin, y2: o.y2 + margin }) > 0;
    });
  }
  const free = (x, y) => !inObstacle(x, y) && !blocks(x, y);

  /** A place the pet may stand on: the same one, or the nearest one out of the obstacles (depth counts double, as for the walks). */
  function fix(spot) {
    if (!spot || spot.y < b.yMin - 12 || free(spot.x, spot.y)) return spot;
    // in front of the table of the playroom: the place of rest of the room (never the next free place, which may hide the horse or
    // the door on the other side)
    const clear = (KEEP_CLEAR[room()] ?? []).find((k) => k.rest && !inObstacle(k.rest.x, k.rest.y) && !blocks(k.rest.x, k.rest.y));
    if (clear && blocks(spot.x, spot.y)) return { ...spot, x: clear.rest.x, y: clear.rest.y };
    let best = null;
    for (let y = b.yMin; y <= b.yMax; y += 4) {
      for (let x = 60; x <= 740; x += 4) {
        if (!free(x, y)) continue;
        const r = bodyAt(x, y); if (r.x1 < 0 || r.x2 > 800) continue;   // the whole pet in the room
        const d = Math.hypot(x - spot.x, (y - spot.y) * 2);
        if (!best || d < best.d) best = { x, y, d };
      }
    }
    return best ? { ...spot, x: best.x, y: best.y } : spot;
  }

  /** How much of the pet the drawings in front hide (0..1). */
  function hidden(x, y) {
    const r = bodyAt(x, y); const a = area(r) || 1;
    return objects().filter((o) => o.layer === 'front').reduce((t, o) => t + overlap(r, o), 0) / a;
  }

  /**
   * The place for an object: { x, y, face }. `name` is the object (see OBJECTS), `box` its box. Returns null when the object is not
   * on screen. The search is a grid of the band (every 4 units): the cheapest place that respects the rules above.
   */
  function placeFor(name, box) {
    if (!box) return null;
    const rule = OBJECTS[name] ?? {};
    const reach = rule.reach ?? {};
    const o = { x1: box.x1 - (reach.left ?? 0), x2: box.x2 + (reach.right ?? 0), y1: box.y1, y2: box.y2 };
    const mid = (o.x1 + o.x2) / 2;
    if (rule.on != null) return { x: Math.round(mid), y: Math.round(clamp(o.y2 - rule.on, b.yMin, b.yMax)), face: mid < 400 ? 1 : -1, on: true };

    const prefer = rule.side ?? (mid < 400 ? 1 : -1);
    const gap = (rule.gap ?? 6) + (rule.standoff?.[species()] ?? 0);
    const maxCover = rule.cover ?? 0.3;
    const depth = clamp(o.y2, b.yMin, b.yMax);                          // as near the base of the object as the band allows
    let best = null;
    for (let y = b.yMin; y <= b.yMax; y += 4) {
      for (let x = 60; x <= 740; x += 4) {
        const r = bodyAt(x, y);
        if (r.x1 < 0 || r.x2 > 800) continue;                           // the whole pet in the room
        if (!free(x, y)) continue;                                      // (nor in front of the table of the playroom)
        const side = x < mid ? -1 : 1;
        // the distance between its body and the object, on its side (negative: it is in front of a part of the object)
        const dist = side > 0 ? r.x1 - o.x2 : o.x1 - r.x2;
        const cover = area(o) ? overlap(r, o) / area(o) : 0;
        if (cover > maxCover) continue;
        if (hidden(x, y) > 0.35) continue;
        const cost = Math.abs(dist - gap) * 1.0                          // beside it, at its distance
          + Math.abs(y - depth) * 0.6                                     // at its depth
          + (side === prefer ? 0 : 60)                                    // on its side
          + cover * 40 + hidden(x, y) * 80;                               // the less hidden, the better
        if (!best || cost < best.cost) best = { x, y, face: x < (box.x1 + box.x2) / 2 ? 1 : -1, cost };
      }
    }
    return best && { x: best.x, y: best.y, face: best.face };
  }

  /**
   * The way from one place to another: straight, unless it crosses an obstacle; then it goes round it by the front (a point just below
   * it, on the side of the start, then one on the side of the end). Returns the points to walk through (without the start).
   */
  function route(from, to) {
    if (!from || !to || from.y < b.yMin - 12 || to.y < b.yMin - 12) return [to];   // to the bed, to a door: not on the floor band
    const blocking = obstacles().filter((o) => {
      for (let t = 0; t <= 1; t += 0.05) {
        const x = from.x + (to.x - from.x) * t; const y = from.y + (to.y - from.y) * t;
        if (inObstacleBox(o, x, y)) return true;
      }
      return false;
    });
    if (!blocking.length) return [to];
    const o = blocking[0];
    const below = clamp(o.y2 + 14, b.yMin, b.yMax);
    const margin = (body().w * scaleAt(below)) * 0.35 + 6;
    const a = { x: from.x < o.x1 ? o.x1 - margin : from.x > o.x2 ? o.x2 + margin : from.x, y: below };
    const c = { x: to.x < o.x1 ? o.x1 - margin : to.x > o.x2 ? o.x2 + margin : to.x, y: below };
    return [a, c, to].filter((p, i, all) => i === all.length - 1 || Math.hypot(p.x - from.x, p.y - from.y) > 8);
  }

  /** Is the pet at this place in the way of an object of the player (it must not stay there)? At any depth: stopped by a caress just
   *  after the door (y 467, behind the band of the floor), its body covered the right of the table. */
  const blocked = (p) => !!p && blocks(p.x, p.y);
  /** Where to go when it is in the way: the place of rest of the room (null when nothing is in the way). */
  const clearPlace = (p) => {
    if (!blocked(p)) return null;
    const k = (KEEP_CLEAR[room()] ?? []).find((c) => c.rest && !blocks(c.rest.x, c.rest.y));
    return k ? { x: k.rest.x, y: k.rest.y } : fix({ x: p.x, y: Math.max(p.y, b.yMin) });
  };

  return { placeFor, route, fix, blocked, clearPlace, bodyAt, hidden, inObstacle, obstacles };
}
