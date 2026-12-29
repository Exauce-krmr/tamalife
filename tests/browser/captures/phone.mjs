// La cuisine et le frigo sur un petit téléphone couché (debout, l'écran « Tourne ton téléphone » couvre le jeu) :
// deux captures (tests/browser/out/phone_kitchen_<L>.png et phone_fridge_<L>.png), puis la taille de la pièce,
// celle du panneau du frigo et la part de l'animal que ce panneau cache.
// Outil pour regarder : il affiche des mesures, sans verdict.
// Usage : node tests/browser/captures/phone.mjs [largeur] [hauteur] [espèce]
import { open, sleep, sql } from '../lib/browser.mjs';

const width = +process.argv[2] || 740;
const height = +process.argv[3] || 360;
const species = process.argv[4] || 'kitty';

const browser = await open();
const username = 'p_' + Date.now().toString().slice(-6);
await browser.size(width, height, true);
await browser.register(username);
await browser.createPet('Gigi', species);
// un animal qui a faim : le frigo propose à manger
sql(`update pets set hunger=35 where user_id=(select id from users where username='${username}');`);
await browser.nav('/game', 2500);

/** Un doigt qui touche le centre d'un élément. */
async function tap(selector) {
  const box = await browser.rect(selector);
  await browser.touch('touchStart', box.x, box.y);
  await sleep(60);
  await browser.touch('touchEnd');
}

await tap('[data-room-go=kitchen]');
await sleep(2800);
await browser.shot(`phone_kitchen_${width}`);

await tap('[data-action=feed]');
await sleep(1500);
await browser.shot(`phone_fridge_${width}`);

const sizes = await browser.inPage(() => {
  const frame = document.querySelector('.room-frame').getBoundingClientRect();
  const panel = document.querySelector('.fridge-panel').getBoundingClientRect();
  const pet = document.querySelector('#pet').getBoundingClientRect();
  // la surface de l'animal couverte par le panneau
  const overlapWidth = Math.max(0, Math.min(panel.right, pet.right) - Math.max(panel.left, pet.left));
  const overlapHeight = Math.max(0, Math.min(panel.bottom, pet.bottom) - Math.max(panel.top, pet.top));
  const hiddenPart = (overlapWidth * overlapHeight) / (pet.width * pet.height);
  return {
    room: [Math.round(frame.width), Math.round(frame.height)],
    fridgePanel: [Math.round(panel.width), Math.round(panel.height)],
    petHidden: Math.round(100 * hiddenPart) + ' %',
  };
});
console.log(width, height, sizes);
browser.close();
