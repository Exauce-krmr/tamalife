// Assemble en images les bandes de film écrites par expressions.mjs (out/expr_*.strip : des listes JSON d'images PNG),
// une image par bande : out/expr_*.png. Outil pour regarder : il ne vérifie rien.
// Les images sont posées directement dans une page vierge : une adresse data: serait trop petite pour 12 grandes images, et un
// fichier .html dans le projet ferait recharger les pages du jeu par Vite.
// Usage : node tests/browser/pet/strips.mjs [morceau du nom, par exemple « rabbit »]
import { readdirSync, readFileSync } from 'node:fs';
import { open, sleep, OUT } from '../lib/browser.mjs';

const only = process.argv[2] || '';
const stripFiles = readdirSync(OUT).filter((name) => /^expr_.*\.strip$/.test(name) && name.includes(only));

const browser = await open();
await browser.send('Page.navigate', { url: 'about:blank' });
await sleep(400);

/** Remplace le contenu de la page par ces images, côte à côte. */
function showFrames(frames) {
  return browser.inPage((pictures) => {
    document.body.style.cssText = 'margin:0;background:#fff7ea;display:flex;flex-wrap:wrap;gap:4px';
    document.body.innerHTML = '';
    for (const png of pictures) {
      const image = new Image();
      image.src = 'data:image/png;base64,' + png;
      document.body.appendChild(image);
    }
  }, frames);
}

/** Attend (8 s au plus) que toutes les images soient décodées. */
async function waitForImages(count) {
  for (let attempt = 0; attempt < 80; attempt++) {
    await sleep(100);
    const ready = await browser.inPage((expected) => document.images.length === expected
      && [...document.images].every((image) => image.complete && image.naturalWidth > 0), count);
    if (ready) {
      return;
    }
  }
}

for (const fileName of stripFiles) {
  const frames = JSON.parse(readFileSync(`${OUT}/${fileName}`, 'utf8'));
  await browser.size(1600, 400);
  await showFrames(frames);
  await waitForImages(frames.length);
  // la fenêtre prend la taille du contenu, pour que la capture le montre en entier
  const size = await browser.inPage(() => ({
    width: Math.min(1600, document.body.scrollWidth),
    height: document.body.scrollHeight,
  }));
  await browser.size(size.width, size.height);
  await sleep(250);
  await browser.shot(fileName.replace('.strip', ''));
}

console.log('bandes assemblées :', stripFiles.length);
browser.close();
