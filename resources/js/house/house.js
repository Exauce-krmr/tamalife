// La maison : quelle pièce est à l'écran et comment passer de l'une à l'autre.
//
// Reçoit : le cadre de la pièce, une fonction qui dit si l'animal peut se déplacer, un éventuel intermédiaire pour les
// demandes du joueur (onRequest, le directeur des activités), le rappel de changement de pièce et la pièce de départ.
// Modifie : data-room du cadre, le nom de la pièce affiché, la porte courante du plan, et ajoute un voile de fondu.
// Renvoie : go(), la pièce courante, l'état du déplacement, canMove() et destroy().
// Dépend de : gsap (le fondu), rooms.js (la liste des pièces) et motion.js (mouvement réduit).
//
// Il n'y a qu'UNE page de jeu. Les pièces sont des calques du même cadre (voir components/house/*.blade.php) : changer
// de pièce est un fondu doux du cadre, sans rechargement ; l'animal est placé à la porte de la nouvelle pièce et entre
// en marchant (pet/view.js, enterRoom). Le plan (.house-plan) est une rangée de petites portes, les portes dessinées
// dans les pièces ramènent à la chambre, et les touches 1 à 5 fonctionnent aussi.
import gsap from 'gsap';
import { ROOMS } from './rooms.js';
import { reducedMotion } from '../shared/motion.js';

export function createHouse({ frame, canMove, onRequest = null, onChange, initial = 'bedroom' }) {
  const plan = document.querySelector('.house-plan');
  const roomLabel = document.getElementById('room-label');
  const fadeVeil = createFadeVeil(frame);
  let current = roomExists(initial) ? initial : 'bedroom';
  let moving = false;

  function show(roomId) {
    frame.dataset.room = roomId;
    if (roomLabel) roomLabel.textContent = ROOMS.find((room) => room.id === roomId)?.label ?? '';
    plan?.querySelectorAll('[data-room-go]').forEach((planDoor) => {
      const isCurrentRoom = planDoor.dataset.roomGo === roomId;
      planDoor.classList.toggle('is-current', isCurrentRoom);
      if (isCurrentRoom) {
        planDoor.setAttribute('aria-current', 'page');
      } else {
        planDoor.removeAttribute('aria-current');
      }
    });
  }

  function enterRoom(roomId, previousRoomId, instant) {
    current = roomId;
    show(roomId);
    onChange(roomId, previousRoomId, { instant });
  }

  function fadeVeilTo(opacity, duration, ease) {
    return new Promise((resolve) => {
      gsap.to(fadeVeil, { opacity, duration, ease, onComplete: resolve });
    });
  }

  /**
   * Va dans une pièce. Renvoie false quand c'est impossible (même pièce, déplacement en cours, animal endormi ou occupé).
   * `force` : le directeur des activités a déjà donné son accord (une porte, le chemin vers la cuisine) ; seul un
   * déplacement en cours peut encore refuser.
   */
  async function go(roomId, { instant = false, force = false } = {}) {
    if (roomId === current || moving || !roomExists(roomId)) return false;
    const mustAskPet = !instant && !force;
    if (mustAskPet && !canMove()) return false;

    moving = true;
    const previousRoomId = current;
    // Ce que le joueur tient (la patte de la manette ou du clavier) est lâché maintenant, avant le fondu (pad/index.js).
    document.dispatchEvent(new CustomEvent('room:leaving', { detail: { from: previousRoomId, to: roomId } }));

    if (instant || reducedMotion()) {
      enterRoom(roomId, previousRoomId, true);
      moving = false;
      return true;
    }
    await fadeVeilTo(1, 0.22, 'sine.in');
    enterRoom(roomId, previousRoomId, false);
    await fadeVeilTo(0, 0.38, 'sine.out');
    moving = false;
    return true;
  }

  // Les demandes du joueur passent par onRequest quand il existe (le directeur décide), sinon directement par go().
  plan?.addEventListener('click', (event) => {
    const planDoor = event.target.closest('[data-room-go]');
    if (planDoor) (onRequest ?? go)(planDoor.dataset.roomGo, planDoor);
  });

  const onNumberKey = (event) => {
    const hasModifier = event.altKey || event.ctrlKey || event.metaKey;
    const isRoomNumber = /^[1-5]$/.test(event.key);
    if (hasModifier || !isRoomNumber) return;
    // Pas pendant une saisie de texte, ni pendant un jeu (l'arène utilise ses propres touches).
    const isTyping = event.target.closest?.('input, textarea, select, [contenteditable]');
    const isGameOpen = document.getElementById('arena');
    if (isTyping || isGameOpen) return;
    (onRequest ?? go)(ROOMS[Number(event.key) - 1].id);
  };
  document.addEventListener('keydown', onNumberKey);

  show(current);
  return {
    go,
    get current() {
      return current;
    },
    get moving() {
      return moving;
    },
    canMove: () => !moving && canMove(),
    destroy() {
      document.removeEventListener('keydown', onNumberKey);
      fadeVeil.remove();
    },
  };
}

function roomExists(roomId) {
  return ROOMS.some((room) => room.id === roomId);
}

/** Le voile qui recouvre la pièce pendant le fondu entre deux pièces. */
function createFadeVeil(frame) {
  const fadeVeil = document.createElement('div');
  fadeVeil.className = 'house-fade';
  fadeVeil.setAttribute('aria-hidden', 'true');
  frame.appendChild(fadeVeil);
  return fadeVeil;
}
