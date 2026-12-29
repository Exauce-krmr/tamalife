// Une fausse manette pour les tests navigateur. navigator.getGamepads() est remplacé, avant les scripts de la page, par
// quatre emplacements que le test remplit, et les événements gamepadconnected / gamepaddisconnected sont envoyés comme le
// fait un navigateur. Le jeu la lit exactement comme une vraie manette (même API Gamepad, même boucle). Elle ne remplace
// pas un essai avec une vraie manette : les pilotes, les navigateurs et la disposition d'une vraie manette ne sont pas
// simulés (docs/manette.md).
import { sleep } from './browser.mjs';

export const XBOX = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)';
export const DUALSENSE = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
export const GENERIC = 'USB Gamepad (Vendor: 0079 Product: 0006)';

/** Les boutons d'une manette standard, par leur nom. */
export const B = {
  a: 0, b: 1, x: 2, y: 3,
  lb: 4, rb: 5, lt: 6, rt: 7,
  view: 8, menu: 9, ls: 10, rs: 11,
  up: 12, down: 13, left: 14, right: 15,
};

const RELEASE_SETTLE_MS = 120;   // après un appui long : le temps que le jeu voie le bouton relâché
const STICK_SETTLE_MS = 100;     // après un mouvement de joystick : le temps que le jeu le voie revenu au centre

/** S'exécute DANS la page, avant ses scripts : installe les quatre emplacements et window.__pad pour les piloter. */
function fakeGamepads() {
  const pads = [null, null, null, null];

  const makePad = (index, id, mapping, buttonCount, axisCount) => ({
    index,
    id,
    mapping,
    connected: true,
    timestamp: 0,
    buttons: Array.from({ length: buttonCount }, () => ({ pressed: false, touched: false, value: 0 })),
    axes: new Array(axisCount).fill(0),
  });

  const announce = (type, gamepad) => {
    const event = new Event(type);
    Object.defineProperty(event, 'gamepad', { value: gamepad });
    window.dispatchEvent(event);
  };

  navigator.getGamepads = () => pads.slice();

  window.__pad = {
    connect(id, mapping = 'standard', index = 0, buttonCount = 17, axisCount = 4) {
      pads[index] = makePad(index, id, mapping, buttonCount, axisCount);
      announce('gamepadconnected', pads[index]);
    },
    disconnect(index = 0) {
      const gamepad = pads[index];
      pads[index] = null;
      if (gamepad) {
        announce('gamepaddisconnected', gamepad);
      }
    },
    button(buttonIndex, pressed, index = 0) {
      const gamepad = pads[index];
      if (!gamepad) {
        return;
      }
      gamepad.buttons[buttonIndex] = { pressed: !!pressed, touched: !!pressed, value: pressed ? 1 : 0 };
      gamepad.timestamp = performance.now();
    },
    axis(axisIndex, value, index = 0) {
      const gamepad = pads[index];
      if (!gamepad) {
        return;
      }
      gamepad.axes[axisIndex] = value;
      gamepad.timestamp = performance.now();
    },
  };
}

/** Installe la fausse manette sur toutes les pages que ce navigateur chargera ensuite (un seul système : la patte). */
export async function installPad(browser) {
  await browser.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${fakeGamepads})();` });
}

/** Les gestes d'une manette (emplacement `index`) : appuyer, relâcher, pousser un joystick. */
export function padOf(browser, index = 0) {
  const buttonIndexOf = (button) => (typeof button === 'number' ? button : B[button]);
  return {
    connect: (id = XBOX, mapping = 'standard', buttonCount = 17, axisCount = 4) => browser.inPage(
      (padId, padMapping, padIndex, buttons, axes) => window.__pad.connect(padId, padMapping, padIndex, buttons, axes),
      id, mapping, index, buttonCount, axisCount,
    ),
    disconnect: () => browser.inPage((padIndex) => window.__pad.disconnect(padIndex), index),
    down: (button) => browser.inPage((buttonIndex, padIndex) => window.__pad.button(buttonIndex, true, padIndex),
      buttonIndexOf(button), index),
    up: (button) => browser.inPage((buttonIndex, padIndex) => window.__pad.button(buttonIndex, false, padIndex),
      buttonIndexOf(button), index),
    axis: (axisIndex, value) => browser.inPage((axis, axisValue, padIndex) => window.__pad.axis(axis, axisValue, padIndex),
      axisIndex, value, index),

    /** Un appui court : tenu environ quatre images, puis relâché et laissé se poser. */
    async tap(button, holdMs = 90, afterMs = 160) {
      await this.down(button);
      await sleep(holdMs);
      await this.up(button);
      await sleep(afterMs);
    },

    /** Tient une direction ou un bouton pendant `holdMs`. */
    async hold(button, holdMs) {
      await this.down(button);
      await sleep(holdMs);
      await this.up(button);
      await sleep(RELEASE_SETTLE_MS);
    },

    /** Pousse un joystick (« l » gauche, « r » droit) pendant `holdMs`, puis le relâche au centre. */
    async stick(x, y, holdMs, stick = 'l') {
      const horizontalAxis = stick === 'l' ? 0 : 2;
      await this.axis(horizontalAxis, x);
      await this.axis(horizontalAxis + 1, y);
      await sleep(holdMs);
      await this.axis(horizontalAxis, 0);
      await this.axis(horizontalAxis + 1, 0);
      await sleep(STICK_SETTLE_MS);
    },
  };
}

/** Ce que le module de la manette dit de lui-même et de la page. */
export const padState = (browser) => browser.inPage(readPadState);

/** S'exécute DANS la page. */
function readPadState() {
  const pad = window.__tamaPad;
  const focused = document.querySelector('[data-pad-focus]');
  const focusBox = focused?.getBoundingClientRect();
  const active = document.activeElement;
  return {
    device: pad?.device || '',
    ctx: pad?.context,
    running: pad?.input.running,
    connected: pad?.input.connected,
    hasPad: document.documentElement.classList.contains('has-pad'),
    paw: !!pad?.paw.shown && !pad?.paw.leaving,
    pawAt: pad?.paw.position,
    pressed: !!pad?.paw.pressed,
    focus: focused ? nameOf(focused) : null,
    focusRect: focusBox ? { x: focusBox.left + focusBox.width / 2, y: focusBox.top + focusBox.height / 2 } : null,
    active: active?.id || active?.className?.baseVal || active?.className || '',
    room: document.querySelector('.room-frame')?.dataset.room,
    sign: document.querySelector('.pad-note.is-on')?.textContent || '',
    bar: !!document.querySelector('.pad-hints, .pad-switch'),
  };

  /** Le nom le plus parlant de l'élément choisi. */
  function nameOf(element) {
    const data = element.dataset;
    return element.id || data.zone || data.need || data.food || data.tool || data.roomGo
      || element.className.baseVal || element.className || element.tagName;
  }
}
