// Visual personality of the pet for each mood computed by PHP (GameEngine::mood).
// The moods themselves are never computed here: JavaScript only reads them.
//
// Every number is small on purpose, the animations must stay discreet.
//   breath    : amp = how much the body grows when breathing, period = seconds for one breath
//   blink     : [min, max] seconds between two blinks (slowBlink = heavy eyelids)
//   headY     : resting height of the head (positive = lowered)
//   drift     : small head movements (amp in px of the drawing, rot in degrees, every = seconds between moves)
//   earRest   : ears droop outwards by this many degrees (negative = perked up)
//   earTwitch : seconds between two ear flicks (kitty)
//   tail      : (kitty only) amp = swing in degrees, period = seconds for a back-and-forth
//   flame     : (flame species only) scale = size of the flame, flicker = seconds of one flicker
//   bodyScaleY: posture (below 1 = slouching)
//   gags      : small spontaneous animations with their weights, gagEvery = seconds between two gags
//   speciesGags: weight of the species' own lively gags (1 by default; low when tired or ill)
//   wander    : every = seconds between two walks (long: the pet must never walk without a reason), speed in room units per second
//   poi       : where the pet likes to go (weights): see SPOTS in motion.js

export const PROFILES = {
  neutral: {
    breath: { amp: 0.016, period: 3.6 }, blink: [2.5, 6], headY: 0,
    drift: { amp: 3, rot: 2.5, every: [4, 8] }, earRest: 0, earTwitch: [5, 10],
    tail: { amp: 9, period: 2.4 }, bodyScaleY: 1,
    flame: { scale: 1, flicker: 0.35 },
    gags: { lookAround: 1, stretch: 0.6 }, gagEvery: [9, 16],
    wander: { every: [18, 32], speed: 120 },
    poi: { home: 0.2, rugL: 0.2, rugR: 0.2, window: 0.15, toys: 0.15, bowl: 0.1 },
  },
  happy: {
    breath: { amp: 0.02, period: 2.8 }, blink: [2.2, 5], headY: -2,
    drift: { amp: 4, rot: 3.5, every: [3, 6] }, earRest: -4, earTwitch: [3, 7],
    tail: { amp: 16, period: 1.0 }, bodyScaleY: 1.01,
    flame: { scale: 1.12, flicker: 0.28 },
    gags: { hop: 1, wiggle: 0.8, lookAround: 0.6 }, gagEvery: [7, 13],
    wander: { every: [14, 26], speed: 135 },
    poi: { toys: 0.35, rugL: 0.15, rugR: 0.15, home: 0.15, window: 0.1, bowl: 0.1 },
  },
  hungry: {
    breath: { amp: 0.014, period: 3.2 }, blink: [2.5, 5.5], headY: 2,
    drift: { amp: 3, rot: 2, every: [4, 7] }, earRest: 3, earTwitch: [5, 9],
    tail: { amp: 5, period: 2.8 }, bodyScaleY: 0.985,
    flame: { scale: 0.9, flicker: 0.4 },
    gags: { beg: 1.3, rumble: 0.8, lookBowl: 0.8 }, gagEvery: [6, 11],
    wander: { every: [14, 26], speed: 115 },
    poi: { bowl: 0.5, home: 0.2, rugL: 0.1, rugR: 0.1, toys: 0.1 },
  },
  sad: {
    breath: { amp: 0.012, period: 4.2 }, blink: [3, 7], headY: 5,
    drift: { amp: 2, rot: 1.5, every: [6, 11] }, earRest: 14, earTwitch: [8, 14],
    tail: { amp: 3, period: 3.6 }, bodyScaleY: 0.97,
    flame: { scale: 0.72, flicker: 0.55 },
    gags: { sigh: 1 }, gagEvery: [10, 18],
    wander: { every: [32, 50], speed: 80 },
    poi: { window: 0.5, home: 0.3, rugL: 0.1, rugR: 0.1 },
  },
  tired: {
    breath: { amp: 0.03, period: 4.6 }, blink: [2.2, 4.5], slowBlink: true, headY: 5,
    drift: { amp: 2, rot: 4.5, every: [5, 9] }, earRest: 9, earTwitch: [9, 15],
    tail: { amp: 4, period: 3.4 }, bodyScaleY: 0.95,
    flame: { scale: 0.8, flicker: 0.6 },
    gags: { yawn: 0.9, doze: 0.8, droop: 0.9 }, gagEvery: [6, 10], speciesGags: 0.2,
    wander: { every: [36, 56], speed: 70 },
    poi: { home: 0.45, rugL: 0.2, rugR: 0.15, bedEdge: 0.2 },
  },
  dirty: {
    breath: { amp: 0.016, period: 3.4 }, blink: [2.5, 5.5], headY: 1,
    drift: { amp: 3, rot: 2.5, every: [4, 7] }, earRest: 5, earTwitch: [4, 8],
    tail: { amp: 6, period: 2.2 }, bodyScaleY: 0.99,
    flame: { scale: 0.95, flicker: 0.38 },
    gags: { shake: 1, scratch: 0.7 }, gagEvery: [6, 11],
    wander: { every: [16, 28], speed: 110 },
    poi: { home: 0.4, rugL: 0.25, rugR: 0.25, toys: 0.1 },
  },
  sick: {
    breath: { amp: 0.01, period: 2.4 }, blink: [3, 6], slowBlink: true, headY: 4,
    drift: { amp: 1.5, rot: 1.5, every: [6, 10] }, earRest: 8, earTwitch: [10, 16],
    tail: { amp: 2, period: 3.8 }, bodyScaleY: 0.96,
    flame: { scale: 0.68, flicker: 0.22 },
    gags: { shiver: 1 }, gagEvery: [6, 10], speciesGags: 0.2,
    wander: { every: [45, 70], speed: 60 },
    poi: { home: 0.7, rugL: 0.15, rugR: 0.15 },
  },
  // 'dead' has no profile: nothing moves.
};
