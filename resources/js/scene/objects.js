// Les objets des pièces dessinés par PixiJS, et la SEULE façon dont le jeu les anime.
//
// Le code du jeu continue de désigner un objet par son dessin (`#play-horse`, un battant de porte…). Ce module retrouve le nœud
// PixiJS qui le montre (`nodeOf`) et traduit les mots habituels de GSAP sur SVG vers ce nœud :
//   x, y          déplacement depuis la place de repos (en unités de pièce)
//   rotation      en degrés ; scaleX, scaleY, skewX, skewY, scale, opacity
//   svgOrigin     "x y" : le point autour duquel l'objet tourne, dans le repère de son dessin
//   clearProps    à la fin : l'objet revient à sa place de repos
// Quand la pièce est encore dessinée en SVG (aucun nœud), les mêmes fonctions animent le SVG : l'appelant n'a pas à le savoir.
//
// Chaque nœud vit en unités de pièce. Sa place de repos est aussi son pivot : tourner autour d'un point revient à y mettre le pivot.
// Les informations propres à la scène sont rangées dans `node.sceneInfo` (voir `sceneInfoOf`).
import gsap from 'gsap';
import { PixiPlugin } from 'gsap/PixiPlugin';
import { Container, Graphics, Point, VERSION, ColorMatrixFilter, BlurFilter } from 'pixi.js';

gsap.registerPlugin(PixiPlugin);
// Le plugin ne lit que ces classes : importer tout PixiJS mettrait la bibliothèque entière dans le paquet du jeu.
PixiPlugin.registerPIXI({ VERSION, Graphics, filters: { ColorMatrixFilter, BlurFilter } });

const nodeByDrawing = new WeakMap();

/**
 * Les informations de la scène sur un nœud :
 *   restPosition         sa place de repos (= son pivot), en unités de pièce
 *   parentToRoomMatrix   du repère du groupe de son dessin vers les unités de pièce (null : le dessin est directement dans la pièce)
 *   drawingBox           le rectangle du dessin lui-même, sans la marge de sa texture
 *   ambientTimeline      sa vie ambiante (un balancement…), mise en pause quand le code le déplace
 *   isInsideClip         il est dans un groupe masqué (une fenêtre)
 */
export function sceneInfoOf(node) {
  node.sceneInfo ??= { restPosition: null, parentToRoomMatrix: null, drawingBox: null, ambientTimeline: null, isInsideClip: false };
  return node.sceneInfo;
}

export function registerNode(drawingElement, node) {
  nodeByDrawing.set(drawingElement, node);
  node.label = drawingElement.id || drawingElement.getAttribute?.('class') || node.label;
}

export function forgetNode(drawingElement) {
  nodeByDrawing.delete(drawingElement);
}

/** Le nœud qui montre ce dessin, ou le nœud lui-même, ou null si la pièce n'est pas dessinée par la scène. */
export function nodeOf(target) {
  if (!target) return null;
  if (target instanceof Container) return target;
  return nodeByDrawing.get(target) ?? null;
}

export function isDrawnByScene(drawingElement) {
  return nodeOf(drawingElement) !== null;
}

/** Un point du repère du dessin (celui qu'utilise le code du jeu) en unités de pièce. */
export function drawingPointToRoom(node, x, y) {
  const matrix = sceneInfoOf(node).parentToRoomMatrix;
  if (!matrix) return [x, y];
  return [matrix.a * x + matrix.c * y + matrix.e, matrix.b * x + matrix.d * y + matrix.f];
}

/** Met le pivot du nœud sur un point de la pièce sans déplacer ce qu'il montre. */
export function setPivot(node, roomX, roomY) {
  node.pivot.set(roomX, roomY);
  node.position.set(roomX, roomY);
  sceneInfoOf(node).restPosition = { x: roomX, y: roomY };
}

function restPositionOf(node) {
  return sceneInfoOf(node).restPosition ?? { x: node.pivot.x, y: node.pivot.y };
}

/** Ramène le nœud à son repos : ni rotation, ni échelle, ni inclinaison, à sa place. */
export function resetToRest(node) {
  // Une animation peut se terminer après que sa pièce a été quittée et libérée.
  if (node.destroyed) return;
  const restPosition = restPositionOf(node);
  node.rotation = 0;
  node.scale.set(1, 1);
  node.skew.set(0, 0);
  node.alpha = 1;
  node.position.set(restPosition.x, restPosition.y);
}

// ---- Traduction des mots de GSAP sur SVG vers un nœud ----

const TRANSFORM_PROPERTIES = ['rotation', 'scaleX', 'scaleY', 'skewX', 'skewY'];

/**
 * Traduit des paramètres GSAP écrits pour du SVG en paramètres pour UN nœud.
 * `isLastNode` : quand une animation vise plusieurs nœuds, ses rappels (onComplete…) ne doivent partir qu'une fois, avec le dernier.
 */
function translateTweenVars(node, svgTweenVars = {}, isLastNode = true) {
  const tweenVars = { ...svgTweenVars };
  const pixiProperties = {};

  const rotationOrigin = tweenVars.svgOrigin;
  delete tweenVars.svgOrigin;
  delete tweenVars.transformOrigin;
  delete tweenVars.overwrite;
  if (rotationOrigin) {
    const [originX, originY] = String(rotationOrigin).split(' ').map(Number);
    setPivot(node, ...drawingPointToRoom(node, originX, originY));
  }

  const restPosition = restPositionOf(node);
  if ('x' in tweenVars) {
    pixiProperties.x = restPosition.x + tweenVars.x;
    delete tweenVars.x;
  }
  if ('y' in tweenVars) {
    pixiProperties.y = restPosition.y + tweenVars.y;
    delete tweenVars.y;
  }
  for (const property of TRANSFORM_PROPERTIES) {
    if (property in tweenVars) {
      pixiProperties[property] = tweenVars[property];
      delete tweenVars[property];
    }
  }
  if ('scale' in tweenVars) {
    pixiProperties.scaleX = tweenVars.scale;
    pixiProperties.scaleY = tweenVars.scale;
    delete tweenVars.scale;
  }
  if ('opacity' in tweenVars) {
    pixiProperties.alpha = tweenVars.opacity;
    delete tweenVars.opacity;
  }

  const shouldReturnToRest = Boolean(tweenVars.clearProps);
  delete tweenVars.clearProps;
  const callerOnComplete = tweenVars.onComplete;
  if (!isLastNode) {
    delete tweenVars.onComplete;
    delete tweenVars.onStart;
    delete tweenVars.onUpdate;
  }
  if (shouldReturnToRest || (!isLastNode && callerOnComplete)) {
    tweenVars.onComplete = function onComplete(...callbackArguments) {
      if (shouldReturnToRest) resetToRest(node);
      if (isLastNode && callerOnComplete) return callerOnComplete.apply(this, callbackArguments);
      return undefined;
    };
  }

  if (Object.keys(pixiProperties).length > 0) tweenVars.pixi = pixiProperties;
  return tweenVars;
}

function toArray(targets) {
  if (Array.isArray(targets) || targets instanceof NodeList) return [...targets];
  return [targets];
}

/** Les nœuds des cibles si la scène les dessine TOUTES, sinon null (GSAP anime alors le SVG lui-même). */
function nodesOfAll(targets) {
  const nodes = toArray(targets).map(nodeOf);
  const allDrawn = nodes.length > 0 && nodes.every((node) => node !== null);
  return allDrawn ? nodes : null;
}

/** Une animation par nœud (chacun a sa propre place de repos) ; renvoie la dernière. */
function tweenEachNode(nodes, createTween) {
  let lastTween = null;
  nodes.forEach((node, index) => {
    lastTween = createTween(node, index === nodes.length - 1);
  });
  return lastTween;
}

export function fromTo(targets, fromVars, toVars) {
  const nodes = nodesOfAll(targets);
  if (!nodes) return gsap.fromTo(targets, fromVars, toVars);
  return tweenEachNode(nodes, (node, isLastNode) =>
    gsap.fromTo(node, translateTweenVars(node, fromVars, false), translateTweenVars(node, toVars, isLastNode)));
}

export function to(targets, toVars) {
  const nodes = nodesOfAll(targets);
  if (!nodes) return gsap.to(targets, toVars);
  return tweenEachNode(nodes, (node, isLastNode) => gsap.to(node, translateTweenVars(node, toVars, isLastNode)));
}

export function set(targets, setVars) {
  const nodes = nodesOfAll(targets);
  if (!nodes) return gsap.set(targets, setVars);
  if (setVars.clearProps) {
    nodes.forEach(resetToRest);
    return null;
  }
  return tweenEachNode(nodes, (node) => gsap.set(node, translateTweenVars(node, setVars)));
}

export function kill(targets) {
  gsap.killTweensOf(nodesOfAll(targets) ?? targets);
}

export function isTweening(target) {
  return gsap.isTweening(nodeOf(target) ?? target);
}

/**
 * Une suite d'étapes sur les mêmes cibles (l'arrosoir qui bascule, verse puis se redresse), avec les mots de GSAP sur SVG.
 * Exemple : timeline(body, { onComplete }).to({ rotation: 22, svgOrigin: '674 580', duration: 0.45 }).call(pour).to({ rotation: 0 })
 */
export function timeline(targets, timelineVars) {
  const nodes = nodesOfAll(targets);
  const gsapTimeline = gsap.timeline(timelineVars);
  const steps = {
    to(stepVars) {
      if (!nodes) {
        gsapTimeline.to(targets, stepVars);
        return steps;
      }
      nodes.forEach((node, index) => {
        // Le premier nœud ouvre l'étape, les suivants démarrent en même temps que lui ('<').
        const position = index === 0 ? undefined : '<';
        gsapTimeline.to(node, translateTweenVars(node, stepVars), position);
      });
      return steps;
    },
    call(callback) {
      gsapTimeline.call(callback);
      return steps;
    },
  };
  return steps;
}

// ---- Poses calculées par le code, vie ambiante ----

/**
 * Pose un dessin à l'instant (le code qui calcule une pose à chaque image : le poisson, la balançoire).
 * `origin` : [x, y] dans le repère du dessin. Renvoie false si la scène ne dessine pas cette pièce (l'appelant écrit alors le SVG).
 */
export function placeDrawing(drawingElement, { x = 0, y = 0, rotation = 0, scaleX = 1, origin = null } = {}) {
  const node = nodeOf(drawingElement);
  if (!node) return false;
  if (origin) setPivot(node, ...drawingPointToRoom(node, origin[0], origin[1]));
  const restPosition = restPositionOf(node);
  node.position.set(restPosition.x + x, restPosition.y + y);
  node.angle = rotation;
  node.scale.x = scaleX;
  return true;
}

/** Le code prend la main sur un dessin : sa vie ambiante se met en pause et il revient au repos. */
export function holdDrawing(drawingElement) {
  const node = nodeOf(drawingElement);
  if (!node) return false;
  sceneInfoOf(node).ambientTimeline?.pause();
  gsap.killTweensOf(node);
  resetToRest(node);
  return true;
}

/** …puis la lui rend. */
export function releaseDrawing(drawingElement) {
  const node = nodeOf(drawingElement);
  if (!node) return false;
  resetToRest(node);
  sceneInfoOf(node).ambientTimeline?.resume();
  return true;
}

/** Une plante touchée ou arrosée : quelques balancements plus vifs sur son pied, puis son balancement lent reprend. */
export function nudgePlant(drawingElement, delayInSeconds = 0) {
  const node = nodeOf(drawingElement);
  if (!node) return false;
  const ambientTimeline = sceneInfoOf(node).ambientTimeline;
  ambientTimeline?.pause();
  gsap.timeline({ delay: delayInSeconds, repeat: 1, onComplete: () => ambientTimeline?.resume() })
    .to(node, { pixi: { rotation: -6 }, duration: 0.15, ease: 'sine.inOut' })
    .to(node, { pixi: { rotation: 6 }, duration: 0.3, ease: 'sine.inOut' })
    .to(node, { pixi: { rotation: 0 }, duration: 0.15, ease: 'sine.inOut' });
  return true;
}

export function hideDrawing(drawingElement) {
  const node = nodeOf(drawingElement);
  if (!node) return false;
  node.visible = false;
  return true;
}

// ---- Dessins ajoutés par le code (le tas de nourriture versé dans la gamelle) ----

let addDrawingToScene = null;

/** La pièce affichée indique comment elle accueille un dessin ajouté (null quand la pièce est dessinée en SVG). */
export function setDrawingAdopter(adopter) {
  addDrawingToScene = adopter;
}

/** Dessine (à nouveau) un dessin que le code vient d'ajouter ou de changer. Renvoie son nœud, ou null. */
export async function adoptDrawing(drawingElement) {
  if (!addDrawingToScene) return null;
  return addDrawingToScene(drawingElement);
}

// ---- Mesures (pour les tests navigateur : window.__tamaScene) ----

function stageLayerOf(node) {
  let ancestor = node;
  while (ancestor && !ancestor.sceneCanvas) ancestor = ancestor.parent;
  return ancestor;
}

/** Où un dessin est montré à l'écran (pixels CSS, comme getBoundingClientRect), ou null si la scène ne le dessine pas. */
export function screenRectOf(drawingElement) {
  const node = nodeOf(drawingElement);
  if (!node || node.destroyed) return null;
  const stageLayer = stageLayerOf(node);
  if (!stageLayer) return null;

  const canvasRect = stageLayer.sceneCanvas.getBoundingClientRect();
  let bounds = node.getBounds();
  const drawingBox = sceneInfoOf(node).drawingBox;
  if (drawingBox) {
    // le dessin lui-même, sans la marge de sa texture, là où il est montré maintenant (tourné, incliné…)
    const corners = [
      [drawingBox.x, drawingBox.y],
      [drawingBox.x + drawingBox.width, drawingBox.y],
      [drawingBox.x, drawingBox.y + drawingBox.height],
      [drawingBox.x + drawingBox.width, drawingBox.y + drawingBox.height],
    ].map(([x, y]) => node.toGlobal(new Point(x, y)));
    const xs = corners.map((corner) => corner.x);
    const ys = corners.map((corner) => corner.y);
    bounds = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  }

  const restPosition = restPositionOf(node);
  const ambientTimeline = sceneInfoOf(node).ambientTimeline;
  return {
    left: canvasRect.left + bounds.x,
    top: canvasRect.top + bounds.y,
    width: bounds.width,
    height: bounds.height,
    right: canvasRect.left + bounds.x + bounds.width,
    bottom: canvasRect.top + bounds.y + bounds.height,
    held: ambientTimeline ? ambientTimeline.paused() : false,
    rotation: node.angle,
    x: node.position.x - restPosition.x,
    y: node.position.y - restPosition.y,
  };
}

/** Un point d'un dessin (dans son repère) là où la scène le montre maintenant, en unités de pièce ; null hors scène. */
export function roomPointOf(drawingElement, x, y) {
  const node = nodeOf(drawingElement);
  if (!node || node.destroyed) return null;
  const stageLayer = stageLayerOf(node);
  if (!stageLayer) return null;
  const globalPoint = node.toGlobal(new Point(...drawingPointToRoom(node, x, y)));
  const roomPoint = stageLayer.toLocal(globalPoint);
  return { x: roomPoint.x, y: roomPoint.y };
}
