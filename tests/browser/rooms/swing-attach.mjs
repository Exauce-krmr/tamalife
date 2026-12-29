// La balançoire reste pendue à sa branche : pendant que l'animal s'y balance, le haut de chaque corde reste sur son nœud, le
// siège reste au bout des cordes et reste à plat (chaque corde tourne autour de son propre nœud : un parallélogramme).
// Comment : on touche la balançoire du jardin, puis on mesure 117 fois, à 120 ms d'intervalle (plus le temps de la mesure), les
// bouts des cordes et les coins du siège, en unités de la pièce, là où PixiJS les dessine.
// Un compte de test neuf est créé pour ce scénario (aucun autre compte n'est touché).
// Usage : node tests/browser/rooms/swing-attach.mjs [espèce]
import { open, sleep } from '../lib/browser.mjs';

const species = process.argv[2] || 'kitty';

const MEASURE_DURATION_MS = 14000;
const SAMPLE_STEP_MS = 120;
// les nœuds des deux cordes sur la branche, en unités de la pièce (components/house/garden-back.blade.php)
const KNOTS = [{ x: 186, y: 224 }, { x: 256, y: 222 }];
const LEFT_ROPE_REST_X = 186;
// quelques unités de corde font le tour de la planche : le haut du siège est un peu au-dessus du bas des cordes
const ROPE_AROUND_BOARD = 4;

const results = [];

function check(name, passed, detail = '') {
  results.push({ name, passed: !!passed, detail });
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();

/** Les deux bouts de chaque corde (à travers leur transformation) et les coins haut du siège, en unités de la pièce. */
function measureSwing() {
  return browser.inPage(() => {
    const svg = document.querySelector('svg.room-back[data-room-layer=garden]');
    const screenToRoom = svg.getScreenCTM().inverse();
    // la scène dessine le jardin : on mesure là où PixiJS le montre ; sinon, par le SVG
    const toRoom = (element, pointX, pointY) => {
      const fromScene = window.__tamaScene?.roomPoint(element, pointX, pointY);
      if (fromScene) {
        return fromScene;
      }
      const point = new DOMPoint(pointX, pointY).matrixTransform(element.getScreenCTM()).matrixTransform(screenToRoom);
      return { x: point.x, y: point.y };
    };
    const ropes = [...svg.querySelectorAll('.gar-rope')].map((rope) => {
      const start = rope.getPointAtLength(0);
      const end = rope.getPointAtLength(rope.getTotalLength());
      return { top: toRoom(rope, start.x, start.y), bottom: toRoom(rope, end.x, end.y) };
    });
    const seat = svg.querySelector('.gar-seat');
    const seatBox = seat.getBBox();
    return {
      ropes,
      seatLeft: toRoom(seat, seatBox.x, seatBox.y),
      seatRight: toRoom(seat, seatBox.x + seatBox.width, seatBox.y),
    };
  });
}

function clickGarden(selector) {
  return browser.inPage((target) => {
    document.querySelector(target).click();
  }, selector);
}

// ---- Préparation : un animal au jardin ----
await browser.size(1280, 800);
await browser.register('sw_' + Date.now().toString().slice(-6));
await browser.createPet('Gigi', species);
await browser.nav('/game', 2500);
await clickGarden('[data-room-go=garden]');
await sleep(4500);   // le changement de pièce et l'entrée de l'animal

// ---- Action : l'animal monte sur la balançoire ; on mesure pendant tout le tour ----
await clickGarden('.room-zones[data-room-layer=garden] [data-zone=swing]');
let worstKnotGap = 0;
let worstSeatGap = 0;
let worstTilt = 0;
let widestSwing = 0;
let samples = 0;
for (let elapsed = 0; elapsed < MEASURE_DURATION_MS; elapsed += SAMPLE_STEP_MS) {
  const swing = await measureSwing();
  samples++;
  swing.ropes.forEach((rope, index) => {
    const knotGap = Math.hypot(rope.top.x - KNOTS[index].x, rope.top.y - KNOTS[index].y);
    worstKnotGap = Math.max(worstKnotGap, knotGap);
  });
  const seatTopY = (swing.seatLeft.y + swing.seatRight.y) / 2;
  const ropesBottomY = (swing.ropes[0].bottom.y + swing.ropes[1].bottom.y) / 2;
  worstSeatGap = Math.max(worstSeatGap, Math.abs(seatTopY - ropesBottomY + ROPE_AROUND_BOARD));
  worstTilt = Math.max(worstTilt, Math.abs(swing.seatLeft.y - swing.seatRight.y));
  widestSwing = Math.max(widestSwing, Math.abs(swing.ropes[0].bottom.x - LEFT_ROPE_REST_X));
  await sleep(SAMPLE_STEP_MS);
}
console.log(
  `  ${samples} images : écart max haut de corde / nœud ${worstKnotGap.toFixed(2)},`
  + ` siège / bas des cordes ${worstSeatGap.toFixed(2)}, inclinaison du siège ${worstTilt.toFixed(2)},`
  + ` balancement max ${widestSwing.toFixed(1)}`,
);

// ---- Vérification ----
check(
  "l'animal se balance vraiment (le bas des cordes s'écarte du repos de plus de 30 unités)",
  widestSwing > 30,
  widestSwing.toFixed(1),
);
check('le haut de chaque corde reste sur son nœud de la branche', worstKnotGap < 1, worstKnotGap.toFixed(2));
check('le siège reste au bout des cordes', worstSeatGap < 6, worstSeatGap.toFixed(2));
check('le siège reste à plat', worstTilt < 1, worstTilt.toFixed(2));
const errors = [...new Set(browser.errors)];
check('aucune erreur JavaScript', !errors.length, JSON.stringify(errors));

const failedCount = results.filter((result) => !result.passed).length;
console.log(`swing-attach ${species}: ${results.length - failedCount}/${results.length}`);
browser.close();
process.exit(0);
