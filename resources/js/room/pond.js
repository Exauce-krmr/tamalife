// Le poisson de la mare du jardin. Il nage d'un point de l'eau à un autre (jamais une boucle sans fin en ligne droite), ralentit,
// se retourne pour faire face à sa destination, remue la queue et, de temps en temps, remonte faire un petit rond dans l'eau.
//
// Il ne peut pas sortir de l'eau : ses destinations sont choisies dans un ovale plus petit que la mare, et l'eau est un masque
// (garden-back.blade.php) : même une animation coupée en route ne le montre jamais sur l'herbe.
// Il ne nage que si le jardin est affiché et l'onglet visible. Avec « moins d'animations », il reste immobile au milieu de la mare.
import gsap from 'gsap';
import { reducedMotion } from '../shared/motion.js';
import * as scene from '../scene/objects.js';

/** Où le CENTRE du poisson peut aller (l'eau mesure rx 72, ry 16 ; le poisson est long de 22). */
const SWIMMING_AREA = { centerX: 200, centerY: 480, radiusX: 54, radiusY: 9 };
/** Le centre du poisson tel qu'il est dessiné. */
const FISH_HOME = { x: 197, y: 482 };
/** Le groupe de la mare est déplacé par translate(-84 6) dans le dessin : les ronds dans l'eau sont placés en unités de pièce. */
const POND_GROUP_OFFSET = { x: -84, y: 6 };
const SWIMMING_SPEED = 18;                 // unités de pièce par seconde
const TAIL_WIGGLE_SECONDS = 0.28;
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const randomBetween = gsap.utils.random;

/**
 * @param roomFrame      le cadre de la pièce
 * @param isGardenShown  () => le jardin est la pièce affichée
 * @param addSceneSpeck  (options) => un rond dans l'eau dessiné par la scène (null pour une pièce en SVG)
 * @returns { start(), stop() }
 */
export function createPond({ roomFrame, isGardenShown, addSceneSpeck = null }) {
  const fishElement = roomFrame.querySelector('#gar-pond .gar-fish');
  const ripplesElement = roomFrame.querySelector('#gar-pond .gar-ripples');
  if (!fishElement) return { start() {}, stop() {} };

  // UN seul état, que drawFish() écrit à chaque image : le centre du poisson, son sens (1 = comme dessiné, tourné vers la gauche ;
  // -1 = retourné) et l'angle de sa queue. (Des animations GSAP successives autour d'une même origine dérivaient : le poisson
  // finissait sur l'herbe.)
  const fish = { x: FISH_HOME.x, y: FISH_HOME.y, facing: 1, tailAngle: 0 };
  let nextSwimCall = null;
  let swimTimeline = null;
  let tailTween = null;

  function drawFish() {
    const placedInScene = scene.placeDrawing(fishElement, {
      origin: [FISH_HOME.x, FISH_HOME.y],
      x: fish.x - FISH_HOME.x,
      y: fish.y - FISH_HOME.y,
      rotation: fish.tailAngle,
      scaleX: fish.facing,
    });
    if (placedInScene) return;
    fishElement.setAttribute('transform',
      `translate(${fish.x.toFixed(2)} ${fish.y.toFixed(2)}) rotate(${fish.tailAngle.toFixed(2)}) `
      + `scale(${fish.facing.toFixed(3)} 1) translate(${-FISH_HOME.x} ${-FISH_HOME.y})`);
  }

  /** Un point de l'ovale autorisé, pas trop près de là où il est (pour qu'il nage vraiment). */
  function chooseDestination() {
    for (let attempt = 0; attempt < 12; attempt++) {
      const angle = randomBetween(0, Math.PI * 2);
      const distanceFromCenter = Math.sqrt(randomBetween(0, 1));
      const destination = {
        x: SWIMMING_AREA.centerX + Math.cos(angle) * SWIMMING_AREA.radiusX * distanceFromCenter,
        y: SWIMMING_AREA.centerY + Math.sin(angle) * SWIMMING_AREA.radiusY * distanceFromCenter,
      };
      const isFarEnough = Math.hypot(destination.x - fish.x, (destination.y - fish.y) * 2) > 26;
      if (isFarEnough) return destination;
    }
    return { x: SWIMMING_AREA.centerX, y: SWIMMING_AREA.centerY };
  }

  /** Un petit rond qui s'élargit dans l'eau puis s'efface. (x, y) dans le repère de la mare. */
  function makeRipple(x, y) {
    if (!ripplesElement || reducedMotion()) return;

    const sceneRipple = addSceneSpeck?.({ x: x + POND_GROUP_OFFSET.x, y: y + POND_GROUP_OFFSET.y, rx: 2, ry: 1, stroke: '#fff' });
    if (sceneRipple) {
      scene.to(sceneRipple, { scaleX: 7, scaleY: 4, opacity: 0, duration: 1.4, ease: 'sine.out', onComplete: () => sceneRipple.remove() });
      return;
    }

    const ripple = document.createElementNS(SVG_NAMESPACE, 'ellipse');
    ripple.setAttribute('cx', x);
    ripple.setAttribute('cy', y);
    ripple.setAttribute('rx', 2);
    ripple.setAttribute('ry', 1);
    ripplesElement.appendChild(ripple);
    ripplesElement.setAttribute('opacity', 1);
    gsap.to(ripple, { attr: { rx: 14, ry: 4 }, opacity: 0, duration: 1.4, ease: 'sine.out', onComplete: () => ripple.remove() });
  }

  function swimToNextPoint() {
    nextSwimCall = null;
    const canSwim = isGardenShown() && !document.hidden && !reducedMotion();
    if (!canSwim) {
      nextSwimCall = gsap.delayedCall(2, swimToNextPoint);
      return;
    }

    const destination = chooseDestination();
    const newFacing = destination.x < fish.x ? 1 : -1;         // 1 = il va vers la gauche (comme dessiné)
    const swimSeconds = Math.max(1.2, Math.hypot(destination.x - fish.x, destination.y - fish.y) / SWIMMING_SPEED);

    const restAfterSwimming = () => {
      swimTimeline = null;
      const comesUpForARipple = Math.random() < 0.3;
      if (comesUpForARipple) makeRipple(fish.x - fish.facing * 9, fish.y - 2);
      nextSwimCall = gsap.delayedCall(randomBetween(0.8, 3.2), swimToNextPoint);
    };
    swimTimeline = gsap.timeline({ onUpdate: drawFish, onComplete: restAfterSwimming });
    // il se retourne d'abord sur place, puis il nage
    if (newFacing !== Math.sign(fish.facing)) swimTimeline.to(fish, { facing: newFacing, duration: 0.25, ease: 'sine.inOut' });
    swimTimeline.to(fish, { x: destination.x, y: destination.y, duration: swimSeconds, ease: 'sine.inOut' });

    tailTween?.kill();
    tailTween = gsap.fromTo(fish, { tailAngle: -4 }, {
      tailAngle: 4,
      duration: TAIL_WIGGLE_SECONDS,
      ease: 'sine.inOut',
      yoyo: true,
      repeat: Math.round(swimSeconds / TAIL_WIGGLE_SECONDS),
      onUpdate: drawFish,
      onComplete: () => {
        fish.tailAngle = 0;
        drawFish();
      },
    });
  }

  function start() {
    if (nextSwimCall || swimTimeline) return;
    Object.assign(fish, { x: FISH_HOME.x, y: FISH_HOME.y, facing: 1, tailAngle: 0 });
    drawFish();
    nextSwimCall = gsap.delayedCall(0.6, swimToNextPoint);
  }

  function stop() {
    nextSwimCall?.kill();
    swimTimeline?.kill();
    tailTween?.kill();
    nextSwimCall = null;
    swimTimeline = null;
    tailTween = null;
  }

  return { start, stop };
}
