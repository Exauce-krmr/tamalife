// Les films du jeu (docs/conception/refonte-experience.md : une transition se juge EN MOUVEMENT, pas sur une capture fixe).
// La page est enregistrée par le « screencast » de Chromium (DevTools), puis ffmpeg en fait un MP4 (à regarder) et une planche
// d'images (à montrer dans un rapport).
// Depuis un test :
//   import { film } from '../lib/film.mjs';
//   await film(browser, 'nom-du-film', async () => { ...l'interaction... }, { out: 'docs/conception/captures/x' });
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const PROJECT = new URL('../../../', import.meta.url).pathname;

/**
 * Filme ce que fait play() et rend { frames, seconds, mp4, png } (seulement { frames } s'il y a moins de deux images).
 * out : le dossier du film, depuis la racine du projet ; fps : images par seconde du MP4 ; sheet : images de la planche ;
 * width : largeur du MP4.
 */
export async function film(browser, name, play, { out = 'tests/browser/out/films', fps = 25, sheet = 12, width = 960 } = {}) {
  const folder = join(PROJECT, out);
  const framesFolder = join(PROJECT, 'tests/browser/out/.frames-' + name);
  mkdirSync(folder, { recursive: true });
  rmSync(framesFolder, { recursive: true, force: true });
  mkdirSync(framesFolder, { recursive: true });

  const frames = await record(browser, play);
  if (frames.length < 2) {
    return { frames: frames.length };
  }

  const list = writeFrames(frames, framesFolder);
  const mp4 = join(folder, name + '.mp4');
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'concat', '-safe', '0', '-i', list,
    '-vf', `fps=${fps},scale=${width}:-2`,
    '-pix_fmt', 'yuv420p',
    mp4,
  ]);

  // la planche : `sheet` images prises à intervalles réguliers dans le film, en grille de 4 de large
  const seconds = frames.at(-1).time - frames[0].time;
  const sheetRate = Math.max(0.5, sheet / Math.max(0.5, seconds)).toFixed(3);
  const png = join(folder, name + '-planche.png');
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-i', mp4,
    '-vf', `fps=${sheetRate},scale=480:-2,tile=4x${Math.ceil(sheet / 4)}:padding=6:color=0xfbf3e6`,
    '-frames:v', '1',
    png,
  ]);

  rmSync(framesFolder, { recursive: true, force: true });
  return { frames: frames.length, seconds: +seconds.toFixed(2), mp4, png };
}

/** Enregistre les images envoyées par Chromium pendant play() : [{ time, data }], data en JPEG base64. */
async function record(browser, play) {
  const frames = [];
  browser.onEvent = (message) => {
    if (message.method !== 'Page.screencastFrame') {
      return;
    }
    frames.push({ time: message.params.metadata.timestamp, data: message.params.data });
    // sans accusé de réception, Chromium n'envoie pas l'image suivante
    browser.send('Page.screencastFrameAck', { sessionId: message.params.sessionId });
  };
  await browser.send('Page.startScreencast', { format: 'jpeg', quality: 82, everyNthFrame: 1 });
  try {
    await play();
  } finally {
    await browser.send('Page.stopScreencast');
    browser.onEvent = null;
  }
  return frames;
}

/**
 * Écrit les images dans le dossier, et la liste que lit ffmpeg (rend son chemin). Le screencast n'envoie une image que
 * quand la page change : chaque image dure donc jusqu'à la suivante.
 */
function writeFrames(frames, framesFolder) {
  const fileOf = (index) => join(framesFolder, `f${String(index).padStart(5, '0')}.jpg`);
  const lines = [];
  frames.forEach((frame, index) => {
    writeFileSync(fileOf(index), Buffer.from(frame.data, 'base64'));
    const nextTime = frames[index + 1]?.time ?? frame.time + 0.5;
    lines.push(`file '${fileOf(index)}'`, `duration ${Math.max(0.01, nextTime - frame.time).toFixed(3)}`);
  });
  // ffmpeg ignore la durée de la dernière image si elle n'est pas répétée
  lines.push(`file '${fileOf(frames.length - 1)}'`);
  const list = join(framesFolder, 'list.txt');
  writeFileSync(list, lines.join('\n'));
  return list;
}
