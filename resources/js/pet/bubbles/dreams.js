// Dreams and nightmares of the sleeping pet (a small illustrated bubble above its head, three dots lead to it).
//
// The SERVER decides (app/services/Dreams.php): it sends the list of the events of the current sleep (when, what, dream or
// nightmare) with each state. Here we only show an event if the player is looking at the room while it is on, so there is no
// loop and no request: one timer per coming event, and nothing at all while the tab is hidden. An absent player is never notified.
//   dream      : the pet keeps its peaceful face, the bubble shows for a few seconds, nothing to do, no reward.
//   nightmare  : the pet looks a little worried and moves a bit in its sleep; touching the bubble dispels it (the server checks
//                and records it: the small bonus comes only if the sleep ends complete). It fades by itself after a while.
import { dreamSvg } from './dream-art.js';

export function createDreams({ wrapper, species, serverNow, onDispel, onNightmare }) {
  let events = [];                 // events of the current sleep not yet over (from the server)
  let session = 0;                 // start of the current sleep: a new sleep starts with a clean list
  const done = new Set();          // events already shown (or dispelled) in this sleep
  let timers = [];
  let shown = null;                // { event, el, timer }

  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };

  function build(event) {
    const el = document.createElement('div');
    el.className = 'dream';
    el.dataset.kind = event.nightmare ? 'nightmare' : 'dream';
    el.innerHTML = '<i class="dream-dot"></i><i class="dream-dot"></i><i class="dream-dot"></i>';
    const bubble = document.createElement(event.nightmare ? 'button' : 'div');
    bubble.className = 'dream-bubble';
    if (event.nightmare) { bubble.type = 'button'; bubble.setAttribute('aria-label', 'Chasser le cauchemar'); }
    else bubble.setAttribute('aria-hidden', 'true');
    bubble.innerHTML = dreamSvg(event.art, species);
    el.appendChild(bubble);
    return { el, bubble };
  }

  function hide({ pop = false, finished = true } = {}) {
    if (!shown) return;
    const { event, el, timer } = shown;
    clearTimeout(timer);
    shown = null;
    if (finished) done.add(event.id);
    if (event.nightmare) onNightmare(false, { soothe: pop });
    el.classList.add(pop ? 'is-popping' : 'is-leaving');
    setTimeout(() => el.remove(), pop ? 500 : 700);
  }

  function show(event, now) {
    const { el, bubble } = build(event);
    wrapper.appendChild(el);
    const left = Math.max(1, (event.until - now) * 1000);
    shown = { event, el, timer: setTimeout(() => hide(), left) };
    if (event.nightmare) {
      onNightmare(true);
      bubble.addEventListener('pointerdown', (e) => e.stopPropagation());    // touching the bubble never strokes the pet
      bubble.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!shown || shown.el !== el || el.dataset.busy) return;
        el.dataset.busy = '1';
        const ok = await onDispel(event.id);
        if (shown && shown.el === el) hide({ pop: true });               // dispelled (or already over): soft pop either way
        else if (ok) el.remove();
      });
    }
  }

  /** Shows the event that is on right now, if the player is looking. */
  function evaluate() {
    if (document.hidden || shown) return;
    const now = serverNow();
    const event = events.find((e) => !done.has(e.id) && e.at <= now && now <= e.until);
    if (event) show(event, now);
  }

  function schedule() {
    clearTimers();
    const now = serverNow();
    events.forEach((e) => {
      const delay = (e.at - now) * 1000;
      if (delay > 0 && delay < 4 * 3600 * 1000) timers.push(setTimeout(evaluate, delay + 60));
    });
    evaluate();
  }

  /** Called with `state.activity` each time the server sends a state. */
  function sync(activity) {
    if (!activity || activity.type !== 'sleep') {
      clearTimers();
      events = []; session = 0; done.clear();
      hide({ finished: false });
      return;
    }
    if (activity.started_at !== session) {
      hide({ finished: false });
      done.clear();
      session = activity.started_at;
    }
    events = activity.dreams || [];
    schedule();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hide({ finished: false });                 // nothing runs in a hidden tab; it may come back if still on
    else evaluate();
  });

  return { sync, clear: () => sync(null) };
}
