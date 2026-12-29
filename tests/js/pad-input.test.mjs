// The reading of the controllers on top of Gamepads.js (resources/js/pad/input.js), with a fake Gamepad API: connection, the active pad,
// the presses (one per press, none for a button already held when the pad arrives), the release, the departure of the pad.
import { test, beforeAll, vi } from 'vitest';
import { assertEqual } from './expect.mjs';

const XBOX = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)';
const DS4 = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)';
const slots = [null, null, null, null];
let frameFns = [];
let createPadInput;
let Gamepads;

/** A standard pad in slot `index`, buttons in `held` already down. */
function plug(index, id, held = []) {
  slots[index] = { index, id, mapping: 'standard', connected: true, timestamp: 0,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: held.includes(i), value: held.includes(i) ? 1 : 0 })), axes: [0, 0, 0, 0] };
}
const press = (index, i, on) => { slots[index].buttons[i] = { pressed: on, value: on ? 1 : 0 }; };
/** Runs the frames waiting (the loop asks for the next one each time). */
function tick(n = 1) { for (let k = 0; k < n; k++) { const fns = frameFns; frameFns = []; fns.forEach((f) => f(k * 16)); } }

beforeAll(async () => {
  vi.stubGlobal('navigator', { getGamepads: () => slots.slice() });
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('document', { hidden: false, addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('requestAnimationFrame', (f) => { frameFns.push(f); return frameFns.length; });
  vi.stubGlobal('cancelAnimationFrame', () => { frameFns = []; });
  ({ createPadInput } = await import('../../resources/js/pad/input.js'));
  Gamepads = (await import('gamepads')).default;
});

/** A fresh reader and what it reported. */
function reader() {
  const log = { connect: [], disconnect: [], active: [], frames: [] };
  const input = createPadInput({
    onConnect: (p) => log.connect.push(p), onDisconnect: (p) => log.disconnect.push(p), onActive: (p) => log.active.push(p),
    onFrame: (c, now, p, e) => log.frames.push({ c, p, pressed: [...e.pressed], released: [...e.released] }),
  });
  return { input, log };
}
// between two tests every pad leaves (the library is one object for the whole page: it must see them go)
const reset = () => { slots.fill(null); Gamepads.poll(); frameFns = []; };

/**
 * Given : Une manette Xbox branchée.
 * When  : La boucle tourne une image.
 * Then  : La manette est annoncée de la famille Xbox.
 */
test('PadInput_WhenXboxPlugged_AnnouncesXboxFamily', () => {
  // Arrange : une manette Xbox.
  reset(); plug(0, XBOX); const { input, log } = reader();

  // Act : une image.
  tick();

  // Assert : famille Xbox.
  assertEqual('xbox', log.connect[0]?.family);
  input.destroy();
});

/**
 * Given : Une manette branchée, A appuyé puis tenu trois images.
 * When  : On compte les appuis reçus.
 * Then  : Un seul appui.
 */
test('PadInput_WhenAHeldThreeFrames_GivesOnePress', () => {
  // Arrange : la manette, une image pour la connaître.
  reset(); plug(0, XBOX); const { input, log } = reader(); tick();

  // Act : A enfoncé, trois images.
  press(0, 0, true); tick(3);

  // Assert : un appui de « a ».
  assertEqual(1, log.frames.filter((f) => f.pressed.includes('a')).length);
  input.destroy();
});

/**
 * Given : Une manette qui arrive avec A déjà enfoncé.
 * When  : Les premières images passent.
 * Then  : Ce n'est pas un appui.
 */
test('PadInput_WhenAlreadyDownAtConnection_IsNotAPress', () => {
  // Arrange : A tenu dès l'arrivée.
  reset(); plug(0, XBOX, [0]); const { input, log } = reader();

  // Act : trois images.
  tick(3);

  // Assert : aucun appui.
  assertEqual(0, log.frames.filter((f) => f.pressed.length).length);
  input.destroy();
});

/**
 * Given : B tenu puis relâché.
 * When  : On lit l'image du relâchement.
 * Then  : « b » est relâché.
 */
test('PadInput_WhenBLetGo_GivesAReleased', () => {
  // Arrange : B tenu.
  reset(); plug(0, XBOX); const { input, log } = reader(); tick(); press(0, 1, true); tick();

  // Act : relâché.
  press(0, 1, false); tick();

  // Assert : relâché.
  assertEqual(true, log.frames.at(-1).released.includes('b'));
  input.destroy();
});

/**
 * Given : Une manette Xbox active et une PlayStation branchée.
 * When  : On appuie sur un bouton de la PlayStation.
 * Then  : La PlayStation devient la manette active.
 */
test('PadInput_WhenSecondPadPressed_BecomesActive', () => {
  // Arrange : deux manettes.
  reset(); plug(0, XBOX); plug(1, DS4); const { input, log } = reader(); tick();

  // Act : Croix sur la PlayStation.
  press(1, 0, true); tick();

  // Assert : la dernière active est PlayStation.
  assertEqual('playstation', log.active.at(-1).family);
  input.destroy();
});

/**
 * Given : Une seule manette branchée.
 * When  : Elle est débranchée.
 * Then  : Le départ est annoncé et plus aucune manette n'est connue.
 */
test('PadInput_WhenLastPadUnplugged_ReportsNoneLeft', () => {
  // Arrange : une manette.
  reset(); plug(0, XBOX); const { input, log } = reader(); tick();

  // Act : débranchée.
  slots[0] = null; tick();

  // Assert : zéro restante.
  assertEqual(0, log.disconnect[0]?.left);
  input.destroy();
});
