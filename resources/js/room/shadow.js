// Les objets des pièces sont posés sur une ombre douce : une ellipse noire à 7-13 %, enfant direct de leur groupe.
// Quand un objet bouge (il saute, s'écrase, bascule, penche), son ombre reste à plat au sol : seul l'objet bouge au-dessus d'elle,
// sinon il aurait l'air de décoller.
import { isDrawnByScene } from '../scene/objects.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

function isFloorShadow(element) {
  return element.tagName === 'ellipse' && element.getAttribute('fill') === '#000';
}

/**
 * Ce qu'il faut animer pour faire bouger un objet : ses parties sans son ombre, ou l'objet entier s'il n'a pas d'ombre à lui.
 * - Pièce dessinée par la scène : chaque partie est déjà un nœud (room-scene.js ouvre les objets posés sur leur ombre).
 * - Pièce en SVG : le reste de l'objet est rassemblé une fois dans un <g class="obj-body"> (les transformations propres de ses
 *   parties, comme la lettre B inclinée, restent intactes).
 */
export function movingParts(objectElement) {
  const childElements = [...objectElement.children];
  const hasFloorShadow = childElements.some(isFloorShadow);
  if (!hasFloorShadow) return [objectElement];

  if (isDrawnByScene(objectElement)) {
    return childElements.filter((childElement) => !isFloorShadow(childElement) && isDrawnByScene(childElement));
  }

  const gatheredBody = objectElement.querySelector(':scope > .obj-body');
  if (gatheredBody) return [gatheredBody];
  const body = document.createElementNS(SVG_NAMESPACE, 'g');
  body.setAttribute('class', 'obj-body');
  childElements.filter((childElement) => !isFloorShadow(childElement)).forEach((childElement) => body.appendChild(childElement));
  objectElement.appendChild(body);
  return [body];
}
