// Where the pet is, in the two units of the room: room units (the 800 x 600 drawing, used by the rules of the floor) and pixels of the
// page (used by the gestures of the player: a hand that carries it, a ball thrown). Also the measured size of its body.
export function createGeometry({ parts, motion, isBusy }) {
  /** The pet's box on screen (pixels), for the gestures that go over it. */
  const petRect = () => parts.wrapper.getBoundingClientRect();
  /** Room units (the 800 x 600 drawing) <-> pixels of the room frame. */
  function roomToPx(x, y) { const m = motion.metrics(); return { x: m.left + x * m.scale, y: m.top + y * m.scale, k: m.scale }; }
  function pxToRoom(px, py) { const m = motion.metrics(); return { x: (px - m.left) / m.scale, y: (py - m.top) / m.scale }; }

  /**
   * The size of the body of the pet at scale 1, in room units (room/floor.js places it with this): its width, its height and the left of
   * its body from its feet. Measured on the drawing (each species has its own size); kept once measured standing on the floor.
   */
  let body = null;
  function bodySize() {
    if (body && !(motion.onBed())) return body;
    const rig = parts.wrapper.querySelector('.pet-rig') ?? parts.wrapper;
    const r = rig.getBoundingClientRect(); const f = parts.frame.getBoundingClientRect(); const m = motion.metrics(); const s = motion.pos.s || 1;
    if (!r.width || motion.onBed()) return body ?? { w: 205, h: 200, dx: -102 };
    const feetX = f.left + m.left + motion.pos.x * m.scale;
    const measured = { w: r.width / m.scale / s, h: r.height / m.scale / s, dx: (r.left - feetX) / m.scale / s };
    if (!isBusy()) body = measured;                                  // standing still: the true size (not stretched by a hop or a pose)
    return measured;
  }

  /** The pet follows a hand that carries it (pixels in the page): it hangs a little, the hand is above its head. */
  function carryTo(px, py) {
    const f = parts.frame.getBoundingClientRect();
    const r = pxToRoom(px - f.left, py - f.top);
    motion.pos.x = Math.max(40, Math.min(760, r.x));
    motion.pos.y = Math.max(300, Math.min(580, r.y + 40));
    motion.pos.s = 0.92;
    motion.apply();
  }
  return { petRect, roomToPx, pxToRoom, bodySize, carryTo };
}
