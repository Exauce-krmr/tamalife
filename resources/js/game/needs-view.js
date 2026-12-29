// L'affichage de l'état de l'animal autour de la pièce (pages/game.blade.php) : les anneaux des besoins et leurs petits « +12 »,
// la carte du nom (humeur, affection, caractère, phrase, alerte de santé), les pièces d'or, les compteurs des boutons de soin,
// le bouton et l'étiquette du sommeil, la pièce qui « appelle » dans la liste des pièces, et les textes des bulles d'aide.
//
// Entrées : les boutons de soin ([data-action]), le bouton de l'énergie (qui devient « Réveiller »), l'étiquette du sommeil,
//           le catalogue des objets, la session (état courant, sommeil, demande en route, heure du serveur) et
//           unavailableReason(action), qui explique pourquoi un soin ne peut pas être fait maintenant.
// Ce qu'il change : seulement le DOM de l'interface : classes is-low, is-on, is-calling, is-unavailable, has-alert, hidden ;
//           textes ; attributs data-why, data-goes, data-mood, data-need, disabled ; window.__tipTexts (lu par ui/tips.js).
// Sorties : createNeedsView() renvoie les fonctions de dessin, appelées par game.js à chaque nouvel état.
// Dépendances : gsap, icons.js (refreshIcons), game/texts.js (les mots sur l'état).
// Rien n'est calculé ici : les valeurs viennent du serveur, ce module ne fait que les montrer.
import gsap from 'gsap';
import { refreshIcons } from '../shared/icons.js';
import { statText, moodText, bondText, lasting, traitsText } from './texts.js';

const STATS = ['hunger', 'happiness', 'energy', 'cleanliness', 'health'];
const LOW_NEED = 35;                   // sous ce seuil, un besoin « appelle » (anneau, carte du nom, pièce marquée)

// L'humeur sous le nom : une icône Lucide (dans une couleur profonde du thème) et le mot français
const MOODS = {
  happy:    { label: 'Heureux',    icon: 'smile',       color: 'var(--color-leaf-deep)' },
  neutral:  { label: 'Tranquille', icon: 'meh',         color: 'var(--color-muted)' },
  hungry:   { label: 'Affamé',     icon: 'utensils',    color: 'var(--color-apricot-deep)' },
  tired:    { label: 'Fatigué',    icon: 'moon',        color: 'var(--color-lilac-deep)' },
  dirty:    { label: 'Sale',       icon: 'droplets',    color: 'var(--color-sky-deep)' },
  sad:      { label: 'Triste',     icon: 'frown',       color: 'var(--color-sky-deep)' },
  sick:     { label: 'Malade',     icon: 'thermometer', color: 'var(--color-berry-deep)' },
  dead:     { label: 'Parti',      icon: 'heart-crack', color: 'var(--color-berry-deep)' },
  sleeping: { label: 'Endormi',    icon: 'moon',        color: 'var(--color-lilac-deep)' },
};

// Le besoin le plus urgent mène quelque part : sa pièce est marquée dans la liste des pièces
const NEED_ROOMS = { hunger: 'kitchen', energy: 'bedroom', cleanliness: 'bathroom', happiness: 'playroom', health: 'bathroom' };

const formatClock = (seconds) => new Date(seconds * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export function createNeedsView({ buttons, sleepButton, sleepNote, items, session, unavailableReason }) {
  // Les textes des bulles d'aide qui dépendent de l'état (le module des bulles est ui/tips.js, il les lit sur window)
  const tipTexts = {
    stat(needElement) {
      const extra = needElement.dataset.why || (needElement.dataset.goes ? `${needElement.dataset.goes}.` : '');
      const stat = needElement.querySelector('[data-fill]')?.dataset.fill;
      return statText(session.getState().pet, stat, extra) ?? needElement.dataset.tip;
    },
    mood: () => moodText(session.getState(), session.isSleeping()),
    bond: () => bondText(session.getState().bond),
  };

  function installTipTexts() {
    window.__tipTexts = tipTexts;
  }

  // ---- Les anneaux des besoins ----

  /** previousPet n'est donné qu'après une action du joueur : il fait apparaître les « +12 » / « -6 ». */
  function renderNeeds(pet, previousPet) {
    STATS.forEach((stat) => renderNeed(stat, pet, previousPet));
  }

  function renderNeed(stat, pet, previousPet) {
    const value = pet[stat];
    const fill = document.querySelector(`[data-fill="${stat}"]`);
    const number = document.querySelector(`[data-num="${stat}"]`);
    // le remplissage de l'anneau est une variable CSS ; le besoin qui compte appelle, comme dans la carte du nom
    const ring = fill.closest('.need');
    const isLow = value < LOW_NEED;
    ring.classList.toggle('is-low', isLow);
    gsap.to(fill, { '--v': value, duration: 0.6, ease: 'power2.out' });
    renderNeedDots(stat, value, isLow);
    animateNumber(number, value);

    if (previousPet) {
      const delta = value - previousPet[stat];
      if (delta !== 0) floatDelta(ring, delta);
    }
  }

  /** Les petits points d'un besoin (dans la carte du nom) : un point par tranche de 20. */
  function renderNeedDots(stat, value, isLow) {
    const dots = document.querySelector(`[data-dots="${stat}"]`);
    if (!dots) return;
    dots.querySelectorAll('i').forEach((dot, index) => dot.classList.toggle('is-on', value > index * 20 + 5));
    dots.closest('button')?.classList.toggle('is-low', isLow);
  }

  function animateNumber(number, value) {
    const counter = { shown: +number.textContent };
    gsap.to(counter, {
      shown: value,
      duration: 0.6,
      onUpdate: () => { number.textContent = Math.round(counter.shown); },
    });
  }

  /** Le petit « +12 » / « -6 » qui flotte à côté de l'anneau puis s'efface. */
  function floatDelta(container, delta) {
    const label = document.createElement('span');
    label.textContent = (delta > 0 ? '+' : '') + delta;
    label.className = 'absolute right-0 -top-5 text-sm font-black ' + (delta > 0 ? 'text-leaf-deep' : 'text-berry-deep');
    container.appendChild(label);
    gsap.fromTo(label, { y: 6, opacity: 0 }, { y: -10, opacity: 1, duration: 0.4 });
    gsap.to(label, { opacity: 0, delay: 1, duration: 0.4, onComplete: () => label.remove() });
  }

  // ---- La carte du nom : humeur et affection ----

  /** L'humeur sous le nom de l'animal : icône + mot. */
  function showMoodLabel(mood) {
    const { label, icon, color } = MOODS[mood];
    const moodLabel = document.getElementById('mood-label');
    if (moodLabel.dataset.mood === mood) return;       // rien n'a changé : ne pas redessiner l'icône chaque minute
    moodLabel.dataset.mood = mood;
    // seulement des constantes dans ce HTML
    moodLabel.innerHTML = `<i data-lucide="${icon}" class="size-3.5 shrink-0" style="color:${color}"></i><span>${label}</span>`;
    refreshIcons();
  }

  /** Les cœurs = paliers atteints, la fine barre = progrès vers le palier suivant. L'affection ne baisse jamais. */
  function renderBond(bond) {
    document.querySelectorAll('[data-heart]').forEach((heart) => heart.classList.toggle('is-on', bond.tier >= +heart.dataset.heart));
    document.getElementById('bond-tier').textContent = bond.tier_name ?? '';
    const traits = document.getElementById('who-traits');
    if (traits) {
      const traitsDescription = traitsText(bond);
      traits.textContent = traitsDescription ? `Caractère : ${traitsDescription}` : traits.dataset.empty;
    }
    const isLastTier = bond.to === null;
    const share = isLastTier ? 1 : (bond.affection - bond.from) / (bond.to - bond.from);
    const percent = Math.round(Math.min(1, Math.max(0, share)) * 100);
    gsap.to(document.getElementById('bond-fill'), { width: `${percent}%`, duration: 0.6, ease: 'power2.out' });
  }

  function renderCoins(coins) {
    document.querySelectorAll('[data-coins]').forEach((coinsLabel) => (coinsLabel.textContent = coins));
  }

  // ---- Les boutons de soin ----

  /** La quantité possédée des consommables, sur chaque bouton de soin (les jouets resservent : pas de compteur). */
  function renderCounts() {
    const { inventory } = session.getState();
    buttons.forEach((button) => {
      const count = countConsumables(inventory, button.dataset.type);
      const badge = button.querySelector('[data-count]');
      if (badge) badge.textContent = count ? count : '';
    });
  }

  function countConsumables(inventory, type) {
    return Object.entries(inventory)
      .filter(([itemKey]) => items[itemKey]?.type === type && items[itemKey]?.category === 'consumable')
      .reduce((sum, [, quantity]) => sum + quantity, 0);
  }

  /**
   * Pendant le sommeil, seul « Réveiller » sert ; rien ne sert pendant une demande au serveur ou si l'animal est parti.
   * Un soin qui serait refusé est montré indisponible (estompé, la raison dans sa bulle) : on peut quand même le presser,
   * le jeu dit alors pourquoi.
   */
  function syncButtons() {
    const { pet } = session.getState();
    buttons.forEach((button) => {
      const blockedBySleep = session.isSleeping() && button !== sleepButton;
      button.disabled = session.isBusy() || !pet.alive || blockedBySleep;
      const reason = unavailableReason(button.dataset.action);
      button.classList.toggle('is-unavailable', !!reason);
      button.dataset.why = reason;                     // dit dans sa bulle (voir le texte « stat »)
    });
    setHealthButtonDisabled(session.isBusy() || !pet.alive || session.isSleeping());
  }

  /** La santé n'a pas de soin dans le dock : son anneau mène à la pharmacie de la salle de bain. */
  function setHealthButtonDisabled(isDisabled) {
    const healthButton = document.querySelector('[data-care-need]');
    if (healthButton) healthButton.disabled = isDisabled;
  }

  // ---- Le sommeil : le bouton de l'énergie et l'étiquette près du lit ----

  function renderSleepControls() {
    const isAsleep = session.isSleeping() && session.isAlive();
    updateEnergyButton(isAsleep);
    updateSleepTag(isAsleep);
  }

  /** L'anneau de l'énergie devient « Réveiller » (l'icône est remplacée par un nouvel emplacement Lucide). */
  function updateEnergyButton(isAsleep) {
    const label = sleepButton.querySelector('[data-label]');
    const wantedLabel = isAsleep ? 'Réveiller' : 'Énergie';
    if (label.textContent === wantedLabel) return;
    label.textContent = wantedLabel;
    const icon = document.createElement('i');
    icon.className = 'need-icon';
    icon.dataset.lucide = isAsleep ? 'sun' : 'moon';
    sleepButton.querySelector('.need-icon').replaceWith(icon);
    sleepButton.dataset.goes = isAsleep ? 'Le réveiller' : 'Aller au lit';
    refreshIcons();
  }

  /** La petite étiquette près du lit : jusqu'à quand il dort, et un moyen de le réveiller. */
  function updateSleepTag(isAsleep) {
    if (!isAsleep) {
      sleepNote.classList.add('hidden');
      return;
    }
    const { activity, pet } = session.getState();
    const secondsLeft = activity.ends_at - session.serverSeconds();
    const exhaustedText = activity.auto ? ' (épuisé)' : '';
    const durationText = secondsLeft > 60 ? ` (${lasting(secondsLeft)})` : '';
    sleepNote.querySelector('.sleep-tag-text').textContent = `Dort${exhaustedText} · réveil ${formatClock(activity.ends_at)}${durationText}`;
    sleepNote.title = `${pet.name} dort. Réveil complet vers ${formatClock(activity.ends_at)}.`;
    sleepNote.classList.remove('hidden');
  }

  // ---- Ce qui appelle : la pièce du besoin urgent, la maladie ----

  /** La salle de bain est marquée dans la liste des pièces quand l'animal est malade. */
  function renderIllnessCall(illness) {
    document.querySelector('[data-room-go=bathroom]')?.toggleAttribute('data-need', !!illness?.active);
  }

  /** Le besoin le plus bas (sous 35) marque sa pièce ; le nom montre une petite alerte quand la santé ne va pas. */
  function renderHouseCalls(nextState) {
    const pet = nextState.pet;
    const isAsleep = nextState.activity.type === 'sleep';
    const urgentNeed = Object.keys(NEED_ROOMS)
      .filter((stat) => pet[stat] < LOW_NEED)
      .sort((first, second) => pet[first] - pet[second])[0];
    document.querySelectorAll('.room-menu [data-room-go]').forEach((roomButton) => {
      const isCalling = !!urgentNeed && pet.alive && NEED_ROOMS[urgentNeed] === roomButton.dataset.roomGo && !isAsleep;
      roomButton.classList.toggle('is-calling', isCalling);
    });
    document.querySelector('.hud-who')?.classList.toggle('has-alert', !!nextState.illness?.active || pet.health < LOW_NEED);
    const phrase = document.getElementById('who-phrase');
    if (phrase) phrase.textContent = tipTexts.mood();
    setHealthButtonDisabled(session.isBusy() || !pet.alive || isAsleep);
  }

  return {
    installTipTexts,
    renderNeeds,
    showMoodLabel,
    renderBond,
    renderCoins,
    renderCounts,
    syncButtons,
    renderSleepControls,
    renderIllnessCall,
    renderHouseCalls,
  };
}
