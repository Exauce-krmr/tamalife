// Les panneaux de soin de la salle de bain, ouverts par-dessus la pièce comme le frigo de la cuisine.
//
// Rôle : afficher l'étagère et la pharmacie, et laisser le joueur porter un outil ou un soin jusqu'à l'animal.
//   ÉTAGÈRE    les outils de toilettage (brosse, peigne, éponge, chiffon) et, si le joueur le souhaite, un produit de
//              l'inventaire (savon, bain moussant). On prend un outil (glisser, ou cliquer puis cliquer) et on le pose sur
//              l'animal : le brossage commence avec cet outil.
//   PHARMACIE  les trois soins gratuits du serveur (tisane, compresse, sirop). Seul un animal malade peut en recevoir ; le serveur
//              vérifie tout (et un double usage ne donne qu'UN soin).
// Reçoit : le cadre de la pièce, la vue de l'animal (petView), l'état du jeu (getState), le catalogue (items), brush() pour lancer
//          le brossage, care() pour demander un soin au serveur, et notify() pour les messages au joueur.
// Modifie : le DOM de .bathroom-ui, la porte de la pharmacie dessinée dans la pièce, la classe is-carrying-food sur <html>
//           et la pile « retour » (ui/back.js).
// Renvoie : { openShelf, openCabinet, close, refresh, destroy, isOpen, selectedProduct }.
// Dépend de : GSAP, care-art.js, pet/care/groom-feel.js (outils permis par espèce), icons.js, ui/back.js, house/doors.js et motion.js.
// Rien ici ne change un chiffre : le brossage demande au serveur le « clean » habituel quand il est fini, un soin passe par care().
import gsap from 'gsap';
import { refreshIcons } from '../shared/icons.js';
import * as backStack from '../ui/back.js';
import { TOOLS, CARES, BATH } from './care-art.js';
import { toolAllowed } from '../pet/care/groom-feel.js';
import { openLeaf, closeLeaf } from '../house/doors.js';
import { reducedMotion } from '../shared/motion.js';

// Distance en pixels au-delà de laquelle un appui devient un glissement (en dessous, c'est un clic).
const DRAG_THRESHOLD_PX = 8;
const SMALL_SCREEN_QUERY = '(max-width: 520px) and (max-aspect-ratio: 1 / 1), (orientation: landscape) and (max-height: 520px)';
const PRODUCTS = ['soap', 'bubble_bath'];

function isActivationKey(key) {
  return key === 'Enter' || key === ' ';
}

export function createBathroom({ frame, petView, getState, items, brush, care, notify }) {
  // Les fonctions qui retirent nos couches de la pile « retour » (resources/js/ui/back.js).
  const removeBackLayers = [];
  let bathroomInterface = null;
  let mode = 'closed';            // 'closed' | 'shelf' | 'cabinet'
  let carriedThing = null;        // { kind: 'tool' | 'care', key, art, source, clickMode }
  let ghost = null;               // l'image qui suit le pointeur
  let pendingPress = null;        // un appui en cours : { source, x, y, moved }
  let selectedProduct = null;     // 'soap' | 'bubble_bath' | null
  let isBusy = false;

  function isMotionReduced() {
    return reducedMotion();
  }

  function petSpecies() {
    return getState().pet.species;
  }

  function productName(productKey) {
    return items[productKey]?.name ?? productKey;
  }

  /** Convertit une position de l'écran en position dans le cadre de la pièce. */
  function toFramePosition(clientX, clientY) {
    const frameRect = frame.getBoundingClientRect();
    return { x: clientX - frameRect.left, y: clientY - frameRect.top };
  }

  /** Le pointeur est-il sur l'animal ? Une marge généreuse évite de devoir viser précisément. */
  function isOverPet(x, y, margin = 26) {
    const petRect = petView.petRect();
    return x > petRect.left - margin && x < petRect.right + margin && y > petRect.top - margin && y < petRect.bottom + margin;
  }

  // ---- L'interface (construite une seule fois) ----

  function toolChipMarkup([toolKey, tool]) {
    return `<button type="button" class="tool-chip" data-tool="${toolKey}" aria-label="${tool.name}"><span class="care-pic">${tool.art}</span><span class="care-name">${tool.name}</span></button>`;
  }

  function productChipMarkup(productKey) {
    const drawing = productKey === 'soap' ? BATH.soap : BATH.bottle;
    return `<button type="button" class="product-chip" data-product="${productKey}" aria-pressed="false" aria-label="${productName(productKey)}"><span class="care-pic">${drawing}</span><span class="care-name">${productName(productKey)}</span><span class="care-qty" data-qty></span></button>`;
  }

  function cureChipMarkup([careKey, cure]) {
    return `<button type="button" class="cure-chip" data-care="${careKey}" aria-label="${cure.name}, ${cure.hint}"><span class="care-pic">${cure.art}</span><span class="care-name">${cure.name}</span><span class="care-hint">${cure.hint}</span></button>`;
  }

  function interfaceMarkup() {
    const toolChips = Object.entries(TOOLS).map(toolChipMarkup).join('');
    const productChips = PRODUCTS.map(productChipMarkup).join('');
    const cureChips = Object.entries(CARES).map(cureChipMarkup).join('');
    return `
      <div class="drop-ring" data-ring="pet"></div>
      <div class="care-panel shelf-panel" role="dialog" aria-label="Étagère de soins" hidden>
        <p class="care-title">Étagère de soins</p>
        <div class="care-row tools">${toolChips}</div>
        <div class="care-row products">${productChips}</div>
        <button type="button" class="kitchen-exit" data-exit data-tip="Refermer : rien n'est utilisé"><i data-lucide="x"></i><span>Refermer</span></button>
      </div>
      <div class="care-panel cabinet-panel" role="dialog" aria-label="Pharmacie" hidden>
        <p class="care-title">Pharmacie</p>
        <div class="care-row cures">${cureChips}</div>
        <p class="care-note" data-note></p>
        <button type="button" class="kitchen-exit" data-exit data-tip="Refermer : rien n'est utilisé"><i data-lucide="x"></i><span>Refermer</span></button>
      </div>`;
  }

  function onInterfaceClick(event) {
    const productChip = event.target.closest('.product-chip');
    if (productChip) toggleProduct(productChip);
  }

  /** Au clavier, Entrée ou Espace sur un outil ou un soin le donne directement à l'animal ; sur un produit, le choisit. */
  function onInterfaceKeydown(event) {
    const chip = event.target.closest('.tool-chip, .cure-chip, .product-chip');
    if (!chip || !isActivationKey(event.key)) return;
    event.preventDefault();
    if (chip.dataset.product) {
      toggleProduct(chip);
      return;
    }
    const thing = chip.dataset.tool ? { kind: 'tool', key: chip.dataset.tool } : { kind: 'care', key: chip.dataset.care };
    give(thing);
  }

  function registerBackLayers() {
    // Échap ou B : un soin porté retourne d'abord à sa place, ensuite l'étagère ou la pharmacie se referme.
    removeBackLayers.push(
      backStack.layer({
        name: 'soin porté',
        rank: backStack.RANK.GESTURE,
        isOpen: () => !!carriedThing,
        close: () => endCarry(),
      }),
      backStack.layer({
        name: 'étagère',
        rank: backStack.RANK.PANEL,
        isOpen: () => mode !== 'closed' && !carriedThing,
        close: () => close(),
      }),
    );
  }

  function build() {
    if (bathroomInterface) return;
    bathroomInterface = document.createElement('div');
    bathroomInterface.className = 'bathroom-ui';
    bathroomInterface.dataset.roomLayer = 'bathroom';
    bathroomInterface.innerHTML = interfaceMarkup();
    frame.appendChild(bathroomInterface);
    refreshIcons();

    bathroomInterface.addEventListener('pointerdown', onChipDown);
    bathroomInterface.addEventListener('click', onInterfaceClick);
    bathroomInterface.querySelectorAll('[data-exit]').forEach((exitButton) => exitButton.addEventListener('click', close));
    bathroomInterface.addEventListener('keydown', onInterfaceKeydown);
    registerBackLayers();
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
  }

  // ---- Affichage de l'état ----

  /** La flamme ne supporte pas l'eau : les outils mouillés sont grisés pour elle. */
  function renderTools() {
    bathroomInterface.querySelectorAll('.tool-chip').forEach((chip) => {
      const isAllowed = toolAllowed(petSpecies(), chip.dataset.tool);
      chip.classList.toggle('is-out', !isAllowed);
      chip.title = isAllowed ? '' : 'Pas pour lui : pas d’eau';
      chip.setAttribute('aria-disabled', isAllowed ? 'false' : 'true');
    });
  }

  function renderProducts(state) {
    bathroomInterface.querySelectorAll('.product-chip').forEach((chip) => {
      const quantity = state.inventory[chip.dataset.product] ?? 0;
      const isChosen = selectedProduct === chip.dataset.product && quantity > 0;
      chip.querySelector('[data-qty]').textContent = `×${quantity}`;
      chip.classList.toggle('is-out', quantity <= 0);
      chip.classList.toggle('is-on', isChosen);
      chip.setAttribute('aria-pressed', isChosen ? 'true' : 'false');
    });
  }

  /** Les soins ne sont proposés qu'à un animal malade. */
  function renderCures(state) {
    const isIll = state.illness?.active;
    bathroomInterface.querySelectorAll('.cure-chip').forEach((chip) => {
      chip.classList.toggle('is-out', !isIll);
      chip.setAttribute('aria-disabled', isIll ? 'false' : 'true');
    });
    const note = isIll
      ? `${state.pet.name} n’est pas en forme : choisis le soin qui lui convient.`
      : `${state.pet.name} va bien : rien à soigner.`;
    bathroomInterface.querySelector('[data-note]').textContent = note;
  }

  function render() {
    if (!bathroomInterface) return;
    const state = getState();
    renderTools();
    renderProducts(state);
    renderCures(state);
  }

  /** Choisir un produit, ou le retirer s'il était déjà choisi. Un produit épuisé refuse. */
  function toggleProduct(chip) {
    const productKey = chip.dataset.product;
    if ((getState().inventory[productKey] ?? 0) <= 0) {
      shake(chip);
      return;
    }
    selectedProduct = selectedProduct === productKey ? null : productKey;
    render();
  }

  // ---- Ouvrir et fermer les panneaux ----

  function canOpen() {
    const state = getState();
    const petIsAvailable = state.pet.alive && state.activity.type !== 'sleep';
    const isInBathroom = frame.dataset.room === 'bathroom';
    return petIsAvailable && isInBathroom && mode === 'closed';
  }

  /** Où l'animal vient regarder. Sur un petit écran, le panneau occupe la gauche : il se place à droite. */
  function watchSpotFor(panelName) {
    if (window.matchMedia(SMALL_SCREEN_QUERY).matches) return 'toyRight';
    return panelName === 'cabinet' ? 'window' : 'rugR';
  }

  function open(panelName) {
    if (!canOpen()) return false;
    build();
    mode = panelName;
    render();
    const panel = bathroomInterface.querySelector(panelName === 'shelf' ? '.shelf-panel' : '.cabinet-panel');
    panel.hidden = false;
    bathroomInterface.classList.add('is-open');
    // La porte de la pharmacie dessinée dans la pièce tourne sur ses charnières.
    if (panelName === 'cabinet') openLeaf('#bath-cabinet');
    if (!isMotionReduced()) {
      gsap.fromTo(panel,
        { opacity: 0, y: -12, scale: 0.94 },
        { opacity: 1, y: 0, scale: 1, duration: 0.28, ease: 'back.out(1.6)', clearProps: 'transform' });
    }
    petView.visitSoon(watchSpotFor(panelName));
    panel.querySelector('.tool-chip:not(.is-out), .cure-chip:not(.is-out)')?.focus({ preventScroll: true });
    return true;
  }

  function close() {
    if (!bathroomInterface || mode === 'closed') return;
    endCarry();
    bathroomInterface.querySelectorAll('.care-panel').forEach((panel) => { panel.hidden = true; });
    bathroomInterface.classList.remove('is-open');
    if (mode === 'cabinet') closeLeaf('#bath-cabinet');
    mode = 'closed';
  }

  // ---- Porter un objet jusqu'à l'animal ----

  function carriedThingFromChip(chip) {
    if (chip.dataset.tool) {
      return { kind: 'tool', key: chip.dataset.tool, art: TOOLS[chip.dataset.tool].art };
    }
    return { kind: 'care', key: chip.dataset.care, art: CARES[chip.dataset.care].art };
  }

  function onChipDown(event) {
    const chip = event.target.closest('.tool-chip, .cure-chip');
    if (!chip || event.button > 0 || pendingPress || carriedThing || isBusy) return;
    if (chip.classList.contains('is-out')) {
      shake(chip);
      if (chip.dataset.care) notify(`${getState().pet.name} va bien : pas besoin de soin.`);
      return;
    }
    const thing = carriedThingFromChip(chip);
    pendingPress = { source: { ...thing, source: chip }, x: event.clientX, y: event.clientY, moved: false };
    try {
      chip.setPointerCapture?.(event.pointerId);
    } catch (error) {
      // L'élément a déjà disparu : rien à capturer.
    }
  }

  function onPointerMove(event) {
    if (pendingPress && !pendingPress.moved) {
      const distance = Math.hypot(event.clientX - pendingPress.x, event.clientY - pendingPress.y);
      if (distance > DRAG_THRESHOLD_PX) {
        pendingPress.moved = true;
        beginCarry(pendingPress.source, false);
      }
    }
    if (carriedThing) moveGhost(event.clientX, event.clientY);
  }

  function onPointerUp(event) {
    if (pendingPress) {
      const press = pendingPress;
      pendingPress = null;
      if (press.moved) {
        drop(event.clientX, event.clientY);
        return;
      }
      // Un simple clic : l'objet est en main, le clic suivant le pose.
      beginCarry(press.source, true);
      moveGhost(event.clientX, event.clientY);
      return;
    }
    if (carriedThing?.clickMode) drop(event.clientX, event.clientY);
  }

  /** L'anneau lumineux entoure l'animal : c'est là qu'il faut poser l'objet. */
  function placePetRing() {
    const ring = bathroomInterface.querySelector('[data-ring=pet]');
    const petRect = petView.petRect();
    const frameRect = frame.getBoundingClientRect();
    Object.assign(ring.style, {
      left: `${petRect.left - frameRect.left - 12}px`,
      top: `${petRect.top - frameRect.top - 12}px`,
      width: `${petRect.width + 24}px`,
      height: `${petRect.height + 24}px`,
    });
    ring.classList.add('is-on');
  }

  function beginCarry(thing, clickMode) {
    carriedThing = { ...thing, clickMode };
    ghost = document.createElement('div');
    ghost.className = 'food-ghost care-ghost';
    ghost.innerHTML = thing.art;
    frame.appendChild(ghost);
    thing.source?.classList.add('is-lifted');
    placePetRing();
    document.documentElement.classList.add('is-carrying-food');
    if (!isMotionReduced()) {
      gsap.fromTo(ghost.firstElementChild, { scale: 0.7 }, { scale: 1, duration: 0.18, ease: 'back.out(2)' });
    }
  }

  function moveGhost(x, y) {
    if (!ghost) return;
    const position = toFramePosition(x, y);
    gsap.set(ghost, { x: position.x, y: position.y });
    bathroomInterface.querySelector('[data-ring=pet]').classList.toggle('is-hot', isOverPet(x, y));
  }

  function endCarry() {
    if (ghost) {
      gsap.killTweensOf(ghost);
      ghost.remove();
      ghost = null;
    }
    carriedThing?.source?.classList.remove('is-lifted');
    carriedThing = null;
    pendingPress = null;
    document.documentElement.classList.remove('is-carrying-food');
    bathroomInterface?.querySelector('[data-ring=pet]')?.classList.remove('is-on', 'is-hot');
  }

  /** Posé à côté de l'animal : l'objet revient vers sa place sur le panneau, puis disparaît. */
  function returnToShelf() {
    const sourceRect = carriedThing.source?.getBoundingClientRect();
    if (!sourceRect || isMotionReduced()) {
      endCarry();
      return;
    }
    const sourceCentre = toFramePosition(sourceRect.left + sourceRect.width / 2, sourceRect.top + sourceRect.height / 2);
    gsap.to(ghost, {
      x: sourceCentre.x,
      y: sourceCentre.y,
      opacity: 0.4,
      duration: 0.25,
      ease: 'power2.in',
      onComplete: endCarry,
    });
  }

  function drop(x, y) {
    if (!carriedThing) return;
    if (!isOverPet(x, y)) {
      returnToShelf();
      return;
    }
    give({ kind: carriedThing.kind, key: carriedThing.key });
  }

  /** L'objet est sur l'animal : un outil lance le brossage, un soin est donné (le serveur décide). */
  async function give(thing) {
    if (isBusy) return;
    isBusy = true;
    endCarry();
    if (thing.kind === 'tool') {
      if (!toolAllowed(petSpecies(), thing.key)) {
        isBusy = false;
        return;
      }
      close();
      await brush(thing.key, selectedProduct);
    } else {
      const accepted = await care(thing.key);
      if (accepted) close();
      else render();
    }
    isBusy = false;
  }

  /** Un objet refusé tremble (ou change simplement d'aspect si les animations sont réduites). */
  function shake(element) {
    if (isMotionReduced()) {
      element.classList.add('is-refused');
      setTimeout(() => element.classList.remove('is-refused'), 600);
      return;
    }
    gsap.fromTo(element, { x: -4 }, { x: 0, duration: 0.4, ease: 'elastic.out(1,.25)' });
  }

  function destroy() {
    close();
    removeBackLayers.forEach((removeLayer) => removeLayer());
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerup', onPointerUp);
    bathroomInterface?.remove();
  }

  return {
    openShelf: () => open('shelf'),
    openCabinet: () => open('cabinet'),
    close,
    refresh: render,
    destroy,
    isOpen: () => mode !== 'closed' || !!carriedThing,
    selectedProduct: () => selectedProduct,
  };
}
