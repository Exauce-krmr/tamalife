// Les mouvements des objets des pièces quand on les utilise : un jouet qui bascule ou roule sur sa base, l'arrosoir qui verse,
// des gouttes et des étincelles, des fleurs qui se balancent plus vite.
//
// Tout passe par scene/objects.js : le même code anime le nœud PixiJS (pièces dessinées par la scène) ou le SVG (pièce restée en
// SVG). Avec « moins d'animations », rien ne bouge et rien ne se fait attendre : chaque fonction rend la main tout de suite.
import gsap from 'gsap';
import * as scene from '../scene/objects.js';
import { reducedMotion } from '../shared/motion.js';
import { movingParts } from './shadow.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const randomBetween = gsap.utils.random;

/** Le coin avant de la base de l'arrosoir (dessin du jardin) : il bascule autour de ce point sans quitter le sol. */
const WATERING_CAN_PIVOT = { x: 674, y: 580 };
/** La pomme de l'arrosoir, au repos, par rapport à ce pivot. */
const WATERING_CAN_ROSE_OFFSET = { x: 36, y: -36 };
const WATERING_CAN_TILT_DEGREES = 22;

/**
 * @param roomFrame        le cadre de la pièce (pour trouver le calque de devant d'une pièce restée en SVG)
 * @param currentRoomId    () => l'identifiant de la pièce affichée
 * @param addSceneSpeck    (options) => une goutte de la scène PixiJS, ou null quand la pièce est dessinée en SVG
 */
export function createObjectMotions({ roomFrame, currentRoomId, addSceneSpeck }) {
  /**
   * L'objet bouge sur sa propre base puis revient exactement à sa place.
   * Un nouveau mouvement du même objet termine le précédent (personne n'attend pour toujours une promesse abandonnée).
   *
   * @param objectElement   le dessin de l'objet
   * @param movement        ce qui change au plus fort du mouvement, ex. { rotation: 11 } ou { x: 70 }
   * @param options.pivot   'bottom' (par défaut), 'center' ou 'top' : le point du dessin autour duquel il tourne
   * @returns une promesse résolue quand l'objet est revenu au repos
   */
  function moveOnItsBase(objectElement, movement, { duration = 0.35, repeat = 1, ease = 'sine.inOut', pivot = 'bottom' } = {}) {
    if (!objectElement || reducedMotion()) return Promise.resolve();

    const drawingBox = objectElement.getBBox();
    const pivotX = drawingBox.x + drawingBox.width / 2;
    let pivotY = drawingBox.y + drawingBox.height;
    if (pivot === 'top') pivotY = drawingBox.y;
    if (pivot === 'center') pivotY = drawingBox.y + drawingBox.height / 2;
    const rotationOrigin = `${pivotX} ${pivotY}`;

    // l'ombre au sol reste à plat : seul l'objet bouge au-dessus d'elle (room/shadow.js)
    const objectParts = movingParts(objectElement);

    return new Promise((resolve) => {
      objectElement.finishPreviousMove?.();
      scene.kill(objectParts);
      objectElement.finishPreviousMove = resolve;

      scene.fromTo(objectParts,
        { x: 0, y: 0, rotation: 0, scale: 1, svgOrigin: rotationOrigin },
        {
          ...movement,
          duration,
          repeat: repeat * 2 - 1,
          yoyo: true,
          ease,
          svgOrigin: rotationOrigin,
          onComplete: () => {
            scene.set(objectParts, { clearProps: 'transform' });
            objectElement.finishPreviousMove = null;
            resolve();
          },
        });
    });
  }

  /** Une goutte ou une étincelle par-dessus tout : un nœud de la scène, ou une ellipse du SVG de devant pour une pièce en SVG. */
  function addSpeck(roomPoint, { radiusX = 3, radiusY = radiusX, color }) {
    const sceneSpeck = addSceneSpeck?.({ x: roomPoint.x, y: roomPoint.y, rx: radiusX, ry: radiusY, fill: color });
    if (sceneSpeck) return sceneSpeck;

    const frontDrawing = roomFrame.querySelector(`svg[data-room-layer="${currentRoomId()}"].room-front`);
    if (!frontDrawing) return null;
    const ellipse = document.createElementNS(SVG_NAMESPACE, 'ellipse');
    ellipse.setAttribute('cx', String(roomPoint.x));
    ellipse.setAttribute('cy', String(roomPoint.y));
    ellipse.setAttribute('rx', String(radiusX));
    ellipse.setAttribute('ry', String(radiusY));
    ellipse.setAttribute('fill', color);
    frontDrawing.appendChild(ellipse);
    return ellipse;
  }

  /** Quelques étincelles (ou spores, ou gouttes) qui jaillissent vers le haut depuis un point, puis s'effacent. */
  function sprinkle(roomPoint, colors, count = 6, spread = 24) {
    if (reducedMotion()) return;
    for (let index = 0; index < count; index++) {
      const speck = addSpeck(roomPoint, { radiusX: randomBetween(2, 4), color: colors[index % colors.length] });
      if (!speck) return;
      scene.to(speck, {
        x: randomBetween(-spread, spread),
        y: randomBetween(-spread * 1.6, -spread * 0.4),
        opacity: 0,
        duration: randomBetween(0.6, 1),
        ease: 'power2.out',
        onComplete: () => speck.remove(),
      });
    }
  }

  /** L'eau qui sort de la pomme de l'arrosoir et tombe sur l'herbe devant lui. */
  function pourWater(rosePoint) {
    for (let index = 0; index < 12; index++) {
      const isLightDrop = index % 3 === 0;
      const drop = addSpeck(rosePoint, { radiusX: 2.6, radiusY: 4, color: isLightDrop ? '#8fd3f4' : '#5fb2e0' });
      if (!drop) return;
      scene.fromTo(drop,
        { x: 0, y: 0, opacity: 0.95 },
        {
          x: randomBetween(8, 22),
          y: randomBetween(26, 34),
          opacity: 0,
          delay: index * 0.08,
          duration: 0.5,
          ease: 'power1.in',
          onComplete: () => drop.remove(),
        });
    }
  }

  /**
   * L'arrosoir bascule sur le coin avant de sa base (il reste au sol), verse, oscille un peu en versant, puis se redresse.
   * @returns une promesse résolue quand il est redressé
   */
  function tipWateringCan(canElement) {
    if (!canElement || reducedMotion()) return Promise.resolve();

    const canBody = movingParts(canElement);
    const pivot = `${WATERING_CAN_PIVOT.x} ${WATERING_CAN_PIVOT.y}`;
    // où se trouve la pomme une fois l'arrosoir penché (rotation de son décalage autour du pivot)
    const tiltRadians = (WATERING_CAN_TILT_DEGREES * Math.PI) / 180;
    const rosePoint = {
      x: WATERING_CAN_PIVOT.x + WATERING_CAN_ROSE_OFFSET.x * Math.cos(tiltRadians) - WATERING_CAN_ROSE_OFFSET.y * Math.sin(tiltRadians),
      y: WATERING_CAN_PIVOT.y + WATERING_CAN_ROSE_OFFSET.x * Math.sin(tiltRadians) + WATERING_CAN_ROSE_OFFSET.y * Math.cos(tiltRadians),
    };

    scene.kill(canBody);
    return new Promise((resolve) => {
      const returnToRest = () => {
        scene.set(canBody, { clearProps: 'transform' });
        resolve();
      };
      scene.timeline(canBody, { onComplete: returnToRest })
        .to({ rotation: WATERING_CAN_TILT_DEGREES, svgOrigin: pivot, duration: 0.45, ease: 'power2.out' })
        .call(() => pourWater(rosePoint))
        .to({ rotation: WATERING_CAN_TILT_DEGREES + 3, svgOrigin: pivot, duration: 0.35, yoyo: true, repeat: 3, ease: 'sine.inOut' })
        .to({ rotation: 0, svgOrigin: pivot, duration: 0.4, ease: 'power2.inOut' });
    });
  }

  /**
   * Des fleurs touchées ou arrosées se balancent plus vite quelques instants, chacune sur son pied.
   * (Pour une pièce en SVG, c'est une animation CSS sur le pied de la tige : une rotation JavaScript ajoutée par-dessus
   * tournerait autour d'un autre point et ferait glisser la fleur.)
   */
  function nudgePlants(plantElements) {
    if (reducedMotion()) return;
    [...plantElements].forEach((plantElement, index) => {
      const delayInSeconds = index * 0.05;
      const nudgedInScene = scene.nudgePlant(plantElement, delayInSeconds);
      if (nudgedInScene) return;
      plantElement.style.setProperty('--nd', `${delayInSeconds}s`);
      plantElement.classList.remove('is-nudged');
      void plantElement.getBoundingClientRect();          // relance l'animation CSS même si la classe était déjà là
      plantElement.classList.add('is-nudged');
      setTimeout(() => plantElement.classList.remove('is-nudged'), 1300 + index * 50);
    });
  }

  return { moveOnItsBase, sprinkle, tipWateringCan, nudgePlants };
}
