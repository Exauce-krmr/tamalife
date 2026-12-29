// La lueur d'un objet touchable qui appelle le joueur (au survol, quand la pièce s'ouvre, quand un besoin y mène).
//
// room/zones.js pose sur le dessin les classes is-lit (survolé), is-lit-hint (il appelle doucement) et is-lit-reveal (montré une
// fois). Pour une pièce dessinée par la scène, ces classes sont traduites ici en un halo chaud et flou derrière l'objet.
// Sans carte graphique (Canvas 2D), PixiJS n'a pas de flou : l'objet est seulement un peu éclairci.
import gsap from 'gsap';
import { Container, Sprite, BlurFilter } from 'pixi.js';
import { reducedMotion } from '../shared/motion.js';

export const LIGHT_CLASSES = ['is-lit', 'is-lit-hint', 'is-lit-reveal'];
const HALO_COLOR = 0xffc878;

/** Un halo : une copie floue et teintée de chaque image de l'objet, placée derrière lui. */
function createHalo(node) {
  const halo = new Container();
  halo.filters = [new BlurFilter({ strength: 6, quality: 2 })];
  const objectSprites = node.children.filter((child) => child instanceof Sprite);
  for (const objectSprite of objectSprites) {
    const haloSprite = new Sprite(objectSprite.texture);
    haloSprite.position.copyFrom(objectSprite.position);
    haloSprite.width = objectSprite.width;
    haloSprite.height = objectSprite.height;
    haloSprite.tint = HALO_COLOR;
    halo.addChild(haloSprite);
  }
  node.addChildAt(halo, 0);
  return halo;
}

/**
 * Allume ou éteint la lueur d'un nœud.
 * `breathes` : une lueur qui appelle « respire » lentement ; le survol (is-lit) reste fixe.
 * `canBlur` : faux avec le rendu Canvas 2D.
 */
export function setNodeLight(node, isLit, { breathes = false, canBlur = true } = {}) {
  if (!canBlur) {
    node.alpha = isLit ? 0.88 : 1;
    return;
  }
  if (!node.halo && isLit) node.halo = createHalo(node);
  if (!node.halo) return;

  gsap.killTweensOf(node.halo);
  node.halo.visible = isLit;
  node.halo.alpha = 0.95;
  if (isLit && breathes && !reducedMotion()) {
    gsap.to(node.halo, { alpha: 0.35, duration: 1.2, yoyo: true, repeat: -1, ease: 'sine.inOut' });
  }
}
