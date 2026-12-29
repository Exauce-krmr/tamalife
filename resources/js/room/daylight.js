// Day/night cycle of the bedroom. Purely visual: it only writes --room-* CSS variables on the room.
// It never reads or changes the game (stats, turns, rewards, pet animations).
//
//  - Time: the browser local clock (new Date()). No server time, no fixed timezone.
//  - At load the room gets the light of the current hour at once. Then it is refreshed every minute
//    (and when the tab becomes visible again), so the light follows the clock without any reload.
//  - If the hour jumps (computer asleep, clock changed) the change is eased over a few seconds.
//  - With prefers-reduced-motion the light still follows the hour, but without any transition or twinkling.
//  - If anything fails the inline variables are removed: the room goes back to its default (daylight) look.
import gsap from 'gsap';
import { valuesAt, periodAt, mix, toCss } from './palettes.js';
import { motionQuery } from '../shared/motion.js';

const REFRESH_SECONDS = 60;     // slow on purpose: one minute of the day changes the light very little
const JUMP_HOURS = 0.25;        // above this the light is eased instead of set at once
const EASE_SECONDS = 2.5;

/** Local time as decimal hours (14.5 = 14:30). */
export function localHour(date = new Date()) {
  return date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
}

export function createDaylight(frame, { actors = [] } = {}) {
  if (!frame) return { destroy() {} };

  const reducedQuery = motionQuery;
  let current = null;       // values displayed now
  let currentHour = null;
  let tween = null;
  let timer = null;

  function paint(values, hour) {
    for (const [key, value] of Object.entries(values)) frame.style.setProperty(`--room-${key}`, toCss(key, value));
    current = values;
    currentHour = hour;
    frame.dataset.period = periodAt(hour);
    frame.classList.toggle('has-stars', values['stars-o'] > 0.05);
    const dim = values['actor-brightness'] < 0.995;
    actors.forEach((el) => el && el.classList.toggle('is-dim', dim));
  }

  function mixAll(a, b, t) {
    const out = {};
    for (const k of Object.keys(b)) out[k] = mix(a[k], b[k], t);
    return out;
  }

  const gap = (a, b) => { const d = Math.abs(a - b) % 24; return Math.min(d, 24 - d); };

  function update() {
    try {
      const hour = localHour();
      const target = valuesAt(hour);
      if (tween) { tween.kill(); tween = null; }

      if (current && !reducedQuery.matches && gap(hour, currentHour) > JUMP_HOURS) {
        const from = current;
        const state = { p: 0 };
        tween = gsap.to(state, {
          p: 1, duration: EASE_SECONDS, ease: 'power1.inOut',
          onUpdate: () => paint(mixAll(from, target, state.p), hour),
          onComplete: () => { tween = null; paint(target, hour); },
        });
      } else {
        paint(target, hour);
      }
    } catch (e) {
      fallback();
    }
  }

  function arm() {
    timer = gsap.delayedCall(REFRESH_SECONDS, () => { update(); arm(); });
  }

  function fallback() {
    stop();
    for (const k of Object.keys(valuesAt(12))) frame.style.removeProperty(`--room-${k}`);
    delete frame.dataset.period;
    frame.classList.remove('has-stars');
    actors.forEach((el) => el && el.classList.remove('is-dim'));
  }

  function stop() {
    if (tween) tween.kill();
    if (timer) timer.kill();
    tween = timer = null;
  }

  const onVisible = () => { if (!document.hidden) update(); };
  const onReducedChange = () => { if (reducedQuery.matches) update(); };

  try {
    update();
    arm();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', update);
    reducedQuery.addEventListener?.('change', onReducedChange);
  } catch (e) {
    fallback();
  }

  return {
    destroy() {
      stop();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', update);
      reducedQuery.removeEventListener?.('change', onReducedChange);
    },
  };
}
