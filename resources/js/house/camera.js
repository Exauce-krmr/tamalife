// La caméra de la pièce sur téléphone : la pièce est plus large que sa cellule et défile horizontalement.
//
// Reçoit : la cellule qui défile (.room-cell, absente sur ordinateur), le cadre de la pièce, l'élément de l'animal et une
// fonction qui replace l'animal quand la pièce change de taille.
// Modifie : la classe .is-focused de la cellule et sa position de défilement.
// Renvoie : focus(), unfocus(), follow() et destroy().
// Dépend de : rien d'autre (les styles de .is-focused sont dans app.css).
//
//   - Pendant une activité qui utilise toute la pièce (frigo -> gamelle, bain, brossage, balle, un jeu), la pièce est
//     montrée en entier (.is-focused), AVANT que l'activité ne mesure quoi que ce soit : focus(). Elle défile de nouveau
//     quand plus aucune activité n'a été vue depuis un moment (1,5 s).
//   - Sinon la vue suit l'animal, mais seulement quand c'est L'ANIMAL qui bouge (pas quand le joueur fait défiler pour
//     regarder quelque chose), jamais pendant qu'un doigt ou la souris est sur la pièce (un toucher doit tomber là où il
//     visait), et jamais dans les 4 s qui suivent un défilement du joueur.
// Sur ordinateur, la pièce tient dans sa cellule : rien ici ne fait quoi que ce soit.

/** Ce qui, dans la pièce, signale une activité qui a besoin de toute la pièce. */
const ACTIVITY_SELECTOR = '.kitchen-ui.is-open, .bathroom-ui.is-open, .bath-ui:not([hidden]), .fetch-layer, .arena, .food-ghost, .kitchen-ui.is-carrying';
const FOLLOW_INTERVAL_MS = 700;           // délai entre deux regards sur la position de l'animal
const PLAYER_PANNED_DELAY_MS = 4000;      // durée pendant laquelle la vue reste là où le joueur l'a mise
const PLAYER_TOUCHED_DELAY_MS = 1500;     // délai après un toucher avant que la vue puisse bouger
const UNFOCUS_DELAY_MS = 1500;
const PET_MOVE_THRESHOLD = 8;             // en pixels : en dessous, l'animal n'a pas vraiment bougé
const EDGE_MARGIN_RATIO = 0.2;            // l'animal est suivi quand il entre dans les 20 % du bord de la cellule

/**
 * @param {object} deps
 * @param {HTMLElement|null} deps.cell   la cellule qui défile (.room-cell)
 * @param {HTMLElement} deps.frame       la pièce (.room-frame)
 * @param {HTMLElement} deps.pet         l'animal (#pet)
 * @param {() => void} deps.relayout     replace l'animal après un changement de taille de la pièce
 */
export function createRoomCamera({ cell, frame, pet, relayout }) {
  let unfocusTimer = 0;
  let isFollowing = false;          // un défilement demandé par la caméra (tout autre défilement vient du joueur)
  let playerPannedAt = 0;
  let isPointerOnRoom = false;
  let playerTouchedAt = 0;
  let lastPetXInRoom = null;

  // Le +2 absorbe les arrondis de mesure : une pièce qui tient presque dans sa cellule ne défile pas.
  function roomPans() {
    return !!cell && cell.scrollWidth > cell.clientWidth + 2;
  }

  /** Montre toute la pièce (une activité commence). */
  function focus() {
    clearTimeout(unfocusTimer);
    if (!cell || cell.classList.contains('is-focused')) return;
    cell.classList.add('is-focused');
    relayout();
  }

  /** Revient à la pièce qui défile, centrée sur l'animal. */
  function unfocus() {
    clearTimeout(unfocusTimer);
    if (!cell?.classList.contains('is-focused')) return;
    cell.classList.remove('is-focused');
    relayout();
    follow(false);
  }

  /** Centre la vue sur l'animal. */
  function follow(smooth = true) {
    if (!roomPans()) return;
    const cellBox = cell.getBoundingClientRect();
    const petBox = pet.getBoundingClientRect();
    const petCentreX = petBox.left + petBox.width / 2;
    const cellCentreX = cellBox.left + cellBox.width / 2;
    isFollowing = true;
    cell.scrollTo({ left: cell.scrollLeft + petCentreX - cellCentreX, behavior: smooth ? 'smooth' : 'auto' });
  }

  // La fin d'une activité se voit dans la pièce elle-même (son calque disparaît) : la pièce défile de nouveau un peu après.
  function watchActivityEnd() {
    if (!cell?.classList.contains('is-focused')) return;
    clearTimeout(unfocusTimer);
    if (frame.querySelector(ACTIVITY_SELECTOR)) return;
    unfocusTimer = setTimeout(() => {
      const activityCameBack = frame.querySelector(ACTIVITY_SELECTOR);
      if (!activityCameBack) unfocus();
    }, UNFOCUS_DELAY_MS);
  }

  const activityWatch = new MutationObserver(watchActivityEnd);
  activityWatch.observe(frame, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'] });

  const onScroll = () => {
    if (!isFollowing) playerPannedAt = Date.now();
  };
  const onScrollEnd = () => {
    isFollowing = false;
  };
  const onPointerDown = () => {
    isPointerOnRoom = true;
    playerTouchedAt = Date.now();
    // Un suivi en cours s'arrête net : la pièce ne doit pas glisser sous le doigt.
    if (isFollowing) {
      isFollowing = false;
      cell.scrollTo({ left: cell.scrollLeft, behavior: 'instant' });
    }
  };
  const onPointerUp = () => {
    isPointerOnRoom = false;
    playerTouchedAt = Date.now();
  };
  const onPointerCancel = () => {
    isPointerOnRoom = false;
  };
  const onResize = () => follow(false);

  cell?.addEventListener('scroll', onScroll, { passive: true });
  cell?.addEventListener('scrollend', onScrollEnd);
  cell?.addEventListener('pointerdown', onPointerDown, { capture: true });
  document.addEventListener('pointerup', onPointerUp, true);
  document.addEventListener('pointercancel', onPointerCancel, true);
  window.addEventListener('resize', onResize);

  /** Suit l'animal s'il a bougé de lui-même et s'approche du bord de la vue, sauf si le joueur vient d'agir. */
  function followPetIfItMoved() {
    if (!roomPans() || document.hidden) return;
    const frameBox = frame.getBoundingClientRect();
    const petBox = pet.getBoundingClientRect();
    const petCentreX = petBox.left + petBox.width / 2;
    // Position dans la pièce (et non à l'écran) : un défilement du joueur ne compte pas comme un mouvement de l'animal.
    const petXInRoom = petCentreX - frameBox.left;
    const petMoved = lastPetXInRoom !== null && Math.abs(petXInRoom - lastPetXInRoom) > PET_MOVE_THRESHOLD;
    lastPetXInRoom = petXInRoom;

    const now = Date.now();
    const playerPannedRecently = now - playerPannedAt < PLAYER_PANNED_DELAY_MS;
    const playerTouchedRecently = now - playerTouchedAt < PLAYER_TOUCHED_DELAY_MS;
    if (!petMoved || playerPannedRecently || isPointerOnRoom || playerTouchedRecently) return;

    const cellBox = cell.getBoundingClientRect();
    const edgeMargin = cellBox.width * EDGE_MARGIN_RATIO;
    const petNearLeftEdge = petCentreX < cellBox.left + edgeMargin;
    const petNearRightEdge = petCentreX > cellBox.right - edgeMargin;
    if (petNearLeftEdge || petNearRightEdge) follow();
  }

  const followTimer = setInterval(followPetIfItMoved, FOLLOW_INTERVAL_MS);

  function destroy() {
    clearInterval(followTimer);
    clearTimeout(unfocusTimer);
    activityWatch.disconnect();
    cell?.removeEventListener('scroll', onScroll);
    cell?.removeEventListener('scrollend', onScrollEnd);
    cell?.removeEventListener('pointerdown', onPointerDown, { capture: true });
    document.removeEventListener('pointerup', onPointerUp, true);
    document.removeEventListener('pointercancel', onPointerCancel, true);
    window.removeEventListener('resize', onResize);
  }

  return { focus, unfocus, follow, destroy };
}
