// Le bain : six petits gestes plutôt que six boutons.
//
// Rôle : conduire une séance de bain dans la salle de bain, de la pose du bouchon au séchage.
// Reçoit : le cadre de la pièce, l'élément de l'animal, sa vue (petView), l'état du jeu (getState), le catalogue (items),
//          finish(produit) qui demande le lavage au serveur, notify() pour les messages, et onEnd(terminé) appelé à la fin.
// Modifie : le DOM de .bath-ui, les classes is-bathing / is-bath / is-in-tub / is-ash du cadre, la variable CSS --bath-water,
//           le niveau de l'eau dessinée dans la baignoire et la pile « retour » (ui/back.js).
// Renvoie : { start, stop, destroy, isActive, blocksTouch }.
// Dépend de : GSAP, care-art.js, icons.js, ui/back.js et motion.js ; les mouvements de l'animal passent par petView.
//
// Le bain est facultatif : c'est une autre façon de faire le lavage habituel. Quand il est terminé, le navigateur demande au
// SERVEUR la même action « clean » que la brosse, avec le bain moussant si le joueur en a mis. S'arrêter en cours de route ne
// demande rien et ne change rien.
//
//   1  BOUCHON     glisser le bouchon dans l'évacuation (et, si on en possède, le bain moussant dans la baignoire)
//   2  EAU         glisser le curseur sur l'échelle de température : l'eau ne monte que si elle est agréable (l'animal
//                  frissonne quand elle est froide, sursaute quand elle est chaude)
//   3  INSTALLER   prendre l'animal en main et le poser dans la baignoire
//   4  LAVER       le frotter avec l'éponge (la mousse grandit ; chaque espèce ressent l'éponge à sa façon, voir pet/care/groom-feel.js)
//   5  RINCER      passer la douche sur lui (la mousse s'en va)
//   6  SÉCHER      il sort d'un bond, on le frotte avec la serviette
// La flamme n'est jamais mise dans l'eau : sa baignoire contient du SABLE doré et chaud qui scintille. On la frotte avec la brosse
// sèche, on souffle le sable et on la polit avec le chiffon. Mêmes gestes, autres objets.
// La baignoire est dessinée en deux couches (bathroom-back / bathroom-front .blade.php) : quand l'animal est assis dedans, l'avant
// de la baignoire (l'eau devant lui, le rebord avant, la paroi avant) est dessiné par-dessus lui (classe .is-in-tub). Il n'est
// jamais découpé.
import gsap from 'gsap';
import { refreshIcons } from '../shared/icons.js';
import * as backStack from '../ui/back.js';
import { TOOLS, BATH } from './care-art.js';
import { reducedMotion } from '../shared/motion.js';

// Toutes les positions ci-dessous sont en unités de la pièce (le dessin), converties en pixels par petView.roomToPx.

// Où l'animal s'assoit dans la baignoire (position des pieds, cachés par la paroi avant) : l'eau lui arrive à la poitrine. Chaque
// corps a sa hauteur (les oreilles du lapin, la pointe de la flamme, le blob tout bas). `ring` est la demi-largeur de la ligne
// d'eau sur son corps.
const TUB_SPOT_BY_SPECIES = {
  kitty: { y: 360, ring: 62 },
  sprout: { y: 367, ring: 58 },
  flame: { y: 349, ring: 50 },
  blob: { y: 356, ring: 64 },
  rabbit: { y: 355, ring: 52 },
};
const TUB_CENTRE_X = 156;
const TUB_PET_SCALE = 0.82;
// Le bord avant de l'ouverture : en dessous, l'avant de la baignoire cache l'animal.
const TUB_LIP_Y = 349;
// Le centre de la surface de l'eau : baignoire vide (hors de vue) et pleine.
const WATER_EMPTY_Y = 376;
const WATER_FULL_Y = 334;
// L'ouverture de la baignoire, une ellipse.
const TUB_OPENING = { x: 156, y: 324, rx: 124, ry: 25 };
// Le tapis de bain, où l'animal est séché.
const BATH_MAT = { x: 200, y: 556 };
// Où l'animal attend, à côté de la baignoire.
const FLOOR_SPOT = { x: 300, y: 536 };
// Le robinet : l'eau tombe de ce point.
const TAP_X = 248;
const TAP_Y = 258;
const STEPS = ['plug', 'water', 'install', 'wash', 'rinse', 'dry'];
const STEP_LABELS = ['Bouchon', 'Eau', 'Installer', 'Laver', 'Rincer', 'Sécher'];
// La plage de température agréable, sur une échelle de 0 (glacé) à 1 (brûlant).
const COMFORTABLE_TEMPERATURE = [0.38, 0.68];
// Taille de référence de l'animal pour le frottement (voir createRubCounter).
const RUB_REFERENCE_WIDTH = 225;
// Une position hors de l'écran : on « lâche » l'objet là quand la fenêtre perd le focus, pour qu'il ne soit posé nulle part.
const NOWHERE = -9999;

function clamp(number, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, number));
}

function randomBetween(minimum, maximum) {
  return minimum + Math.random() * (maximum - minimum);
}

function isInsideRect(rect, x, y, margin = 0) {
  return rect && x >= rect.left - margin && x <= rect.right + margin && y >= rect.top - margin && y <= rect.bottom + margin;
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export function createBath({ frame, petElement, petView, getState, items, finish, notify, onEnd = () => {} }) {
  let bathInterface = null;
  let step = -1;
  let isActive = false;
  let waterLevel = 0;                // 0 = vide, 1 = pleine
  let temperature = 0.5;
  let product = null;                // 'bubble_bath' si le joueur en a versé
  let isPetInTub = false;
  let foamBubbles = [];
  let toolKey = 'sponge';            // l'outil choisi sur l'étagère, transmis à groomFeel pour la réaction de l'animal
  let isWaterFlowing = false;
  let animationFrame = 0;
  let lastTickTime = 0;
  let lastTemperatureReaction = 0;
  let drainTween = null;
  let isCarryingPet = false;

  function isMotionReduced() {
    return reducedMotion();
  }

  /** La flamme prend un bain de sable au lieu d'un bain d'eau. */
  function isSandBath() {
    return getState().pet.species === 'flame';
  }

  /** Convertit une position de la pièce en pixels du cadre ; `k` est l'échelle du dessin. */
  function roomToPixels(x, y) {
    return petView.roomToPx(x, y);
  }

  /** Convertit une position de l'écran en position dans le cadre de la pièce. */
  function toFramePosition(clientX, clientY) {
    const frameRect = frame.getBoundingClientRect();
    return { x: clientX - frameRect.left, y: clientY - frameRect.top };
  }

  // ---- L'interface ----

  function interfaceMarkup() {
    const stepMarks = STEP_LABELS.map((label, index) => `<li data-step="${index}" title="${label}"><i></i></li>`).join('');
    return `
      <button type="button" class="kitchen-exit bath-exit" data-exit data-tip="Arrêter le bain : rien n'est dépensé, la propreté ne change pas"><i data-lucide="x"></i><span>Arrêter</span></button>
      <ol class="bath-steps" aria-label="Étapes du bain">${stepMarks}</ol>
      <p class="bath-caption" aria-live="polite"></p>
      <div class="bath-drop drop-ring" data-drop="drain"></div><div class="bath-drop drop-ring" data-drop="tub"></div>
      <div class="bath-temp" hidden><div class="bath-temp-track"><i class="bath-temp-ok"></i><button type="button" class="bath-knob" aria-label="Température de l'eau"></button></div><div class="bath-level"><i></i></div></div>`;
  }

  function build() {
    bathInterface = document.createElement('div');
    bathInterface.className = 'bath-ui';
    bathInterface.dataset.roomLayer = 'bathroom';
    bathInterface.innerHTML = interfaceMarkup();
    frame.appendChild(bathInterface);
    refreshIcons();
    bathInterface.querySelector('[data-exit]').addEventListener('click', () => stop());
  }

  // Échap ou B : le bain s'arrête proprement, comme avec le bouton « Arrêter ».
  const removeBackLayer = backStack.layer({ name: 'bain', rank: backStack.RANK.ACTIVITY, isOpen: () => isActive, close: () => stop() });

  function showCaption(text) {
    bathInterface.querySelector('.bath-caption').textContent = text;
  }

  function renderStepMarks() {
    bathInterface.querySelectorAll('.bath-steps li').forEach((stepMark, index) => {
      stepMark.classList.toggle('is-done', index < step);
      stepMark.classList.toggle('is-now', index === step);
    });
  }

  /** Centre un élément carré de `size` unités de la pièce sur le point (x, y) de la pièce. */
  function placeAtRoomPoint(element, x, y, size) {
    const position = roomToPixels(x, y);
    const sizeInPixels = size * position.k;
    Object.assign(element.style, {
      left: `${position.x}px`,
      top: `${position.y}px`,
      width: `${sizeInPixels}px`,
      height: `${sizeInPixels}px`,
      marginLeft: `${-sizeInPixels / 2}px`,
      marginTop: `${-sizeInPixels / 2}px`,
    });
  }

  function dropZone(zoneName) {
    return bathInterface.querySelector(`[data-drop=${zoneName}]`);
  }

  /**
   * Un objet que le joueur peut prendre : il suit le pointeur (ou le doigt) et, une fois lâché, `onDrop(x, y)` dit s'il a été
   * posé au bon endroit. S'il ne l'a pas été, il revient à sa place.
   */
  function createDraggableToken(art, x, y, size, label, onDrop, { onMove = null, onUp = null } = {}) {
    const token = document.createElement('button');
    token.type = 'button';
    token.className = 'bath-token';
    token.setAttribute('aria-label', label);
    token.innerHTML = art;
    bathInterface.appendChild(token);
    placeAtRoomPoint(token, x, y, size);
    const homePosition = { left: token.style.left, top: token.style.top };
    let heldPointer = null;   // { id } du pointeur qui tient l'objet

    // Le mouvement et le lâcher sont suivis sur le DOCUMENT : une main rapide laisse l'objet derrière elle un instant,
    // il doit pouvoir la rattraper.
    function followPointer(event) {
      if (!heldPointer || event.pointerId !== heldPointer.id) return;
      const position = toFramePosition(event.clientX, event.clientY);
      gsap.set(token, { x: position.x - parseFloat(homePosition.left), y: position.y - parseFloat(homePosition.top) });
      onMove?.(event.clientX, event.clientY, event);
    }

    function release(event) {
      if (!heldPointer || event.pointerId !== heldPointer.id) return;
      heldPointer = null;
      token.classList.remove('is-held');
      document.removeEventListener('pointermove', followPointer);
      document.removeEventListener('pointerup', release);
      document.removeEventListener('pointercancel', release);
      const isKept = onDrop(event.clientX, event.clientY);
      onUp?.();
      if (!isKept && token.isConnected) {
        gsap.to(token, { x: 0, y: 0, duration: isMotionReduced() ? 0 : 0.25, ease: 'power2.out' });
      }
    }

    function grab(event) {
      if (event.button > 0 || heldPointer) return;
      heldPointer = { id: event.pointerId };
      token.classList.add('is-held');
      document.addEventListener('pointermove', followPointer);
      document.addEventListener('pointerup', release);
      document.addEventListener('pointercancel', release);
      followPointer(event);
    }

    token.addEventListener('pointerdown', grab);
    // La fenêtre perd le focus pendant que l'objet est tenu : il retourne à sa place, sans être posé nulle part.
    window.addEventListener('blur', () => {
      if (heldPointer) release({ pointerId: heldPointer.id, clientX: NOWHERE, clientY: NOWHERE });
    });
    return token;
  }

  /** L'anneau d'une zone de dépôt s'allume quand l'objet porté passe au-dessus. */
  function highlightWhileOver(zone, margin) {
    return {
      onMove: (x, y) => zone.classList.toggle('is-hot', isInsideRect(zone.getBoundingClientRect(), x, y, margin)),
      onUp: () => zone.classList.remove('is-hot'),
    };
  }

  // ---- La séance ----

  function canStartBath(state) {
    if (!state.pet.alive || state.activity.type === 'sleep') return false;
    if (state.pet.cleanliness >= state.limits.clean_above) {
      notify(`${state.pet.name} est déjà tout propre.`);
      return false;
    }
    return true;
  }

  /** La flamme utilise toujours la brosse ; le peigne ne sert pas au bain, on prend alors l'éponge. */
  function chooseToolKey(tool) {
    if (isSandBath()) return 'brush';
    return tool && tool !== 'comb' ? tool : 'sponge';
  }

  function resetSession() {
    isActive = true;
    step = -1;
    waterLevel = 0;
    temperature = 0.5;
    product = null;
    isPetInTub = false;
    foamBubbles = [];
  }

  async function start(tool) {
    if (isActive) return false;
    if (!canStartBath(getState())) return false;
    if (!(await petView.bathStart())) return false;
    toolKey = chooseToolKey(tool);
    resetSession();
    if (!bathInterface) build();
    bathInterface.hidden = false;
    // is-bath couvre toute la séance (la baignoire est occupée, même pendant le séchage) ; is-bathing s'arrête à la sortie du bain.
    frame.classList.add('is-bathing', 'is-bath');
    frame.style.setProperty('--bath-water', isSandBath() ? '#f2c25e' : '#5fd0d6');
    frame.classList.toggle('is-ash', isSandBath());
    drainTween?.kill();
    setWaterLevel(0);
    tubSpot();
    document.dispatchEvent(new CustomEvent('bath:started'));
    await petView.bathMove({ ...FLOOR_SPOT });
    nextStep();
    return true;
  }

  function clearSessionInterface() {
    bathInterface.querySelectorAll('.bath-token, .bath-foam, .bath-stream').forEach((element) => element.remove());
    bathInterface.querySelector('.bath-temp').hidden = true;
    bathInterface.querySelectorAll('.bath-drop').forEach((zone) => zone.classList.remove('is-on', 'is-hot'));
  }

  function stopListeningForPet() {
    frame.removeEventListener('pointerdown', onPetDown, true);
    document.removeEventListener('pointermove', onPetMove);
    document.removeEventListener('pointerup', onPetUp);
  }

  function stop(isFinished = false) {
    if (!isActive) return;
    isActive = false;
    isWaterFlowing = false;
    cancelAnimationFrame(animationFrame);
    const wasInTub = isPetInTub;
    clearSessionInterface();
    stopListeningForPet();
    frame.classList.remove('is-bathing', 'is-bath');
    frame.querySelector('.bath-ui').hidden = true;
    petElement.classList.remove('is-carried');

    // La baignoire se vide une fois l'animal sorti (le sable de la flamme reste du sable jusqu'à ce qu'elle soit vide).
    const endSession = () => {
      drainWater().then(() => {
        if (!isActive) frame.classList.remove('is-ash');
      });
      petView.bathEnd();
      onEnd(isFinished);
    };
    if (wasInTub) hopTub({ ...FLOOR_SPOT }, false).then(endSession);
    else endSession();
    isPetInTub = false;
  }

  function nextStep() {
    bathInterface.querySelectorAll('.bath-token, .bath-stream').forEach((element) => element.remove());
    bathInterface.querySelectorAll('.bath-drop').forEach((zone) => zone.classList.remove('is-on', 'is-hot'));
    step += 1;
    renderStepMarks();
    if (step >= STEPS.length) {
      complete();
      return;
    }
    const startStep = { plug: stepPlug, water: stepWater, install: stepInstall, wash: stepWash, rinse: stepRinse, dry: stepDry };
    startStep[STEPS[step]]();
  }

  async function complete() {
    showCaption('');
    petView.bathReact('done');
    await wait(isMotionReduced() ? 200 : 900);
    stop(true);
    // Le serveur décide de tout (propreté, produit consommé, pièces) : voir game.js.
    finish(product);
  }

  // ---- 1. Le bouchon ----

  function offerPlug() {
    const drain = dropZone('drain');
    placeAtRoomPoint(drain, 156, 339, 56);
    drain.classList.add('is-on');
    const onPlugDropped = (x, y) => {
      if (!isInsideRect(drain.getBoundingClientRect(), x, y, 14)) return false;
      drain.classList.remove('is-on', 'is-hot');
      frame.querySelector('#bath-drain')?.setAttribute('fill', '#cfd6db');
      petView.bathReact('water');
      nextStep();
      return true;
    };
    createDraggableToken(BATH.plug, 70, 296, 46, 'Bouchon', onPlugDropped, highlightWhileOver(drain, 14));
  }

  /** Facultatif : le bain moussant de l'inventaire peut être versé dans la baignoire (jamais dans le sable). */
  function offerBubbleBath() {
    const quantity = getState().inventory.bubble_bath ?? 0;
    if (quantity <= 0 || isSandBath()) return;
    const tub = dropZone('tub');
    placeAtRoomPoint(tub, 156, 330, 110);
    tub.classList.add('is-on');
    const onBottleDropped = (x, y) => {
      if (!isInsideRect(tub.getBoundingClientRect(), x, y, 10)) return false;
      product = 'bubble_bath';
      tub.classList.remove('is-on', 'is-hot');
      bottle.remove();
      bathInterface.classList.add('has-product');
      return true;
    };
    const bottle = createDraggableToken(BATH.bottle, 262, 292, 46, `Bain moussant ×${quantity}`, onBottleDropped, highlightWhileOver(tub, 10));
    bottle.insertAdjacentHTML('beforeend', `<span class="bath-qty">×${quantity}</span>`);
  }

  function stepPlug() {
    showCaption('Mets le bouchon dans la baignoire');
    offerPlug();
    offerBubbleBath();
  }

  // ---- 2. L'eau ----

  function waterSurfaceY() {
    return WATER_EMPTY_Y - waterLevel * (WATER_EMPTY_Y - WATER_FULL_Y);
  }

  /** Le filet d'eau du robinet descend jusqu'à la surface, où qu'elle soit maintenant. */
  function resizeStream(surfaceY) {
    const stream = bathInterface?.querySelector('.bath-stream');
    if (!stream) return;
    const tapPosition = roomToPixels(TAP_X, TAP_Y);
    const streamEnd = roomToPixels(TAP_X, Math.min(surfaceY - TUB_OPENING.ry * 0.4, TUB_LIP_Y));
    stream.style.height = `${Math.max(0, streamEnd.y - tapPosition.y)}px`;
  }

  /**
   * L'UNIQUE eau de la baignoire (voir bathroom-back.blade.php ; sa copie de devant, par-dessus l'animal, suit le même
   * mouvement). Niveau 0 = vide, 1 = pleine.
   */
  function setWaterLevel(newLevel) {
    waterLevel = clamp(newLevel, 0, 1);
    const surfaceY = waterSurfaceY();
    frame.querySelectorAll('.bath-water').forEach((waterGroup) => {
      waterGroup.setAttribute('transform', `translate(0 ${surfaceY.toFixed(2)})`);
    });
    const levelBar = bathInterface?.querySelector('.bath-level i');
    if (levelBar) levelBar.style.height = `${Math.round(waterLevel * 100)}%`;
    resizeStream(surfaceY);
  }

  /** La baignoire se vide (le bouchon est retiré) : le niveau descend doucement. */
  function drainWater() {
    if (waterLevel <= 0) return Promise.resolve();
    if (isMotionReduced()) {
      setWaterLevel(0);
      return Promise.resolve();
    }
    const animatedLevel = { l: waterLevel };
    drainTween?.kill();
    return new Promise((resolve) => {
      drainTween = gsap.to(animatedLevel, {
        l: 0,
        duration: 1.1,
        ease: 'sine.inOut',
        onUpdate: () => setWaterLevel(animatedLevel.l),
        onComplete: resolve,
        onInterrupt: resolve,
      });
    });
  }

  /** Où cet animal s'assoit dans la baignoire ; ajuste aussi la largeur des ronds dans l'eau à son corps. */
  function tubSpot() {
    const spot = TUB_SPOT_BY_SPECIES[getState().pet.species] ?? TUB_SPOT_BY_SPECIES.kitty;
    const rippleScale = (spot.ring / 60).toFixed(3);
    frame.querySelectorAll('.bath-ripples').forEach((ripples) => {
      ripples.setAttribute('transform', `translate(${TUB_CENTRE_X} 0) scale(${rippleScale} 1)`);
    });
    return { x: TUB_CENTRE_X, y: spot.y, s: TUB_PET_SCALE };
  }

  /** L'animal est dans la baignoire : l'avant de la baignoire est dessiné par-dessus lui (ou ne l'est plus). */
  function setPetInTub(isInTub) {
    isPetInTub = isInTub;
    frame.classList.toggle('is-in-tub', isInTub);
  }

  /**
   * Un saut dans la baignoire (isGoingIn) ou hors d'elle. L'avant de la baignoire apparaît ou disparaît au moment où tout
   * l'animal est au-dessus du rebord avant : rien n'est coupé et rien ne surgit (l'arc du saut est assez haut pour cela ;
   * au plus tard, on bascule à la fin du saut).
   */
  async function hopTub(spot, isGoingIn) {
    if (isMotionReduced()) {
      setPetInTub(isGoingIn);
      await petView.bathMove(spot);
      return;
    }
    let isHopping = true;
    let hasSwitched = false;
    const petBody = petElement.querySelector('.pet-rig') ?? petElement;

    const watchPetAboveLip = () => {
      if (!isHopping || hasSwitched) return;
      const lipY = frame.getBoundingClientRect().top + roomToPixels(0, TUB_LIP_Y).y;
      if (petBody.getBoundingClientRect().bottom < lipY) {
        hasSwitched = true;
        setPetInTub(isGoingIn);
        return;
      }
      requestAnimationFrame(watchPetAboveLip);
    };
    requestAnimationFrame(watchPetAboveLip);

    await petView.bathMove(spot, { hop: true, lift: 88 });
    isHopping = false;
    if (!hasSwitched) setPetInTub(isGoingIn);
  }

  /** Crée le filet d'eau qui tombe du robinet. */
  function createStream() {
    const stream = document.createElement('i');
    stream.className = 'bath-stream';
    bathInterface.appendChild(stream);
    const tapPosition = roomToPixels(TAP_X, TAP_Y);
    Object.assign(stream.style, { left: `${tapPosition.x}px`, top: `${tapPosition.y}px` });
    setWaterLevel(waterLevel);
    return stream;
  }

  function temperatureFeeling() {
    if (temperature < COMFORTABLE_TEMPERATURE[0]) return 'cold';
    if (temperature > COMFORTABLE_TEMPERATURE[1]) return 'hot';
    return 'ok';
  }

  /** Le curseur de température, à glisser à la souris ou au doigt. */
  function setUpTemperatureControl(temperatureBox) {
    const track = temperatureBox.querySelector('.bath-temp-track');
    const knob = temperatureBox.querySelector('.bath-knob');
    const comfortableBand = temperatureBox.querySelector('.bath-temp-ok');
    comfortableBand.style.left = `${COMFORTABLE_TEMPERATURE[0] * 100}%`;
    comfortableBand.style.width = `${(COMFORTABLE_TEMPERATURE[1] - COMFORTABLE_TEMPERATURE[0]) * 100}%`;

    const showKnob = () => {
      knob.style.left = `${temperature * 100}%`;
      knob.dataset.t = temperatureFeeling();
    };
    // Toucher le curseur ouvre le robinet : l'eau coule dès le premier réglage.
    const setTemperatureFromPointer = (clientX) => {
      const trackRect = track.getBoundingClientRect();
      temperature = clamp((clientX - trackRect.left) / trackRect.width, 0, 1);
      showKnob();
      isWaterFlowing = true;
    };
    showKnob();

    // Le curseur est le même d'un bain à l'autre : ses écouteurs ne sont attachés qu'une fois (avant, ils s'accumulaient à chaque bain).
    if (temperatureBox.dataset.controlReady) return knob;
    temperatureBox.dataset.controlReady = '1';
    let isDraggingKnob = false;
    knob.addEventListener('pointerdown', (event) => {
      isDraggingKnob = true;
      try {
        knob.setPointerCapture(event.pointerId);
      } catch (error) {
        // Le curseur a déjà disparu : rien à capturer.
      }
      setTemperatureFromPointer(event.clientX);
    });
    knob.addEventListener('pointermove', (event) => {
      if (isDraggingKnob) setTemperatureFromPointer(event.clientX);
    });
    knob.addEventListener('pointerup', () => { isDraggingKnob = false; });
    knob.addEventListener('pointercancel', () => { isDraggingKnob = false; });
    track.addEventListener('pointerdown', (event) => {
      if (event.target === knob) return;
      isDraggingKnob = true;
      setTemperatureFromPointer(event.clientX);
      knob.setPointerCapture?.(event.pointerId);
    });
    // Au clavier, le curseur se déplace comme à la souris : avec la patte, les flèches puis Entrée maintenue (voir pad/keys.js).
    return knob;
  }

  function stepWater() {
    showCaption(isSandBath() ? 'Fais couler le sable chaud : ni trop froid, ni trop chaud' : "Fais couler l'eau : ni trop froide, ni trop chaude");
    dropZone('drain').classList.remove('is-on');
    petView.bathMove({ x: 300, y: 540 });
    const temperatureBox = bathInterface.querySelector('.bath-temp');
    temperatureBox.hidden = false;
    const stream = createStream();
    const boxPosition = roomToPixels(262, 268);
    Object.assign(temperatureBox.style, { left: `${boxPosition.x}px`, top: `${boxPosition.y}px`, '--k': boxPosition.k });
    const knob = setUpTemperatureControl(temperatureBox);

    // L'eau monte à chaque image tant qu'elle coule à bonne température (pleine en 3,2 secondes environ).
    const fillTub = (now) => {
      if (!isActive || STEPS[step] !== 'water') return;
      const elapsedSeconds = Math.min(0.1, (now - lastTickTime) / 1000);
      lastTickTime = now;
      if (isWaterFlowing) {
        const feeling = knob.dataset.t;
        const canReact = now - lastTemperatureReaction > 2600 && !isSandBath();
        if (feeling === 'ok') {
          setWaterLevel(waterLevel + elapsedSeconds / 3.2);
        } else if (canReact) {
          // Froide : il frissonne ; chaude : il sursaute.
          lastTemperatureReaction = now;
          petView.bathReact(feeling);
        }
        stream.classList.add('is-on');
      }
      if (waterLevel >= 1) {
        isWaterFlowing = false;
        stream.remove();
        temperatureBox.hidden = true;
        petView.bathReact('water');
        nextStep();
        return;
      }
      animationFrame = requestAnimationFrame(fillTub);
    };
    lastTickTime = performance.now();
    animationFrame = requestAnimationFrame(fillTub);
  }

  // ---- 3. Installer l'animal ----

  function isOverTub(clientX, clientY) {
    return isInsideRect(dropZone('tub').getBoundingClientRect(), clientX, clientY, 20);
  }

  function onPetDown(event) {
    const isInstallStep = STEPS[step] === 'install';
    if (!isInstallStep || !event.target.closest('#pet') || event.button > 0) return;
    // L'animal est pris en main : le clic ne doit pas atteindre les autres actions de la pièce.
    event.stopImmediatePropagation();
    event.preventDefault();
    isCarryingPet = true;
    petElement.classList.add('is-carried');
    petView.carryTo(event.clientX, event.clientY);
    document.addEventListener('pointermove', onPetMove);
    document.addEventListener('pointerup', onPetUp);
  }

  // La fenêtre perd le focus pendant que l'animal est porté : il est reposé au sol (comme s'il était lâché hors de la baignoire).
  window.addEventListener('blur', () => {
    if (isCarryingPet) onPetUp({ clientX: NOWHERE, clientY: NOWHERE });
  });

  function onPetMove(event) {
    if (!isCarryingPet) return;
    petView.carryTo(event.clientX, event.clientY);
    dropZone('tub').classList.toggle('is-hot', isOverTub(event.clientX, event.clientY));
  }

  async function onPetUp(event) {
    if (!isCarryingPet) return;
    isCarryingPet = false;
    document.removeEventListener('pointermove', onPetMove);
    document.removeEventListener('pointerup', onPetUp);
    petElement.classList.remove('is-carried');
    const isDroppedInTub = isOverTub(event.clientX, event.clientY);
    dropZone('tub').classList.remove('is-hot');
    if (!isDroppedInTub) {
      // Reposé au sol : le joueur peut réessayer.
      await petView.bathMove({ ...FLOOR_SPOT });
      return;
    }
    frame.removeEventListener('pointerdown', onPetDown, true);
    dropZone('tub').classList.remove('is-on');
    await hopTub(tubSpot(), true);
    petView.bathReact('ok');
    nextStep();
  }

  function stepInstall() {
    showCaption(isSandBath() ? 'Prends ton compagnon et pose-le dans le sable chaud' : 'Prends ton compagnon et pose-le dans le bain');
    const tub = dropZone('tub');
    placeAtRoomPoint(tub, 156, 330, 110);
    tub.classList.add('is-on');
    // En phase de capture, pour prendre l'animal avant que la pièce ne réagisse au clic.
    frame.addEventListener('pointerdown', onPetDown, true);
    petView.bathMove({ x: 300, y: 540 });
  }

  // ---- La mousse ----

  /** Une bulle posée sur l'eau, devant l'animal, à l'intérieur de l'ouverture de la baignoire. */
  function foamPositionOnWater() {
    const side = Math.random() < 0.5 ? -1 : 1;
    const roomX = TUB_OPENING.x + side * randomBetween(30, 104);
    const roomY = waterSurfaceY() + randomBetween(2, 14);
    const horizontalRatio = (roomX - TUB_OPENING.x) / (TUB_OPENING.rx - 10);
    const verticalRatio = (roomY - TUB_OPENING.y) / (TUB_OPENING.ry - 4);
    const isInsideOpening = horizontalRatio ** 2 + verticalRatio ** 2 < 1;
    // Hors de l'ouverture, la bulle est ramenée sur un point sûr, près de l'animal.
    if (isInsideOpening) return roomToPixels(roomX, roomY);
    return roomToPixels(TUB_OPENING.x + side * 40, waterSurfaceY() + 6);
  }

  /** Une bulle sur le haut de la tête (entre les oreilles ou dessus). */
  function foamPositionOnHead(bodyRect, frameRect) {
    return {
      x: bodyRect.left - frameRect.left + bodyRect.width * randomBetween(0.22, 0.78),
      y: bodyRect.top - frameRect.top + bodyRect.height * randomBetween(0.02, 0.16),
    };
  }

  /** Une bulle sur une épaule, juste au-dessus de l'eau. */
  function foamPositionOnShoulder(bodyRect, frameRect, waterlineY, size) {
    const sideRatio = Math.random() < 0.5 ? randomBetween(0.1, 0.26) : randomBetween(0.74, 0.9);
    return {
      x: bodyRect.left - frameRect.left + bodyRect.width * sideRatio,
      y: waterlineY - size * randomBetween(0.1, 0.6),
    };
  }

  function createFoamBubble(position, size) {
    const bubble = document.createElement('i');
    bubble.className = 'bath-foam';
    Object.assign(bubble.style, {
      width: `${size}px`,
      height: `${size}px`,
      left: `${position.x - size / 2}px`,
      top: `${position.y - size / 2}px`,
    });
    bathInterface.appendChild(bubble);
    foamBubbles.push(bubble);
    if (!isMotionReduced()) gsap.fromTo(bubble, { scale: 0 }, { scale: 1, duration: 0.3, ease: 'back.out(2)' });
  }

  /**
   * De la mousse (ou du sable doré pour la flamme), une bulle à la fois et à tour de rôle : sur l'eau devant l'animal, sur le
   * haut de sa tête, sur ses épaules au niveau de l'eau. Jamais sur son visage, jamais hors de la baignoire (le mur, la pièce).
   */
  function addFoam(bubbleCount = 1) {
    const frameRect = frame.getBoundingClientRect();
    const bodyRect = (petElement.querySelector('.pet-rig') ?? petElement).getBoundingClientRect();
    const drawingScale = roomToPixels(0, 0).k;
    const waterlineY = roomToPixels(0, waterSurfaceY()).y;
    for (let bubbleIndex = 0; bubbleIndex < bubbleCount; bubbleIndex += 1) {
      const placeInTurn = foamBubbles.length % 3;
      // Les bulles sur l'eau sont un peu plus grosses.
      const size = randomBetween(10, 22) * drawingScale * (placeInTurn === 0 ? 1.15 : 1);
      let position;
      if (placeInTurn === 0) position = foamPositionOnWater();
      else if (placeInTurn === 1) position = foamPositionOnHead(bodyRect, frameRect);
      else position = foamPositionOnShoulder(bodyRect, frameRect, waterlineY, size);
      createFoamBubble(position, size);
    }
  }

  /**
   * La main tient un outil au-dessus de l'animal : appelle `onRub(distance, progression, détails)` pour chaque déplacement
   * au-dessus de son corps, jusqu'à ce que la distance frottée atteigne `neededDistance`.
   * La distance est comptée par rapport à la taille de l'animal, pas en pixels de l'écran : sur un téléphone l'animal fait
   * environ 130 px de large (225 et plus sur un ordinateur), et le même lavage ne doit pas y demander deux à quatre fois plus
   * de gestes. À partir de 225 px (ordinateurs, dès 1024 px de large) rien ne change ; un animal plus petit compte chaque pixel
   * davantage, jusqu'à trois fois.
   */
  function createRubCounter(onRub, neededDistance) {
    let lastPoint = null;
    let rubbedDistance = 0;
    let isFinished = false;
    return {
      move(x, y, event) {
        if (isFinished) return;
        const petRect = petView.petRect();
        const isOverPetBody = x > petRect.left && x < petRect.right && y > petRect.top && y < petRect.bottom;
        if (lastPoint && isOverPetBody) {
          const distance = Math.hypot(x - lastPoint.x, y - lastPoint.y);
          const sizeFactor = Math.min(3, Math.max(1, RUB_REFERENCE_WIDTH / Math.max(1, petRect.width)));
          rubbedDistance += distance * sizeFactor;
          if (rubbedDistance >= neededDistance) isFinished = true;
          // La partie haute du corps (moins de 45 % de sa hauteur) compte comme la tête.
          const strokeDetails = {
            dx: x - lastPoint.x,
            dy: y - lastPoint.y,
            speed: distance / Math.max(1, event.timeStamp - lastPoint.t),
            region: (y - petRect.top) / petRect.height < 0.45 ? 'head' : 'body',
          };
          onRub(distance, rubbedDistance / neededDistance, strokeDetails);
        }
        lastPoint = { x, y, t: event.timeStamp };
      },
      reset() {
        lastPoint = null;
      },
    };
  }

  /** Un outil de frottement : il ne se « pose » jamais, il compte seulement le frottement pendant qu'on le tient. */
  function createRubbingTool(art, x, y, size, label, rubCounter) {
    return createDraggableToken(art, x, y, size, label, () => false, {
      onMove: (pointerX, pointerY, event) => rubCounter.move(pointerX, pointerY, event),
      onUp: () => rubCounter.reset(),
    });
  }

  // ---- 4. Laver ----

  function stepWash() {
    showCaption(isSandBath() ? 'Frotte avec la brosse à braises' : 'Frotte avec l’éponge : fais mousser');
    const art = isSandBath() ? TOOLS.brush.art : TOOLS.sponge.art;
    // Neuf bulles en tout, réparties sur la progression du lavage.
    let addedBubbles = 0;
    const neededDistance = 520;
    const rubCounter = createRubCounter((distance, progress, strokeDetails) => {
      while (addedBubbles < Math.floor(progress * 9)) {
        addFoam(1);
        addedBubbles += 1;
      }
      petView.groomFeel({ tool: toolKey, ...strokeDetails });
      if (progress >= 1) {
        tool.remove();
        petView.bathReact('foam');
        nextStep();
      }
    }, neededDistance);
    const tool = createRubbingTool(art, 330, 332, 54, isSandBath() ? 'Brosse à braises' : 'Éponge', rubCounter);
  }

  // ---- 5. Rincer ----

  /** La mousse disparaît au fur et à mesure du rinçage : il en reste la part qui n'a pas encore été rincée. */
  function rinseFoam(progress) {
    const bubblesToKeep = Math.ceil(foamBubbles.length * (1 - Math.min(1, progress)));
    while (foamBubbles.length > bubblesToKeep) {
      const bubble = foamBubbles.pop();
      gsap.to(bubble, { opacity: 0, y: 18, duration: isMotionReduced() ? 0 : 0.4, onComplete: () => bubble.remove() });
    }
  }

  function stepRinse() {
    showCaption(isSandBath() ? 'Souffle pour chasser le sable' : 'Rince avec la douche');
    const neededDistance = 420;
    const rubCounter = createRubCounter((distance, progress) => {
      rinseFoam(progress);
      if (!isMotionReduced() && Math.random() < 0.15) petView.bathReact('rinse');
      if (progress >= 1) {
        foamBubbles.splice(0).forEach((bubble) => bubble.remove());
        tool.remove();
        nextStep();
      }
    }, neededDistance);
    const tool = createRubbingTool(isSandBath() ? BATH.blower : BATH.shower, 330, 332, 54, isSandBath() ? 'Soufflet' : 'Douche', rubCounter);
  }

  // ---- 6. Sécher ----

  async function stepDry() {
    showCaption(isSandBath() ? 'Polis-le avec le chiffon' : 'Sèche-le avec la serviette');
    // Il sort d'un bond, par-dessus le rebord avant.
    await hopTub({ x: BATH_MAT.x, y: BATH_MAT.y }, false);
    frame.classList.remove('is-bathing');
    // Le bouchon est retiré : la baignoire se vide pendant le séchage.
    drainWater();
    let lastReactionTime = 0;
    const rubCounter = createRubCounter((distance, progress) => {
      if (performance.now() - lastReactionTime > 900) {
        lastReactionTime = performance.now();
        petView.bathReact('dry');
      }
      if (progress >= 1) {
        tool.remove();
        nextStep();
      }
    }, 380);
    const tool = createRubbingTool(isSandBath() ? TOOLS.cloth.art : BATH.towel, 90, 540, 58, isSandBath() ? 'Chiffon' : 'Serviette', rubCounter);
  }

  function destroy() {
    stop();
    removeBackLayer();
    bathInterface?.remove();
  }

  return { start, stop, destroy, isActive: () => isActive, blocksTouch: () => isActive };
}
