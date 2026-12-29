// Inventory page: installs, replaces and removes the decorations of the room.
// The server checks everything (ownership, slot, one item per slot); this file only sends the request and shows
// the new decor (the answer contains the installed decorations of the room).
import { refreshIcons } from '../shared/icons.js';
import { toast, postJson } from '../shared/ui.js';
import { applyDecor } from '../room/decor.js';

const root = document.getElementById('inventory');
const items = JSON.parse(root.dataset.items);
let placed = JSON.parse(root.dataset.decor);
const preview = document.getElementById('room-preview');

/** Shows, for each decoration of the page, the right button: "Installer" or "Retirer" + the "Installé" label. */
function render() {
  applyDecor(preview, placed, items);
  document.querySelectorAll('[data-decor-card]').forEach((card) => {
    const key = card.dataset.decorCard;
    const slot = items[key].slot;
    const on = placed[slot] === key;
    card.classList.toggle('border-teal', on);
    card.querySelector('[data-place]').classList.toggle('hidden', on);
    card.querySelector('[data-remove]').classList.toggle('hidden', !on);
    const badge = card.querySelector('[data-installed-badge]');
    badge.classList.toggle('hidden', !on);
    badge.classList.toggle('inline-flex', on);
  });
}

async function send(url, body, button) {
  button.disabled = true;
  try {
    const data = await postJson(url, body);
    placed = data.decor;
    render();
    toast(data.message);
    (data.events || []).forEach((e) => { if (e.type === 'memory') toast(`Nouveau souvenir : ${e.memory.title}`, 'ok', { icon: 'book-heart' }); });
  } catch (e) {
    toast(e.message, 'error');
  }
  button.disabled = false;
}

root.addEventListener('click', (event) => {
  const place = event.target.closest('[data-place]');
  const remove = event.target.closest('[data-remove]');
  if (place) send('/room/place', { item: place.dataset.place, slot: place.dataset.slot }, place);
  if (remove) send('/room/remove', { slot: remove.dataset.remove }, remove);
});

render();
refreshIcons();
