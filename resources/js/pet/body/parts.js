// Trouve les pièces du dessin de l'animal (voir components/pet/sprite.blade.php) et de la pièce où il vit.
// Tous les autres fichiers de resources/js/pet/ prennent leurs éléments ici : un changement du SVG se corrige à un seul endroit.
//
// Entrées : l'élément <svg class="pet-svg"> de l'animal (avec data-species), placé dans .room-pet et .room-frame.
// Ce qu'il modifie : rien, sauf setPose et facePose qui écrivent ou retirent data-pose (le visage d'une action, voir app.css).
// Sorties : ORIGINS (les pivots), EAR_SCALE, FEET_ORIGIN, findParts (l'objet `parts` partagé par tous les modules de
//   l'animal), setPose et facePose.
// Dépendances : aucune.

/** Points de pivot des parties qui bougent, en unités SVG (l'animal est dessiné dans une boîte de 200 x 200). */
export const ORIGINS = {
  feet: '100 186',                                    // pivot de la respiration, de l'inclinaison et de l'écrasement : sur les pieds
  neck: '100 130',                                    // la tête tourne autour du cou
  tail:  { kitty: '164 156', rabbit: '168 160' },     // le chat et le lapin ont une queue
  earL:  { kitty: '66 62',  sprout: '98 52',  rabbit: '78 70',  flame: '58 92' },    // oreilles, feuilles, flammes de côté : elles tournent autour de leur base
  earR:  { kitty: '134 62', sprout: '102 52', rabbit: '122 70', flame: '142 92' },
  flame: '100 62',
  nose:  '100 116',                                   // le nez du lapin et du chat frémit autour de son centre
  foot:  '100 186',
};

/**
 * De combien tournent les oreilles de chaque espèce pour un même sentiment (voir earAngle dans species/kit.js) : `relax` quand
 * elles tombent vers l'extérieur, `perk` quand elles se dressent. Les longues oreilles du lapin vont loin quand elles tombent et
 * bougent à peine quand elles se dressent.
 */
export const EAR_SCALE = {
  rabbit: { relax: 3.2, perk: 0.5, flutter: 1 },
  flame:  { relax: 2,   perk: 1.2, flutter: 1 },
  other:  { relax: 1,   perk: 1,   flutter: 1 },
};

/** Le même pivot pour l'animal entier vu comme un élément HTML : les pieds sont à 93 % de sa hauteur. */
export const FEET_ORIGIN = '50% 93%';

export function findParts(petElement) {
  const species = petElement.dataset.species;
  const find = (selector) => petElement.querySelector(selector);
  const findAll = (selector) => [...petElement.querySelectorAll(selector)];
  const frame = petElement.closest('.room-frame');

  return {
    species,
    earScale: EAR_SCALE[species] ?? EAR_SCALE.other,
    root: petElement,                                  // le <svg> : poses des actions (saut, écrasement, inclinaison)
    wrapper: petElement.closest('.room-pet'),          // calque HTML déplacé dans la pièce
    frame,
    bob: find('.pet-bob'),                             // rebond de la marche
    rig: find('.pet-rig'),                             // respiration et posture
    heads: findAll('.pet-head-back, .pet-head-front'), // les oreilles et les visages bougent ensemble
    eyes: findAll('.eyes'),
    mouth: find('.face-eat .mouth'),
    dirt: find('.dirt'),
    tail: find('.pet-tail'),                           // chat, lapin
    earL: find('.pet-ear-l'),                          // oreilles du chat et du lapin, feuilles de la pousse, flammes de côté
    earR: find('.pet-ear-r'),
    nose: find('.pet-nose'),                           // chat, lapin
    feet: findAll('.pet-foot'),                        // pattes arrière du lapin, racines de la pousse
    flame: find('.pet-ear-flame'),                     // flamme seulement : elle vacille
    flameBase: find('.pet-flame-base'),                // flamme seulement : grandit ou rétrécit avec l'humeur
    fx: {
      bubbles: findAll('.fx-bubble'),
      crumbs: findAll('.fx-crumb'),
      sparks: findAll('.fx-spark'),
      zzz: findAll('.fx-z'),
    },
    ball: frame ? frame.querySelector('#room-ball') : null,   // la balle de la pièce participe à l'animation de jeu
  };
}

/** Montre le visage d'une animation d'action (ou revient au visage de l'humeur avec null). */
export function setPose(petElement, pose) {
  if (pose) petElement.dataset.pose = pose;
  else delete petElement.dataset.pose;
}

/** Comme setPose, pour le code qui n'a que les parties de l'animal (care-fx.js, idle.js). */
export function facePose(parts, pose) {
  // root EST le <svg class="pet-svg"> ; sinon on remonte jusqu'à lui
  const rootIsSvg = parts.root?.classList?.contains('pet-svg');
  const svg = rootIsSvg ? parts.root : parts.root?.closest?.('.pet-svg');
  if (svg) setPose(svg, pose);
}
