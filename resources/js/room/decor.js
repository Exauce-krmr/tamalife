// Shows the decorations installed in the room (the drawings are all in the page, see components/house/decor-layer.blade.php):
// only the installed one of each slot is visible. The curtains keep their shape and animation, only their color changes.
// Used by the game page and by the inventory page (live preview when the player installs something).

/**
 * @param frame   the .room-frame element
 * @param placed  { slot: itemKey }  e.g. { rug: 'rug_sun' }
 * @param items   the catalog of the items (read in MariaDB by app/services/Catalog.php)
 */
export function applyDecor(frame, placed, items) {
  frame.querySelectorAll('.room-decor-item').forEach((el) => {
    el.style.display = placed[el.dataset.slot] === el.dataset.item ? '' : 'none';
  });
  const colors = items[placed.curtains]?.colors;
  if (colors) {
    frame.style.setProperty('--curtain-main', colors.main);
    frame.style.setProperty('--curtain-fold', colors.fold);
  } else {
    frame.style.removeProperty('--curtain-main');
    frame.style.removeProperty('--curtain-fold');
  }
}
