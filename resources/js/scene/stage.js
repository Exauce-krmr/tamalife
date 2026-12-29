// La scène de la maison : PixiJS dessine les pièces dans le cadre de la pièce (pages/game.blade.php), en deux calques autour du
// compagnon (qui, lui, est encore un SVG animé par GSAP) :
//   back   derrière le compagnon (murs, meubles, portes)          un canvas placé après les dessins du fond
//   front  par-dessus lui (les jouets, la gamelle, les plantes)   un canvas placé après les dessins de devant
//
// Les dessins Blade d'une pièce sont ses assets. Une fois la pièce construite, ils restent dans la page, invisibles (classe
// is-scene-source) : leurs positions servent aux zones touchables (room/zones.js) et au sol (room/floor.js).
// Une seule pièce est construite à la fois ; celle qu'on quitte est libérée.
//
// Repère : chaque pièce est un dessin de 800 × 600 montré comme le faisait le SVG (« xMidYMax slice ») : il remplit le cadre,
// centré horizontalement et calé en bas.
import gsap from 'gsap';
import { Application, Container, Ticker } from 'pixi.js';
import { buildRoomScene } from './room-scene.js';
import { setDrawingAdopter } from './objects.js';

/** Les pièces dessinées par la scène. Retirer une pièce de cette liste la fait dessiner de nouveau par son SVG. */
export const SCENE_ROOMS = ['bedroom', 'kitchen', 'playroom', 'garden'];

const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
const MAXIMUM_PIXEL_RATIO = 2;
const MAXIMUM_PIXEL_SCALE = 3;
const DAYLIGHT_REFRESH_MILLISECONDS = 20000;

// UNE horloge pour les deux canvas, à 30 images par seconde : le décor bouge lentement, un appareil modeste dessine deux fois moins.
Ticker.shared.maxFPS = 30;

/** Un WebGL calculé par le processeur (pas de carte graphique : SwiftShader, llvmpipe…) est plus lent que Canvas 2D. */
function hasOnlySoftwareWebGL() {
  try {
    const webgl = document.createElement('canvas').getContext('webgl');
    if (!webgl) return true;
    const debugInfo = webgl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = debugInfo ? webgl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : webgl.getParameter(webgl.RENDERER);
    webgl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|software|softpipe/i.test(String(rendererName));
  } catch {
    return true;
  }
}
const usesCanvasRenderer = hasOnlySoftwareWebGL();

function devicePixelRatio() {
  return Math.min(MAXIMUM_PIXEL_RATIO, window.devicePixelRatio || 1);
}

/** Crée une application PixiJS dont le canvas suit la taille du cadre, placé juste après `previousElement`. */
async function createLayerApplication(roomFrame, previousElement, layerClassName) {
  const application = new Application();
  await application.init({
    preference: usesCanvasRenderer ? 'canvas' : 'webgl',
    backgroundAlpha: 0,
    antialias: true,
    autoDensity: true,
    sharedTicker: true,
    resolution: devicePixelRatio(),
    resizeTo: roomFrame,
  });
  application.canvas.className = `stage-canvas ${layerClassName}`;
  application.canvas.setAttribute('aria-hidden', 'true');
  previousElement.after(application.canvas);

  const roomLayer = new Container();
  roomLayer.sceneCanvas = application.canvas;    // pour mesurer où un nœud est montré (scene/objects.js screenRectOf)
  application.stage.addChild(roomLayer);
  return { application, roomLayer };
}

export function createStage(roomFrame) {
  let backLayer = null;
  let frontLayer = null;
  let stageReady = null;
  let shownRoomId = null;
  let roomScene = null;
  let pixelScale = 0;
  let pendingRoomChange = Promise.resolve();

  function roomDrawingsOf(roomId) {
    return {
      back: roomFrame.querySelector(`svg.room-back[data-room-layer="${roomId}"]`),
      front: roomFrame.querySelector(`svg.room-front[data-room-layer="${roomId}"]`),
    };
  }

  function currentPixelScale() {
    const roomScale = Math.max(roomFrame.clientWidth / ROOM_WIDTH, roomFrame.clientHeight / ROOM_HEIGHT);
    return Math.min(MAXIMUM_PIXEL_SCALE, roomScale * devicePixelRatio());
  }

  /** Cale le dessin de 800 × 600 dans le cadre ; si la taille a beaucoup changé, la pièce est redessinée plus nette. */
  function fitRoomToFrame() {
    const roomScale = Math.max(roomFrame.clientWidth / ROOM_WIDTH, roomFrame.clientHeight / ROOM_HEIGHT);
    for (const { roomLayer } of [backLayer, frontLayer]) {
      roomLayer.scale.set(roomScale);
      roomLayer.position.set((roomFrame.clientWidth - ROOM_WIDTH * roomScale) / 2, roomFrame.clientHeight - ROOM_HEIGHT * roomScale);
    }
    const newPixelScale = currentPixelScale();
    const sharpnessChangedALot = roomScene && Math.abs(newPixelScale - pixelScale) / pixelScale > 0.25;
    if (sharpnessChangedALot) showRoom(shownRoomId, { rebuild: true });
  }

  /** Les deux canvas ne sont créés qu'à la première pièce dessinée par la scène. */
  function prepareStage() {
    stageReady ??= (async () => {
      const backDrawings = roomFrame.querySelectorAll('svg.room-back');
      const frontDrawings = roomFrame.querySelectorAll('svg.room-front');
      backLayer = await createLayerApplication(roomFrame, backDrawings[backDrawings.length - 1], 'stage-back');
      frontLayer = await createLayerApplication(roomFrame, frontDrawings[frontDrawings.length - 1], 'stage-front');
      backLayer.application.renderer.on('resize', fitRoomToFrame);
      const frameResizeObserver = new ResizeObserver(() => {
        backLayer.application.queueResize();
        frontLayer.application.queueResize();
      });
      frameResizeObserver.observe(roomFrame);
      fitRoomToFrame();
      setInterval(() => roomScene?.refreshDaylight(), DAYLIGHT_REFRESH_MILLISECONDS);
    })();
    return stageReady;
  }

  function releaseShownRoom() {
    setDrawingAdopter(null);
    if (!roomScene) return;
    roomScene.destroy();
    roomScene = null;
    for (const roomDrawing of Object.values(roomDrawingsOf(shownRoomId))) roomDrawing?.classList.remove('is-scene-source');
  }

  /** Les dessins sont lus au repos : aucun balancement CSS, aucune porte restée entrouverte par l'entrée du compagnon. */
  function freezeDrawings(roomDrawings) {
    for (const roomDrawing of Object.values(roomDrawings)) {
      if (!roomDrawing) continue;
      roomDrawing.classList.add('is-scene-still');
      roomDrawing.querySelectorAll('.hinged').forEach((doorLeaf) => gsap.set(doorLeaf, { clearProps: 'transform' }));
    }
  }

  function hideDrawingsShownByScene(roomDrawings) {
    for (const roomDrawing of Object.values(roomDrawings)) {
      if (!roomDrawing) continue;
      roomDrawing.classList.add('is-scene-source');
      roomDrawing.classList.remove('is-scene-still');
    }
  }

  /**
   * Montre une pièce : construite par la scène si elle est dans SCENE_ROOMS, sinon son SVG est montré comme avant.
   * Les changements de pièce sont faits l'un après l'autre (un changement rapide attend la fin du précédent).
   */
  function showRoom(roomId, { rebuild = false } = {}) {
    pendingRoomChange = pendingRoomChange.then(async () => {
      if (roomId === shownRoomId && !rebuild) return;
      releaseShownRoom();
      shownRoomId = roomId;
      const isDrawnByScene = SCENE_ROOMS.includes(roomId);
      roomFrame.classList.toggle('has-scene', isDrawnByScene);
      if (!isDrawnByScene) return;

      await prepareStage();
      pixelScale = currentPixelScale();
      const roomDrawings = roomDrawingsOf(roomId);
      freezeDrawings(roomDrawings);
      roomScene = await buildRoomScene(roomDrawings, { back: backLayer.roomLayer, front: frontLayer.roomLayer }, pixelScale,
        { canBlur: !usesCanvasRenderer });
      setDrawingAdopter((drawingElement) => roomScene.adoptDrawing(drawingElement));
      hideDrawingsShownByScene(roomDrawings);
    }).catch((error) => console.error('scene', error));
    return pendingRoomChange;
  }

  return {
    showRoom,
    /** Une goutte ou une étincelle de la pièce affichée (null quand la pièce est dessinée par son SVG). */
    addSpeck: (speckOptions) => roomScene?.addSpeck(speckOptions) ?? null,
    refreshDaylight: () => roomScene?.refreshDaylight(),
    get shownRoom() { return roomScene ? shownRoomId : null; },
    get rendererName() { return backLayer?.application.renderer.name ?? null; },
    whenReady: () => pendingRoomChange,
  };
}
