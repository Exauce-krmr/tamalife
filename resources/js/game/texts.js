// The words the game says about the state of the pet: the tooltips of the needs, of the mood and of the affection, the reason why a
// care cannot be done now, a duration. Pure functions of the state sent by the server (no DOM, no global): the server decides, these
// only explain. Tested in tests/js/texts.test.mjs.

/** What a need says, from the worst to the best (under 25, under 60, else). */
export const STAT_TIPS = {
  hunger: ['est affamé : un repas lui ferait du bien', 'a un petit creux', 'a bien mangé'],
  happiness: ['s\'ennuie : joue avec lui', 'pourrait s\'amuser un peu', 'est de bonne humeur'],
  energy: ['est à bout : il a besoin de dormir', 'commence à être fatigué', 'est en pleine forme'],
  cleanliness: ['est sale : un bain s\'impose', 'serait mieux avec un coup de brosse', 'est tout propre'],
  health: ['n\'est pas très en forme', 'va bien', 'est en pleine santé'],
};
export const STAT_NAMES = { hunger: 'Faim', happiness: 'Bonheur', energy: 'Énergie', cleanliness: 'Propreté', health: 'Santé' };

/** « Faim 40/100. Gigi a un petit creux. » followed by why it cannot be done now or where it leads (`extra`). Null for an unknown need. */
export function statText(pet, key, extra = '') {
  const tips = STAT_TIPS[key];
  if (!tips) return null;
  const value = pet[key];
  const line = value < 25 ? tips[0] : value < 60 ? tips[1] : tips[2];
  return `${STAT_NAMES[key]} ${Math.round(value)}/100. ${pet.name} ${line}.` + (extra ? ` ${extra}` : '');
}

/** The mood in words: asleep, ill, what would make it feel better (every need under 35), or nothing needed. */
export function moodText(state, asleep) {
  const p = state.pet;
  if (asleep) return `${p.name} dort. Il se repose.`;
  if (state.illness?.active) return `${p.name} est patraque. La pharmacie de la salle de bain peut l'aider.`;
  const wishes = [['hunger', 'un repas'], ['cleanliness', 'un bain'], ['energy', 'une sieste'], ['happiness', 'un jeu']]
    .filter(([k]) => p[k] < 35).map(([, w]) => w);
  return wishes.length ? `Humeur du moment. ${p.name} apprécierait ${wishes.join(' ou ')}.` : `Humeur du moment : ${p.name} n'a besoin de rien, profite de lui.`;
}

/** What the player has discovered of its character, in short words ('' while nothing is known yet). The names come from the server
 *  (bond.traits_known, from app/config/personality.php). */
export function traitsText(bond) {
  const known = bond?.traits_known ?? [];
  return known.length ? known.join(' · ') : '';
}

/** The affection in words (it never goes down). */
export function bondText(bond) {
  return `Affection : ${bond.tier_name ? `vous êtes ${bond.tier_name}` : 'elle grandit avec les soins et les moments partagés'}. Elle ne baisse jamais.`;
}

/**
 * Why a care cannot be done right now ('' when it can, or when the pet sleeps or is gone: other signs say it). The thresholds are the
 * ones the server sends (`state.limits`), the server checks again anyway.
 */
export function unavailableReason(state, asleep, action) {
  const p = state.pet; const l = state.limits;
  if (!p.alive || asleep) return '';
  if (action === 'feed' && p.hunger >= l.feed_above) return `${p.name} n'a plus faim.`;
  if (action === 'clean' && p.cleanliness >= l.clean_above) return `${p.name} est déjà tout propre.`;
  if (action === 'play') {
    if (state.illness?.active) return `${p.name} est patraque : pas de jeu aujourd'hui.`;
    if (p.energy < l.play_energy) return `${p.name} est trop fatigué pour jouer.`;
    if (p.happiness >= l.play_above) return `${p.name} n'a pas envie de jouer.`;
  }
  if (action === 'sleep' && p.energy >= l.sleep_above) return `${p.name} n'est pas fatigué.`;
  return '';
}

/** A duration for a person: « 3 h 20 », « 2 h », « 45 min » (at least one minute). */
export function lasting(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const h = Math.floor(minutes / 60);
  return h > 0 ? `${h} h${minutes % 60 ? ' ' + String(minutes % 60).padStart(2, '0') : ''}` : `${minutes} min`;
}
