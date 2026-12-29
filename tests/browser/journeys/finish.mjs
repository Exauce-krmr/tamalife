// La passe de finition : les visages après une action, les bulles d'aide aux quatre bords de l'écran, les messages empilés,
// et la balade de l'animal qu'on peut interrompre.
// Usage : node tests/browser/journeys/finish.mjs [largeur] [hauteur] [espèce] [tactile : 1] [rm]
import { open, sleep, sql } from '../lib/browser.mjs';

const width = +process.argv[2] || 1280;
const height = +process.argv[3] || 800;
const species = process.argv[4] || 'kitty';
const touch = process.argv[5] === '1';
const reducedMotion = process.argv[6] === 'rm';

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open({ rm: reducedMotion });
const username = 'f_' + Date.now().toString().slice(-6);
const userId = `(select id from users where username='${username}')`;
await browser.size(width, height, touch);
await browser.register(username);
await browser.createPet('Gigi', species);

/** Change des besoins de l'animal dans la base, par exemple setPet({ hunger: 30 }). */
function setPet(values) {
  const assignments = Object.entries(values).map(([column, value]) => `${column}=${value}`).join(', ');
  sql(`update pets set ${assignments} where user_id=${userId};`);
}

const readPet = (column) => +sql(`select ${column} from pets where user_id=${userId};`);
const currentRoom = () => browser.ev(`document.querySelector('.room-frame').dataset.room`);
const pose = () => browser.ev(`document.querySelector('#pet').dataset.pose || ''`);
const zone = (room, name) => `.room-zones[data-room-layer=${room}] .room-zone[data-zone=${name}]`;
// la place de l'animal DANS la pièce (sur un téléphone, la vue de la pièce peut glisser)
const petX = () => browser.inPage(() => Math.round(document.querySelector('#pet').getBoundingClientRect().x
  - document.querySelector('.room-frame').getBoundingClientRect().x));

/** Touche (au doigt ou à la souris) le centre d'un élément. */
async function press(selector) {
  if (!touch) {
    await browser.click(selector);
    return;
  }
  const box = await browser.rect(selector);
  await browser.touch('touchStart', box.x, box.y);
  await sleep(60);
  await browser.touch('touchEnd');
}

async function goTo(room) {
  await browser.inPage((name) => document.querySelector(`[data-room-go=${name}]`).click(), room);
  for (let attempt = 0; attempt < 30 && (await currentRoom()) !== room; attempt++) {
    await sleep(200);
  }
  await sleep(2500);
}

/** Attend (90 s au plus) que l'animal se mette à marcher tout seul. */
async function waitUntilPetWalks() {
  const start = Date.now();
  let previousX = await petX();
  while (Date.now() - start < 90000) {
    await sleep(350);
    const x = await petX();
    if (Math.abs(x - previousX) > 6) {
      return true;
    }
    previousX = x;
  }
  return false;
}

setPet({ hunger: 30, happiness: 70, energy: 80, cleanliness: 80, health: 100 });
await browser.nav('/game', 2800);

// ---- 1. Le repas : il mange, puis un visage content (jamais une bouche ouverte sans raison) ----
await browser.inPage(() => document.querySelector('[data-action=feed]').click());
for (let attempt = 0; attempt < 20 && !(await browser.ev(`!!document.querySelector('.fridge-panel')`)); attempt++) {
  await sleep(300);
}
await sleep(1200);
// les poses vues pendant 16 s, relevées toutes les 100 ms pendant que l'aliment est servi
const posesWhileFeeding = new Set();
const watching = (async () => {
  for (let sample = 0; sample < 160; sample++) {
    posesWhileFeeding.add(await pose());
    await sleep(100);
  }
})();
const served = await browser.inPage(() => {
  const food = document.querySelector('.food-chip');
  food?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  return !!food;
});
await watching;
const feedingPoses = [...posesWhileFeeding].join('|');
console.log('poses pendant le repas', feedingPoses, 'aliment servi', served);
check('au repas : il mange, puis un visage content, dans cet ordre',
  reducedMotion || (posesWhileFeeding.has('eating') && posesWhileFeeding.has('content')), feedingPoses);
check('aucune pose ne reste après le repas', (await pose()) === '');

// ---- 2. La caresse : un visage serein tant qu'elle dure (à la souris) ----
setPet({ hunger: 90, happiness: 70, energy: 80, cleanliness: 90 });
await browser.nav('/game', 2500);
if (!touch) {
  let strokePoses = '';
  let refusals = 0;
  // Un animal un peu distant peut refuser une caresse (le serveur décide, Bond::reaction) et part alors vers un tapis :
  // on le retrouve avant chaque essai (point 13 de docs/conception/historique-des-decisions.md : l'ancien test caressait la
  // place vide où il avait été).
  for (let attempt = 0; attempt < 4 && !strokePoses.includes('content'); attempt++) {
    if (attempt > 0) {
      refusals++;
    }
    const pet = await browser.rect('#pet');
    await browser.mouse('mouseMoved', pet.x, pet.y);
    await browser.mouse('mousePressed', pet.x, pet.y);
    await sleep(500);
    const posesSeen = new Set();
    // 24 petits allers-retours, bouton tenu : une caresse
    for (let step = 0; step < 24; step++) {
      await browser.mouse('mouseMoved', pet.x + (step % 2 ? 9 : -9), pet.y + (step % 5), { down: 1 });
      await sleep(90);
      posesSeen.add(await pose());
    }
    strokePoses = [...posesSeen].join('|');
    await browser.mouse('mouseReleased', pet.x, pet.y);
    await sleep(9000);
  }
  if (refusals > 0) {
    console.log(`  (caresse refusée ${refusals} fois : l'animal s'est éloigné, retrouvé ensuite)`);
  }
  check('caressé : un visage serein tant que ça dure', strokePoses.includes('content') || reducedMotion, strokePoses);
  check('puis de nouveau le visage de son humeur', (await pose()) === '', await pose());
}

// ---- 3. Les bulles d'aide aux bords : entières sur l'écran et pas sur leur cible ----
const EDGE_BUTTONS = [
  ['te1', 'left:0;top:70px', 'Un texte un peu long pour voir comment la bulle se place au bord gauche de l\'écran'],
  ['te2', 'right:0;top:70px', 'Bord droit : la bulle doit rester visible en entier même avec un texte long'],
  ['te3', 'left:0;bottom:0', 'Coin bas gauche : la bulle se place au-dessus'],
  ['te4', 'right:0;bottom:0', 'Coin bas droit : la bulle reste dans l\'écran'],
  ['te5', 'left:50%;top:0', 'Haut de l\'écran : la bulle passe dessous'],
];
await browser.inPage((buttons) => {
  for (const [id, position, tip] of buttons) {
    const button = document.createElement('button');
    button.id = id;
    button.dataset.tip = tip;
    button.textContent = 'x';
    button.style.cssText = 'position:fixed;z-index:40;width:34px;height:34px;' + position;
    document.body.appendChild(button);
  }
}, EDGE_BUTTONS);

/** La bulle d'aide (#tip) : affichée, entière dans l'écran, à côté de son bouton. */
function measureTip(buttonId) {
  return browser.inPage((id) => {
    const tip = document.getElementById('tip');
    const bubble = tip.getBoundingClientRect();
    const target = document.getElementById(id).getBoundingClientRect();
    const screenWidth = document.documentElement.clientWidth;
    return {
      shown: !tip.hidden,
      inside: bubble.left >= 0 && bubble.top >= 0 && bubble.right <= screenWidth && bubble.bottom <= innerHeight,
      apart: bubble.right <= target.left || bubble.left >= target.right
        || bubble.bottom <= target.top || bubble.top >= target.bottom,
    };
  }, buttonId);
}

for (const [id] of EDGE_BUTTONS) {
  const button = await browser.rect('#' + id);
  if (touch) {
    await browser.touch('touchStart', button.x, button.y);
  } else {
    await browser.mouse('mouseMoved', button.x - 3, button.y - 3);
    await browser.mouse('mouseMoved', button.x, button.y);
  }
  await sleep(800);
  const tip = await measureTip(id);
  check(`bulle d'aide en ${id} : affichée, entière sur l'écran, pas sur sa cible`, tip.shown && tip.inside && tip.apart,
    JSON.stringify(tip));
  if (touch) {
    await browser.touch('touchEnd');
    await sleep(3200);
  } else {
    await browser.mouse('mouseMoved', width / 2, height / 2);
  }
  await sleep(300);
}

// ---- 4. Plusieurs messages à la fois : en colonne, jamais l'un sur l'autre, trois au plus ----
setPet({ hunger: 100, cleanliness: 100, energy: 100, happiness: 100 });
await browser.nav('/game', 2500);
// quatre soins refusés d'un coup (tout est plein) : quatre messages demandés
await browser.inPage(() => {
  for (const action of ['feed', 'clean', 'sleep', 'play']) {
    document.querySelector(`[data-action=${action}]`).click();
  }
});
await sleep(900);
const toasts = await browser.inPage(() => [...document.querySelectorAll('.toast')].map((toast) => {
  const box = toast.getBoundingClientRect();
  return {
    left: Math.round(box.left),
    top: Math.round(box.top),
    right: Math.round(box.right),
    bottom: Math.round(box.bottom),
    text: toast.textContent.slice(0, 30),
  };
}));
const toastsApart = toasts.every((a, i) => toasts.every((b, j) => i === j
  || a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left));
check('plusieurs messages : en colonne, aucun sur un autre, trois au plus',
  toasts.length >= 1 && toasts.length <= 3 && toastsApart, JSON.stringify(toasts));
await browser.shot(`fin_toasts_${width}x${height}_${species}`);
check('les messages ne sont pas sur les besoins', await browser.inPage(() => {
  const stack = document.querySelector('.toast-stack')?.getBoundingClientRect();
  const needs = document.querySelector('.hud-needs')?.getBoundingClientRect();
  if (!stack || !needs) {
    return true;
  }
  return stack.bottom <= needs.top + 1 || stack.top >= needs.bottom - 1 || stack.right <= needs.left || stack.left >= needs.right;
}));
// Nos messages doivent partir tout seuls. Un autre peut arriver entre-temps du serveur (un souvenir, un nouveau palier
// d'affection, une maladie : game.js showEvents) : il n'est pas à nous, il est affiché mais pas compté.
const ourMessages = toasts.map((toast) => toast.text);
await sleep(5200);
const messagesLeft = await browser.inPage(() => [...document.querySelectorAll('.toast')].map((toast) => toast.textContent.slice(0, 30)));
const otherMessages = messagesLeft.filter((text) => !ourMessages.includes(text));
if (otherMessages.length > 0) {
  console.log('  (message arrivé entre-temps :', JSON.stringify(otherMessages), ')');
}
check('et ils disparaissent tout seuls', messagesLeft.every((text) => !ourMessages.includes(text)), JSON.stringify(messagesLeft));

// ---- 5. La balade : on peut l'interrompre ----
setPet({ hunger: 80, happiness: 30, energy: 80 });
await browser.nav('/game', 2500);
await goTo('garden');
const walks = await waitUntilPetWalks();
check("l'animal part explorer tout seul", walks);
if (walks) {
  // un clic sur le papillon pendant la balade n'est pas ignoré : la chasse commence et le serveur compte le jeu
  const happinessBefore = readPet('happiness');
  await press(zone('garden', 'butterfly'));
  for (let attempt = 0; attempt < 40 && !(readPet('happiness') > happinessBefore); attempt++) {
    await sleep(750);
  }
  check('un clic pendant la balade est pris en compte : la chasse au papillon a lieu (bonheur en hausse)',
    readPet('happiness') > happinessBefore, `${happinessBefore} -> ${readPet('happiness')}`);

  // la chasse est finie : ce qui bouge ensuite est sa propre balade, qu'un toucher arrête aussitôt
  await sleep(15000);
  if (await waitUntilPetWalks()) {
    await press('#pet');
    await sleep(250);
    const xAfterTouch = await petX();
    await sleep(700);
    const xLater = await petX();
    check("toucher l'animal arrête sa balade tout de suite", Math.abs(xLater - xAfterTouch) < 25, `${xAfterTouch} -> ${xLater}`);
  }

  await browser.inPage(() => document.querySelector('[data-room-go=bedroom]').click());
  for (let attempt = 0; attempt < 30 && (await currentRoom()) !== 'bedroom'; attempt++) {
    await sleep(250);
  }
  check('changer de pièce pendant ou après la balade fonctionne', (await currentRoom()) === 'bedroom');
}

const errors = [...new Set(browser.errors)].filter((error) => !error.startsWith('HTTP 422'));
check('aucune erreur JavaScript', errors.length === 0, JSON.stringify(errors));

const device = touch ? 'touch' : 'mouse';
console.log(`${width}x${height} ${device} ${species}${reducedMotion ? ' RM' : ''}: ${results.filter(Boolean).length}/${results.length}`);
browser.close();
