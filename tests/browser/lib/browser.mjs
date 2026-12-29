// Outils communs des tests navigateur (tests/browser/*/*.mjs) : piloter Chromium par le protocole DevTools, sans dépendance.
// Les tests y envoient de vrais événements de souris, de toucher et de clavier, peuvent forcer le « mouvement réduit » et
// enregistrent leurs captures dans tests/browser/out/.
//
// Écrire le code qui s'exécute DANS la page : browser.inPage(fonction, ...arguments).
//   const size = await browser.inPage((selector) => {
//     const box = document.querySelector(selector).getBoundingClientRect();
//     return { width: box.width, height: box.height };
//   }, '.room-frame');
// La fonction est envoyée à la page telle qu'elle est écrite : elle ne peut utiliser que ses arguments (pas les variables du
// test), et ce qu'elle rend doit pouvoir passer en JSON. browser.ev('expression') reste là pour une expression très courte.
import { spawn, execSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** Le dossier tests/browser, et celui des captures et des films (tests/browser/out, régénéré à chaque lancement). */
export const DIR = join(import.meta.dirname, '..');
export const OUT = join(DIR, 'out');
mkdirSync(OUT, { recursive: true });

const CHROMIUM = process.env.HOME
  + '/.cache/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-linux64/chrome-headless-shell';

// Les codes que Chromium attend pour les touches spéciales du clavier.
const VIRTUAL_KEY_CODES = {
  Enter: 13, Escape: 27, ' ': 32, Tab: 9, Backspace: 8, Shift: 16,
  ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40,
};
const KEY_CODES = {
  Enter: 'Enter', Escape: 'Escape', ' ': 'Space', Tab: 'Tab', Backspace: 'Backspace', Shift: 'ShiftLeft',
  ArrowLeft: 'ArrowLeft', ArrowUp: 'ArrowUp', ArrowRight: 'ArrowRight', ArrowDown: 'ArrowDown',
};
const SHIFT_MODIFIER = 8;
const GAME_URL = 'http://localhost:8080';

export const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/** SQL sur la base du projet (pour mettre un compagnon de test dans un état donné). Seuls les comptes de test sont touchés. */
export const sql = (query) => execSync(
  `docker compose exec -T db sh -c 'mariadb -utamalife -p"$MARIADB_PASSWORD" tamalife -N'`,
  { cwd: DIR + '/../..', input: query },
).toString().trim();

/** Ouvre un Chromium neuf et rend l'objet « browser » des tests. */
export async function open({ rm: reducedMotion = false, realPads = false } = {}) {
  const port = await findFreePort();
  const chromium = startChromium(port, reducedMotion);
  const page = await findPage(port);
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve) => (socket.onopen = resolve));

  let lastId = 0;
  const waitingAnswers = new Map();
  const errors = [];
  let browser = null;

  socket.onmessage = (message) => {
    const data = JSON.parse(message.data);
    if (data.id && waitingAnswers.has(data.id)) {
      waitingAnswers.get(data.id)(data);
      waitingAnswers.delete(data.id);
    }
    const error = describeError(data);
    if (error) {
      errors.push(error);
    }
    if (data.method && browser?.onEvent) {
      browser.onEvent(data);   // les autres événements, pour un film (tests/browser/lib/film.mjs)
    }
  };

  const send = (method, params = {}) => new Promise((resolve) => {
    lastId += 1;
    waitingAnswers.set(lastId, resolve);
    socket.send(JSON.stringify({ id: lastId, method, params }));
  });

  /** Évalue une expression dans la page et rend sa valeur (une promesse est attendue). */
  const ev = async (expression) => {
    const answer = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    return answer.result?.result?.value;
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  // Une vraie manette branchée sur cet ordinateur serait vue par Chromium : les tests la cachent (une manette touchée
  // pendant un test prendrait la main). tests/browser/lib/fake-pad.mjs installe sa fausse manette par-dessus.
  if (!realPads) {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'navigator.getGamepads = () => [null, null, null, null];' });
  }

  browser = {
    send,
    ev,
    errors,
    proc: chromium,

    /** Exécute une fonction dans la page avec ces arguments, et rend son résultat (voir le haut du fichier). */
    inPage: (pageFunction, ...args) => ev(`(${pageFunction})(...${JSON.stringify(args)})`),

    /** La taille de l'écran, et si c'est un écran tactile (un téléphone). */
    size: (width, height, touch = false) => Promise.all([
      send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: touch }),
      send('Emulation.setTouchEmulationEnabled', { enabled: touch }),
    ]),

    /** Ouvre une page du jeu, puis lui laisse le temps de s'installer. */
    nav: async (path, settleMs = 2200) => {
      await send('Page.navigate', { url: GAME_URL + path });
      await sleep(settleMs);
    },

    /** Une capture dans tests/browser/out/<nom>.png. */
    shot: async (name) => {
      const capture = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(`${OUT}/${name}.png`, Buffer.from(capture.result.data, 'base64'));
    },

    /** Une capture d'une partie de l'écran ({ x, y, width, height, scale }), rendue en PNG base64 (null si elle échoue). */
    capture: async (clip) => {
      const capture = await send('Page.captureScreenshot', { format: 'png', clip: { scale: 1, ...clip } });
      return capture.result?.data ?? null;
    },

    /** La boîte d'un élément à l'écran, sans le faire défiler (null s'il n'existe pas). */
    box: (selector) => browser.inPage((wanted) => {
      const element = document.querySelector(wanted);
      if (!element) {
        return null;
      }
      const box = element.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    }, selector),

    /** Où se trouve un élément à l'écran, après l'avoir rendu visible comme le ferait un joueur (null s'il n'existe pas). */
    rect: async (selector) => {
      await bringIntoView(browser, selector);
      await openRoomListIfNeeded(browser, selector);
      return browser.inPage(boxOf, selector);
    },

    mouse: (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: type === 'mouseMoved' ? 'none' : 'left',
      buttons: type === 'mousePressed' || (type === 'mouseMoved' && extra.down) ? 1 : 0,
      clickCount: 1,
    }),

    touch: (type, x, y) => send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    }),

    /** Un clic de souris au centre d'un élément. */
    async click(selector) {
      const box = await browser.rect(selector);
      if (!box) {
        throw new Error('no ' + selector);
      }
      await browser.mouse('mouseMoved', box.x, box.y);
      await browser.mouse('mousePressed', box.x, box.y);
      await browser.mouse('mouseReleased', box.x, box.y);
    },

    /** Une touche appuyée puis relâchée (Entrée et Échap seulement, pour les codes). */
    key: async (key, code = key, virtualKeyCode = key === 'Escape' ? 27 : 13) => {
      const text = key.length === 1 ? key : undefined;
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: virtualKeyCode, text });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code });
    },

    /** Une vraie touche du clavier, tenue. `repeat` envoie ce que le système envoie tant qu'une touche reste tenue. */
    keyDown: (key, { repeat = false, shift = false } = {}) => send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key,
      code: codeOf(key),
      windowsVirtualKeyCode: virtualKeyCodeOf(key),
      autoRepeat: repeat,
      modifiers: shift ? SHIFT_MODIFIER : 0,
      text: textOf(key),
    }),

    keyUp: (key, { shift = false } = {}) => send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code: codeOf(key),
      windowsVirtualKeyCode: virtualKeyCodeOf(key),
      modifiers: shift ? SHIFT_MODIFIER : 0,
    }),

    /** Une touche tenue un court instant puis relâchée. */
    async press(key, holdMs = 60, options = {}) {
      await browser.keyDown(key, options);
      await sleep(holdMs);
      await browser.keyUp(key, options);
    },

    /**
     * Crée un compte de test (mot de passe « secret12 ») et reste connecté.
     * On oublie d'abord la session : connecté, /register renvoie vers le jeu et le compte ne serait pas créé.
     */
    async register(username) {
      await send('Network.clearBrowserCookies');
      await browser.nav('/register', 900);
      return browser.inPage(postForm, '/register', {
        username,
        password: 'secret12',
        password_confirm: 'secret12',
      });
    },

    /** Adopte un compagnon pour le compte connecté. */
    async createPet(name, species) {
      await browser.nav('/pet/create', 800);
      return browser.inPage(postForm, '/pet', { name, species });
    },

    close() {
      try {
        socket.close();
      } catch {
        // déjà fermée
      }
      chromium.kill();
    },
  };
  return browser;
}

// ---------------- Galerie de captures ----------------

/**
 * Range des captures côte à côte dans une page vierge, puis enregistre la page entière dans tests/browser/out/<nom>.png.
 * sections : [{ title, pictures: [{ label, png }] }] (png en base64 ; title peut être vide).
 * La page est construite en mémoire (adresse data:) : un fichier .html dans le projet ferait recharger les pages du jeu par Vite.
 */
export async function saveGallery(browser, name, sections, { width = 1200, height = 900 } = {}) {
  const figure = (picture) => '<figure style="margin:0">'
    + `<img src="data:image/png;base64,${picture.png}">`
    + `<figcaption>${picture.label}</figcaption>`
    + '</figure>';
  const section = ({ title, pictures }) => (title ? `<h3>${title}</h3>` : '')
    + `<div style="display:flex;flex-wrap:wrap;gap:8px">${pictures.map(figure).join('')}</div>`;
  const page = `<body style="margin:8px;background:#fff7ea;font:13px sans-serif">${sections.map(section).join('')}</body>`;

  await browser.size(width, height);
  await browser.send('Page.navigate', { url: 'data:text/html;base64,' + Buffer.from(page).toString('base64') });
  await sleep(1000);
  await browser.shot(name);
}

// ---------------- Démarrage de Chromium ----------------

/**
 * Un port que personne n'utilise : deux tests lancés en même temps pourraient tirer le même, et le second piloterait alors la
 * page du premier (vu le 21 décembre : un test « flamme » a lavé un chat dans l'eau).
 */
async function findFreePort() {
  for (let attempt = 0; attempt < 50; attempt++) {
    const port = 9400 + Math.floor(Math.random() * 500);
    try {
      await fetch(`http://localhost:${port}/json`, { signal: AbortSignal.timeout(400) });
    } catch (error) {
      if (error.name !== 'TimeoutError') {
        return port;   // personne n'a répondu : le port est libre
      }
    }
  }
  return 0;
}

function startChromium(port, reducedMotion) {
  const options = [
    '--no-sandbox',
    // une souris fine : le jeu montre les survols comme sur un ordinateur
    '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4',
    `--remote-debugging-port=${port}`,
  ];
  if (reducedMotion) {
    options.push('--force-prefers-reduced-motion');
  }
  const extraOptions = (process.env.TAMA_CHROME_FLAGS || '').split(' ').filter(Boolean);
  return spawn(CHROMIUM, [...options, ...extraOptions, 'about:blank'], { stdio: 'ignore' });
}

/** L'onglet que Chromium vient d'ouvrir (il met un moment à répondre). */
async function findPage(port) {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const targets = await (await fetch(`http://localhost:${port}/json`)).json();
      const page = targets.find((target) => target.type === 'page');
      if (page) {
        return page;
      }
    } catch {
      // pas encore prêt
    }
    await sleep(300);
  }
  return undefined;
}

/** Les erreurs que les tests surveillent : exceptions JavaScript, console.error, réponses HTTP en échec. */
function describeError(data) {
  if (data.method === 'Runtime.exceptionThrown') {
    const details = data.params.exceptionDetails;
    return 'JS ' + (details.exception?.description || details.text || '').slice(0, 160);
  }
  if (data.method === 'Runtime.consoleAPICalled' && data.params.type === 'error') {
    const values = data.params.args.map((argument) => argument.value || argument.description);
    return 'console ' + JSON.stringify(values).slice(0, 160);
  }
  if (data.method === 'Network.responseReceived' && data.params.response.status >= 400) {
    const response = data.params.response;
    return 'HTTP ' + response.status + ' ' + response.url.slice(GAME_URL.length);
  }
  return null;
}

// ---------------- Clavier ----------------

function codeOf(key) {
  if (KEY_CODES[key]) {
    return KEY_CODES[key];
  }
  return /^[a-z]$/i.test(key) ? 'Key' + key.toUpperCase() : key;
}

function virtualKeyCodeOf(key) {
  return VIRTUAL_KEY_CODES[key] ?? key.toUpperCase().charCodeAt(0);
}

function textOf(key) {
  if (key === ' ') {
    return ' ';
  }
  if (key === 'Enter') {
    return '\r';
  }
  return key.length === 1 ? key : undefined;
}

// ---------------- Trouver un élément comme un joueur ----------------

/** Sur un téléphone, la pièce défile dans sa case : on amène d'abord l'élément à l'écran (quelques essais, la vue glisse). */
async function bringIntoView(browser, selector) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const scrolled = await browser.inPage(scrollRoomToward, selector);
    if (!scrolled) {
      return;
    }
    await sleep(400);
  }
}

/** Les pièces sont dans la liste de la puce du lieu (pages/game.blade.php) : comme un joueur, on ouvre d'abord la liste. */
async function openRoomListIfNeeded(browser, selector) {
  if (!/data-room-go/.test(selector)) {
    return;
  }
  const opened = await browser.inPage(openRoomList, selector);
  if (opened) {
    await sleep(250);
  }
}

// Les fonctions suivantes s'exécutent DANS la page (browser.inPage) : elles n'utilisent que leurs arguments.

function scrollRoomToward(selector) {
  const element = document.querySelector(selector);
  const cell = element?.closest('.room-cell');
  if (!cell || cell.scrollWidth <= cell.clientWidth + 2) {
    return false;
  }
  const box = element.getBoundingClientRect();
  const cellBox = cell.getBoundingClientRect();
  if (box.width === 0) {
    return false;
  }
  const centerX = box.left + box.width / 2;
  if (centerX >= cellBox.left + 8 && centerX <= cellBox.right - 8) {
    return false;
  }
  cell.scrollTo({ left: cell.scrollLeft + centerX - (cellBox.left + cellBox.width / 2), behavior: 'instant' });
  return true;
}

function openRoomList(selector) {
  const menu = document.querySelector(selector)?.closest('.room-menu');
  if (menu && menu.hidden) {
    document.querySelector('.hud-room').click();
    return true;
  }
  return false;
}

function boxOf(selector) {
  const element = document.querySelector(selector);
  if (!element) {
    return null;
  }
  const box = element.getBoundingClientRect();
  return {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
    w: box.width,
    h: box.height,
    l: box.left,
    t: box.top,
  };
}

async function postForm(url, fields) {
  const token = document.querySelector('input[name=_token]').value;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ _token: token, ...fields }),
    redirect: 'manual',
  });
  return response.type;
}
