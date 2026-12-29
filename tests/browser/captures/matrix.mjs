// La mise en page sur 8 tailles d'écran x 5 pièces, plus les panneaux de la cuisine et de la salle de bain :
//   - rien ne dépasse de l'écran (ni en largeur ni en hauteur) ;
//   - l'interface du jeu (qui, pièce, pièces d'or, menu, besoins) reste à côté de la pièce, jamais dessus, et ses cibles font
//     au moins 40 px ;
//   - le frigo, l'étagère, la pharmacie et le bain restent dans la pièce, sans chevauchement, l'animal à moitié visible au moins.
// Affiche à la fin le nombre de cases vérifiées et la liste des problèmes (vide quand tout va bien).
// Usage : node tests/browser/captures/matrix.mjs
import { open, sleep, sql } from '../lib/browser.mjs';

// [largeur, hauteur, tactile]
const SCREENS = [
  [1920, 1080, false],
  [1440, 900, false],
  [1280, 800, false],
  [1024, 768, false],
  [768, 1024, true],
  [390, 844, true],
  [360, 740, true],
  [812, 375, true],
];
const ROOMS = ['bedroom', 'kitchen', 'bathroom', 'playroom', 'garden'];
const BATHROOM_PANELS = [['shelf', '.shelf-panel'], ['cabinet', '.cabinet-panel']];

const problems = [];
let cellCount = 0;

const browser = await open();
const username = 'm_' + Date.now().toString().slice(-6);
const userId = `(select id from users where username='${username}')`;
await browser.size(1280, 800);
await browser.register(username);
await browser.createPet('Gigi', 'blob');
await browser.nav('/game', 2000);
// un peu faim : le frigo propose à manger
sql(`update pets set hunger=40 where user_id=${userId};`);

const clickInPage = (selector) => browser.inPage((wanted) => document.querySelector(wanted).click(), selector);
const goTo = (room) => clickInPage(`[data-room-go=${room}]`);
const bathroomZone = (zone) => `.room-zones[data-room-layer=bathroom] .room-zone[data-zone=${zone}]`;

/** L'interface du jeu (pages/game.blade.php) par rapport à la partie visible de la pièce. */
function measureInterface() {
  return browser.inPage(() => {
    const frame = document.querySelector('.room-frame').getBoundingClientRect();
    const cell = document.querySelector('.room-cell').getBoundingClientRect();
    // sur un téléphone la pièce est plus large que sa case : seule la partie visible compte
    const visibleRoom = {
      left: Math.max(frame.left, cell.left),
      right: Math.min(frame.right, cell.right),
      top: Math.max(frame.top, cell.top),
      bottom: Math.min(frame.bottom, cell.bottom),
    };
    const overlaps = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const isOffScreen = (box) => box.left < -0.5 || box.right > innerWidth + 0.5 || box.top < -0.5 || box.bottom > innerHeight + 0.5;
    const controls = [...document.querySelectorAll('.hud-who, .hud-room, .hud-coins, .hud-menu, .need')]
      .map((element) => ({ name: element.className.baseVal ?? element.className, box: element.getBoundingClientRect() }));
    return {
      room: document.querySelector('.room-frame').dataset.room,
      overflowX: document.documentElement.scrollWidth - innerWidth,
      overflowY: document.documentElement.scrollHeight - innerHeight,
      onRoom: controls.filter((control) => overlaps(control.box, visibleRoom)).map((control) => control.name),
      offScreen: controls.filter((control) => isOffScreen(control.box)).map((control) => control.name),
      smallestTarget: Math.round(Math.min(...controls.map((control) => Math.min(control.box.width, control.box.height)))),
      phpError: /Warning|Fatal/.test(document.body.innerText),
    };
  });
}

/** Un panneau (frigo, étagère, pharmacie) : dans la pièce, ses pastilles dedans, la sortie sur aucune pastille. */
function measurePanel(panelSelector, chipSelector) {
  return browser.inPage((panelWanted, chipsWanted) => {
    const frame = document.querySelector('.room-frame').getBoundingClientRect();
    const panel = document.querySelector(panelWanted).getBoundingClientRect();
    const chips = [...document.querySelectorAll(chipsWanted)].map((chip) => chip.getBoundingClientRect());
    const exit = document.querySelector(panelWanted + ' .kitchen-exit').getBoundingClientRect();
    const pet = document.querySelector('#pet').getBoundingClientRect();
    const isInside = (inner, outer) => inner.left >= outer.left - 1 && inner.right <= outer.right + 1
      && inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1;
    const overlaps = (a, b) => !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
    const coveredWidth = Math.max(0, Math.min(panel.right, pet.right) - Math.max(panel.left, pet.left));
    const coveredHeight = Math.max(0, Math.min(panel.bottom, pet.bottom) - Math.max(panel.top, pet.top));
    return {
      inside: isInside(panel, frame),
      chipsInside: chips.every((chip) => isInside(chip, panel)),
      exitOverChip: chips.some((chip) => overlaps(chip, exit)),
      smallestChip: Math.round(Math.min(...chips.map((chip) => Math.min(chip.width, chip.height)))),
      petHiddenPercent: Math.round((100 * coveredWidth * coveredHeight) / (pet.width * pet.height)),
    };
  }, panelSelector, chipSelector);
}

/** Le bain : sortie, étapes et légende dans la pièce, sans se chevaucher, et la bonde présente. */
function measureBath() {
  return browser.inPage(() => {
    const frame = document.querySelector('.room-frame').getBoundingClientRect();
    const boxOf = (selector) => document.querySelector(selector)?.getBoundingClientRect();
    const exit = boxOf('.bath-exit');
    const steps = boxOf('.bath-steps');
    const caption = boxOf('.bath-caption');
    if (!exit) {
      return { noBath: true };
    }
    const overlaps = (a, b) => !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
    const isInRoom = (box) => box.left >= frame.left - 1 && box.right <= frame.right + 1
      && box.top >= frame.top - 1 && box.bottom <= frame.bottom + 1;
    return {
      inside: isInRoom(exit) && isInRoom(steps) && isInRoom(caption),
      exitOverSteps: overlaps(exit, steps),
      exitOverCaption: overlaps(exit, caption),
      stepsOverCaption: overlaps(steps, caption),
      plug: !!document.querySelector('.bath-token'),
    };
  });
}

for (const [width, height, touch] of SCREENS) {
  await browser.size(width, height, touch);
  await browser.nav('/game', 2200);

  // ---- les cinq pièces ----
  for (const room of ROOMS) {
    await goTo(room);
    await sleep(1500);
    cellCount++;
    const layout = await measureInterface();
    const wrong = layout.room !== room || layout.overflowX > 0 || layout.overflowY > 1 || layout.onRoom.length > 0
      || layout.offScreen.length > 0 || layout.smallestTarget < 40 || layout.phpError;
    if (wrong) {
      problems.push({ width, height, room, layout });
    }
  }

  // ---- la cuisine : le frigo ouvert ----
  await goTo('kitchen');
  await sleep(1500);
  await clickInPage('[data-action=feed]');
  await sleep(1200);
  cellCount++;
  const fridge = await measurePanel('.fridge-panel', '.food-chip');
  // au doigt une pastille d'aliment peut être un peu plus petite qu'à la souris (elle reste plus grande qu'un doigt)
  const smallestFood = touch ? 40 : 56;
  if (!fridge.inside || !fridge.chipsInside || fridge.exitOverChip || fridge.smallestChip < smallestFood) {
    problems.push({ width, height, kitchen: fridge });
  }

  // ---- la salle de bain : l'étagère et la pharmacie ----
  await goTo('bathroom');
  await sleep(1500);
  for (const [zone, panel] of BATHROOM_PANELS) {
    await clickInPage(bathroomZone(zone));
    await sleep(4800);
    cellCount++;
    const chips = `${panel} .tool-chip, ${panel} .cure-chip, ${panel} .product-chip`;
    const measure = await measurePanel(panel, chips);
    if (!measure.inside || !measure.chipsInside || measure.exitOverChip || measure.smallestChip < 24
      || measure.petHiddenPercent > 45) {
      problems.push({ width, height, zone, measure });
    }
    await browser.key('Escape');
    await sleep(400);
  }

  // ---- le bain (l'animal doit être sale pour y entrer) ----
  sql(`update pets set cleanliness=30 where user_id=${userId};`);
  await browser.nav('/game', 2000);
  await goTo('bathroom');
  await sleep(1500);
  await clickInPage(bathroomZone('tub'));
  await sleep(3500);
  cellCount++;
  const bath = await measureBath();
  if (bath.noBath || !bath.inside || bath.exitOverSteps || bath.exitOverCaption || bath.stepsOverCaption || !bath.plug) {
    problems.push({ width, height, bath });
  }
  await browser.key('Escape');
  await sleep(1500);
}

console.log(cellCount, 'cases ; problèmes :', JSON.stringify(problems));
console.log('erreurs :', JSON.stringify([...new Set(browser.errors)]));
browser.close();
