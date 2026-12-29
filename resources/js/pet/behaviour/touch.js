// What the player does with the pointer on the pet. Mouse, finger and pen use the same Pointer Events.
//
//   a quick tap          -> onTap                   "I am here" (attention)
//   press and hold       -> onHold (after 150 ms)   the pet notices the hand and leans in, nothing is counted yet
//   hold + small slide   -> a CARESS: onStrokeStart, onStrokeMove (side, speed, region), onStrokePing, onStrokeEnd
//   release              -> onRelease (a hold without a caress) or onStrokeEnd
//
// So a caress is something you DO to the pet: put the hand on it (left button held / finger down) and move it gently.
// Nothing happens by merely passing the pointer over it, a quick swipe (less than 150 ms) is neither a caress nor a tap,
// and a press that starts anywhere else (an object, the picker, the page) never touches the pet: only the drawn body of the
// pet receives the press (see app.css, pointer-events). The server decides what it gives (GameEngine::interact).
//
// Touch screens: the pet has `touch-action: none` (see app.css): a finger that starts ON the pet strokes it instead of
// scrolling; everywhere else the page scrolls normally.
const HOLD_MS = 150;             // the press must last this long before it can become a caress (a flick is not a caress)
const STROKE_DISTANCE = 14;      // pixels of travel, once the hand is held, before the slide counts as a caress
const TAP_MAX_MS = 600;          // a press longer than this without a caress is a "hold", not a tap
const TAP_SLOP = 12;             // a tap may wobble by this many pixels
const PING_SECONDS = 10;         // a long caress tells the server again every 10 seconds

const clamp = (v, a = -1, b = 1) => Math.max(a, Math.min(b, v));

export function createTouch({ target, frame, canTouch, onHold, onRelease, onTap, onStrokeStart, onStrokeMove, onStrokePing, onStrokeEnd, onHover }) {
  let down = null;               // press in progress
  let ping = null;               // timer of a long caress
  let holdTimer = null;
  let lastMove = 0;

  /** Where the touch is on the pet: side -1 (far left) to 1 (far right), region 'head' (upper half) or 'body'. */
  const where = (e) => {
    const r = target.getBoundingClientRect();
    return {
      side: clamp((e.clientX - (r.left + r.width / 2)) / (r.width / 2)),
      region: (e.clientY - r.top) / r.height < 0.5 ? 'head' : 'body',
      x: e.clientX, y: e.clientY,
    };
  };

  function startStroke(e) {
    down.since = Date.now();
    const w = where(e);
    onStrokeStart(w.side, w.region);
    ping = setInterval(() => onStrokePing(Math.round((Date.now() - down.since) / 1000)), PING_SECONDS * 1000);
  }

  function onDown(e) {
    if (e.button > 0 || !canTouch() || down) return;          // one hand at a time
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, at: Date.now(), path: 0, held: false, since: 0, speed: 0, t: Date.now() };
    try { target.setPointerCapture(e.pointerId); } catch (error) { /* the pointer may already be gone */ }
    const point = where(e);
    holdTimer = setTimeout(() => {
      if (!down) return;
      down.held = true;
      onHold(point.side, point.region, point);
      if (down.path >= STROKE_DISTANCE) startStroke(down.last || e);   // it already moved while waiting: the caress starts now
    }, HOLD_MS);
  }

  function onMove(e) {
    if (!down || e.pointerId !== down.id) return;
    const now = Date.now();
    const d = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down.path += d;
    // Speed of the hand in pixels per millisecond, smoothed: slow = tender caress, fast = playful
    down.speed = down.speed * 0.7 + (d / Math.max(1, now - down.t)) * 0.3;
    down.t = now; down.x = e.clientX; down.y = e.clientY; down.last = e;
    if (!down.since) {
      if (down.held && down.path >= STROKE_DISTANCE) startStroke(e);
      return;
    }
    if (now - lastMove > 120) {
      lastMove = now;
      const w = where(e);
      onStrokeMove(w.side, clamp(down.speed / 1.1, 0, 1), w.region);
    }
  }

  function onUp(e) {
    if (!down || e.pointerId !== down.id) return;
    const press = down;
    down = null;
    clearTimeout(holdTimer);
    clearInterval(ping);
    try { target.releasePointerCapture(e.pointerId); } catch (error) { /* already released */ }
    const duration = Date.now() - press.at;
    if (press.since) return onStrokeEnd(Math.round((Date.now() - press.since) / 1000));
    const quick = e.type === 'pointerup' && duration <= TAP_MAX_MS && press.path <= TAP_SLOP;
    if (press.held) onRelease();                               // the hand was resting on the pet: it relaxes
    if (quick) onTap(where(e).side);
  }

  /** The mouse moves over the room (no button): tier 4 pets follow it with their head. */
  function onRoomMove(e) {
    if (e.pointerType !== 'mouse' || down) return;
    const r = frame.getBoundingClientRect();
    onHover(clamp((e.clientX - (r.left + r.width / 2)) / (r.width / 2)));
  }

  function onKey(e) {                                             // keyboard: Enter or Space = a tap
    if ((e.key === 'Enter' || e.key === ' ') && canTouch()) { e.preventDefault(); onTap(0); }
  }

  // The window loses the focus with the button still down (another window, a notification): the button comes up somewhere the page never
  // hears of. The hand is let go now (a cancel: no tap), the button coming up later counts for nothing.
  const letGo = () => { if (down) onUp({ pointerId: down.id, type: 'pointercancel', clientX: down.x, clientY: down.y }); };
  const onHidden = () => { if (document.hidden) letGo(); };
  window.addEventListener('blur', letGo);
  document.addEventListener('visibilitychange', onHidden);

  const noMenu = (e) => e.preventDefault();                       // a long press on a phone must not open a menu
  target.addEventListener('pointerdown', onDown);
  target.addEventListener('pointermove', onMove);
  target.addEventListener('pointerup', onUp);
  target.addEventListener('pointercancel', onUp);
  target.addEventListener('contextmenu', noMenu);
  target.addEventListener('keydown', onKey);
  frame.addEventListener('pointermove', onRoomMove);

  function destroy() {
    clearTimeout(holdTimer);
    clearInterval(ping);
    target.removeEventListener('pointerdown', onDown);
    target.removeEventListener('pointermove', onMove);
    target.removeEventListener('pointerup', onUp);
    target.removeEventListener('pointercancel', onUp);
    target.removeEventListener('contextmenu', noMenu);
    target.removeEventListener('keydown', onKey);
    window.removeEventListener('blur', letGo);
    document.removeEventListener('visibilitychange', onHidden);
    frame.removeEventListener('pointermove', onRoomMove);
  }

  return { destroy };
}
