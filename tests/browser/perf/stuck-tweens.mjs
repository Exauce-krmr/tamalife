// Aucune animation GSAP ne reste sans démarrer : une telle animation serait réessayée à chaque image, avec une mise en page
// forcée. Vérifié pour les cinq espèces dans les cinq pièces, sur un téléphone couché.
// Pour chaque pièce : les animations bloquées, puis le symptôme lui-même (le nombre de lectures de style en une seconde).
// Usage : node tests/browser/perf/stuck-tweens.mjs
import { open, sleep } from '../lib/browser.mjs';

const SPECIES = ['kitty', 'sprout', 'flame', 'blob', 'rabbit'];
const ROOMS = ['bedroom', 'garden', 'playroom', 'kitchen', 'bathroom'];
// au-delà, la page relit les styles en continu
const MAX_STYLE_READS_PER_SECOND = 30;

/**
 * Les animations bloquées : pas démarrées alors que leur début, dans le temps de leur propre ligne de temps, date de plus d'une
 * seconde (une animation placée plus loin dans un geste n'est pas bloquée). Rend les classes de leurs cibles.
 */
function stuckTweens(browser) {
  return browser.inPage(() => window.__gsap.globalTimeline.getChildren(true, true, false)
    .filter((tween) => !tween._initted && !tween.paused() && tween.parent && !tween.parent.paused()
      && tween.parent.time() - tween.startTime() > 1)
    .map((tween) => tween.targets().map((target) => target.className?.baseVal ?? target.className ?? target.id).join(',')));
}

/** Compte les appels à getComputedStyle pendant une seconde. */
function styleReadsInOneSecond(browser) {
  return browser.inPage(async () => {
    const original = window.getComputedStyle;
    let reads = 0;
    window.getComputedStyle = function (element, pseudo) {
      reads++;
      return original.call(this, element, pseudo);
    };
    await new Promise((resolve) => setTimeout(resolve, 1000));
    window.getComputedStyle = original;
    return reads;
  });
}

const lines = [];
let passed = 0;
for (const species of SPECIES) {
  const browser = await open();
  await browser.size(1280, 800);
  await browser.register('st_' + Date.now().toString().slice(-6));
  await browser.createPet('Gigi', species);
  await browser.size(844, 390, true);
  await browser.nav('/game', 4000);

  for (const room of ROOMS) {
    await browser.inPage((name) => document.querySelector(`[data-room-go=${name}]`).click(), room);
    await sleep(4500);
    const stuck = await stuckTweens(browser);
    const reads = await styleReadsInOneSecond(browser);
    if (stuck.length === 0 && reads < MAX_STYLE_READS_PER_SECOND) {
      passed++;
    }
    const verdict = stuck.length ? 'BLOQUÉES ' + JSON.stringify(stuck) : 'aucune';
    lines.push(`${species} ${room} : ${verdict}, ${reads} lectures de style en 1 s`);
  }
  browser.close();
}

console.log(lines.join('\n'));
console.log(`stuck-tweens : ${passed}/${lines.length}`);
process.exit(0);
