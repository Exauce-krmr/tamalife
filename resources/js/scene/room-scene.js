// Une pièce dessinée par PixiJS : son calque du fond (derrière le compagnon) et son calque de devant (par-dessus lui).
//
// Comment la pièce est construite
//   On parcourt les dessins SVG de la pièce dans l'ordre où ils sont écrits (l'ordre décide de ce qui passe devant).
//   - Un dessin qui peut bouger devient un NŒUD à lui seul : un objet qui a un id, une partie qui se balance, un battant de porte,
//     un couvercle, le poisson. Le jeu l'animera par scene/objects.js.
//   - Un groupe qui CONTIENT quelque chose qui bouge est ouvert : chacun de ses enfants est traité à son tour.
//   - Tout le reste est dessiné d'un seul tenant, en une image.
//
// Ce que la pièce gère ensuite
//   - la vie ambiante (scene/ambient.js) ;
//   - la lueur des objets qui appellent (scene/highlight.js), d'après les classes posées par room/zones.js ;
//   - la lumière de l'heure : le voile de la nuit, l'assombrissement du premier plan, le ciel, le soleil et la lune redessinés ;
//   - les petits effets (gouttes, étincelles) et les dessins ajoutés par le code (le tas de la gamelle) ;
//   - la libération de tout ce qu'elle a créé quand on la quitte.
import gsap from 'gsap';
import { Container, Sprite, Graphics, ColorMatrixFilter, Color } from 'pixi.js';
import { rasterizeDrawing, roomBoxOf, frozenDefinitionsOf, elementToRoomMatrix, DRAWING_MARGIN } from './rasterize.js';
import { registerNode, forgetNode, nodeOf, setPivot, sceneInfoOf, drawingPointToRoom } from './objects.js';
import { AMBIENT_SELECTOR, ambientMotionOf, startAmbientMotion } from './ambient.js';
import { LIGHT_CLASSES, setNodeLight } from './highlight.js';
import { reducedMotion } from '../shared/motion.js';

const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;

/** Les dessins qui bougent : chacun devient un nœud à lui seul. */
const MOVING_DRAWINGS = `${AMBIENT_SELECTOR}, .hinged, .room-tint, [class*="-lid"], [class*="-body"], .gar-fish, .gar-ripples`;

/** Les éléments qui décrivent des dessins sans en être (ils sont joints à chaque image par rasterize.js). */
const DEFINITION_TAGS = ['defs', 'title', 'clipPath'];

/** Les dessins qui suivent l'heure (daylight.js) : ciel, soleil, lune, étoiles, collines. Ils sont redessinés régulièrement. */
const FOLLOWS_DAYLIGHT = /room-(sun|moon|star|hill|sky)|sun-core|-sky\)/;

function isFloorShadow(element) {
  return element.tagName === 'ellipse' && element.getAttribute('fill') === '#000';
}

/** Un id de dessin (pas celui d'un dégradé ou d'un masque, rangés dans <defs>). */
const DRAWING_WITH_ID = '[id]:not(defs *):not(clipPath):not(linearGradient):not(radialGradient):not(pattern)';

/**
 * Faut-il ouvrir ce groupe et traiter ses enfants un par un ?
 * Oui s'il contient quelque chose qui bouge ou un objet nommé, ou s'il est lui-même un objet posé sur son ombre
 * (l'ombre doit rester au sol quand l'objet bouge : room/shadow.js).
 */
function mustOpenGroup(element) {
  if (element.tagName !== 'g') return false;
  if (element.matches(MOVING_DRAWINGS)) return false;
  const containsMovingPart = element.querySelector(`${MOVING_DRAWINGS}, ${DRAWING_WITH_ID}`) !== null;
  const isObjectOnItsShadow = Boolean(element.id) && [...element.children].some(isFloorShadow);
  return containsMovingPart || isObjectOnItsShadow;
}

function isDrawableChild(element) {
  return !DEFINITION_TAGS.includes(element.tagName);
}

class RoomScene {
  /**
   * @param roomDrawings  { back, front } : les SVG de la pièce
   * @param stageLayers   { back, front } : les conteneurs de la scène où la poser (scene/stage.js)
   * @param pixelScale    pixels de l'écran par unité de pièce
   * @param canBlur       faux avec le rendu Canvas 2D (pas de flou, pas de masque)
   */
  constructor(roomDrawings, stageLayers, pixelScale, canBlur) {
    this.roomDrawings = roomDrawings;
    this.stageLayers = stageLayers;
    this.pixelScale = pixelScale;
    this.canBlur = canBlur;

    this.layers = { back: new Container(), front: new Container() };
    this.effectsLayer = new Container();
    this.createdTextures = [];
    this.ambientTimelines = [];
    this.mutationObservers = [];
    this.lightStateByNode = new Map();
    this.drawingsFollowingDaylight = [];
    this.nightTint = null;
    this.nightTintElement = null;
    this.isRedrawingDaylight = false;
  }

  // ---- Construction ----

  async build() {
    for (const side of ['back', 'front']) {
      const roomDrawing = this.roomDrawings[side];
      if (!roomDrawing) continue;
      const frozenDefinitions = frozenDefinitionsOf(roomDrawing);
      for (const childElement of roomDrawing.children) {
        if (isDrawableChild(childElement)) await this.addDrawing(childElement, roomDrawing, this.layers[side], frozenDefinitions);
      }
      this.stageLayers[side].addChild(this.layers[side]);
      this.followLightClasses(roomDrawing);
    }
    this.layers.front.addChild(this.effectsLayer);
    this.refreshDaylight();
  }

  /** Ajoute un dessin à la scène : un groupe ouvert, ou un nœud dessiné d'un seul tenant. */
  async addDrawing(element, roomDrawing, parentContainer, frozenDefinitions) {
    if (mustOpenGroup(element)) return this.addOpenedGroup(element, roomDrawing, parentContainer, frozenDefinitions);
    return this.addDrawnNode(element, roomDrawing, parentContainer, frozenDefinitions);
  }

  createNodeFor(element, roomDrawing, parentContainer) {
    const node = new Container();
    parentContainer.addChild(node);
    registerNode(element, node);
    if (element.parentNode !== roomDrawing) {
      sceneInfoOf(node).parentToRoomMatrix = elementToRoomMatrix(element.parentNode, roomDrawing);
    }
    return node;
  }

  async addOpenedGroup(groupElement, roomDrawing, parentContainer, frozenDefinitions) {
    const groupNode = this.createNodeFor(groupElement, roomDrawing, parentContainer);
    setPivot(groupNode, 0, 0);

    // Un groupe masqué (une fenêtre) : ses parties restent dans la vitre, même quand les nuages dérivent.
    if (groupElement.getAttribute('clip-path')) {
      sceneInfoOf(groupNode).isInsideClip = true;
      if (this.canBlur) await this.applyClipMask(groupElement, roomDrawing, groupNode, frozenDefinitions);
    }

    for (const childElement of groupElement.children) {
      if (isDrawableChild(childElement)) await this.addDrawing(childElement, roomDrawing, groupNode, frozenDefinitions);
    }
    return groupNode;
  }

  async applyClipMask(groupElement, roomDrawing, groupNode, frozenDefinitions) {
    const maskDrawing = await rasterizeDrawing(groupElement, roomDrawing, roomBoxOf(groupElement, roomDrawing), this.pixelScale,
      { clipOnly: true, frozenDefinitions });
    if (!maskDrawing) return;
    this.createdTextures.push(maskDrawing.texture);
    const maskSprite = this.createSprite(maskDrawing);
    groupNode.addChild(maskSprite);
    groupNode.mask = maskSprite;
  }

  async addDrawnNode(element, roomDrawing, parentContainer, frozenDefinitions) {
    const node = this.createNodeFor(element, roomDrawing, parentContainer);

    if (element.matches('.room-tint')) {
      this.createNightTint(element, node);
      return node;
    }

    const rasterizedDrawing = await rasterizeDrawing(element, roomDrawing, roomBoxOf(element, roomDrawing), this.pixelScale,
      { frozenDefinitions });
    if (rasterizedDrawing) {
      this.createdTextures.push(rasterizedDrawing.texture);
      const drawingSprite = this.createSprite(rasterizedDrawing);
      node.addChild(drawingSprite);
      sceneInfoOf(node).drawingBox = withoutMargin(rasterizedDrawing.roomBox);
      if (FOLLOWS_DAYLIGHT.test(element.outerHTML)) {
        this.drawingsFollowingDaylight.push({ element, roomDrawing, drawingSprite });
      }
    }

    this.startAmbientMotionIfAny(element, node, parentContainer, rasterizedDrawing?.roomBox);
    return node;
  }

  createSprite(rasterizedDrawing) {
    const sprite = new Sprite(rasterizedDrawing.texture);
    placeSpriteOnBox(sprite, rasterizedDrawing.roomBox);
    return sprite;
  }

  startAmbientMotionIfAny(element, node, parentContainer, drawingRoomBox) {
    const ambientMotion = ambientMotionOf(element);
    // Sans masque (Canvas 2D), ce qui bougerait dans une fenêtre en déborderait : cela reste immobile.
    const wouldLeaveItsWindow = !this.canBlur && sceneInfoOf(parentContainer).isInsideClip;
    if (ambientMotion && !reducedMotion() && !wouldLeaveItsWindow) {
      this.ambientTimelines.push(startAmbientMotion(node, ambientMotion, drawingRoomBox));
    } else {
      setPivot(node, 0, 0);
    }
  }

  // ---- Lueur des objets ----

  /** room/zones.js allume un objet en posant une classe sur son dessin : la scène suit ces classes. */
  followLightClasses(roomDrawing) {
    const mutationObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) this.updateLightOf(mutation.target);
    });
    mutationObserver.observe(roomDrawing, { attributes: true, attributeFilter: ['class'], subtree: true });
    this.mutationObservers.push(mutationObserver);
  }

  updateLightOf(drawingElement) {
    const node = nodeOf(drawingElement);
    if (!node) return;
    const isLit = LIGHT_CLASSES.some((className) => drawingElement.classList.contains(className));
    if (this.lightStateByNode.get(node) === isLit) return;
    this.lightStateByNode.set(node, isLit);
    const isHovered = drawingElement.classList.contains('is-lit');
    setNodeLight(node, isLit, { breathes: !isHovered, canBlur: this.canBlur });
  }

  // ---- Lumière de l'heure ----

  createNightTint(tintElement, node) {
    this.nightTintElement = tintElement;
    this.nightTint = new Graphics().rect(0, 0, ROOM_WIDTH, ROOM_HEIGHT).fill(0xffffff);
    this.nightTint.alpha = 0;
    node.addChild(this.nightTint);
  }

  /** Relit la lumière calculée par room/daylight.js : voile de la nuit, premier plan assombri, ciel et astres redessinés. */
  refreshDaylight() {
    this.redrawDrawingsFollowingDaylight();
    this.updateNightTint();
    this.updateForegroundDimming();
  }

  updateNightTint() {
    if (!this.nightTint) return;
    const computedStyle = getComputedStyle(this.nightTintElement);
    const tintIsAColor = computedStyle.fill.startsWith('rgb') || computedStyle.fill.startsWith('#');
    this.nightTint.tint = new Color(tintIsAColor ? computedStyle.fill : '#000').toNumber();
    this.nightTint.alpha = parseFloat(computedStyle.opacity) || 0;
  }

  /** La nuit, ce qui est devant le compagnon est un peu assombri, comme lui (classe is-dim posée par daylight.js). */
  updateForegroundDimming() {
    const frontDrawing = this.roomDrawings.front;
    const isDimmed = frontDrawing?.classList.contains('is-dim');
    if (!isDimmed) {
      this.layers.front.filters = [];
      return;
    }
    const brightness = parseFloat(getComputedStyle(frontDrawing).getPropertyValue('--room-actor-brightness')) || 0.85;
    const brightnessFilter = new ColorMatrixFilter();
    brightnessFilter.brightness(brightness, false);
    this.layers.front.filters = [brightnessFilter];
  }

  async redrawDrawingsFollowingDaylight() {
    if (this.isRedrawingDaylight || this.drawingsFollowingDaylight.length === 0) return;
    this.isRedrawingDaylight = true;
    const frozenDefinitionsByDrawing = new Map();

    for (const { element, roomDrawing, drawingSprite } of this.drawingsFollowingDaylight) {
      if (drawingSprite.destroyed) continue;
      if (!frozenDefinitionsByDrawing.has(roomDrawing)) frozenDefinitionsByDrawing.set(roomDrawing, frozenDefinitionsOf(roomDrawing));

      const redrawnDrawing = await rasterizeDrawing(element, roomDrawing, roomBoxOf(element, roomDrawing), this.pixelScale,
        { frozenDefinitions: frozenDefinitionsByDrawing.get(roomDrawing) });
      // la pièce a pu être quittée pendant le dessin
      if (!redrawnDrawing || drawingSprite.destroyed) {
        redrawnDrawing?.texture.destroy(true);
        continue;
      }
      const previousTexture = drawingSprite.texture;
      drawingSprite.texture = redrawnDrawing.texture;
      placeSpriteOnBox(drawingSprite, redrawnDrawing.roomBox);
      this.createdTextures.splice(this.createdTextures.indexOf(previousTexture), 1, redrawnDrawing.texture);
      previousTexture.destroy(true);
    }
    this.isRedrawingDaylight = false;
  }

  // ---- Effets et dessins ajoutés ----

  /**
   * Une goutte ou une étincelle dans le calque de devant, en (x, y) unités de pièce.
   * Elle s'anime par scene/objects.js comme un objet, et disparaît avec `remove()`.
   */
  addSpeck({ x, y, r = 3, rx = r, ry = r, fill = '#fff', stroke = null, width = 1.6 }) {
    const speck = new Graphics().ellipse(0, 0, rx, ry);
    if (stroke) speck.stroke({ color: stroke, width });
    else speck.fill(fill);
    setPivot(speck, 0, 0);
    speck.position.set(x, y);
    sceneInfoOf(speck).restPosition = { x, y };
    speck.remove = () => speck.destroy();
    this.effectsLayer.addChild(speck);
    return speck;
  }

  /**
   * Un dessin que le code vient d'ajouter ou de changer (le tas de nourriture de la gamelle) : un nœud à lui, sous le groupe
   * dessiné le plus proche, avec son pivot à l'origine de son repère (le bord de la gamelle).
   */
  async adoptDrawing(drawingElement) {
    const roomDrawing = drawingElement.ownerSVGElement;
    let side = null;
    if (roomDrawing === this.roomDrawings.back) side = 'back';
    if (roomDrawing === this.roomDrawings.front) side = 'front';
    if (!side) return null;

    const previousNode = nodeOf(drawingElement);
    if (previousNode) {
      forgetNode(drawingElement);
      previousNode.destroy({ children: true });
    }

    let ancestor = drawingElement.parentNode;
    while (ancestor && ancestor !== roomDrawing && !nodeOf(ancestor)) ancestor = ancestor.parentNode;
    const parentContainer = nodeOf(ancestor) ?? this.layers[side];

    const node = await this.addDrawnNode(drawingElement, roomDrawing, parentContainer, frozenDefinitionsOf(roomDrawing));
    setPivot(node, ...drawingPointToRoom(node, 0, 0));
    return node;
  }

  // ---- Libération ----

  destroy() {
    this.mutationObservers.forEach((mutationObserver) => mutationObserver.disconnect());
    // Une animation encore en cours ne doit pas toucher un nœud libéré.
    for (const layer of [this.layers.back, this.layers.front]) gsap.killTweensOf(allNodesUnder(layer));
    this.ambientTimelines.forEach((ambientTimeline) => ambientTimeline.kill());
    for (const side of ['back', 'front']) {
      this.roomDrawings[side]?.querySelectorAll('*').forEach(forgetNode);
    }
    this.layers.back.destroy({ children: true });
    this.layers.front.destroy({ children: true });
    this.createdTextures.forEach((texture) => texture.destroy(true));
  }
}

function placeSpriteOnBox(sprite, roomBox) {
  sprite.position.set(roomBox.x, roomBox.y);
  sprite.width = roomBox.width;
  sprite.height = roomBox.height;
}

function withoutMargin(roomBox) {
  return {
    x: roomBox.x + DRAWING_MARGIN,
    y: roomBox.y + DRAWING_MARGIN,
    width: roomBox.width - DRAWING_MARGIN * 2,
    height: roomBox.height - DRAWING_MARGIN * 2,
  };
}

function allNodesUnder(rootContainer) {
  const nodes = [];
  const collect = (container) => {
    nodes.push(container);
    container.children?.forEach(collect);
  };
  collect(rootContainer);
  return nodes;
}

/**
 * Construit la scène d'une pièce et la renvoie, prête à être affichée.
 * @returns RoomScene : refreshDaylight(), addSpeck(), adoptDrawing(), destroy()
 */
export async function buildRoomScene(roomDrawings, stageLayers, pixelScale, { canBlur = true } = {}) {
  const roomScene = new RoomScene(roomDrawings, stageLayers, pixelScale, canBlur);
  await roomScene.build();
  return roomScene;
}
