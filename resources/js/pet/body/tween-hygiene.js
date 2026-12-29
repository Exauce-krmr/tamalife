// Tweens that can never animate anything are removed (measured on 22 December: they cost a third of a phone's CPU).
//
// When two tweens of the same element start in the same tick with overwrite: 'auto' (a gesture of the pet and the return of its head
// to rest, a blink and a reaction...), the second one takes the properties of the first BEFORE the first has rendered a single frame.
// The first is left with nothing but its origin (svgOrigin, transformOrigin): GSAP then tries to initialise it again at every frame,
// each time reading the computed transform of the element, which forces a layout of the page, for as long as the page stays open.
// A tween that is still not initialised half a second after its start will never be: removing it changes nothing on screen.

const LATE = 0.5;               // seconds after its start
const EVERY = 1000;             // ms between two sweeps

/** Starts the sweep; returns a function that stops it. Nothing runs while the tab is hidden. */
export function startTweenHygiene(gsap) {
  const sweep = () => {
    if (document.hidden) return;
    gsap.globalTimeline.getChildren(true, true, false).forEach((tween) => {
      const parent = tween.parent;
      if (tween._initted || tween.paused() || !parent || parent.paused()) return;
      if (parent.time() - tween.startTime() > LATE) tween.kill();
    });
  };
  const timer = setInterval(sweep, EVERY);
  return () => clearInterval(timer);
}
