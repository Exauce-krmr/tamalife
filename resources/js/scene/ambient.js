// La vie ambiante des pièces : ce qui se balance, dérive ou voltige tout seul, lentement (feuilles, arbre, rideaux, nuages,
// papillon, balançoire au repos, nénuphar, vapeur, cheval à bascule). Ce tableau remplace, pour les pièces dessinées par la
// scène, les animations CSS de app.css.
//
// Chaque entrée associe une classe de dessin à une description :
//   origin   le point autour duquel il tourne, en unités de pièce ; 'box' = le milieu du bas de son propre dessin
//   duration durée d'un cycle, en secondes
//   delay    où le cycle commence (négatif : déjà en cours, comme en CSS) pour que deux plantes ne bougent pas ensemble
//   from     l'état au début du cycle
//   steps    [moment (0 à 1 du cycle), { rotation | skewX | x | y | alpha }] ; x et y sont des décalages depuis la place de repos
//   yoyo     le cycle va et vient (comme `alternate` en CSS)
// Avec « moins d'animations », rien de tout cela ne tourne : la pièce est simplement immobile.
import gsap from 'gsap';
import { setPivot, sceneInfoOf } from './objects.js';

function numberOr(text, fallback) {
  const parsed = parseFloat(text);
  return Number.isNaN(parsed) ? fallback : parsed;
}

/** Une feuille ou une fleur : chacune a son pied (--lo), sa durée (--ld), son décalage (--ldl) et son amplitude (--la). */
function describeLeafSway(leafElement) {
  const style = leafElement.style;
  const amplitude = numberOr(style.getPropertyValue('--la'), 4);
  const foot = (style.getPropertyValue('--lo') || '0 0').split(' ').map(parseFloat);
  return {
    origin: foot,
    duration: numberOr(style.getPropertyValue('--ld'), 8),
    delay: numberOr(style.getPropertyValue('--ldl'), 0),
    steps: [[0.3, { rotation: amplitude }], [0.58, { rotation: -0.55 * amplitude }], [0.82, { rotation: 0.3 * amplitude }], [1, { rotation: 0 }]],
  };
}

function describeTreeSway(treeElement) {
  const ownOrigin = treeElement.style.transformOrigin;
  const isInGarden = treeElement.closest('[data-room-layer="garden"]') !== null;
  return {
    origin: ownOrigin ? ownOrigin.split(' ').map(parseFloat) : [342, 282],
    duration: isInGarden ? 9 : 11,
    delay: -3,
    steps: [[0.35, { rotation: 1.8 }], [0.7, { rotation: -1.2 }], [1, { rotation: 0 }]],
  };
}

function describeSteam(steamElement) {
  const isSecondPuff = steamElement.classList.contains('steam-b');
  return {
    duration: isSecondPuff ? 5.4 : 4.6,
    delay: isSecondPuff ? -2.2 : 0,
    from: { y: 4, alpha: 0 },
    steps: [[0.3, { y: -2, alpha: 0.85 }], [1, { y: -16, alpha: 0 }]],
  };
}

const AMBIENT_MOTIONS = {
  'room-leaf': describeLeafSway,
  'room-tree': describeTreeSway,
  'room-curtain-l': () => ({
    origin: [290, 112], duration: 17, delay: -4,
    steps: [[0.2, { skewX: -1 }], [0.38, { skewX: -0.3 }], [0.62, { skewX: 0.7 }], [0.82, { skewX: -0.2 }], [1, { skewX: 0 }]],
  }),
  'room-curtain-r': () => ({
    origin: [510, 112], duration: 23, delay: -11,
    steps: [[0.24, { skewX: 0.8 }], [0.47, { skewX: 0.15 }], [0.71, { skewX: -0.9 }], [0.88, { skewX: -0.3 }], [1, { skewX: 0 }]],
  }),
  'room-clouds': () => ({ duration: 80, delay: -20, yoyo: true, from: { x: -10 }, steps: [[1, { x: 18 }]] }),
  'gar-flit': () => ({
    duration: 14,
    steps: [[0.2, { x: 60, y: -22 }], [0.45, { x: -30, y: -48 }], [0.7, { x: 40, y: -10 }], [1, { x: 0, y: 0 }]],
  }),
  // chaque corde de la balançoire tourne sur son nœud ; le siège suit leurs extrémités et reste à plat
  'gar-rope-l': () => ({ origin: [186, 224], duration: 6.5, from: { rotation: -2.5 }, steps: [[0.5, { rotation: 2.5 }], [1, { rotation: -2.5 }]] }),
  'gar-rope-r': () => ({ origin: [256, 222], duration: 6.5, from: { rotation: -2.5 }, steps: [[0.5, { rotation: 2.5 }], [1, { rotation: -2.5 }]] }),
  'gar-seat': () => ({ duration: 6.5, from: { x: 9 }, steps: [[0.25, { x: 0 }], [0.5, { x: -9 }], [0.75, { x: 0 }], [1, { x: 9 }]] }),
  'gar-lily': () => ({ duration: 7, yoyo: true, from: { x: -3 }, steps: [[1, { x: 3 }]] }),
  'kitchen-steam': describeSteam,
  'play-horse-body': () => ({ origin: 'box', duration: 6, from: { rotation: -2 }, steps: [[0.5, { rotation: 2 }], [1, { rotation: -2 }]] }),
};

/** Le sélecteur CSS de tous les dessins qui ont une vie ambiante. */
export const AMBIENT_SELECTOR = Object.keys(AMBIENT_MOTIONS).map((className) => `.${className}`).join(', ');

/** La description de la vie ambiante d'un dessin, ou null s'il n'en a pas. */
export function ambientMotionOf(drawingElement) {
  const className = Object.keys(AMBIENT_MOTIONS).find((name) => drawingElement.classList?.contains(name));
  return className ? AMBIENT_MOTIONS[className](drawingElement) : null;
}

/** Les mots GSAP d'une étape pour un nœud : x et y deviennent des positions absolues autour de sa place de repos. */
function stepToTweenVars(node, stepValues) {
  const restPosition = sceneInfoOf(node).restPosition;
  const pixiProperties = {};
  for (const [property, value] of Object.entries(stepValues)) {
    if (property === 'x') pixiProperties.x = restPosition.x + value;
    else if (property === 'y') pixiProperties.y = restPosition.y + value;
    else pixiProperties[property] = value;
  }
  return { pixi: pixiProperties };
}

/**
 * Lance la vie ambiante d'un nœud et renvoie sa timeline (à arrêter quand la pièce est libérée).
 * `drawingRoomBox` : le rectangle de son dessin, pour l'origine 'box'.
 */
export function startAmbientMotion(node, motion, drawingRoomBox) {
  const origin = motion.origin === 'box' && drawingRoomBox
    ? [drawingRoomBox.x + drawingRoomBox.width / 2, drawingRoomBox.y + drawingRoomBox.height - 8]
    : motion.origin ?? [0, 0];
  setPivot(node, origin[0], origin[1]);

  const ambientTimeline = gsap.timeline({ repeat: -1, yoyo: Boolean(motion.yoyo) });
  if (motion.from) ambientTimeline.set(node, stepToTweenVars(node, motion.from));
  let previousMoment = 0;
  for (const [moment, stepValues] of motion.steps) {
    ambientTimeline.to(node, { ...stepToTweenVars(node, stepValues), duration: (moment - previousMoment) * motion.duration, ease: 'sine.inOut' });
    previousMoment = moment;
  }

  // un délai négatif = le cycle est déjà en cours : on place la timeline au bon moment de son cycle
  const cycleDuration = motion.duration * (motion.yoyo ? 2 : 1);
  const elapsedInCycle = ((-(motion.delay ?? 0) % cycleDuration) + cycleDuration) % cycleDuration;
  ambientTimeline.progress(elapsedInCycle / cycleDuration);

  sceneInfoOf(node).ambientTimeline = ambientTimeline;
  return ambientTimeline;
}
