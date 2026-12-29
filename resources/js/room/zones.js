// Zones tactiles invisibles posées sur les objets de la pièce qui comptent (la gamelle, la balle, les jouets, le lit).
//
// Reçoit : le cadre de la pièce (.room-frame), la liste des définitions de zones (voir rooms.js), la fonction appelée
// quand le joueur utilise un objet, et en option un rappel de survol et le nom de la pièce.
// Modifie : ajoute un calque .room-zones dans le cadre, juste AVANT l'animal (l'animal reste donc au-dessus : le toucher
// le caresse, même devant le lit), et allume ou fait bouger les dessins des objets.
// Renvoie : un petit objet de contrôle (activer, replacer, secouer, indices, présentation, refus, destruction).
// Dépend de : motion.js (mouvement réduit), shadow.js (les parties qui bougent sans leur ombre), scene/objects.js (les tweens).
//
// Les zones ne sont jamais dessinées : les objets restent dans l'illustration. Une zone suit son objet SVG (la pièce est
// recadrée différemment sur chaque écran) et s'utilise à la souris, au doigt, avec la patte (manette ou flèches du
// clavier) ou avec Tab puis Entrée.
import { reducedMotion } from '../shared/motion.js';
import { movingParts } from './shadow.js';
import * as scene from '../scene/objects.js';

const DEFAULT_PADDING = 6;
const RING_LIFETIME_MS = 1200;

// Effet par défaut des objets de la chambre qui n'en déclarent pas ; tous les autres font un petit saut.
const DEFAULT_EFFECT_BY_NAME = { blocks: 'wobble', ball: 'roll', bowl: 'squash', plush: 'squash' };

// Seuls les objets qui font quelque chose de réel se présentent à l'ouverture de la pièce : le décor n'est pas un tutoriel.
const REVEALED_OBJECT_NAMES = ['bowl', 'tub', 'table', 'door'];

/**
 * Crée les zones d'une pièce.
 * Chaque définition de zone contient : name, selector (son dessin), label (lu par les lecteurs d'écran),
 * verb (le mot affiché à côté de la patte), fx (son petit mouvement) et éventuellement pad (marge autour du dessin).
 */
export function createZones(frame, zoneDefinitions, onUse, { onHover = () => {}, room = 'bedroom' } = {}) {
  const layer = createLayer(frame, room);
  const zones = zoneDefinitions.map(createZone);

  // Dans chaque pièce, c'est l'objet LUI-MÊME qui répond au pointeur et au focus de Tab : une lumière douce qui suit
  // son dessin. La zone reste une boîte invisible qui reçoit seulement le toucher : aucun rectangle autour d'un objet.
  function createZone(zoneDefinition) {
    const element = createZoneElement(zoneDefinition);
    listenToUse(element, zoneDefinition);
    listenToPointing(element, zoneDefinition);
    layer.appendChild(element);
    return { zoneDefinition, element };
  }

  function useZone(zoneDefinition, element) {
    bump(zoneDefinition.name);
    ping(element);
    onUse(zoneDefinition.name);
  }

  function listenToUse(element, zoneDefinition) {
    element.addEventListener('click', () => useZone(zoneDefinition, element));
    element.addEventListener('keydown', (event) => {
      const isActivationKey = event.key === 'Enter' || event.key === ' ';
      if (!isActivationKey) return;
      event.preventDefault();
      useZone(zoneDefinition, element);
    });
  }

  // Qui allume l'objet : la vraie souris, la patte (ses événements ne sont pas `isTrusted`), le focus de Tab ou un doigt
  // qui appuie. La lumière ne s'éteint que lorsque plus personne ne le désigne : la patte qui s'efface ne doit pas
  // éteindre la lumière que la souris vient de donner. L'animal peut alors jeter un œil à l'objet (voir game.js).
  function listenToPointing(element, zoneDefinition) {
    const pointingSources = new Set();

    function setPointing(source, isPointing) {
      const wasLit = pointingSources.size > 0;
      if (isPointing) {
        pointingSources.add(source);
      } else {
        pointingSources.delete(source);
      }
      const isLit = pointingSources.size > 0;
      if (wasLit === isLit) return;
      light(zoneDefinition, 'is-lit', isLit);
      onHover(zoneDefinition.name, isLit, element);
    }

    function onTouchChange(event, isPressed) {
      if (event.pointerType !== 'mouse') setPointing('touch', isPressed);
    }

    element.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') setPointing(pointerSourceOf(event), true);
    });
    element.addEventListener('pointerleave', (event) => setPointing(pointerSourceOf(event), false));
    element.addEventListener('pointerdown', (event) => onTouchChange(event, true));
    element.addEventListener('pointerup', (event) => onTouchChange(event, false));
    element.addEventListener('pointercancel', (event) => onTouchChange(event, false));
    element.addEventListener('focus', () => setPointing('focus', true));
    element.addEventListener('blur', () => setPointing('focus', false));
  }

  /** Allume ou éteint le dessin d'un objet. Jamais pendant que l'animal est pris par quelque chose qu'il ne peut pas quitter. */
  function light(zoneDefinition, className, isOn) {
    const isPetOccupied = frame.classList.contains('is-occupied');
    if (isOn && className === 'is-lit' && isPetOccupied) return;
    frame.querySelector(zoneDefinition.selector)?.classList.toggle(className, isOn);
  }

  /** Pose chaque zone sur son objet (en pixels, par rapport à la pièce). */
  function place() {
    const frameBox = frame.getBoundingClientRect();
    zones.forEach((zone) => placeZone(zone, frameBox));
  }

  function placeZone({ zoneDefinition, element }, frameBox) {
    const object = frame.querySelector(zoneDefinition.selector);
    if (!object) return;
    const objectBox = object.getBoundingClientRect();
    const padding = zoneDefinition.pad ?? DEFAULT_PADDING;
    element.style.left = `${objectBox.left - frameBox.left - padding}px`;
    element.style.top = `${objectBox.top - frameBox.top - padding}px`;
    element.style.width = `${objectBox.width + padding * 2}px`;
    element.style.height = `${objectBox.height + padding * 2}px`;
  }

  /**
   * L'objet répond à un toucher par UN petit mouvement, sur place : il pivote sur sa propre base (jamais sur le coin du
   * dessin) et revient exactement où il était. Rien ne bouge quand le pointeur ne fait que passer.
   *   balle : une roulade sur place, cubes : un petit vacillement, gamelle et peluche : un écrasement doux,
   *   jouets de la boutique : un petit saut.
   */
  function play(zoneDefinition) {
    const object = frame.querySelector(zoneDefinition.selector);
    if (!object) return;
    const parts = movingParts(object);              // l'ombre, elle, reste au sol
    const isAlreadyMoving = scene.isTweening(parts[0]);
    if (isAlreadyMoving || zoneDefinition.fx === 'none') return;

    const box = object.getBBox();
    const bottomCentre = `${box.x + box.width / 2} ${box.y + box.height}`;   // dans les coordonnées du dessin lui-même
    const effect = zoneDefinition.fx ?? DEFAULT_EFFECT_BY_NAME[zoneDefinition.name] ?? 'hop';
    const effectTween = tweenOfEffect(effect);
    if (!effectTween) return;

    const restPose = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };
    scene.fromTo(parts, restPose, {
      yoyo: true,
      repeat: 1,
      ease: 'sine.inOut',
      svgOrigin: bottomCentre,
      clearProps: 'transform',
      overwrite: 'auto',
      ...effectTween,
    });
  }

  function bump(name) {
    const zone = zones.find((candidate) => candidate.zoneDefinition.name === name);
    if (zone && !reducedMotion()) play(zone.zoneDefinition);
  }

  /** Après une utilisation : un anneau doux part de l'objet (petite confirmation que le toucher a été compris). */
  function ping(element) {
    if (reducedMotion()) return;
    const ring = document.createElement('span');
    ring.className = 'zone-ping';
    const centreX = element.offsetLeft + element.offsetWidth / 2;
    const centreY = element.offsetTop + element.offsetHeight / 2;
    ring.style.cssText = `left:${centreX}px;top:${centreY}px`;
    layer.appendChild(ring);
    ring.addEventListener('animationend', () => ring.remove(), { once: true });
    // Filet de sécurité : si l'animation ne se termine jamais (onglet caché par exemple), l'anneau disparaît quand même.
    setTimeout(() => ring.remove(), RING_LIFETIME_MS);
  }

  /** Les objets qui valent la peine d'être touchés maintenant : leur lumière respire lentement (un indice, rien d'obligatoire). */
  function setHints(names) {
    zones.forEach(({ zoneDefinition }) => {
      light(zoneDefinition, 'is-lit-hint', names.includes(zoneDefinition.name));
    });
  }

  /** À l'ouverture de la pièce : une courte lumière sur chaque objet utile, l'un après l'autre, pour montrer ce qui se touche. */
  function reveal() {
    const usefulZones = zones.filter(({ zoneDefinition }) => {
      const isBedroomObject = !zoneDefinition.fx;
      return isBedroomObject || REVEALED_OBJECT_NAMES.includes(zoneDefinition.name);
    });
    usefulZones.forEach(({ zoneDefinition }, index) => {
      setTimeout(() => flashOnce(zoneDefinition), 400 + index * 250);
    });
  }

  function flashOnce(zoneDefinition) {
    light(zoneDefinition, 'is-lit-reveal', true);
    setTimeout(() => light(zoneDefinition, 'is-lit-reveal', false), 1400);
  }

  const resizeObserver = new ResizeObserver(place);
  resizeObserver.observe(frame);
  place();

  /** Une demande refusée par le directeur : l'objet frissonne un peu (« pas maintenant »), jamais de message. */
  function refuse(name) {
    const zone = zones.find((candidate) => candidate.zoneDefinition.name === name);
    const object = zone && frame.querySelector(zone.zoneDefinition.selector);
    if (!object || reducedMotion()) return;
    const parts = movingParts(object);
    if (scene.isTweening(parts[0])) return;
    scene.fromTo(parts, { x: 0 }, {
      x: 3,
      duration: 0.06,
      yoyo: true,
      repeat: 5,
      ease: 'sine.inOut',
      clearProps: 'transform',
    });
  }

  return {
    setEnabled(isEnabled) {
      layer.hidden = !isEnabled;
    },
    place,
    bump,
    setHints,
    reveal,
    refuse,
    destroy() {
      resizeObserver.disconnect();
      layer.remove();
    },
  };
}

/** Le calque des zones, placé avant l'animal ; il n'est visible que quand sa pièce est à l'écran (voir « The house » dans app.css). */
function createLayer(frame, room) {
  const layer = document.createElement('div');
  layer.className = 'room-zones';
  layer.dataset.roomLayer = room;
  const pet = frame.querySelector('.room-pet');
  frame.insertBefore(layer, pet);
  return layer;
}

function createZoneElement(zoneDefinition) {
  const element = document.createElement('div');
  element.className = 'room-zone';
  element.dataset.zone = zoneDefinition.name;
  element.setAttribute('role', 'button');
  element.tabIndex = 0;
  element.setAttribute('aria-label', zoneDefinition.label);
  element.dataset.tip = zoneDefinition.label;       // la bulle qui suit la souris (ui/tips.js)
  if (zoneDefinition.verb) element.dataset.verb = zoneDefinition.verb;
  return element;
}

/** La patte envoie des événements de souris synthétiques : c'est `isTrusted` qui la distingue de la vraie souris. */
function pointerSourceOf(pointerEvent) {
  if (pointerEvent.pointerType !== 'mouse') return 'touch';
  return pointerEvent.isTrusted ? 'mouse' : 'paw';
}

/** Les réglages de tween propres à chaque petit mouvement ; un effet inconnu (porte, balançoire...) ne fait rien ici. */
function tweenOfEffect(effect) {
  if (effect === 'squash') return { scaleX: 1.07, scaleY: 0.93, duration: 0.12 };
  if (effect === 'wobble') return { rotation: 4, duration: 0.12, repeat: 3 };
  if (effect === 'roll') return { rotation: 28, x: 4, duration: 0.2 };
  if (effect === 'hop') return { y: -4, duration: 0.18 };
  return null;
}
