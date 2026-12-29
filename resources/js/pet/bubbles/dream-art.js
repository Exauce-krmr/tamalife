// The little pictures inside the dream bubbles (64 x 64, pastel, drawn with simple shapes, no text).
// Ordinary dreams: a ball, treats, flowers, stars, a cake, and the favorite thing of each species ("own").
// Nightmares: a storm, a shadow, an empty bowl: small, a bit grey and mauve, never scary.
// The drawings are files of resources/svg/dreams/ (one file per picture).
import { drawingOf } from '../../shared/svg-file.js';
import ballFile from '../../../svg/dreams/ball.svg?raw';
import treatsFile from '../../../svg/dreams/treats.svg?raw';
import flowersFile from '../../../svg/dreams/flowers.svg?raw';
import starsFile from '../../../svg/dreams/stars.svg?raw';
import cakeFile from '../../../svg/dreams/cake.svg?raw';
import fishFile from '../../../svg/dreams/fish.svg?raw';
import carrotFile from '../../../svg/dreams/carrot.svg?raw';
import sunFile from '../../../svg/dreams/sun.svg?raw';
import emberFile from '../../../svg/dreams/ember.svg?raw';
import bubblesFile from '../../../svg/dreams/bubbles.svg?raw';
import stormFile from '../../../svg/dreams/storm.svg?raw';
import shadowFile from '../../../svg/dreams/shadow.svg?raw';
import bowlFile from '../../../svg/dreams/bowl.svg?raw';
import wishPlateFile from '../../../svg/dreams/wish-plate.svg?raw';
import wishAppleFile from '../../../svg/dreams/wish-apple.svg?raw';
import wishSleepFile from '../../../svg/dreams/wish-sleep.svg?raw';

const ART = {
  ball: drawingOf(ballFile),
  treats: drawingOf(treatsFile),
  flowers: drawingOf(flowersFile),
  stars: drawingOf(starsFile),
  cake: drawingOf(cakeFile),
  // the favorite thing of each species
  fish: drawingOf(fishFile),
  carrot: drawingOf(carrotFile),
  sun: drawingOf(sunFile),
  ember: drawingOf(emberFile),
  bubbles: drawingOf(bubblesFile),
  // nightmares
  storm: drawingOf(stormFile),
  shadow: drawingOf(shadowFile),
  bowl: drawingOf(bowlFile),
};

/** The picture of an event: `art` comes from the server, "own" depends on the species. */
export function dreamSvg(art, species) {
  const key = art === 'own' ? { kitty: 'fish', rabbit: 'carrot', sprout: 'sun', flame: 'ember', blob: 'bubbles' }[species] ?? 'stars' : art;
  return `<svg viewBox="0 0 64 64" aria-hidden="true">${ART[key] ?? ART.stars}</svg>`;
}

/** The pictures drawn here, reused by the memory game (cards): the ten ordinary ones, in a fixed order. */
export const CARD_ART = [
  ['ball', '#ffe9cc'], ['treats', '#fde0d5'], ['flowers', '#fde3ee'], ['stars', '#fff4cf'], ['cake', '#ffe0ea'],
  ['fish', '#dff1fb'], ['carrot', '#ffe6cf'], ['sun', '#fff1c4'], ['ember', '#ffe3d1'], ['bubbles', '#e2f3fb'],
];
export const artSvg = (key) => `<svg viewBox="0 0 64 64" aria-hidden="true">${ART[key] ?? ART.stars}</svg>`;

// ---- Wishes of an awake pet (resources/js/pet/bubbles/wishes.js): what it would like, as a picture, never as words ----
const apple = drawingOf(wishAppleFile);
/** Its favorite food on a plate: the kitty dreams of fish, the rabbit of a carrot, the sprout of an apple, the flame of treats, the jelly of cake. */
const FAVORITE_FOOD = { kitty: ART.fish, rabbit: ART.carrot, sprout: apple, flame: ART.treats, blob: ART.cake };
const PLATE = drawingOf(wishPlateFile);
const SLEEPY = drawingOf(wishSleepFile);

/** The picture of a wish: 'food' (its favorite food on a plate) or 'sleep' (a pillow, the moon, a drawn Z). */
export function wishSvg(kind, species) {
  if (kind === 'sleep') return `<svg viewBox="0 0 64 64" aria-hidden="true">${SLEEPY}</svg>`;
  const food = FAVORITE_FOOD[species] ?? ART.treats;
  return `<svg viewBox="0 0 64 64" aria-hidden="true">${PLATE}<g transform="translate(4 -4) scale(.86)">${food}</g></svg>`;
}
