// Spatial navigation: from the thing that is selected, which one is "to the right" (or up, or down-left...)? No DOM here
// (tested by tests/js/pad.test.mjs): it works on rectangles { left, top, width, height }.
//
// A candidate must lie in the direction pushed (inside a cone of about 65° on each side; when none does, the nearest one that still
// lies in that direction, so that a direction never leads nowhere while something is there). Among those, the nearest one wins, and
// being off the axis costs more than being far along it: pushing right picks the object on the same line rather than a closer one
// that is much higher. Two rectangles that face each other (they overlap across the direction) count as perfectly aligned.

const center = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const CONE = 2.2;               // across / along: about 65°
const ACROSS_COST = 2.5;

/** Distance between the edges of a and b along one axis (0 when they overlap on it). */
const gap = (a1, a2, b1, b2) => Math.max(0, b1 - a2, a1 - b2);

export function pick(from, list, dir) {
  const a = center(from);
  let best = null; let bestScore = Infinity;
  list.forEach((rect, i) => {
    const b = center(rect);
    const dx = b.x - a.x; const dy = b.y - a.y;
    const along = dx * dir.x + dy * dir.y;
    if (along <= 1) return;                                           // not in that direction (or the same place)
    let across = Math.abs(dx * dir.y - dy * dir.x);
    const straight = Math.abs(dir.x) < 0.01 || Math.abs(dir.y) < 0.01;
    if (straight) {
      // facing each other: the rectangles share some height (moving sideways) or some width (moving up or down)
      const horizontal = Math.abs(dir.x) > Math.abs(dir.y);
      const shared = horizontal
        ? gap(from.top, from.top + from.height, rect.top, rect.top + rect.height) === 0
        : gap(from.left, from.left + from.width, rect.left, rect.left + rect.width) === 0;
      if (shared) across = 0;
    }
    if (across > along * CONE) return;
    // the distance along the direction is measured between the edges when possible (a big object next to us is "near")
    const edge = Math.abs(dir.x) > Math.abs(dir.y)
      ? gap(from.left, from.left + from.width, rect.left, rect.left + rect.width)
      : gap(from.top, from.top + from.height, rect.top, rect.top + rect.height);
    const score = (straight ? Math.min(along, edge + 1) : along) + across * ACROSS_COST;
    if (score < bestScore) { bestScore = score; best = i; }
  });
  if (best !== null) return best;
  // nothing inside the cone: the nearest thing that still lies in that direction (the button « Retour » up in the corner of the memory
  // game, above a row of cards: pushing up must reach it, never stay stuck; docs/conception/refonte-experience.md, step 2)
  list.forEach((rect, i) => {
    const b = center(rect);
    const dx = b.x - a.x; const dy = b.y - a.y;
    const along = dx * dir.x + dy * dir.y;
    if (along <= 1) return;
    const score = along + Math.abs(dx * dir.y - dy * dir.x);
    if (score < bestScore) { bestScore = score; best = i; }
  });
  return best;
}

/** Where to start when nothing is selected yet: the preferred one if any, else the one nearest to the middle of the area. */
export function first(area, list, preferred = -1) {
  if (preferred >= 0) return preferred;
  const m = center(area);
  let best = -1; let d = Infinity;
  list.forEach((r, i) => { const c = center(r); const k = Math.hypot(c.x - m.x, c.y - m.y); if (k < d) { d = k; best = i; } });
  return best;
}
