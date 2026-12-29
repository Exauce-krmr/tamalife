// Dessins des aliments de la cuisine.
//
// Rôle : fournir une petite image SVG (64 x 64, couleurs pastel) pour chaque aliment, entière ou préparée.
// Reçoit : la clé d'un aliment (celle du catalogue, table items, ou null pour les croquettes) et l'étape voulue.
// Modifie : rien.
// Renvoie : du balisage SVG prêt à être inséré avec innerHTML.
// Dépend de : les dessins, rangés dans resources/svg/food/ (un fichier par dessin). Les aliments eux-mêmes (noms, prix, effets)
// sont définis côté serveur ; ici on ne fait que les dessiner.
//
// Deux étapes par aliment :
//   whole  l'aliment tel qu'il sort du frigo
//   ready  le même aliment préparé sur la planche (pomme coupée, burger monté, gâteau décoré), posé sur son assiette
// Les couches du burger sont exportées à part pour que la préparation puisse les faire tomber une par une.
// Le contour brun des dessins (stroke="#4a3426" stroke-width="2.4"…) est recherché tel quel par kitchen.js pour retirer la cerise
// du gâteau : ne pas le modifier dans les fichiers sans adapter setupDecorate.
import { drawingOf } from '../shared/svg-file.js';
import appleFile from '../../svg/food/apple.svg?raw';
import appleReadyFile from '../../svg/food/apple-ready.svg?raw';
import treatFile from '../../svg/food/treat.svg?raw';
import cakeFile from '../../svg/food/cake.svg?raw';
import cakeReadyFile from '../../svg/food/cake-ready.svg?raw';
import kibbleBagFile from '../../svg/food/kibble-bag.svg?raw';
import plateFile from '../../svg/food/plate.svg?raw';
import bunTopFile from '../../svg/food/burger-bun-top.svg?raw';
import lettuceFile from '../../svg/food/burger-lettuce.svg?raw';
import pattyFile from '../../svg/food/burger-patty.svg?raw';
import bunBottomFile from '../../svg/food/burger-bun-bottom.svg?raw';

function wrapInSvg(innerMarkup, extraClass = '') {
  return `<svg class="food-svg ${extraClass}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${innerMarkup}</svg>`;
}

const PLATE = drawingOf(plateFile);

export const BUN_TOP = drawingOf(bunTopFile);
export const LETTUCE = drawingOf(lettuceFile);
export const PATTY = drawingOf(pattyFile);
export const BUN_BOTTOM = drawingOf(bunBottomFile);

const TREAT_DRAWING = wrapInSvg(drawingOf(treatFile));
const KIBBLE_BAG_DRAWING = wrapInSvg(drawingOf(kibbleBagFile));
const BURGER = `${BUN_TOP}${LETTUCE}${PATTY}${BUN_BOTTOM}`;

// La friandise et les croquettes n'ont pas de recette : leur dessin « préparé » est le même que le dessin entier.
const FOOD_DRAWINGS = {
  apple: {
    whole: wrapInSvg(drawingOf(appleFile)),
    ready: wrapInSvg(drawingOf(appleReadyFile)),
  },
  treat: {
    whole: TREAT_DRAWING,
    ready: TREAT_DRAWING,
  },
  burger: {
    whole: wrapInSvg(BURGER),
    ready: wrapInSvg(`${PLATE}<g transform="translate(0 -2) scale(.9)" style="transform-origin:32px 32px">${BURGER}</g>`),
  },
  cake: {
    whole: wrapInSvg(drawingOf(cakeFile)),
    ready: wrapInSvg(drawingOf(cakeReadyFile)),
  },
  kibble: {
    whole: KIBBLE_BAG_DRAWING,
    ready: KIBBLE_BAG_DRAWING,
  },
};

/**
 * Le dessin d'un aliment. Une clé null désigne les croquettes ; un aliment inconnu prend le dessin de la friandise.
 * @param {string|null} foodKey
 * @param {'whole'|'ready'} stage
 */
export function foodArt(foodKey, stage = 'whole') {
  const drawings = FOOD_DRAWINGS[foodKey ?? 'kibble'] ?? FOOD_DRAWINGS.treat;
  return drawings[stage] ?? FOOD_DRAWINGS.treat.whole;
}

/** Entoure un morceau de dessin (une couche, un ustensile) du même cadre SVG que les aliments. */
export function layer(innerMarkup) {
  return wrapInSvg(innerMarkup);
}
