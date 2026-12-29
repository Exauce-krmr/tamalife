// What the game says about the pet (resources/js/game/texts.js): pure functions of the state sent by the server.
import { test } from 'vitest';
import { assertEqual } from './expect.mjs';
import { statText, moodText, bondText, unavailableReason, lasting } from '../../resources/js/game/texts.js';

/** A state as the server sends it: every need at 80, the thresholds of app/config/game.php. */
const aState = (pet = {}, more = {}) => ({
  pet: { name: 'Gigi', alive: true, hunger: 80, happiness: 80, energy: 80, cleanliness: 80, health: 100, ...pet },
  limits: { feed_above: 90, clean_above: 90, play_energy: 20, play_above: 95, sleep_above: 90 },
  illness: null, bond: { tier_name: null }, ...more,
});

/**
 * Given : Un compagnon à 40 de faim.
 * When  : On lit l'infobulle de la faim.
 * Then  : Elle donne la valeur sur 100 et la phrase du milieu (« un petit creux »).
 */
test('StatText_WhenHungerIs40_SaysALittleHungry', () => {
  // Arrange : faim 40.
  const { pet } = aState({ hunger: 40 });

  // Act : le texte de la faim.
  const text = statText(pet, 'hunger');

  // Assert : la phrase attendue.
  assertEqual('Faim 40/100. Gigi a un petit creux.', text);
});

/**
 * Given : Un besoin qui n'existe pas.
 * When  : On demande son infobulle.
 * Then  : Rien (null) : l'appelant garde son texte par défaut.
 */
test('StatText_WhenNeedIsUnknown_ReturnsNull', () => {
  // Arrange : un compagnon normal.
  const { pet } = aState();

  // Act : un besoin inconnu.
  const text = statText(pet, 'magic');

  // Assert : null.
  assertEqual(null, text);
});

/**
 * Given : Un compagnon qui a faim (20) et qui est sale (10).
 * When  : On lit l'humeur en mots.
 * Then  : Elle propose un repas ou un bain, dans cet ordre.
 */
test('MoodText_WhenHungryAndDirty_SuggestsAMealOrABath', () => {
  // Arrange : faim 20, propreté 10.
  const state = aState({ hunger: 20, cleanliness: 10 });

  // Act : l'humeur, éveillé.
  const text = moodText(state, false);

  // Assert : repas puis bain.
  assertEqual('Humeur du moment. Gigi apprécierait un repas ou un bain.', text);
});

/**
 * Given : Un compagnon endormi qui a faim.
 * When  : On lit l'humeur en mots.
 * Then  : Elle dit qu'il dort (rien d'autre ne compte pendant le sommeil).
 */
test('MoodText_WhenAsleep_SaysItSleeps', () => {
  // Arrange : faim 10.
  const state = aState({ hunger: 10 });

  // Act : l'humeur, endormi.
  const text = moodText(state, true);

  // Assert : il dort.
  assertEqual('Gigi dort. Il se repose.', text);
});

/**
 * Given : Une affection sans palier atteint.
 * When  : On lit son infobulle.
 * Then  : Elle explique qu'elle grandit et ne baisse jamais.
 */
test('BondText_WhenNoTierYet_SaysItGrows', () => {
  // Arrange : aucun palier.
  const bond = { tier_name: null };

  // Act : le texte.
  const text = bondText(bond);

  // Assert : la phrase sans palier.
  assertEqual('Affection : elle grandit avec les soins et les moments partagés. Elle ne baisse jamais.', text);
});

/**
 * Given : Un compagnon rassasié (faim 95, au-dessus du seuil de 90).
 * When  : On demande pourquoi on ne peut pas le nourrir.
 * Then  : Il n'a plus faim.
 */
test('UnavailableReason_WhenFeedingAFullPet_SaysNotHungry', () => {
  // Arrange : faim 95.
  const state = aState({ hunger: 95 });

  // Act : la raison pour « nourrir ».
  const why = unavailableReason(state, false, 'feed');

  // Assert : « n'a plus faim ».
  assertEqual("Gigi n'a plus faim.", why);
});

/**
 * Given : Un compagnon malade, qui aurait envie de jouer.
 * When  : On demande pourquoi on ne peut pas jouer.
 * Then  : La maladie passe avant la fatigue et l'envie.
 */
test('UnavailableReason_WhenPlayingWithAnIllPet_SaysIll', () => {
  // Arrange : malade, bonheur bas.
  const state = aState({ happiness: 20 }, { illness: { active: true } });

  // Act : la raison pour « jouer ».
  const why = unavailableReason(state, false, 'play');

  // Assert : la maladie.
  assertEqual("Gigi est patraque : pas de jeu aujourd'hui.", why);
});

/**
 * Given : Un compagnon endormi et rassasié.
 * When  : On demande pourquoi on ne peut pas le nourrir.
 * Then  : Aucune raison écrite : le sommeil se voit déjà ailleurs.
 */
test('UnavailableReason_WhenAsleep_IsEmpty', () => {
  // Arrange : faim 95.
  const state = aState({ hunger: 95 });

  // Act : la raison, endormi.
  const why = unavailableReason(state, true, 'feed');

  // Assert : vide.
  assertEqual('', why);
});

/**
 * Given : Une durée de 3 heures et 20 minutes.
 * When  : On l'écrit pour le joueur.
 * Then  : « 3 h 20 ».
 */
test('Lasting_When200Minutes_Writes3h20', () => {
  // Arrange : 200 minutes en secondes.
  const seconds = 200 * 60;

  // Act : l'écrire.
  const text = lasting(seconds);

  // Assert : « 3 h 20 ».
  assertEqual('3 h 20', text);
});

/**
 * Given : Une durée de 10 secondes.
 * When  : On l'écrit pour le joueur.
 * Then  : « 1 min » (jamais « 0 min »).
 */
test('Lasting_WhenUnderOneMinute_WritesOneMinute', () => {
  // Arrange : 10 secondes.
  const seconds = 10;

  // Act : l'écrire.
  const text = lasting(seconds);

  // Assert : « 1 min ».
  assertEqual('1 min', text);
});
