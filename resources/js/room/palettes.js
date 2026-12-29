// Colors and light of the bedroom for each moment of the day.
// Pure functions: given a local hour (0 to 24, decimals allowed) they return the value of every
// --room-* CSS variable. Nothing here touches the page or the game (see daylight.js).

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** Palettes. Colors in hex, other values are numbers. "day" matches the default values of .room-frame in app.css. */
const PALETTES = {
  night: {
    'sky-top': '#0b1236', 'sky-mid': '#17245c', 'sky-bottom': '#2d3d80',
    'hill-far': '#2c4a66', 'hill-near': '#223b52', tree: '#27493f', trunk: '#4a3a40',
    cloud: '#8e9cc8', 'cloud-o': 0.3,
    'sun-color': '#ffb060', 'sun-o': 0,
    tint: '#18246e', 'tint-o': 0.3,
    beam: '#c4d4ff', 'beam-o': 0.07,
    glow: '#ffd9a0', 'glow-o': 0.24,
    'lamp-o': 1, shade: '#ffe29a', bar: '#d8d0e2',
    'actor-brightness': 0.88,
  },
  morning: {
    'sky-top': '#9bd8f6', 'sky-mid': '#d2ecf2', 'sky-bottom': '#ffe2ae',
    'hill-far': '#a9dc9c', 'hill-near': '#86c98a', tree: '#66b46f', trunk: '#8a5a3c',
    cloud: '#ffffff', 'cloud-o': 0.95,
    'sun-color': '#ffd36a', 'sun-o': 1,
    tint: '#ffd89c', 'tint-o': 0.08,
    beam: '#ffe6a8', 'beam-o': 0.24,
    glow: '#ffe6b8', 'glow-o': 0.46,
    'lamp-o': 0, shade: '#ffd98a', bar: '#fff3e0',
    'actor-brightness': 1,
  },
  day: {
    'sky-top': '#8fd3f4', 'sky-mid': '#c4e4f2', 'sky-bottom': '#ffeab8',
    'hill-far': '#9ed49a', 'hill-near': '#7cc084', tree: '#5fae6b', trunk: '#8a5a3c',
    cloud: '#ffffff', 'cloud-o': 1,
    'sun-color': '#ffe27a', 'sun-o': 1,
    tint: '#ffffff', 'tint-o': 0,
    beam: '#fff7d6', 'beam-o': 0.16,
    glow: '#fff1cf', 'glow-o': 0.5,
    'lamp-o': 0, shade: '#ffd98a', bar: '#fff6e8',
    'actor-brightness': 1,
  },
  sunset: {
    'sky-top': '#6a5bb4', 'sky-mid': '#e98aa6', 'sky-bottom': '#ffae62',
    'hill-far': '#86996c', 'hill-near': '#65806a', tree: '#4c8a5a', trunk: '#7a4a35',
    cloud: '#ffbfb0', 'cloud-o': 0.9,
    'sun-color': '#ff944a', 'sun-o': 1,
    tint: '#ff8a5a', 'tint-o': 0.13,
    beam: '#ffb470', 'beam-o': 0.28,
    glow: '#ffc690', 'glow-o': 0.5,
    'lamp-o': 0.35, shade: '#ffd078', bar: '#f4dcc8',
    'actor-brightness': 0.96,
  },
};

/** Hour -> palette. Between two keyframes everything fades smoothly. */
const KEYFRAMES = [
  [0, 'night'], [5, 'night'], [7, 'morning'], [9, 'morning'], [11, 'day'],
  [16, 'day'], [18, 'sunset'], [19.5, 'sunset'], [21, 'night'], [24, 'night'],
];

// Parsed once: colors become [r, g, b]
const PARSED = Object.fromEntries(Object.entries(PALETTES).map(([name, p]) => [
  name, Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === 'string' ? hex(v) : v])),
]));

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

/** Mixes two values (numbers or [r, g, b]). */
export function mix(a, b, t) {
  return Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], t)) : lerp(a, b, t);
}

/** Period of the day: morning 6-10, day 10-17, sunset 17-20, night 20-6. */
export function periodAt(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 6 && h < 10) return 'morning';
  if (h >= 10 && h < 17) return 'day';
  if (h >= 17 && h < 20) return 'sunset';
  return 'night';
}

/** Hours since 19:00, wrapped to 0..24 (the moon travels from 19:00 to 07:00). */
const sinceEvening = (h) => (h + 5) % 24;

/**
 * All the variables for one hour, as numbers and [r, g, b] arrays (not strings yet).
 * The sun and the moon cross the window: the sun between 5:30 and 19:30, the moon between 19:00 and 7:00.
 */
export function valuesAt(hour) {
  const h = ((hour % 24) + 24) % 24;

  let i = KEYFRAMES.findIndex(([at]) => at > h) - 1;
  if (i < 0) i = KEYFRAMES.length - 2;
  const [h0, n0] = KEYFRAMES[i];
  const [h1, n1] = KEYFRAMES[i + 1];
  const t = smooth(clamp01((h - h0) / (h1 - h0)));

  const out = {};
  for (const k of Object.keys(PARSED.day)) out[k] = mix(PARSED[n0][k], PARSED[n1][k], t);

  // Sun: rises on the left of the window, sets on the right, fades near the horizon
  const u = (h - 5.5) / 14;
  out['sun-x'] = lerp(332, 468, clamp01(u));
  out['sun-y'] = 272 - Math.sin(Math.PI * clamp01(u)) * 108;
  const sunVisible = clamp01(Math.min(u, 1 - u) / 0.08);
  out['sun-o'] = out['sun-o'] * (u > 0 && u < 1 ? sunVisible : 0);

  // Moon and stars
  const v = sinceEvening(h) - 0;          // 0 at 19:00 ... 12 at 07:00
  const w = (v - 0) / 12;
  const moonUp = w >= 0 && w <= 1 && h >= 0 ? 1 : 0;
  out['moon-x'] = lerp(332, 468, clamp01(w));
  out['moon-y'] = 276 - Math.sin(Math.PI * clamp01(w)) * 104;
  // the moon shows only once the sun has gone (never both in the sky at dusk: they looked like two suns in the garden)
  out['moon-o'] = moonUp * clamp01(Math.min(w, 1 - w) / 0.1) * (1 - clamp01(out['sun-o'] / 0.15));
  // Stars are visible when the sky is dark: follows the tint of the night
  out['stars-o'] = clamp01((out['tint-o'] - 0.1) / 0.18) * (w >= 0.04 && w <= 0.96 ? 1 : clamp01(Math.min(w, 1 - w) / 0.04));

  // The light patch of the window moves slowly on the floor with the sun
  out['beam-x'] = lerp(-26, 26, clamp01(u));
  return out;
}

/** Converts a value into what CSS needs. */
const PX = new Set(['sun-x', 'sun-y', 'moon-x', 'moon-y', 'beam-x']);
export function toCss(key, value) {
  if (Array.isArray(value)) return `rgb(${value.map((c) => Math.round(c)).join(' ')})`;
  if (PX.has(key)) return `${value.toFixed(1)}px`;
  return String(Math.round(value * 1000) / 1000);
}
