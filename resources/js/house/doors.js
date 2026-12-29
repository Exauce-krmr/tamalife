// Les portes de la maison : ouverture et fermeture des battants.
//
// Reçoit : un élément ou un sélecteur (la porte, le frigo, l'armoire à pharmacie) qui contient des battants, ou le
// battant lui-même. Un battant porte la classe "hinged" et les attributs data-hinge="x y", data-turn et data-skew.
// Modifie : la transformation SVG des battants et leur attribut data-open.
// Renvoie : des promesses résolues quand les battants ont fini de bouger.
// Dépend de : scene/objects.js (les tweens) et motion.js (mouvement réduit).
// Utilisé par les portes des pièces (house.js / game.js), le frigo (kitchen.js) et la pharmacie (bathroom.js).
//
// Chaque battant TOURNE autour de sa charnière, un point du dessin sur le bord du battant. Il reste attaché à son cadre
// et ne glisse jamais : on le voit de face, il pivote vers nous, donc il se rétrécit vers la charnière avec une légère
// inclinaison, et ce qu'il y a derrière (l'embrasure, l'intérieur du frigo ou de l'armoire) apparaît.
import * as scene from '../scene/objects.js';
import { reducedMotion } from '../shared/motion.js';

const DEFAULT_TURN = 0.18;
const DEFAULT_SKEW = -6;

/** Les battants d'une porte (une porte double en a deux, chacun tourne sur sa charnière), ou le battant lui-même. */
function leavesOf(root) {
  const container = typeof root === 'string' ? document.querySelector(root) : root;
  if (!container) return [];
  const isLeafItself = container.classList?.contains('hinged');
  return isLeafItself ? [container] : [...container.querySelectorAll('.hinged')];
}

/** Lit la charnière et l'ouverture d'un battant dans ses attributs data-*. */
function hingeSettingsOf(leaf) {
  const [hingeX, hingeY] = leaf.dataset.hinge.split(' ').map(Number);
  return {
    origin: `${hingeX} ${hingeY}`,
    turn: Number(leaf.dataset.turn ?? DEFAULT_TURN),
    skew: Number(leaf.dataset.skew ?? DEFAULT_SKEW),
  };
}

function openOneLeaf(leaf, duration) {
  const { origin, turn, skew } = hingeSettingsOf(leaf);
  leaf.dataset.open = '1';
  scene.kill(leaf);
  if (reducedMotion()) {
    scene.set(leaf, { scaleX: turn, skewY: skew, svgOrigin: origin });
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    scene.to(leaf, {
      scaleX: turn,
      skewY: skew,
      svgOrigin: origin,
      duration,
      ease: 'power2.inOut',
      onComplete: resolve,
    });
  });
}

function closeOneLeaf(leaf, duration) {
  const { origin } = hingeSettingsOf(leaf);
  delete leaf.dataset.open;
  scene.kill(leaf);
  if (reducedMotion()) {
    scene.set(leaf, { clearProps: 'transform' });
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    scene.to(leaf, {
      scaleX: 1,
      skewY: 0,
      svgOrigin: origin,
      duration,
      ease: 'power2.inOut',
      clearProps: 'transform',
      onComplete: resolve,
    });
  });
}

/** Ouvre une porte : tous ses battants. Se résout quand ils sont ouverts. */
export function openLeaf(root, { duration = 0.5 } = {}) {
  return Promise.all(leavesOf(root).map((leaf) => openOneLeaf(leaf, duration)));
}

/** La referme, par le même mouvement à l'envers. */
export function closeLeaf(root, { duration = 0.4 } = {}) {
  return Promise.all(leavesOf(root).map((leaf) => closeOneLeaf(leaf, duration)));
}

/** Referme d'un coup toutes les portes (au changement de pièce : rien ne doit rester entrouvert). */
export function resetLeaves(scope = document) {
  scope.querySelectorAll('.hinged').forEach((leaf) => {
    scene.kill(leaf);
    delete leaf.dataset.open;
    scene.set(leaf, { clearProps: 'transform' });
  });
}
