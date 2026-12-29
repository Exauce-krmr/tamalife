// La liste de choix au-dessus du dock (#picker) : « avec quel objet ? » pour un soin, « le réveiller ? » pour un animal endormi.
//
// Entrées : l'élément #picker de la page.
// Ce qu'il change : le contenu de #picker (un bouton « Fermer » puis un bouton par choix) et sa classe hidden. À la création,
//           il inscrit la couche « choix » dans la pile du « retour » (Échap, bouton B : ui/back.js) et ferme la liste
//           quand on appuie ailleurs que sur elle ou sur un objet de la pièce.
// Sorties : createPicker() renvoie show(choices, { animated }), hide() et isOpen(). Un choix est { label, icon, onSelect }.
// Dépendances : gsap, icons.js (refreshIcons), ui/back.js.
import gsap from 'gsap';
import { refreshIcons } from '../shared/icons.js';
import * as backStack from '../ui/back.js';

export function createPicker(pickerElement) {
  const isOpen = () => !pickerElement.classList.contains('hidden');

  function hide() {
    pickerElement.classList.add('hidden');
  }

  /** Une sortie claire : rien n'est fait, rien n'est utilisé (à ne pas confondre avec « Sans objet », qui soigne sans rien utiliser). */
  function addCloseButton() {
    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'picker-close';
    closeButton.setAttribute('aria-label', 'Fermer la liste');
    closeButton.dataset.tip = 'Fermer : rien n\'est utilisé';
    closeButton.innerHTML = '<i data-lucide="x" class="size-4"></i>Fermer';
    closeButton.onclick = hide;
    pickerElement.appendChild(closeButton);
  }

  function addChoiceButton({ label, icon, onSelect }) {
    const choiceButton = document.createElement('button');
    choiceButton.className = 'btn btn-soft text-sm';
    choiceButton.innerHTML = `<i data-lucide="${icon}" class="size-4"></i>${label}`;
    choiceButton.onclick = () => onSelect();
    pickerElement.appendChild(choiceButton);
  }

  function show(choices, { animated = false } = {}) {
    pickerElement.innerHTML = '';
    addCloseButton();
    choices.forEach(addChoiceButton);
    refreshIcons();
    pickerElement.classList.remove('hidden');
    if (animated) animateIn();
  }

  // fromTo avec les valeurs d'arrivée écrites (jamais gsap.from) : relancé pendant qu'il tourne, gsap.from prendrait la
  // position à mi-chemin pour « arrivée » et laisserait un bouton décalé de quelques pixels pour de bon
  function animateIn() {
    gsap.fromTo(pickerElement.children,
      { y: 10, opacity: 0 },
      { y: 0, opacity: 1, stagger: 0.05, duration: 0.25, overwrite: true, clearProps: 'transform,opacity' });
  }

  /** Un appui ailleurs que sur la liste ou sur un objet de la pièce ferme la liste. */
  function hideOnPressOutside(event) {
    if (!isOpen() || event.target.closest('#picker, .room-zone')) return;
    hide();
  }

  backStack.layer({ name: 'choix', rank: backStack.RANK.POPOVER, isOpen, close: () => hide() });
  document.addEventListener('pointerdown', hideOnPressOutside);

  return { show, hide, isOpen };
}
