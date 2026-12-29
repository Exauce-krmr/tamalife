// Une décoration achetée et installée apparaît bien dans la chambre dessinée par PixiJS.
// Le tapis est lu directement dans l'image de la scène : vert d'eau par défaut, rose une fois le « Tapis rose » installé.
// (Les décorations renvoient à la planche des dessins d'objets : sans les y chercher, la scène les dessinait vides.)
// Un compte de test neuf est créé pour ce scénario ; seuls son sac et sa chambre sont touchés.
// Usage : node tests/browser/rooms/decor.mjs
import { open, sleep, sql } from '../lib/browser.mjs';

const GAME_PAGE_LOAD_MS = 3500;   // la page, puis la scène qui dessine la chambre
const RUG_POINT = { x: 260, y: 518 };   // un point du tapis, à gauche du compagnon (unités de la pièce, 800 × 600)

const results = [];

function check(name, passed, detail = '') {
  results.push(passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();
await browser.size(1280, 800);

// ---- Préparation : un joueur avec un compagnon et un tapis rose dans son sac ----
const username = 'decor' + Date.now().toString(36);
await browser.register(username);
await browser.createPet('Lou', 'kitty');
const userId = `(select id from users where username='${username}')`;
sql(`insert into inventory (user_id, item_key, quantity) values (${userId}, 'rug_rose', 1);`);

/** La couleur du tapis dans l'image de la chambre, lue dans le canvas de la scène. */
function rugColor() {
  return browser.inPage((point) => {
    const drawing = document.querySelector('.room-back[data-room-layer=bedroom]');
    const canvas = document.querySelector('.room-frame canvas');
    const context = canvas?.getContext('2d');
    if (!drawing || !context) {
      return null;
    }
    // le SVG de la chambre reste dans la page (invisible), calé exactement comme la scène : il donne la place à l'écran
    const screenPoint = new DOMPoint(point.x, point.y).matrixTransform(drawing.getScreenCTM());
    const box = canvas.getBoundingClientRect();
    const x = Math.round((screenPoint.x - box.left) * canvas.width / box.width);
    const y = Math.round((screenPoint.y - box.top) * canvas.height / box.height);
    const [red, green, blue] = context.getImageData(x, y, 1, 1).data;
    return { red, green, blue };
  }, RUG_POINT);
}

const isPink = (color) => color && color.red > color.green + 25;
const isSeaGreen = (color) => color && color.green > color.red + 25;

// ---- Avant : le tapis d'origine ----
await browser.nav('/game', GAME_PAGE_LOAD_MS);
const colorBefore = await rugColor();
check('la scène de la chambre se lit (canvas 2D)', colorBefore !== null, 'pas de canvas 2D : la scène est en WebGL ici');
check("avant l'installation : le tapis d'origine, vert d'eau", isSeaGreen(colorBefore), JSON.stringify(colorBefore));

// ---- Installer le tapis rose, comme depuis le sac ----
const answer = await browser.inPage(async () => {
  const token = document.querySelector('meta[name=csrf-token]').content;
  const response = await fetch('/room/place', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
    body: JSON.stringify({ item: 'rug_rose' }),
  });
  return response.status;
});
const installed = sql(`select item_key from room_decor where user_id=${userId} and slot='rug';`);
check('le serveur installe le tapis rose', answer === 200 && installed === 'rug_rose', `${answer} ${installed}`);

// ---- Après : la chambre le montre ----
await browser.nav('/game', GAME_PAGE_LOAD_MS);
const colorAfter = await rugColor();
check('la chambre dessinée par PixiJS montre le tapis rose', isPink(colorAfter), JSON.stringify(colorAfter));

// ---- Bilan ----
await sleep(100);
const unexpectedErrors = browser.errors.filter((error) => !error.startsWith('HTTP 422'));
check('aucune erreur JavaScript inattendue', unexpectedErrors.length === 0, unexpectedErrors.join(' | '));
console.log(`decor: ${results.filter(Boolean).length}/${results.length}`);
browser.close();
