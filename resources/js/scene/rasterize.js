// Transforme un dessin de la maison en texture PixiJS.
//
// Les dessins des pièces sont écrits en SVG dans les vues Blade : ce sont les « assets » du jeu. Pour qu'un dessin devienne une
// image, on en fait une copie autonome : ses couleurs sont figées (les classes CSS et les variables --room-* de la lumière du jour
// deviennent de simples attributs), on y joint les dégradés et masques du SVG d'origine, puis le navigateur la dessine une fois
// dans un canvas, à la taille où elle sera affichée.
//
// Unités : tout est exprimé en « unités de pièce », le repère 800 × 600 commun à tous les dessins.
import { Texture } from 'pixi.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/** Marge autour d'un dessin, en unités de pièce : getBBox() ne compte pas l'épaisseur des contours. */
export const DRAWING_MARGIN = 8;

/** Les propriétés de peinture qu'on recopie du style calculé vers la copie autonome. */
const PAINT_PROPERTIES = [
  'display', 'fill', 'stroke', 'stroke-width', 'opacity', 'fill-opacity', 'stroke-opacity', 'stop-color', 'stop-opacity',
  'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'font-family', 'font-size', 'font-weight',
];

/**
 * Recopie la peinture calculée par le navigateur de `sourceElement` (et de ses enfants) sur `copiedElement`.
 * Après cela, la copie n'a plus besoin du CSS de la page pour être dessinée à l'identique.
 */
function freezeComputedPaint(sourceElement, copiedElement) {
  const computedStyle = getComputedStyle(sourceElement);

  for (const property of PAINT_PROPERTIES) {
    const value = computedStyle.getPropertyValue(property);
    if (!value || value === 'normal') continue;
    // Le navigateur renvoie un dégradé sous la forme url("http://hôte/page#id") : la copie n'a besoin que de « url(#id) »,
    // ses dégradés étant joints au même document.
    const localValue = value.replace(/url\("?[^#")]*#([^")]+)"?\)/g, 'url(#$1)');
    copiedElement.setAttribute(property, localValue);
  }

  // Le soleil et la lune sont placés par le CSS (variables de l'heure) : leur position devient une transformation ordinaire.
  const cssTransform = computedStyle.transform;
  const hasOwnTransform = sourceElement.getAttribute('transform') !== null;
  if (cssTransform && cssTransform !== 'none' && !hasOwnTransform) {
    copiedElement.setAttribute('transform', cssTransform.replace(/px/g, ''));
  }

  copiedElement.removeAttribute('class');
  copiedElement.removeAttribute('style');

  [...sourceElement.children].forEach((sourceChild, index) => {
    const copiedChild = copiedElement.children[index];
    if (copiedChild) freezeComputedPaint(sourceChild, copiedChild);
  });
}

/**
 * Remplace, dans la copie, chaque <use href="#…"> qui désigne un dessin rangé AILLEURS dans la page (les décorations de la
 * chambre renvoient à la planche components/item-art) par ce dessin lui-même : une copie autonome ne voit pas le reste de la
 * page, et sans cela la décoration installée resterait invisible. Un <use> masqué (display none) le reste.
 */
function inlineOutsideUses(sourceElement, copiedElement, roomDrawing) {
  const sourceUses = sourceElement.matches('use') ? [sourceElement] : [...sourceElement.querySelectorAll('use')];
  const copiedUses = copiedElement.matches('use') ? [copiedElement] : [...copiedElement.querySelectorAll('use')];

  sourceUses.forEach((sourceUse, index) => {
    const copiedUse = copiedUses[index];
    const reference = (sourceUse.getAttribute('href') || sourceUse.getAttribute('xlink:href') || '').replace(/^#/, '');
    const target = reference ? document.getElementById(reference) : null;
    const isJoinedDefinition = target && roomDrawing.contains(target) && target.closest('defs');
    if (!copiedUse || !target || isJoinedDefinition) return;

    const replacement = drawingForUse(sourceUse, target);
    replacement.setAttribute('display', copiedUse.getAttribute('display') || 'inline');
    if (copiedUse === copiedElement) {
      copiedElement.replaceWith(replacement);
    } else {
      copiedUse.replaceWith(replacement);
    }
  });
}

/** Le dessin désigné par un <use>, posé à sa place : un <symbol> devient un <svg> à la taille du <use>. */
function drawingForUse(use, target) {
  const copiedTarget = target.cloneNode(true);
  freezeComputedPaint(target, copiedTarget);

  if (target.tagName.toLowerCase() === 'symbol') {
    const drawing = document.createElementNS(SVG_NAMESPACE, 'svg');
    for (const attribute of ['x', 'y', 'width', 'height']) {
      if (use.hasAttribute(attribute)) drawing.setAttribute(attribute, use.getAttribute(attribute));
    }
    for (const attribute of ['viewBox', 'preserveAspectRatio']) {
      if (target.hasAttribute(attribute)) drawing.setAttribute(attribute, target.getAttribute(attribute));
    }
    drawing.append(...copiedTarget.childNodes);
    return drawing;
  }

  const group = document.createElementNS(SVG_NAMESPACE, 'g');
  const x = use.getAttribute('x') || 0;
  const y = use.getAttribute('y') || 0;
  group.setAttribute('transform', `translate(${x} ${y})`);
  copiedTarget.removeAttribute('id');
  group.append(copiedTarget);
  return group;
}

/** La matrice qui passe du repère propre de `element` (sa transformation comprise) aux unités de pièce. */
export function elementToRoomMatrix(element, roomDrawing) {
  return roomDrawing.getScreenCTM().inverse().multiply(element.getScreenCTM());
}

/**
 * Le rectangle occupé par `element` dans la pièce, en unités de pièce, marge comprise.
 * Renvoie null pour un élément sans surface (un groupe vide, un élément masqué).
 */
export function roomBoxOf(element, roomDrawing) {
  let localBox;
  try {
    localBox = element.getBBox();
  } catch {
    return null;
  }
  if (!localBox.width && !localBox.height) return null;

  const matrix = elementToRoomMatrix(element, roomDrawing);
  const corners = [
    [localBox.x, localBox.y],
    [localBox.x + localBox.width, localBox.y],
    [localBox.x, localBox.y + localBox.height],
    [localBox.x + localBox.width, localBox.y + localBox.height],
  ].map(([x, y]) => [matrix.a * x + matrix.c * y + matrix.e, matrix.b * x + matrix.d * y + matrix.f]);

  const xs = corners.map((corner) => corner[0]);
  const ys = corners.map((corner) => corner[1]);
  return {
    x: Math.min(...xs) - DRAWING_MARGIN,
    y: Math.min(...ys) - DRAWING_MARGIN,
    width: Math.max(...xs) - Math.min(...xs) + DRAWING_MARGIN * 2,
    height: Math.max(...ys) - Math.min(...ys) + DRAWING_MARGIN * 2,
  };
}

/** Les <defs> du dessin (dégradés, motifs, masques), aux couleurs figées, prêts à être joints à une copie. */
export function frozenDefinitionsOf(roomDrawing) {
  return [...roomDrawing.querySelectorAll('defs')]
    .map((definitions) => {
      const copiedDefinitions = definitions.cloneNode(true);
      freezeComputedPaint(definitions, copiedDefinitions);
      return copiedDefinitions.outerHTML;
    })
    .join('');
}

/**
 * Dessine `element` dans une texture.
 *
 * @param element          le dessin à convertir
 * @param roomDrawing      le SVG de la pièce qui le contient
 * @param roomBox          son rectangle en unités de pièce (roomBoxOf)
 * @param pixelScale       pixels de l'écran par unité de pièce (la texture est nette à la taille affichée)
 * @param options.clipOnly vrai pour dessiner seulement la forme de son masque, en blanc (sert de masque PixiJS à une fenêtre)
 * @param options.frozenDefinitions  les <defs> déjà figés de la pièce (on évite de les recalculer pour chaque dessin)
 * @returns { texture, roomBox } ou null si le dessin n'a pas pu être produit
 */
export async function rasterizeDrawing(element, roomDrawing, roomBox, pixelScale, { clipOnly = false, frozenDefinitions = null } = {}) {
  if (!roomBox) return null;

  let markup;
  if (clipOnly) {
    const clipPath = element.getAttribute('clip-path');
    markup = `<g clip-path="${clipPath}"><rect x="-4000" y="-4000" width="9000" height="9000" fill="#fff"/></g>`;
  } else {
    const holder = document.createElementNS(SVG_NAMESPACE, 'g');
    const copiedElement = element.cloneNode(true);
    holder.append(copiedElement);
    freezeComputedPaint(element, copiedElement);
    copiedElement.setAttribute('visibility', 'visible');
    inlineOutsideUses(element, copiedElement, roomDrawing);
    markup = holder.innerHTML;
  }

  // Un dessin placé dans un groupe déplacé (translate…) garde la place que ce groupe lui donne.
  const parentElement = element.parentNode;
  if (parentElement !== roomDrawing) {
    const parentMatrix = elementToRoomMatrix(parentElement, roomDrawing);
    const { a, b, c, d, e, f } = parentMatrix;
    markup = `<g transform="matrix(${a} ${b} ${c} ${d} ${e} ${f})">${markup}</g>`;
  }

  const widthInPixels = Math.max(1, Math.ceil(roomBox.width * pixelScale));
  const heightInPixels = Math.max(1, Math.ceil(roomBox.height * pixelScale));
  const definitions = frozenDefinitions ?? frozenDefinitionsOf(roomDrawing);
  const standaloneSvg = `<svg xmlns="${SVG_NAMESPACE}" viewBox="${roomBox.x} ${roomBox.y} ${roomBox.width} ${roomBox.height}" `
    + `width="${widthInPixels}" height="${heightInPixels}">${definitions}${markup}</svg>`;

  const image = new Image();
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(standaloneSvg);
  try {
    await image.decode();
  } catch {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = widthInPixels;
  canvas.height = heightInPixels;
  canvas.getContext('2d').drawImage(image, 0, 0, widthInPixels, heightInPixels);
  return { texture: Texture.from(canvas), roomBox };
}
