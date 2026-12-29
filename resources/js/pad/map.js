// Controllers: what a Gamepad says, in the words of the game. No DOM here (tested by tests/js/pad.test.mjs).
//
//   read(gamepad)   -> one plain object of logical controls { a, b, x, y, lb, rb, lt, rt, view, menu, ls, rs, up, down, left, right, home,
//                      lx, ly, rx, ry } (buttons: true/false; sticks: -1..1, up is negative)
//   familyOf(id)    -> 'xbox' | 'playstation' | 'nintendo' | 'generic' (only used to DRAW the right symbols)
//   GLYPHS[family]  -> how each control is drawn for that family (the buttons of a PlayStation pad are never shown as A / B)
//
// The browser gives a "standard" layout for most Xbox, PlayStation and recent PC pads (W3C Gamepad, mapping === 'standard'):
// its buttons are named by their PLACE (0 = the bottom face button, 1 = the right one...), whatever is printed on them. TamaLife
// uses those places: bottom = confirm, right = back, everywhere and for every pad. A pad without the standard layout gets a
// best guess (first four buttons = face buttons, first two axes = left stick, a hat or the axes 6/7 = the cross).

/** Standard layout of the W3C Gamepad specification: index of each button. */
const STANDARD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, menu: 9, ls: 10, rs: 11, up: 12, down: 13, left: 14, right: 15, home: 16 };
export const BUTTONS = Object.keys(STANDARD);
const PRESS = 0.5;                       // an analog trigger counts as pressed past half way

const on = (b) => !!b && (b.pressed || (typeof b.value === 'number' && b.value > PRESS));
const axis = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);

/** A hat switch reported as ONE axis (some pads without the standard layout): 8 positions from -1 (up) clockwise, ~1.29 at rest. */
function hat(v) {
  if (typeof v !== 'number' || v < -1.05 || v > 1.05) return null;
  const i = Math.round((v + 1) * 3.5);                       // 0 up, 1 up-right, 2 right ... 7 up-left
  return { up: [7, 0, 1].includes(i), right: [1, 2, 3].includes(i), down: [3, 4, 5].includes(i), left: [5, 6, 7].includes(i) };
}

/** Reads a Gamepad (or a copy of one) into logical controls. Never throws: a missing button is simply not pressed. */
export function read(gp) {
  const out = { lx: 0, ly: 0, rx: 0, ry: 0 };
  BUTTONS.forEach((k) => { out[k] = false; });
  if (!gp) return out;
  const btn = gp.buttons || []; const ax = gp.axes || [];
  if (gp.mapping === 'standard') {
    BUTTONS.forEach((k) => { out[k] = on(btn[STANDARD[k]]); });
    [out.lx, out.ly, out.rx, out.ry] = [axis(ax[0]), axis(ax[1]), axis(ax[2]), axis(ax[3])];
    return out;
  }
  // No standard layout: the usual order of most drivers for the first buttons, the sticks on the first axes
  ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'menu', 'ls', 'rs'].forEach((k, i) => { out[k] = on(btn[i]); });
  out.lx = axis(ax[0]); out.ly = axis(ax[1]);
  if (ax.length >= 4) { out.rx = axis(ax[2]); out.ry = axis(ax[3]); }
  if (btn.length >= 16) ['up', 'down', 'left', 'right'].forEach((k, i) => { out[k] = on(btn[12 + i]); });
  const h = ax.length >= 10 ? hat(ax[9]) : null;            // a hat on axis 9 (frequent on Linux / Firefox)
  if (h) Object.entries(h).forEach(([k, v]) => { out[k] = out[k] || v; });
  else if (ax.length >= 8) {                                // or the cross as two axes (6 = left/right, 7 = up/down)
    out.left = out.left || ax[6] < -PRESS; out.right = out.right || ax[6] > PRESS;
    out.up = out.up || ax[7] < -PRESS; out.down = out.down || ax[7] > PRESS;
  }
  return out;
}

/** Which family of symbols to draw, from the name the browser gives (it often holds the vendor id: 045e Microsoft, 054c Sony, 057e Nintendo). */
export function familyOf(id = '') {
  const s = String(id).toLowerCase();
  if (/045e|xbox|xinput|microsoft|x-box/.test(s)) return 'xbox';
  if (/054c|playstation|dualshock|dualsense|sony/.test(s)) return 'playstation';
  if (/057e|nintendo|switch|joy-con|pro controller/.test(s)) return 'nintendo';
  if (/^wireless controller|-wireless controller/.test(s)) return 'playstation';      // how Firefox names a DualShock 4 without its vendor
  return 'generic';
}

export const FAMILY_NAMES = { xbox: 'Xbox', playstation: 'PlayStation', nintendo: 'Nintendo', generic: 'compatible' };

/**
 * How each control is drawn. shape: 'letter' (a coloured round with a letter), 'cross' | 'circle' | 'square' | 'triangle' (PlayStation),
 * 'face' (a neutral diamond of four dots, the one at the place of the button is filled), 'pill' (a word: LB, L1, Options...).
 * `pos` = place of a face button for the neutral drawing: 0 bottom, 1 right, 2 left, 3 top.
 */
const PILLS = {
  xbox: { lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', view: 'Affichage', menu: 'Menu' },
  playstation: { lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', view: 'Create', menu: 'Options' },
  nintendo: { lb: 'L', rb: 'R', lt: 'ZL', rt: 'ZR', view: '−', menu: '+' },
  generic: { lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', view: 'Select', menu: 'Start' },
};
const FACES = {
  xbox: { a: ['letter', 'A', '#5fae6b'], b: ['letter', 'B', '#e8665d'], x: ['letter', 'X', '#4a90d9'], y: ['letter', 'Y', '#e0ad2e'] },
  playstation: { a: ['cross', '', '#6f8fd8'], b: ['circle', '', '#e8665d'], x: ['square', '', '#d27fb0'], y: ['triangle', '', '#4fae9b'] },
  nintendo: { a: ['letter', 'B', '#8a7f74'], b: ['letter', 'A', '#8a7f74'], x: ['letter', 'Y', '#8a7f74'], y: ['letter', 'X', '#8a7f74'] },
  generic: { a: ['face', '', '#7a5a44'], b: ['face', '', '#7a5a44'], x: ['face', '', '#7a5a44'], y: ['face', '', '#7a5a44'] },
};
const POS = { a: 0, b: 1, x: 2, y: 3 };
/** Spoken name of a control (for screen readers and the help): "A", "Croix", "bouton du bas"... */
const SPOKEN = {
  xbox: { a: 'A', b: 'B', x: 'X', y: 'Y' },
  playstation: { a: 'Croix', b: 'Rond', x: 'Carré', y: 'Triangle' },
  nintendo: { a: 'B', b: 'A', x: 'Y', y: 'X' },
  generic: { a: 'bouton du bas', b: 'bouton de droite', x: 'bouton de gauche', y: 'bouton du haut' },
};

export function glyph(family, key) {
  const f = FACES[family] ? family : 'generic';
  if (key in POS) { const [shape, text, color] = FACES[f][key]; return { shape, text, color, pos: POS[key], name: SPOKEN[f][key] }; }
  if (key === 'dpad') return { shape: 'dpad', name: 'croix directionnelle' };
  if (key === 'ls') return { shape: 'stick', text: 'L', name: 'joystick gauche' };
  if (key === 'rs') return { shape: 'stick', text: 'R', name: 'joystick droit' };
  const text = PILLS[f][key] ?? key.toUpperCase();
  return { shape: 'pill', text, name: text };
}
