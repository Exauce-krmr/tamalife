// Les bulles en image (rêve, envie de dormir, envie de manger) à côté de l'animal, pour une espèce et une taille d'écran.
// Vérifie que chaque bulle est dans la pièce, loin des étiquettes et du plan, près de la tête sans la toucher, ni trop étirée
// ni trop petite. Les trois bulles sont rangées dans une image : out/bubbles_<étiquette>_<espèce>_<L>x<H>.png.
// Comment : la bulle est ajoutée à la page comme le fait le jeu (même HTML, mêmes dessins, resources/js/pet/bubbles/dream-art.js).
// Les dessins sont des fichiers .svg que seul Vite sait importer : la page les demande au serveur de Vite (jeu en mode dev).
// Usage : node tests/browser/pet/bubbles.mjs [étiquette] [largeur] [hauteur] [espèce] [tactile : 1] [asleep]
//   « asleep » : l'animal dort sur son lit (là où il rêve) et seule la bulle du rêve est vérifiée.
import { open, sleep, sql, saveGallery } from '../lib/browser.mjs';

const [tag = 'now', width = 1280, height = 800, species = 'kitty', touch = '0', asleep = ''] = process.argv.slice(2);

const results = [];

function check(name, passed, detail = '') {
  results.push(!!passed);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : ' ' + detail}`);
}

const browser = await open();
const username = 'v_' + Date.now().toString().slice(-6);
const userId = `(select id from users where username='${username}')`;
await browser.size(+width, +height, touch === '1');
await browser.register(username);
await browser.createPet('Gigi', species);
sql(`update pets set hunger=80, energy=80 where user_id=${userId}`);
await browser.nav('/game', 2600);

if (asleep) {
  // fatigué, puis couché par le serveur comme si le joueur l'avait mis au lit
  sql(`update pets set energy=25 where user_id=${userId}`);
  await browser.inPage(() => fetch('/game/action', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': document.querySelector('meta[name=csrf-token]').content,
      Accept: 'application/json',
    },
    body: JSON.stringify({ action: 'sleep', item: null }),
  }).then((response) => response.status));
  await browser.nav('/game', 3000);
}

/** Les trois dessins de bulle de cette espèce, faits par le module du jeu, importé depuis le serveur de Vite. */
const drawings = await browser.inPage(async (petSpecies) => {
  const viteClient = [...document.scripts].find((script) => script.src.includes('/@vite/client'));
  if (!viteClient) {
    return null;
  }
  const art = await import(new URL('/resources/js/pet/bubbles/dream-art.js', viteClient.src).href);
  return {
    dream: art.dreamSvg('own', petSpecies),
    sleep: art.wishSvg('sleep', petSpecies),
    food: art.wishSvg('food', petSpecies),
  };
}, species);
if (!drawings?.dream || !drawings?.sleep || !drawings?.food) {
  console.log('bubbles : le jeu doit tourner en mode dev (Vite) pour fournir les dessins des bulles');
  browser.close();
  process.exit(1);
}

// endormi, seul le rêve a du sens
const BUBBLES = Object.entries(drawings).filter(([kind]) => !asleep || kind === 'dream');

/** Ajoute une bulle à l'animal, comme resources/js/pet/bubbles/dreams.js et wishes.js (trois points puis la bulle). */
function showBubble(kind, drawing) {
  return browser.inPage((bubbleKind, picture) => {
    document.querySelectorAll('.room-pet .dream').forEach((bubble) => bubble.remove());
    const bubble = document.createElement('div');
    const isDream = bubbleKind === 'dream';
    bubble.className = isDream ? 'dream' : 'dream wish';
    bubble.dataset.kind = isDream ? 'dream' : 'wish';
    if (!isDream) {
      bubble.dataset.wish = bubbleKind;
    }
    bubble.innerHTML = '<i class="dream-dot"></i><i class="dream-dot"></i><i class="dream-dot"></i>'
      + `<div class="dream-bubble">${picture}</div>`;
    document.querySelector('.room-pet').appendChild(bubble);
  }, kind, drawing);
}

/** Où est la bulle par rapport à la pièce, aux étiquettes et à l'animal. */
function measureBubble() {
  return browser.inPage(() => {
    const bubble = document.querySelector('.room-pet .dream .dream-bubble').getBoundingClientRect();
    const frame = document.querySelector('.room-frame').getBoundingClientRect();
    const pet = document.querySelector('#pet').getBoundingClientRect();
    const labels = [...document.querySelectorAll('#mood-label, #bond, .house-plan')]
      .map((element) => element.getBoundingClientRect())
      .filter((box) => box.width > 0);
    const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    // la tête et le corps : la boîte de l'animal sans ses bords (oreilles, queue, vide autour)
    const petBody = {
      left: pet.left + pet.width * 0.2,
      right: pet.left + pet.width * 0.8,
      top: pet.top + pet.height * 0.12,
      bottom: pet.bottom,
    };
    return {
      inside: bubble.left >= frame.left - 1 && bubble.right <= frame.right + 1
        && bubble.top >= frame.top - 1 && bubble.bottom <= frame.bottom + 1,
      onLabels: labels.some((box) => overlaps(bubble, box)),
      onPet: overlaps(bubble, petBody),
      ratio: +(bubble.width / bubble.height).toFixed(2),
      size: Math.round(bubble.width),
      // près de la tête : le bas de la bulle au plus 0,3 hauteur d'animal au-dessus, au plus 0,3 largeur à côté
      near: bubble.bottom >= pet.top - pet.height * 0.3 && bubble.left <= pet.right + pet.width * 0.3,
      lift: +((pet.top - bubble.top) / pet.height).toFixed(2),
    };
  });
}

const pictures = [];
for (const [kind, drawing] of BUBBLES) {
  await showBubble(kind, drawing);
  // la bulle grandit, puis se pose
  await sleep(2600);
  const bubble = await measureBubble();
  const detail = JSON.stringify(bubble);
  check(`${kind} : dans la pièce`, bubble.inside, detail);
  check(`${kind} : sur aucune étiquette, ni le plan`, !bubble.onLabels, detail);
  check(`${kind} : pas sur l'animal lui-même`, !bubble.onPet, detail);
  check(`${kind} : ronde (largeur / hauteur entre 0,9 et 1,25) et assez grande (64 px au moins)`,
    bubble.ratio >= 0.9 && bubble.ratio <= 1.25 && bubble.size >= 64, detail);
  check(`${kind} : près de la tête`, bubble.near, detail);
  console.log(kind, detail);

  const frame = await browser.box('.room-frame');
  pictures.push({ label: kind, png: await browser.capture({ ...frame, scale: Math.min(1, 520 / frame.width) }) });
}

const asleepTag = asleep ? '_asleep' : '';
await saveGallery(browser, `bubbles_${tag}_${species}_${width}x${height}${asleepTag}`, [{ title: '', pictures }],
  { width: 1640, height: 560 });

const passed = results.filter(Boolean).length;
console.log(`bubbles ${tag} ${species} ${width}x${height}${asleep ? ' asleep' : ''}: ${passed}/${results.length}`);
browser.close();
