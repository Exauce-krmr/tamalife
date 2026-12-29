// La gamelle de la pièce où se trouve l'animal.
//
// Rôle : montrer le repas servi. Un jeton de l'aliment choisi tombe dans la gamelle, puis un petit tas apparaît.
// Reçoit : le cadre de la pièce (.room-frame) et une fonction qui donne l'icône Lucide d'un aliment sans dessin.
// Modifie : le DOM de la gamelle (un groupe SVG #room-bowl-pile) et ajoute un jeton temporaire dans le cadre.
// Renvoie : { pile, pour }. pour() se résout avec le tas, que l'animation du repas videra ensuite.
// Dépend de : GSAP, icons.js (refreshIcons) et scene/objects.js (pour les pièces dessinées par la scène).
//
// La chambre a sa propre gamelle, la cuisine a la sienne, au même endroit du dessin. Ce module ne montre que ce qui se voit :
// quand il est appelé, le serveur a déjà accepté le repas et nourri l'animal.
import gsap from 'gsap';
import { refreshIcons } from '../shared/icons.js';
import * as scene from '../scene/objects.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/** Les deux couleurs du tas, selon l'aliment. */
const HEAP_COLOURS = {
  apple: ['#e0584f', '#7fcf6a'],
  treat: ['#ffd35c', '#ff9fc0'],
  burger: ['#b9794a', '#e0b070'],
  cake: ['#ffc2d6', '#fff'],
};
// Une pomme coupée est claire, avec un peu de peau rouge.
const CUT_APPLE_COLOURS = ['#fff6c8', '#e8665d'];
const KIBBLE_COLOURS = ['#b9794a', '#9a6238'];

/** Les six boules du tas : [x, y, rayon], mesurées depuis le bord de la gamelle. */
const HEAP_BALLS = [[-12, -4, 5], [0, -8, 5.5], [12, -4, 5], [-6, -12, 4.5], [6, -13, 4.5], [0, -18, 4]];

/**
 * @param {object} deps
 * @param {HTMLElement} deps.frame                   la pièce (.room-frame)
 * @param {(item: string) => string} deps.iconOf      l'icône Lucide d'un aliment, quand il n'a pas de dessin
 */
export function createBowl({ frame, iconOf }) {
  function activeBowl() {
    const bowlSelector = frame.dataset.room === 'kitchen' ? '#kitchen-bowl' : '#room-bowl';
    return frame.querySelector(bowlSelector);
  }

  /** Le groupe extérieur du tas, créé la première fois. Il contient un seul groupe intérieur : le tas lui-même. */
  function findOrCreateHeapGroup(bowl) {
    let heapGroup = bowl.querySelector('#room-bowl-pile');
    if (heapGroup) return heapGroup;

    heapGroup = document.createElementNS(SVG_NAMESPACE, 'g');
    heapGroup.id = 'room-bowl-pile';
    // Le bord de la gamelle sert d'origine : le tas grandit et rétrécit depuis ce point.
    heapGroup.setAttribute('transform', 'translate(604 548)');
    heapGroup.appendChild(document.createElementNS(SVG_NAMESPACE, 'g'));
    bowl.appendChild(heapGroup);
    return heapGroup;
  }

  function heapColours(item, prepared) {
    if (prepared && item === 'apple') return CUT_APPLE_COLOURS;
    return HEAP_COLOURS[item] ?? KIBBLE_COLOURS;
  }

  function createHeapBall([centreX, centreY, radius], colour) {
    const circle = document.createElementNS(SVG_NAMESPACE, 'circle');
    circle.setAttribute('cx', centreX);
    circle.setAttribute('cy', centreY);
    circle.setAttribute('r', radius);
    circle.setAttribute('fill', colour);
    circle.setAttribute('stroke', '#7a4a2a');
    circle.setAttribute('stroke-width', '1.2');
    return circle;
  }

  /** Le tas de nourriture dans la gamelle, aux couleurs de l'aliment. Il reste caché tant que rien n'est versé. */
  function pile(item, prepared = false) {
    const heapGroup = findOrCreateHeapGroup(activeBowl());
    const heap = heapGroup.firstElementChild;
    heap.setAttribute('display', 'none');

    const colours = heapColours(item, prepared);
    const balls = HEAP_BALLS.map((ball, index) => createHeapBall(ball, colours[index % 2]));
    heap.replaceChildren(...balls);

    gsap.set(heap, { clearProps: 'transform' });
    return heap;
  }

  /** Le jeton qui tombe : le dessin préparé par la cuisine, sinon l'icône de l'aliment. */
  function createFoodToken(item, serve, left, top) {
    const token = document.createElement('span');
    token.className = 'food-token';
    token.innerHTML = serve?.art ?? `<i data-lucide="${iconOf(item) ?? 'utensils'}"></i>`;
    if (serve?.art) token.classList.add('food-token-art');
    token.style.left = `${left}px`;
    token.style.top = `${top}px`;
    return token;
  }

  /** Construit l'animation de la chute du jeton et attend qu'elle se termine. */
  function animateTokenFall(token, item, serve, fall) {
    const timeline = gsap.timeline();
    return new Promise((resolve) => {
      timeline.eventCallback('onComplete', resolve);

      if (serve?.from) {
        // Depuis la cuisine : l'aliment part de la main qui l'a lâché au-dessus de la gamelle.
        const startOffset = { x: serve.from.x - fall.left, y: serve.from.y - fall.top };
        timeline.fromTo(token, { opacity: 1, scale: 1, ...startOffset }, { x: 0, y: 0, duration: 0.28, ease: 'power2.out' });
        // Le sac de croquettes (aliment null) bascule franchement au-dessus de la gamelle.
        const isKibbleBag = item === null || item === undefined;
        timeline.to(token, { rotation: isKibbleBag ? 70 : 18, duration: 0.3, ease: 'sine.inOut' });
        timeline.to(token, { y: fall.distance, duration: 0.3, ease: 'power2.in' }, '>0.05');
      } else {
        timeline
          .fromTo(token, { opacity: 0, scale: 0.5, y: -10 }, { opacity: 1, scale: 1, y: 0, duration: 0.25, ease: 'back.out(2)' })
          .to(token, { y: fall.distance, rotation: 160, duration: 0.5, ease: 'power2.in' }, '>0.1');
      }

      timeline.to(token, { opacity: 0, scale: 0.6, duration: 0.12 });
    });
  }

  /**
   * Un jeton de l'aliment tombe dans la gamelle (depuis la main qui l'a lâché dans la cuisine : `serve.from`), puis le tas apparaît.
   * Se résout avec le tas, que l'animation du repas videra.
   */
  async function pour(item, serve = null) {
    const bowlRect = activeBowl().getBoundingClientRect();
    const frameRect = frame.getBoundingClientRect();

    const tokenLeft = bowlRect.left - frameRect.left + bowlRect.width / 2;
    const tokenTop = Math.max(30, bowlRect.top - frameRect.top - 90);
    const fallDistance = bowlRect.top - frameRect.top - tokenTop + 4;

    const token = createFoodToken(item, serve, tokenLeft, tokenTop);
    frame.appendChild(token);
    refreshIcons();

    await animateTokenFall(token, item, serve, { left: tokenLeft, top: tokenTop, distance: fallDistance });
    token.remove();

    const heap = pile(item, !!serve?.prepared);
    heap.setAttribute('display', 'inline');
    // Si la pièce est dessinée par la scène, c'est elle qui doit aussi dessiner le tas.
    await scene.adoptDrawing(heap);
    scene.fromTo(heap, { scale: 0.2 }, { scale: 1, duration: 0.45, ease: 'back.out(2.2)' });
    await new Promise((resolve) => setTimeout(resolve, 650));
    return heap;
  }

  return { pile, pour };
}
