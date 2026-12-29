// Where the pet may stop in a room (resources/js/room/floor.js): never in front of the memory table of the playroom (a touch meant
// for the table became a caress, stabilisation of 21 December). The room is simulated: the table at its real place in room units.
import { test } from 'vitest';
import { assertEqual } from './expect.mjs';
import { createFloor } from '../../resources/js/room/floor.js';
import { PLAYROOM_REST } from '../../resources/js/pet/body/motion.js';

const TABLE = { x1: 390, x2: 574, y1: 338, y2: 457 };     // #play-table moved by translate(-74 0), in room units
/** A floor of a room with the table, a pet 160 units wide whose feet are 78 units from its left (about a kitty). */
const aFloor = (room = 'playroom') => createFloor({
  room: () => room,
  boxOf: (name) => (name === 'table' && room === 'playroom' ? TABLE : null),
  body: () => ({ w: 160, h: 190, dx: -78 }),
  scaleAt: () => 1,
  species: () => 'kitty',
  objects: () => [],
});

/**
 * Given : La salle de jeux et un compagnon debout juste devant la table (x 480).
 * When  : On demande s'il gêne.
 * Then  : Oui : un toucher sur la table tomberait sur lui.
 */
test('Blocked_WhenPetStandsInFrontOfTheTable_IsTrue', () => {
  // Arrange : le sol de la salle de jeux.
  const floor = aFloor();

  // Act : un compagnon devant la table.
  const blocked = floor.blocked({ x: 480, y: 548 });

  // Assert : il gêne.
  assertEqual(true, blocked);
});

/**
 * Given : La salle de jeux et un compagnon à sa place de repos, à gauche de la table.
 * When  : On demande s'il gêne.
 * Then  : Non.
 */
test('Blocked_WhenPetAtItsRestPlace_IsFalse', () => {
  // Arrange : le sol de la salle de jeux.
  const floor = aFloor();

  // Act : la place de repos.
  const blocked = floor.blocked(PLAYROOM_REST);

  // Assert : il ne gêne pas.
  assertEqual(false, blocked);
});

/**
 * Given : Une marche vers « devant » (x 400), une place pensée pour la chambre, qui tombe devant la table dans la salle de jeux.
 * When  : Le sol corrige la destination.
 * Then  : Le compagnon va à sa place de repos.
 */
test('Fix_WhenDestinationHidesTheTable_GoesToTheRestPlace', () => {
  // Arrange : le sol de la salle de jeux.
  const floor = aFloor();

  // Act : corriger la destination « devant ».
  const spot = floor.fix({ x: 400, y: 556 });

  // Assert : la place de repos.
  assertEqual({ x: PLAYROOM_REST.x, y: PLAYROOM_REST.y }, spot);
});

/**
 * Given : Une destination libre, à gauche de la pièce.
 * When  : Le sol corrige la destination.
 * Then  : Elle ne change pas.
 */
test('Fix_WhenDestinationIsFree_IsUnchanged', () => {
  // Arrange : le sol de la salle de jeux.
  const floor = aFloor();

  // Act : une place libre.
  const spot = floor.fix({ x: 150, y: 540 });

  // Assert : la même place.
  assertEqual({ x: 150, y: 540 }, spot);
});

/**
 * Given : La chambre (pas de table) et un compagnon au milieu du sol.
 * When  : On demande s'il gêne.
 * Then  : Non : la règle ne vaut que pour la salle de jeux.
 */
test('Blocked_WhenInTheBedroom_IsFalse', () => {
  // Arrange : le sol de la chambre.
  const floor = aFloor('bedroom');

  // Act : le milieu du sol.
  const blocked = floor.blocked({ x: 480, y: 548 });

  // Assert : il ne gêne pas.
  assertEqual(false, blocked);
});

/**
 * Given : Un compagnon arrêté par une caresse juste après la porte (x 623, y 467, plus au fond que la bande du sol).
 * When  : On demande où il doit aller.
 * Then  : À sa place de repos : la règle vaut à toutes les profondeurs.
 */
test('ClearPlace_WhenStoppedJustAfterTheDoor_IsTheRestPlace', () => {
  // Arrange : le sol de la salle de jeux.
  const floor = aFloor();

  // Act : où aller depuis le seuil de la porte.
  const place = floor.clearPlace({ x: 623, y: 467 });

  // Assert : la place de repos.
  assertEqual({ x: PLAYROOM_REST.x, y: PLAYROOM_REST.y }, place);
});
