// Toucher l'animal : appuyer sur lui puis glisser doucement est une caresse (pet/behaviour/touch.js), une tape rapide dit « je suis là ».
// Le navigateur dit seulement CE qui s'est passé ; le serveur décide ce que chaque geste donne (affection, caractère, façon dont
// l'animal le reçoit). Rien n'est calculé ici, seule la MANIÈRE dont le joueur caresse est gérée.
//
// Entrées : l'élément de l'animal, le cadre de la pièce, la vue de l'animal, la session (sommeil, interact vers le serveur),
//           canTouch() (on ne peut pas toucher pendant une demande, le memory ou le bain) et getCurrentRoom().
// Ce qu'il change : un anneau .touch-ring sous la main, la classe is-caressing du cadre pendant une caresse. À la création, il
//           pose un écouteur pointerdown (en capture) sur l'animal et crée le module de toucher (pet/behaviour/touch.js).
// Sorties : createPetCaress() renvoie l'objet de pet/behaviour/touch.js (game.js appelle destroy() en quittant la page).
// Dépendances : pet/behaviour/touch.js (createTouch), room/floor.js (KEEP_CLEAR : les objets que l'animal ne doit pas cacher).
import { createTouch } from '../pet/behaviour/touch.js';
import { KEEP_CLEAR } from '../room/floor.js';

const TOUCH_RING_MS = 800;             // l'anneau sous la main s'efface tout seul

export function createPetCaress({ petElement, roomFrame, petView, session, canTouch, getCurrentRoom }) {
  // la caresse en cours : { accepted, ended, gained, side, region } ; null quand aucune caresse n'est en cours
  let stroke = null;

  const isPointInside = (rect, event) =>
    event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;

  /**
   * L'animal ne fait que passer devant la table du memory (en entrant) ou s'y est arrêté : un appui qui tombe sur la table est
   * pour la table, pas une caresse (stabilisation du 21 décembre : un appui destiné à la table n'ouvrait rien). Ailleurs, un
   * appui sur l'animal reste une caresse.
   */
  function zoneBehindPet(event) {
    const roomId = getCurrentRoom();
    const keptClearObjects = KEEP_CLEAR[roomId] ?? [];
    return keptClearObjects
      .map(({ name }) => roomFrame.querySelector(`.room-zones[data-room-layer="${roomId}"] .room-zone[data-zone="${name}"]`))
      .find((zone) => {
        const rect = zone?.getBoundingClientRect();
        return rect && isPointInside(rect, event);
      });
  }

  function passPressToObjectBehind(event) {
    if (!petView.inTheWay?.()) return;
    const zone = zoneBehindPet(event);
    if (!zone) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    zone.click();
  }

  /** Un anneau doux là où la main se pose sur l'animal (il s'efface tout seul). */
  function showTouchRing(point) {
    const frameRect = roomFrame.getBoundingClientRect();
    const touchRing = document.createElement('span');
    touchRing.className = 'touch-ring';
    touchRing.style.left = `${point.x - frameRect.left}px`;
    touchRing.style.top = `${point.y - frameRect.top}px`;
    roomFrame.appendChild(touchRing);
    setTimeout(() => touchRing.remove(), TOUCH_RING_MS);
  }

  const showCaressing = (isCaressing) => roomFrame.classList.toggle('is-caressing', isCaressing);

  // ---- Les gestes reçus de pet/behaviour/touch.js ----

  function onHold(side, region, point) {
    if (session.isSleeping()) return;
    showTouchRing(point);
    petView.hold(side, region);
  }

  function onRelease() {
    if (!stroke) petView.release();
  }

  async function onTap(side) {
    if (session.isSleeping()) return petView.react('asleep');     // un animal endormi n'est ni réveillé ni récompensé
    petView.notice(side);
    const answer = await session.interact('tap');
    if (answer) petView.react(answer.reaction, side);
  }

  async function onStrokeStart(side, region) {
    if (session.isSleeping()) {
      stroke = null;
      return petView.react('asleep');
    }
    const currentStroke = { accepted: false, ended: false, gained: 0, side, region };
    stroke = currentStroke;
    showCaressing(true);
    const answer = await session.interact('caress', { seconds: 0 });
    // pendant la réponse, le doigt a pu se lever et une autre caresse commencer : celle-ci n'est plus la bonne
    const isStillCurrent = stroke === currentStroke;
    if (!answer || !isStillCurrent) {
      if (isStillCurrent) showCaressing(false);
      return;
    }
    currentStroke.gained += answer.gain;
    currentStroke.accepted = petView.strokeStart(answer.reaction, currentStroke.side, currentStroke.region);
    if (currentStroke.ended) petView.strokeEnd(currentStroke.gained > 0);    // le doigt était déjà levé
  }

  function onStrokeMove(side, speed, region) {
    if (!stroke) return;
    stroke.side = side;
    if (stroke.accepted) petView.strokeMove(side, speed, region);
  }

  /** Une longue caresse est redite au serveur à intervalles réguliers (pet/behaviour/touch.js en décide le rythme). */
  async function onStrokePing(seconds) {
    const currentStroke = stroke;
    if (!currentStroke || !currentStroke.accepted || currentStroke.ended || session.isSleeping()) return;
    const answer = await session.interact('caress', { seconds });
    if (answer) currentStroke.gained += answer.gain;
  }

  function onStrokeEnd() {
    const currentStroke = stroke;
    stroke = null;
    showCaressing(false);
    if (!currentStroke) return;
    currentStroke.ended = true;
    if (currentStroke.accepted) petView.strokeEnd(currentStroke.gained > 0);
  }

  petElement.addEventListener('pointerdown', passPressToObjectBehind, { capture: true });

  return createTouch({
    target: petElement,
    frame: roomFrame,
    canTouch,
    onHold,
    onRelease,
    onTap,
    onStrokeStart,
    onStrokeMove,
    onStrokePing,
    onStrokeEnd,
    onHover: (side) => petView.follow(side),
  });
}
