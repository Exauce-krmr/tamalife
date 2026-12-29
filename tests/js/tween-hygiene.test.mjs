// The sweep of the tweens that can never animate (resources/js/pet/body/tween-hygiene.js): a stuck tween cost a forced layout at every frame
// (measured on 22 December). GSAP is replaced by a small fake: only the timeline and the tweens the sweep looks at.
import { test, vi, beforeEach, afterEach } from 'vitest';
import { assertEqual } from './expect.mjs';
import { startTweenHygiene } from '../../resources/js/pet/body/tween-hygiene.js';

/** A fake tween: initialised or not, paused or not, starting at `start` in its timeline. */
const aTween = ({ initted = false, paused = false, start = 0, parent }) => {
  const t = { _initted: initted, killed: false, parent, paused: () => paused, startTime: () => start, kill() { t.killed = true; } };
  return t;
};
/** A fake GSAP whose timeline is at `time` seconds and holds `tweens`. */
const aGsap = (time, make) => {
  const timeline = { time: () => time, paused: () => false };
  const tweens = make(timeline);
  return { gsap: { globalTimeline: { getChildren: () => tweens } }, tweens };
};

beforeEach(() => { vi.useFakeTimers(); globalThis.document = { hidden: false }; });
afterEach(() => { vi.useRealTimers(); delete globalThis.document; });

/**
 * Given : Une animation jamais initialisée, partie il y a 2 secondes.
 * When  : Le balayage passe (une seconde).
 * Then  : Elle est retirée : elle ne pourra jamais rien animer.
 */
test('Sweep_WhenTweenStillNotInitialisedTwoSecondsAfterItsStart_KillsIt', () => {
  // Arrange : la timeline à 2 s, l'animation partie à 0.
  const { gsap, tweens } = aGsap(2, (tl) => [aTween({ start: 0, parent: tl })]);
  const stop = startTweenHygiene(gsap);

  // Act : une seconde passe.
  vi.advanceTimersByTime(1000); stop();

  // Assert : retirée.
  assertEqual(true, tweens[0].killed);
});

/**
 * Given : Une animation initialisée, qui joue normalement.
 * When  : Le balayage passe.
 * Then  : Elle est gardée.
 */
test('Sweep_WhenTweenIsInitialised_KeepsIt', () => {
  // Arrange : une animation qui joue.
  const { gsap, tweens } = aGsap(2, (tl) => [aTween({ initted: true, start: 0, parent: tl })]);
  const stop = startTweenHygiene(gsap);

  // Act : une seconde passe.
  vi.advanceTimersByTime(1000); stop();

  // Assert : gardée.
  assertEqual(false, tweens[0].killed);
});

/**
 * Given : Une animation pas encore initialisée parce qu'elle commence plus tard dans son geste (à 5 s, la timeline est à 2 s).
 * When  : Le balayage passe.
 * Then  : Elle est gardée : elle n'a pas encore commencé.
 */
test('Sweep_WhenTweenStartsLaterInItsTimeline_KeepsIt', () => {
  // Arrange : départ prévu à 5 s.
  const { gsap, tweens } = aGsap(2, (tl) => [aTween({ start: 5, parent: tl })]);
  const stop = startTweenHygiene(gsap);

  // Act : une seconde passe.
  vi.advanceTimersByTime(1000); stop();

  // Assert : gardée.
  assertEqual(false, tweens[0].killed);
});

/**
 * Given : Une animation non initialisée mais mise en pause exprès.
 * When  : Le balayage passe.
 * Then  : Elle est gardée : la pause est voulue.
 */
test('Sweep_WhenTweenIsPaused_KeepsIt', () => {
  // Arrange : en pause.
  const { gsap, tweens } = aGsap(2, (tl) => [aTween({ paused: true, start: 0, parent: tl })]);
  const stop = startTweenHygiene(gsap);

  // Act : une seconde passe.
  vi.advanceTimersByTime(1000); stop();

  // Assert : gardée.
  assertEqual(false, tweens[0].killed);
});

/**
 * Given : Une animation bloquée, l'onglet masqué.
 * When  : Le balayage passe.
 * Then  : Rien ne tourne : elle sera retirée quand l'onglet reviendra.
 */
test('Sweep_WhenTabIsHidden_DoesNothing', () => {
  // Arrange : bloquée, onglet masqué.
  const { gsap, tweens } = aGsap(2, (tl) => [aTween({ start: 0, parent: tl })]);
  globalThis.document.hidden = true;
  const stop = startTweenHygiene(gsap);

  // Act : une seconde passe.
  vi.advanceTimersByTime(1000); stop();

  // Assert : pas retirée.
  assertEqual(false, tweens[0].killed);
});
