// La cuisine comme activité : ouvrir le frigo, prendre un aliment, le préparer éventuellement sur la planche, le déposer dans la gamelle.
//
// Rôle : gérer les panneaux de la cuisine (frigo, préparation) et le transport d'un aliment à la souris, au doigt ou au clavier.
// Reçoit : le cadre de la pièce, l'état du jeu (getState), le catalogue des objets (items), la vue de l'animal (petView),
//          la fonction serve() de game.js qui demande le repas au serveur, et notify() pour les messages au joueur.
// Modifie : le DOM de l'interface de la cuisine (.kitchen-ui), la porte du frigo dessinée dans la pièce, la classe
//           is-carrying-food sur <html>, et la pile « retour » (ui/back.js).
// Renvoie : { openFridge, close, kibbleDown, hintBoard, refresh, destroy, isOpen }.
// Dépend de : GSAP, food-art.js, icons.js, ui/back.js, house/doors.js et motion.js.
//
// Déroulement :
//   frigo        un panneau par-dessus la pièce : les aliments que le joueur possède (quantités de l'inventaire)
//   transport    l'aliment suit le pointeur (appuyer et glisser, ou cliquer puis cliquer à l'endroit voulu ; pareil au doigt).
//                Les zones de dépôt s'allument : la GAMELLE (servir), la PLANCHE (préparer, seulement les aliments qui ont une
//                recette) et le FRIGO (le reposer).
//   préparation  trois petites recettes : la pomme est COUPÉE (trois gestes), le burger est MONTÉ (quatre appuis), le gâteau est
//                DÉCORÉ (trois appuis). Les croquettes (le sac posé sur le plan de travail) sont versées directement.
//   service      serve(clé, ...) demande au SERVEUR l'action « feed ». L'aliment n'est consommé et l'animal nourri que si le
//                serveur accepte. Rien ici ne change un chiffre : déplacer une image ne consomme rien.
// L'animal participe (il regarde passer l'aliment, vient à la gamelle, s'impatiente s'il a faim) : voir les appels à petView.
import gsap from 'gsap';
import { foodArt, layer, BUN_TOP, LETTUCE, PATTY, BUN_BOTTOM } from './food-art.js';
import { refreshIcons } from '../shared/icons.js';
import * as backStack from '../ui/back.js';
import { openLeaf, closeLeaf } from '../house/doors.js';
import { reducedMotion } from '../shared/motion.js';

// Les aliments rangés dans le frigo et leur recette viennent du catalogue (table items, et recipes pour la préparation) :
// voir fridgeFoods() et recipeOf(). Le nombre d'étapes est propre au geste de chaque préparation.
const RECIPE_STEP_COUNT = { cut: 3, stack: 4, decorate: 3 };
// Distance en pixels au-delà de laquelle un appui devient un glissement (en dessous, c'est un clic).
const DRAG_THRESHOLD_PX = 8;
// Marges autour de la gamelle et de la planche : on accepte un dépôt un peu à côté.
const BOWL_DROP_MARGIN = 36;
const BOARD_DROP_MARGIN = 28;
const SMALL_SCREEN_QUERY = '(max-width: 520px) and (max-aspect-ratio: 1 / 1), (orientation: landscape) and (max-height: 520px)';

/** Où l'animal vient regarder : sur un petit écran, les panneaux occupent la gauche, il se place donc à droite du sol. */
function watchSpot() {
  return window.matchMedia(SMALL_SCREEN_QUERY).matches ? 'toyRight' : 'rugR';
}

function isActivationKey(key) {
  return key === 'Enter' || key === ' ';
}

function isInsideRect(rect, x, y, margin = 0) {
  return rect && x >= rect.left - margin && x <= rect.right + margin && y >= rect.top - margin && y <= rect.bottom + margin;
}

function rectsOverlap(firstRect, secondRect) {
  return firstRect.right > secondRect.left && firstRect.left < secondRect.right
    && firstRect.bottom > secondRect.top && firstRect.top < secondRect.bottom;
}

export function createKitchen({ frame, getState, items, petView, serve, notify }) {
  /** Les aliments du catalogue, dans l'ordre de la boutique : ce sont eux qui sont rangés dans le frigo. */
  const fridgeFoods = () => Object.keys(items).filter((itemKey) => items[itemKey].type === 'food');
  /** La préparation d'un aliment sur la planche (cut, stack, decorate), ou undefined s'il va directement dans la gamelle. */
  const recipeOf = (foodKey) => items[foodKey]?.recipe;

  // Les fonctions qui retirent nos couches de la pile « retour » (resources/js/ui/back.js).
  const removeBackLayers = [];
  let kitchenInterface = null;
  let mode = 'closed';                 // 'closed' | 'fridge' | 'prep'
  let carriedFood = null;              // { key, prepared, art, from: 'fridge' | 'prep' | 'kibble' | 'plate', source, clickMode }
  let ghost = null;                    // l'image de l'aliment qui suit le pointeur
  let pendingPress = null;             // un appui en cours sur un aliment : { source, x, y, moved, id }
  let isServing = false;
  let impatienceTimer = null;
  let lastGlanceTime = 0;
  let ghostWasOverBowl = false;
  let recipe = null;                   // la recette en cours : { key, step, done, total }

  function isMotionReduced() {
    return reducedMotion();
  }

  function inventory() {
    return getState().inventory;
  }

  function petName() {
    return getState().pet.name;
  }

  function rectOf(selector) {
    return frame.querySelector(selector)?.getBoundingClientRect();
  }

  /** Convertit une position de l'écran en position dans le cadre de la pièce. */
  function toFramePosition(clientX, clientY) {
    const frameRect = frame.getBoundingClientRect();
    return { x: clientX - frameRect.left, y: clientY - frameRect.top };
  }

  function foodName(foodKey) {
    return items[foodKey]?.name ?? foodKey;
  }

  // ---- L'interface (construite une seule fois) ----

  function fridgeChipMarkup(foodKey) {
    return `
            <button type="button" class="food-chip" data-food="${foodKey}" aria-label="${foodName(foodKey)}">
              <span class="food-pic">${foodArt(foodKey)}</span>
              <span class="food-qty" data-qty></span>
              <span class="food-name">${foodName(foodKey)}</span>
            </button>`;
  }

  function interfaceMarkup() {
    return `
      <div class="drop-ring" data-ring="bowl"></div>
      <div class="drop-ring" data-ring="board"></div>
      <div class="fridge-panel" role="dialog" aria-label="Frigo" hidden>
        <div class="fridge-door" aria-hidden="true"><i></i></div>
        <div class="fridge-inside">
          <p class="fridge-title">Frigo</p>
          <div class="fridge-shelf">${fridgeFoods().map(fridgeChipMarkup).join('')}</div>
        </div>
        <button type="button" class="kitchen-exit" data-exit data-tip="Refermer : rien n'est utilisé"><i data-lucide="x"></i><span>Refermer</span></button>
      </div>
      <div class="prep-panel" role="dialog" aria-label="Préparation" hidden>
        <div class="prep-stage" data-stage></div>
        <div class="prep-dots" aria-hidden="true"></div>
        <button type="button" class="kitchen-exit" data-exit data-tip="Reposer l'aliment : rien n'est consommé"><i data-lucide="undo-2"></i><span>Reposer</span></button>
      </div>`;
  }

  /** Le bouton de sortie annule la préparation en cours, sinon il referme le frigo. */
  function cancelPrepOrClose() {
    if (mode === 'prep') cancelPrep();
    else close();
  }

  /** Au clavier, Entrée ou Espace sur un aliment le met directement dans la gamelle. */
  function onShelfKeydown(event) {
    const chip = event.target.closest('.food-chip');
    if (!chip || !isActivationKey(event.key)) return;
    event.preventDefault();
    keyboardServe(chip.dataset.food);
  }

  function registerBackLayers() {
    // Échap ou B : un aliment porté retourne d'abord à sa place ; ensuite la préparation est annulée, ou le frigo se referme.
    removeBackLayers.push(
      backStack.layer({
        name: 'aliment porté',
        rank: backStack.RANK.GESTURE,
        isOpen: () => !!carriedFood,
        close: () => endCarry(true),
      }),
      backStack.layer({
        name: 'frigo',
        rank: backStack.RANK.PANEL,
        isOpen: () => mode !== 'closed' && !carriedFood,
        close: cancelPrepOrClose,
      }),
    );
  }

  function build() {
    if (kitchenInterface) return;
    kitchenInterface = document.createElement('div');
    kitchenInterface.className = 'kitchen-ui';
    kitchenInterface.dataset.roomLayer = 'kitchen';
    kitchenInterface.innerHTML = interfaceMarkup();
    frame.appendChild(kitchenInterface);
    refreshIcons();

    kitchenInterface.addEventListener('pointerdown', onChipDown);
    kitchenInterface.querySelectorAll('[data-exit]').forEach((exitButton) => {
      exitButton.addEventListener('click', cancelPrepOrClose);
    });
    kitchenInterface.querySelector('.fridge-shelf').addEventListener('keydown', onShelfKeydown);
    registerBackLayers();

    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerCancel);
    // La fenêtre perd le focus : ce que la main glissait retourne à sa place.
    window.addEventListener('blur', onPointerCancel);
  }

  /** Affiche les quantités de l'inventaire sur les aliments. Un aliment épuisé est seulement grisé. */
  function renderQuantities() {
    if (!kitchenInterface) return;
    kitchenInterface.querySelectorAll('.food-chip').forEach((chip) => {
      const quantity = inventory()[chip.dataset.food] ?? 0;
      const isOut = quantity <= 0;
      chip.querySelector('[data-qty]').textContent = `×${quantity}`;
      chip.classList.toggle('is-out', isOut);
      chip.setAttribute('aria-disabled', isOut ? 'true' : 'false');
    });
  }

  // ---- Le frigo ----

  function canOpenFridge() {
    const state = getState();
    const petIsAvailable = state.pet.alive && state.activity.type !== 'sleep';
    const isInKitchen = frame.dataset.room === 'kitchen';
    const isIdle = mode === 'closed' && !isServing && !carriedFood;
    return petIsAvailable && isInKitchen && isIdle;
  }

  function animateFridgeOpening(panel) {
    const fridgeDoor = kitchenInterface.querySelector('.fridge-door');
    if (isMotionReduced()) {
      gsap.set(fridgeDoor, { rotationY: -100 });
      return;
    }
    gsap.fromTo(panel,
      { opacity: 0, scale: 0.88, transformOrigin: '0% 40%' },
      { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(1.6)', clearProps: 'transform' });
    gsap.fromTo(fridgeDoor,
      { rotationY: 0 },
      { rotationY: -100, duration: 0.55, ease: 'power2.out', transformOrigin: '0% 50%' });
  }

  function openFridge() {
    if (!canOpenFridge()) return false;
    build();
    renderQuantities();
    const panel = kitchenInterface.querySelector('.fridge-panel');
    panel.hidden = false;
    mode = 'fridge';
    kitchenInterface.classList.add('is-open');
    // Mesuré avant que l'animation d'ouverture ne change son échelle.
    fitFridge();
    // La porte du frigo dessiné dans la pièce s'ouvre aussi.
    openLeaf('#kitchen-fridge');
    animateFridgeOpening(panel);
    // L'animal vient regarder depuis le sol, devant le frigo.
    petView.visitSoon(watchSpot());
    scheduleImpatience();
    kitchenInterface.querySelector('.food-chip:not(.is-out)')?.focus({ preventScroll: true });
    return true;
  }

  /**
   * Le frigo ouvert ne doit jamais couvrir la planche, puisqu'on y porte les aliments. La position de la planche à l'écran dépend
   * du recadrage de la pièce (chaque écran est différent), donc on la mesure : le frigo s'arrête avant la planche, plus étroit
   * s'il y a de la place à gauche, sinon plus bas (ses quatre aliments sur une seule ligne). Jamais de frigo à faire défiler :
   * tous les aliments restent visibles.
   */
  function fitFridge() {
    const panel = kitchenInterface?.querySelector('.fridge-panel');
    const board = frame.querySelector('#kitchen-board');
    if (!panel || panel.hidden || !board) return;

    panel.style.maxWidth = '';
    panel.classList.remove('is-short', 'is-narrow');
    const panelCoversBoard = rectsOverlap(panel.getBoundingClientRect(), board.getBoundingClientRect());
    if (!panelCoversBoard) return;

    const availableWidth = board.getBoundingClientRect().left - panel.getBoundingClientRect().left - 12;
    if (availableWidth >= 190) {
      panel.style.maxWidth = `${availableWidth}px`;
      panel.classList.toggle('is-narrow', availableWidth < 330);
      return;
    }
    panel.classList.add('is-short');
  }
  window.addEventListener('resize', () => fitFridge());

  function hideFridgePanel(panel) {
    if (isMotionReduced() || panel.hidden) {
      panel.hidden = true;
      return;
    }
    gsap.to(panel, {
      opacity: 0,
      scale: 0.9,
      duration: 0.2,
      transformOrigin: '0% 40%',
      onComplete: () => {
        panel.hidden = true;
        gsap.set(panel, { clearProps: 'all' });
      },
    });
  }

  function close() {
    if (!kitchenInterface || mode === 'closed') return;
    endCarry(true);
    if (mode === 'prep') kitchenInterface.querySelector('.prep-panel').hidden = true;
    recipe = null;
    mode = 'closed';
    closeLeaf('#kitchen-fridge');
    clearTimeout(impatienceTimer);
    kitchenInterface.classList.remove('is-open');
    hideFridgePanel(kitchenInterface.querySelector('.fridge-panel'));
  }

  /** L'animal a faim et le repas n'arrive pas : il montre de l'impatience de temps en temps (sans jamais parler). */
  function scheduleImpatience() {
    clearTimeout(impatienceTimer);
    if (getState().pet.hunger >= 45) return;
    impatienceTimer = setTimeout(showImpatience, 9000);
  }

  function showImpatience() {
    const kitchenIsStillOpen = mode !== 'closed' && !isServing;
    if (!kitchenIsStillOpen) return;
    petView.react('needy', 0);
    scheduleImpatience();
  }

  // ---- Prendre un aliment ----

  function carriedFoodFromChip(chip) {
    if (chip.classList.contains('prep-plate')) {
      return { key: recipe.key, prepared: true, art: foodArt(recipe.key, 'ready'), from: 'plate', source: chip };
    }
    const foodKey = chip.dataset.food;
    return { key: foodKey, prepared: false, art: foodArt(foodKey), from: 'fridge', source: chip };
  }

  function onChipDown(event) {
    const chip = event.target.closest('.food-chip, .prep-plate');
    if (!chip || event.button > 0 || pendingPress || isServing) return;
    // Un aliment pris par un clic est déjà en main : son dépôt est géré par onPointerUp.
    if (carriedFood) return;
    const food = carriedFoodFromChip(chip);
    if (chip.classList.contains('is-out')) {
      shake(chip);
      return;
    }
    startPress(food, event);
  }

  /** Le sac de croquettes sur le plan de travail (une zone de la pièce, voir rooms.js) : le repas simple, toujours disponible. */
  function kibbleDown(event) {
    if (isServing || carriedFood || pendingPress || event.button > 0) return;
    if (!getState().pet.alive || getState().activity.type === 'sleep') return;
    build();
    startPress({ key: null, prepared: false, art: foodArt(null), from: 'kibble', source: event.currentTarget }, event);
  }

  function startPress(food, event) {
    const state = getState();
    // Même refus que le serveur, mais avant toute animation.
    if (state.pet.hunger >= state.limits.feed_above) {
      notify(`${petName()} n'a plus faim.`);
      return;
    }
    pendingPress = { source: food, x: event.clientX, y: event.clientY, moved: false, id: event.pointerId };
    try {
      event.target.setPointerCapture?.(event.pointerId);
    } catch (error) {
      // L'élément a déjà disparu : rien à capturer.
    }
  }

  function onPointerMove(event) {
    if (pendingPress && !pendingPress.moved) {
      const distance = Math.hypot(event.clientX - pendingPress.x, event.clientY - pendingPress.y);
      if (distance > DRAG_THRESHOLD_PX) {
        pendingPress.moved = true;
        beginCarry(pendingPress.source, event.clientX, event.clientY);
      }
    }
    if (carriedFood) moveGhost(event.clientX, event.clientY);
  }

  function onPointerUp(event) {
    if (pendingPress) {
      const press = pendingPress;
      pendingPress = null;
      if (press.moved) {
        // Fin d'un glissement.
        drop(event.clientX, event.clientY);
        return;
      }
      // Un simple clic : l'aliment est en main, le clic suivant le pose.
      beginCarry(press.source, event.clientX, event.clientY, true);
      return;
    }
    if (carriedFood && carriedFood.clickMode) drop(event.clientX, event.clientY);
  }

  function onPointerCancel() {
    if (pendingPress) pendingPress = null;
    if (carriedFood && !carriedFood.clickMode) endCarry(true);
  }

  function createGhost(art) {
    ghost = document.createElement('div');
    ghost.className = 'food-ghost';
    ghost.innerHTML = art;
    frame.appendChild(ghost);
  }

  function beginCarry(food, x, y, clickMode = false) {
    carriedFood = { ...food, clickMode };
    createGhost(food.art);
    food.source?.classList.add('is-lifted');
    kitchenInterface.classList.add('is-carrying');
    kitchenInterface.querySelector('[data-ring=bowl]').classList.add('is-on');
    const canBePrepared = recipeOf(food.key) && !food.prepared;
    if (canBePrepared) kitchenInterface.querySelector('[data-ring=board]').classList.add('is-on');
    placeDropRings();
    if (!isMotionReduced()) {
      gsap.fromTo(ghost.firstElementChild, { scale: 0.7 }, { scale: 1, duration: 0.18, ease: 'back.out(2)' });
    }
    moveGhost(x, y);
    clearTimeout(impatienceTimer);
    scheduleImpatience();
    document.documentElement.classList.add('is-carrying-food');
  }

  /** Place les anneaux lumineux autour de la gamelle et de la planche, là où elles se trouvent à l'écran. */
  function placeDropRings() {
    const ringTargets = [['bowl', '#kitchen-bowl'], ['board', '#kitchen-board']];
    ringTargets.forEach(([ringName, targetSelector]) => {
      const targetRect = rectOf(targetSelector);
      const frameRect = frame.getBoundingClientRect();
      const ring = kitchenInterface.querySelector(`[data-ring=${ringName}]`);
      if (!targetRect) return;
      const padding = ringName === 'bowl' ? 26 : 18;
      Object.assign(ring.style, {
        left: `${targetRect.left - frameRect.left - padding}px`,
        top: `${targetRect.top - frameRect.top - padding}px`,
        width: `${targetRect.width + padding * 2}px`,
        height: `${targetRect.height + padding * 2}px`,
      });
    });
  }

  /** Les zones de dépôt sous le pointeur. La planche ne compte que pour un aliment qui a une recette et n'est pas encore préparé. */
  function dropTargetsAt(x, y) {
    const isOverBowl = isInsideRect(rectOf('#kitchen-bowl'), x, y, BOWL_DROP_MARGIN);
    const isOverBoard = !carriedFood.prepared && recipeOf(carriedFood.key)
      && isInsideRect(rectOf('#kitchen-board'), x, y, BOARD_DROP_MARGIN);
    const visibleFridgeRect = kitchenInterface.querySelector('.fridge-panel:not([hidden])')?.getBoundingClientRect();
    const isOverFridge = isInsideRect(visibleFridgeRect, x, y);
    return { isOverBowl, isOverBoard, isOverFridge };
  }

  /** L'animal suit des yeux l'aliment qui passe (au plus une fois toutes les 400 ms). */
  function petFollowsFood(x) {
    const now = Date.now();
    if (now - lastGlanceTime <= 400) return;
    lastGlanceTime = now;
    const petRect = document.getElementById('pet')?.getBoundingClientRect();
    if (!petRect) return;
    const petCentreX = petRect.left + petRect.width / 2;
    const direction = (x - petCentreX) / (frame.clientWidth / 3);
    petView.glance(Math.max(-1, Math.min(1, direction)));
  }

  function moveGhost(x, y) {
    if (!ghost) return;
    const position = toFramePosition(x, y);
    // GSAP gère la transformation de l'image portée (giveBack l'anime aussi).
    gsap.set(ghost, { x: position.x, y: position.y });

    const { isOverBowl, isOverBoard, isOverFridge } = dropTargetsAt(x, y);
    kitchenInterface.querySelector('[data-ring=bowl]').classList.toggle('is-hot', !!isOverBowl);
    kitchenInterface.querySelector('[data-ring=board]').classList.toggle('is-hot', !!isOverBoard);
    kitchenInterface.querySelector('.fridge-panel').classList.toggle('is-hot', !!isOverFridge && !isOverBowl);
    ghost.classList.toggle('is-over', !!(isOverBowl || isOverBoard));

    // Quand l'aliment arrive au-dessus de la gamelle, l'animal vient l'attendre.
    if (isOverBowl && !ghostWasOverBowl) petView.visitSoon('bowl');
    ghostWasOverBowl = !!isOverBowl;
    petFollowsFood(x);
  }

  // ---- Poser l'aliment ----

  function drop(x, y) {
    if (!carriedFood) return;
    const { isOverBowl, isOverBoard, isOverFridge } = dropTargetsAt(x, y);
    if (isOverBowl) {
      serveCarriedFood();
      return;
    }
    if (isOverBoard) {
      const foodKey = carriedFood.key;
      endCarry(true);
      startPrep(foodKey);
      return;
    }
    if (isOverFridge && carriedFood.from === 'fridge') {
      // Reposé dans le frigo : il ne s'est rien passé.
      endCarry(true);
      return;
    }
    // Partout ailleurs, l'aliment retourne d'où il vient.
    giveBack();
  }

  /** L'image portée revient vers l'endroit d'où l'aliment a été pris, puis disparaît. */
  function giveBack() {
    const food = carriedFood;
    if (!food || !ghost) {
      endCarry(true);
      return;
    }
    const sourceRect = food.source?.isConnected ? food.source.getBoundingClientRect() : null;
    if (!sourceRect || isMotionReduced()) {
      endCarry(true);
      return;
    }
    const sourceCentre = toFramePosition(sourceRect.left + sourceRect.width / 2, sourceRect.top + sourceRect.height / 2);
    gsap.to(ghost, {
      x: sourceCentre.x,
      y: sourceCentre.y,
      scale: 0.8,
      opacity: 0.4,
      duration: 0.25,
      ease: 'power2.in',
      onComplete: () => endCarry(true),
    });
  }

  function removeGhost() {
    if (!ghost) return;
    gsap.killTweensOf(ghost);
    ghost.remove();
    ghost = null;
  }

  function endCarry(clearRings) {
    removeGhost();
    carriedFood?.source?.classList.remove('is-lifted');
    carriedFood = null;
    pendingPress = null;
    ghostWasOverBowl = false;
    document.documentElement.classList.remove('is-carrying-food');
    if (!kitchenInterface || !clearRings) return;
    kitchenInterface.classList.remove('is-carrying');
    kitchenInterface.querySelectorAll('.drop-ring').forEach((ring) => ring.classList.remove('is-on', 'is-hot'));
    kitchenInterface.querySelector('.fridge-panel')?.classList.remove('is-hot');
  }

  async function serveCarriedFood() {
    if (isServing || !carriedFood) return;
    isServing = true;
    const food = carriedFood;
    const ghostRect = ghost.getBoundingClientRect();
    const ghostCentre = toFramePosition(ghostRect.left + ghostRect.width / 2, ghostRect.top + ghostRect.height / 2);
    ghost.classList.add('is-dropped');
    const accepted = await serve(food.key, { art: food.art, from: ghostCentre, prepared: food.prepared });
    isServing = false;
    if (accepted) {
      endCarry(true);
      close();
    } else {
      // Le serveur a refusé (plus d'aliment, plus faim...) : l'aliment retourne à sa place.
      giveBack();
    }
  }

  async function keyboardServe(foodKey) {
    if (isServing || (inventory()[foodKey] ?? 0) <= 0) return;
    const state = getState();
    if (state.pet.hunger >= state.limits.feed_above) {
      notify(`${petName()} n'a plus faim.`);
      return;
    }
    isServing = true;
    // Sans pointeur, l'aliment tombe d'un peu au-dessus du centre de la gamelle.
    const bowlRect = rectOf('#kitchen-bowl');
    const bowlTop = toFramePosition(bowlRect.left + bowlRect.width / 2, bowlRect.top);
    const accepted = await serve(foodKey, { art: foodArt(foodKey), from: { x: bowlTop.x, y: bowlTop.y - 70 }, prepared: false });
    isServing = false;
    if (accepted) close();
  }

  // ---- Préparation : trois petites recettes ----

  function startPrep(foodKey) {
    if (!recipeOf(foodKey) || mode === 'closed') return;
    const recipeType = recipeOf(foodKey);
    const panel = kitchenInterface.querySelector('.prep-panel');
    // Chaque préparation repart d'une planche neuve : la précédente gardait ses écouteurs, qui s'accumulaient
    // (au deuxième burger d'une visite, un appui posait deux couches).
    const previousStage = panel.querySelector('[data-stage]');
    const stage = previousStage.cloneNode(false);
    previousStage.replaceWith(stage);
    stage.className = `prep-stage prep-${recipeType}`;
    recipe = { key: foodKey, step: 0, done: false, total: RECIPE_STEP_COUNT[recipeType] };
    kitchenInterface.querySelector('.fridge-panel').hidden = true;
    panel.hidden = false;
    mode = 'prep';
    renderStepDots();
    petView.visitSoon(watchSpot());

    const setupByRecipe = { cut: setupCut, stack: setupStack, decorate: setupDecorate };
    setupByRecipe[recipeType](stage);

    if (!isMotionReduced()) {
      gsap.fromTo(panel, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.25, ease: 'power2.out', clearProps: 'transform' });
    }
  }

  /** Les petits points sous la planche : un par étape, allumés au fur et à mesure. */
  function renderStepDots() {
    const dots = [];
    for (let stepIndex = 0; stepIndex < recipe.total; stepIndex += 1) {
      dots.push(`<i class="${stepIndex < recipe.step ? 'is-on' : ''}"></i>`);
    }
    kitchenInterface.querySelector('.prep-dots').innerHTML = dots.join('');
  }

  function advanceRecipe(stage) {
    recipe.step += 1;
    renderStepDots();
    if (recipe.step >= recipe.total) finishPrep(stage);
  }

  /** L'aliment est prêt : il est posé sur une assiette qu'on peut porter jusqu'à la gamelle. */
  function finishPrep(stage) {
    recipe.done = true;
    const plate = document.createElement('button');
    plate.type = 'button';
    plate.className = 'prep-plate';
    plate.setAttribute('aria-label', `${items[recipe.key]?.name ?? ''} préparé : à déposer dans la gamelle`);
    plate.innerHTML = `<span class="food-pic">${foodArt(recipe.key, 'ready')}</span>`;
    stage.replaceChildren(plate);
    stage.classList.add('is-done');
    if (!isMotionReduced()) {
      gsap.fromTo(plate, { scale: 0.5, rotation: -8 }, { scale: 1, rotation: 0, duration: 0.5, ease: 'back.out(2.4)' });
    }
    petView.visitSoon('bowl');
  }

  function cancelPrep() {
    if (mode !== 'prep') return;
    endCarry(true);
    kitchenInterface.querySelector('.prep-panel').hidden = true;
    recipe = null;
    mode = 'fridge';
    // L'aliment retourne au frigo : il n'a jamais été utilisé.
    kitchenInterface.querySelector('.fridge-panel').hidden = false;
    fitFridge();
    renderQuantities();
  }

  /**
   * Pomme : trois coups de couteau à travers le fruit. Un geste compte comme une coupe quand le chemin parcouru dépasse
   * un peu plus de la moitié de la largeur de la pomme.
   */
  function setupCut(stage) {
    const knifeDrawing = layer('<path d="M8 40L50 14L54 20L16 48Z" fill="#cfd6db" stroke="#4a3426" stroke-width="2.4" stroke-linejoin="round"/><rect x="2" y="42" width="16" height="8" rx="3" transform="rotate(-33 10 46)" fill="#b8805a" stroke="#4a3426" stroke-width="2.4"/>');
    stage.innerHTML = `<span class="food-pic big">${foodArt('apple')}</span><span class="cut-lines"></span><span class="knife" hidden>${knifeDrawing}</span>`;
    const apple = stage.querySelector('.food-pic');
    const knife = stage.querySelector('.knife');
    const cutLines = stage.querySelector('.cut-lines');
    let stroke = null;   // le geste en cours : { x, y, path, last }

    function pointInStage(event) {
      const stageRect = stage.getBoundingClientRect();
      return { x: event.clientX - stageRect.left, y: event.clientY - stageRect.top };
    }

    function onStrokeStart(event) {
      if (recipe.done) return;
      const point = pointInStage(event);
      stroke = { x: point.x, y: point.y, path: 0, last: point };
      knife.hidden = false;
      stage.setPointerCapture?.(event.pointerId);
    }

    function onStrokeMove(event) {
      const point = pointInStage(event);
      if (!recipe.done) {
        knife.hidden = false;
        knife.style.transform = `translate(${point.x}px, ${point.y}px)`;
      }
      if (!stroke) return;
      stroke.path += Math.hypot(point.x - stroke.last.x, point.y - stroke.last.y);
      stroke.last = point;
    }

    function addCutLine() {
      const cutLine = document.createElement('i');
      cutLine.style.top = `${(recipe.step + 1) * 25}%`;
      cutLines.appendChild(cutLine);
      if (!isMotionReduced()) {
        gsap.fromTo(apple, { rotation: -3 }, { rotation: 0, duration: 0.25, ease: 'elastic.out(1,.4)' });
        gsap.fromTo(cutLine, { scaleX: 0 }, { scaleX: 1, duration: 0.15 });
      }
    }

    function onStrokeEnd() {
      if (!stroke) return;
      const requiredLength = apple.getBoundingClientRect().width * 0.55;
      const isLongEnough = stroke.path >= requiredLength;
      stroke = null;
      if (!isLongEnough || recipe.done) return;
      addCutLine();
      advanceRecipe(stage);
    }

    stage.addEventListener('pointerdown', onStrokeStart);
    stage.addEventListener('pointermove', onStrokeMove);
    stage.addEventListener('pointerup', onStrokeEnd);
    stage.addEventListener('pointercancel', () => { stroke = null; });
    stage.addEventListener('pointerleave', () => { knife.hidden = true; });
  }

  /** Le burger et le gâteau avancent d'une étape à chaque clic, ou à chaque appui sur Entrée ou Espace. */
  function listenForTaps(stage, onTap) {
    stage.addEventListener('click', onTap);
    stage.addEventListener('keydown', (event) => {
      if (!isActivationKey(event.key)) return;
      event.preventDefault();
      onTap();
    });
    stage.focus({ preventScroll: true });
  }

  /** Burger : quatre appuis, une couche tombe sur l'assiette à chaque fois. */
  function setupStack(stage) {
    const plateDrawing = layer('<ellipse cx="32" cy="50" rx="30" ry="9" fill="#fffaf1" stroke="#d9c5a6" stroke-width="2.4"/>');
    stage.innerHTML = `<span class="stack-plate">${plateDrawing}</span><span class="stack-layers"></span>`;
    const layersContainer = stage.querySelector('.stack-layers');
    // Chaque couche est dessinée à sa place dans le burger fini : il suffit de les empiler dans cet ordre.
    const layerOrder = [BUN_BOTTOM, PATTY, LETTUCE, BUN_TOP];
    stage.tabIndex = 0;

    function addLayer() {
      if (recipe.done) return;
      const layerElement = document.createElement('span');
      layerElement.className = 'stack-layer';
      layerElement.innerHTML = layer(layerOrder[recipe.step]);
      layersContainer.appendChild(layerElement);
      if (!isMotionReduced()) {
        gsap.fromTo(layerElement, { y: -90, opacity: 0 }, { y: 0, opacity: 1, duration: 0.45, ease: 'bounce.out' });
      }
      advanceRecipe(stage);
    }

    listenForTaps(stage, addLayer);
  }

  /** Gâteau : trois appuis (crème, bougie, vermicelles). */
  function setupDecorate(stage) {
    // Le gâteau entier porte une cerise : on la retire pour la remplacer par la bougie.
    const cherryMarkup = '<circle cx="32" cy="14" r="5.5" fill="#e8665d" stroke="#4a3426" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>';
    const cakeWithoutCherry = foodArt('cake').replace(cherryMarkup, '');
    const cream = layer('<path d="M12 22Q22 14 32 22T52 22" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/>');
    const candle = layer('<rect x="29.5" y="6" width="5" height="16" rx="2" fill="#8fd3f4" stroke="#4a3426" stroke-width="2.4"/><path d="M32 4Q27 -2 32 -6Q37 -2 32 4Z" transform="translate(0 4)" fill="#ffb347" stroke="#4a3426" stroke-width="2"/>');
    const sprinkles = layer('<g><circle cx="20" cy="28" r="2.2" fill="#6ec6ff"/><circle cx="44" cy="29" r="2.2" fill="#6ec6ff"/><circle cx="26" cy="42" r="2.2" fill="#f6c445"/><circle cx="38" cy="44" r="2.2" fill="#f6c445"/><circle cx="32" cy="34" r="2.2" fill="#f4a6b8"/></g>');
    stage.innerHTML = `<span class="food-pic big cake-base">${cakeWithoutCherry}</span><span class="deco deco-1">${cream}</span><span class="deco deco-2">${candle}</span><span class="deco deco-3">${sprinkles}</span>`;
    stage.tabIndex = 0;

    function addDecoration() {
      if (recipe.done) return;
      const decoration = stage.querySelector(`.deco-${recipe.step + 1}`);
      decoration.classList.add('is-on');
      if (!isMotionReduced()) {
        gsap.fromTo(decoration, { y: -40, opacity: 0, scale: 0.8 }, { y: 0, opacity: 1, scale: 1, duration: 0.4, ease: 'back.out(2)' });
      }
      advanceRecipe(stage);
    }

    listenForTaps(stage, addDecoration);
  }

  // ---- Petits retours visuels ----

  /** Un aliment épuisé refuse d'être pris : il tremble (ou change simplement d'aspect si les animations sont réduites). */
  function shake(element) {
    if (isMotionReduced()) {
      element.classList.add('is-refused');
      setTimeout(() => element.classList.remove('is-refused'), 600);
      return;
    }
    gsap.fromTo(element, { x: -4 }, { x: 0, duration: 0.4, ease: 'elastic.out(1, .25)' });
  }

  /** Un clic sur la planche sans aliment en main : elle s'allume un instant pour montrer à quoi elle sert. */
  function hintBoard() {
    if (!kitchenInterface || mode === 'closed') return;
    const boardRing = kitchenInterface.querySelector('[data-ring=board]');
    placeDropRings();
    boardRing.classList.add('is-on');
    setTimeout(() => {
      if (!carriedFood) boardRing.classList.remove('is-on');
    }, 1400);
  }

  function refresh() {
    renderQuantities();
  }

  function destroy() {
    close();
    removeBackLayers.forEach((removeLayer) => removeLayer());
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerup', onPointerUp);
    document.removeEventListener('pointercancel', onPointerCancel);
    window.removeEventListener('blur', onPointerCancel);
    kitchenInterface?.remove();
  }

  function isOpen() {
    return mode !== 'closed' || !!carriedFood;
  }

  return { openFridge, close, kibbleDown, hintBoard, refresh, destroy, isOpen };
}
