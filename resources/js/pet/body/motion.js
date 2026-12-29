// Où se trouve l'animal dans la pièce, et comment il va d'un endroit à un autre.
//
// L'animal est un calque HTML (.room-pet) posé sur le SVG de la pièce. Sa position est gardée en « unités de la pièce »
// (la boîte de 800 x 600 du dessin) puis convertie en pixels : elle reste juste quand l'écran change de taille.
//
// Entrées : les parties de l'animal (wrapper, frame, bob, species) ; plus tard le sol de la pièce (setFloor, room/floor.js).
// Ce qu'il modifie : la transformation du calque .room-pet (x, y, scale) et le rebond de la marche sur .pet-bob.
// Sorties : les endroits de la pièce (FLOOR, SPOTS, PLAYROOM_REST, BED), spotIn, depthScale, et createMotion() qui renvoie
//   { pos, apply, refresh, teleport, walk, hop, goTo, settle, onBed, metrics, setFloor, destroy }.
//   `pos` ({ x, y, s }) est lu directement par les autres modules : c'est la position logique des pieds et l'échelle.
// Dépendances : gsap, parts.js (FEET_ORIGIN), species/*.js (la démarche de chaque espèce, `gait`).
import gsap from 'gsap';
import { FEET_ORIGIN } from './parts.js';
import { speciesOf } from '../species/index.js';

const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
const FEET_HEIGHT_RATIO = 0.93;          // les pieds sont à 93 % de la hauteur du calque de l'animal
const FEET_PIVOT = '100 186';            // les pieds, dans la boîte de 200 x 200 du dessin de l'animal

/** Zone du sol où l'animal peut marcher. Elle reste au-dessus des jouets et de la gamelle (dessinés devant l'animal). */
export const FLOOR = { xMin: 200, xMax: 600, yMin: 500, yMax: 560 };

/** Endroits de la pièce où l'animal aime aller (position des pieds, en unités de la pièce). */
export const SPOTS = {
  home:    { x: 400, y: 540 },        // milieu du tapis
  rugL:    { x: 310, y: 538 },
  rugR:    { x: 490, y: 538 },
  window:  { x: 400, y: 504 },        // sous la fenêtre
  toys:    { x: 285, y: 528 },        // à côté de la balle et des cubes
  bowl:    { x: 575, y: 556 },        // derrière la gamelle
  bedEdge: { x: 215, y: 508 },        // devant le lit
  toyBall: { x: 470, y: 556 },        // à côté de la balle rayée de la boutique
  toyRight:{ x: 598, y: 534 },        // vers la console et la toupie (à droite de la pièce)
  toyBear: { x: 218, y: 558 },        // à côté de l'ours en peluche (à gauche)
  front:   { x: 400, y: 556 },        // devant le tapis, face au joueur (accueil, demande d'attention)
};

/**
 * Les endroits ci-dessus sont les mêmes dans toutes les pièces. Dans la salle de jeux, le milieu du sol est juste devant la table
 * des souvenirs (x de 390 à 574) : l'animal la cacherait. Dans cette pièce seulement, un endroit devant la table devient donc sa
 * place de repos à gauche, entre les étagères et la table (hors du chemin de la porte, sur le sol, sans rien cacher).
 */
export const PLAYROOM_REST = { x: 264, y: 548 };

export function spotIn(room, spot) {
  const inFrontOfTable = spot.x > 300 && spot.x < 640;
  return room === 'playroom' && inFrontOfTable ? PLAYROOM_REST : spot;
}

/** Couché sur le matelas (plus petit, car plus loin du joueur). */
export const BED = { x: 172, y: 408, s: 0.78 };

const clamp = gsap.utils.clamp;

/** Plus l'animal est loin du joueur (petit y), plus il est petit. */
export const depthScale = (y) => 0.9 + 0.1 * clamp(0, 1, (y - FLOOR.yMin) / (FLOOR.yMax - FLOOR.yMin));

export function createMotion(parts) {
  const { wrapper, frame, bob } = parts;
  const speciesHooks = speciesOf(parts.species);
  const pos = { x: SPOTS.home.x, y: SPOTS.home.y, s: depthScale(SPOTS.home.y) };   // position logique
  let floor = null;                   // le sol de la pièce où est l'animal (room/floor.js) : donné par les activités des pièces

  // Les tailles de la pièce et du calque de l'animal ne changent que lorsque l'écran (ou la mise en page de la pièce) change :
  // elles sont lues une fois et gardées, au lieu d'être relues à chaque image d'une marche (chaque lecture forçait une mise en
  // page). Un ResizeObserver les oublie et replace l'animal dès que l'une d'elles change ; refresh() fait de même tout de suite.
  let sizes = null;
  const readSizes = () => (sizes ??= {
    w: frame.clientWidth,
    h: frame.clientHeight,
    petW: wrapper.offsetWidth,
    petH: wrapper.offsetHeight,
  });
  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => refresh()) : null;
  resizeObserver?.observe(frame);
  resizeObserver?.observe(wrapper);

  /** Unités de la pièce -> pixels. Le SVG de la pièce remplit le cadre en « slice » et est calé en bas. */
  function metrics() {
    const { w: frameWidth, h: frameHeight } = readSizes();
    const scale = Math.max(frameWidth / ROOM_WIDTH, frameHeight / ROOM_HEIGHT);
    return {
      scale,
      left: (frameWidth - ROOM_WIDTH * scale) / 2,
      top: frameHeight - ROOM_HEIGHT * scale,
    };
  }

  /** Les tailles ont changé (un redimensionnement, la pièce montrée en entier) : les relire et remettre l'animal à sa place. */
  function refresh() {
    sizes = null;
    apply();
  }

  /** Place le calque de l'animal là où le dit `pos`. Appelé à chaque image d'un déplacement et quand l'écran change de taille. */
  function apply() {
    const roomMetrics = metrics();
    const { petW: petWidth, petH: petHeight } = readSizes();
    gsap.set(wrapper, {
      x: roomMetrics.left + pos.x * roomMetrics.scale - petWidth / 2,
      y: roomMetrics.top + pos.y * roomMetrics.scale - petHeight * FEET_HEIGHT_RATIO,
      scale: pos.s,
      transformOrigin: FEET_ORIGIN,
    });
  }

  /** Il est sur le lit quand ses pieds sont nettement au-dessus du sol. */
  const onBed = () => pos.y < FLOOR.yMin - 20;

  function teleport(spot) {
    pos.x = spot.x;
    pos.y = spot.y;
    pos.s = spot.s ?? depthScale(spot.y);
    apply();
  }

  /** Revient à un corps calme après une marche coupée : plus de rebond, plus d'inclinaison. */
  function settle() {
    gsap.killTweensOf(bob, 'y,rotation,scaleX,scaleY');
    gsap.to(bob, { y: 0, rotation: 0, scaleX: 1, scaleY: 1, duration: 0.2, svgOrigin: FEET_PIVOT });
  }

  /**
   * Marche sur le sol jusqu'à un endroit. `from` est le point de départ (par défaut : là où est l'animal).
   * Le sol de la pièce (room/floor.js) s'applique à CHAQUE marche, ses promenades comprises : jamais une destination dans
   * l'eau, et un chemin qui traverserait la mare en fait le tour par devant. `segment` : un morceau d'un tel détour.
   */
  function walk(spot, { speed = 120, from = pos, segment = false } = {}) {
    if (!floor || segment) return walkStraight(spot, from, speed);
    const destination = floor.fix(spot);
    const waypoints = floor.route(from, destination);
    if (waypoints.length > 1) return walkAlong(waypoints, from, speed);
    return walkStraight(destination, from, speed);
  }

  /** Enchaîne les morceaux d'un détour, chacun partant de la fin du précédent. */
  function walkAlong(waypoints, from, speed) {
    const timeline = gsap.timeline();
    let start = from;
    for (const waypoint of waypoints) {
      timeline.add(walk(waypoint, { speed, from: start, segment: true }));
      start = waypoint;
    }
    return timeline;
  }

  function walkStraight(spot, from, speed) {
    const timeline = gsap.timeline();
    const distance = Math.hypot(spot.x - from.x, (spot.y - from.y) * 2);   // la profondeur compte double
    if (distance < 8) return timeline;
    const duration = clamp(0.6, 3.4, distance / speed);
    const direction = Math.sign(spot.x - from.x) || 1;
    const steps = Math.max(2, Math.round(duration / 0.32));

    timeline.to(pos, { x: spot.x, y: spot.y, s: depthScale(spot.y), duration, ease: 'power1.inOut', onUpdate: apply }, 0);
    // la façon dont cette espèce se déplace : des pas, des bonds, une glissade... (species/*.js)
    speciesHooks.gait(timeline, parts, { duration, direction, steps });
    return timeline;
  }

  /** Saut entre le sol et le lit (ou par-dessus le bord de la baignoire : un arc plus haut, `lift`, un peu plus long). */
  function hop(spot, { lift = 34, duration = 0.75 } = {}) {
    const timeline = gsap.timeline();
    timeline.to(pos, { x: spot.x, y: spot.y, s: spot.s ?? depthScale(spot.y), duration, ease: 'power2.inOut', onUpdate: apply }, 0);
    // un arc doux : pas de départ brusque
    timeline.to(bob, { y: -lift, duration: duration / 2, ease: 'power1.out', svgOrigin: FEET_PIVOT }, 0)
      .to(bob, { y: 0, duration: duration / 2, ease: 'power1.in', svgOrigin: FEET_PIVOT });
    return timeline;
  }

  /**
   * Va n'importe où : depuis le lit, il saute d'abord en bas ; pour aller au lit, il marche d'abord jusqu'à son bord.
   * La timeline est construite AVANT d'être jouée, donc un morceau qui commence après un autre doit dire où l'animal sera :
   * `from` (position) et `fromBed` (sera-t-il sur le lit ?). Par défaut : là où il est maintenant.
   */
  function goTo(spot, { speed = 120, from = pos, fromBed = onBed() } = {}) {
    const timeline = gsap.timeline();
    if (spot === BED) {
      if (!fromBed) {
        timeline.add(walk(SPOTS.bedEdge, { speed, from }));
        timeline.add(hop(BED));
      }
      return timeline;
    }
    if (fromBed) {
      timeline.add(hop(SPOTS.bedEdge));
      timeline.add(walk(spot, { speed, from: SPOTS.bedEdge }));
    } else {
      timeline.add(walk(spot, { speed, from }));
    }
    return timeline;
  }

  function setFloor(newFloor) {
    floor = newFloor;
  }

  function destroy() {
    resizeObserver?.disconnect();
  }

  return { pos, apply, refresh, teleport, walk, hop, goTo, settle, onBed, metrics, setFloor, destroy };
}
