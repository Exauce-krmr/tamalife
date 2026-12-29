// The controller modules that need no page (resources/js/pad/map.js, stick.js, spatial.js): reading a pad, its family and its
// symbols, the dead zone of the sticks, one step per press and the repeats, the choice of the next object.
import { test } from 'vitest';
import { assertEqual, assertNear } from './expect.mjs';
import { read, familyOf, glyph } from '../../resources/js/pad/map.js';
import { radial, createNav, sector, REPEAT_DELAY, REPEAT_RATE } from '../../resources/js/pad/stick.js';
import { pick, first } from '../../resources/js/pad/spatial.js';

const XBOX = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)';
/** `n` buttons, those of `pressed` held down. */
const buttons = (n, pressed = []) => Array.from({ length: n }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 }));
/** A standard pad (17 buttons, 4 axes). */
const aPad = ({ pressed = [], axes = [0, 0, 0, 0], id = XBOX } = {}) => ({ mapping: 'standard', buttons: buttons(17, pressed), axes, id });
/** Nothing touched. */
const IDLE = { a: false, b: false, x: false, y: false, lb: false, rb: false, view: false, menu: false, up: false, down: false, left: false, right: false, lx: 0, ly: 0 };
/** A box on the screen. */
const box = (left, top, width = 40, height = 40) => ({ left, top, width, height });

// ---- reading a pad ----

/**
 * Given : Une manette standard dont le bouton du bas (0) est enfoncé.
 * When  : On la lit.
 * Then  : C'est « confirmer » (a).
 */
test('Read_WhenBottomButtonIsDown_IsConfirm', () => {
  // Arrange : le bouton 0 enfoncé.
  const pad = aPad({ pressed: [0] });

  // Act : lire la manette.
  const controls = read(pad);

  // Assert : a.
  assertEqual(true, controls.a);
});

/**
 * Given : Une manette standard, chaque bouton enfoncé tour à tour.
 * When  : On la lit.
 * Then  : Chaque bouton a son nom logique, dans l'ordre de la norme du navigateur.
 */
test('Read_WhenEachButtonIsDown_GivesItsLogicalName', () => {
  // Arrange : l'ordre de la norme.
  const names = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'menu', 'ls', 'rs', 'up', 'down', 'left', 'right', 'home'];

  // Act : lire chaque bouton seul.
  const seen = names.map((name, i) => read(aPad({ pressed: [i] }))[name]);

  // Assert : tous reconnus.
  assertEqual(names.map(() => true), seen);
});

/**
 * Given : Des sticks à 0,5, -2 (hors limites), 0,1 et une valeur illisible.
 * When  : On lit la manette.
 * Then  : Les valeurs sont bornées entre -1 et 1, l'illisible vaut 0.
 */
test('Read_WhenAxesAreOutOfRange_ClampsThem', () => {
  // Arrange : des axes étranges.
  const pad = aPad({ axes: [0.5, -2, 0.1, NaN] });

  // Act : lire.
  const c = read(pad);

  // Assert : bornés.
  assertEqual([0.5, -1, 0.1, 0], [c.lx, c.ly, c.rx, c.ry]);
});

/**
 * Given : Une gâchette analogique enfoncée à 70 %.
 * When  : On lit la manette.
 * Then  : Elle compte comme enfoncée (au-delà de la moitié).
 */
test('Read_WhenTriggerPastHalfWay_IsDown', () => {
  // Arrange : la gâchette droite à 0,7.
  const pad = aPad(); pad.buttons[7] = { pressed: false, value: 0.7 };

  // Act : lire.
  const c = read(pad);

  // Assert : enfoncée.
  assertEqual(true, c.rt);
});

/**
 * Given : Une manette non standard, la croix codée sur l'axe 9 (« hat ») vers le haut.
 * When  : On la lit.
 * Then  : Haut est enfoncé.
 */
test('Read_WhenHatSwitchPointsUp_IsUp', () => {
  // Arrange : axe 9 à -1.
  const pad = { mapping: '', buttons: buttons(12), axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, -1] };

  // Act : lire.
  const c = read(pad);

  // Assert : haut.
  assertEqual(true, c.up);
});

/**
 * Given : Une manette non standard, la croix codée sur les axes 6 et 7, en haut à droite.
 * When  : On la lit.
 * Then  : Droite et haut sont enfoncés.
 */
test('Read_WhenCrossOnAxes6And7_GivesBothDirections', () => {
  // Arrange : axe 6 à 1, axe 7 à -1.
  const pad = { mapping: '', buttons: buttons(10), axes: [0, 0, 0, 0, 0, 0, 1, -1] };

  // Act : lire.
  const c = read(pad);

  // Assert : droite et haut.
  assertEqual([true, true], [c.right, c.up]);
});

/**
 * Given : Aucune manette (null).
 * When  : On la lit.
 * Then  : Rien n'est enfoncé, et rien ne plante.
 */
test('Read_WhenNoPad_NothingIsDown', () => {
  // Arrange : pas de manette.
  const pad = null;

  // Act : lire.
  const c = read(pad);

  // Assert : a relâché.
  assertEqual(false, c.a);
});

// ---- families and symbols ----

/**
 * Given : Les noms que donnent les navigateurs pour cinq manettes.
 * When  : On cherche leur famille.
 * Then  : Xbox, PlayStation (deux écritures), Nintendo, générique.
 */
test('FamilyOf_WhenKnownIds_FindsTheirFamily', () => {
  // Arrange : les identifiants.
  const ids = ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    '054c-09cc-Wireless Controller', 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 'USB Gamepad (Vendor: 0079 Product: 0006)'];

  // Act : leurs familles.
  const families = ids.map(familyOf);

  // Assert : dans l'ordre.
  assertEqual(['xbox', 'playstation', 'playstation', 'nintendo', 'generic'], families);
});

/**
 * Given : Une manette PlayStation.
 * When  : On dessine le bouton « confirmer ».
 * Then  : C'est une croix, jamais la lettre A de la Xbox.
 */
test('Glyph_WhenPlayStationConfirm_IsACross', () => {
  // Arrange : la famille PlayStation.
  const family = 'playstation';

  // Act : le symbole de a.
  const g = glyph(family, 'a');

  // Assert : une croix.
  assertEqual('cross', g.shape);
});

/**
 * Given : Une manette Nintendo.
 * When  : On dessine le bouton du bas (« confirmer »).
 * Then  : Il porte la lettre B, comme imprimé sur la manette.
 */
test('Glyph_WhenNintendoConfirm_IsPrintedB', () => {
  // Arrange : la famille Nintendo.
  const family = 'nintendo';

  // Act : le symbole de a.
  const g = glyph(family, 'a');

  // Assert : B.
  assertEqual('B', g.text);
});

// ---- dead zone ----

/**
 * Given : Un stick au repos qui frémit (0,12 ; -0,1), zone morte de 0,2.
 * When  : On applique la zone morte.
 * Then  : La force est nulle.
 */
test('Radial_WhenStickRestsInTheDeadZone_IsZero', () => {
  // Arrange : un petit frémissement.
  const [x, y, dead] = [0.12, -0.1, 0.2];

  // Act : la zone morte.
  const v = radial(x, y, dead);

  // Assert : force nulle.
  assertEqual(0, v.m);
});

/**
 * Given : Un stick poussé à 0,6, zone morte de 0,2.
 * When  : On applique la zone morte.
 * Then  : La force est remise à l'échelle : 0,5.
 */
test('Radial_WhenPushedTo06_RescalesTo05', () => {
  // Arrange : 0,6 vers la droite.
  const [x, y, dead] = [0.6, 0, 0.2];

  // Act : la zone morte.
  const v = radial(x, y, dead);

  // Assert : 0,5.
  assertNear(0.5, v.m, 1e-9);
});

// ---- steps and repeats ----

/**
 * Given : La croix tenue vers la droite pendant une seconde.
 * When  : On compte les pas.
 * Then  : Un pas tout de suite, puis un après le délai, puis au rythme de répétition.
 */
test('Nav_WhenDirectionHeldOneSecond_StepsThenRepeats', () => {
  // Arrange : la navigation, droite tenue.
  const nav = createNav(); const held = { ...IDLE, right: true }; const steps = [];

  // Act : une seconde, image par image.
  for (let t = 0; t <= 1000; t += 10) if (nav.update(held, t)) steps.push(t);

  // Assert : 0, le délai, puis le rythme.
  assertEqual([0, REPEAT_DELAY, REPEAT_DELAY + REPEAT_RATE], steps.slice(0, 3));
});

/**
 * Given : La droite tenue, puis le bas.
 * When  : La direction change.
 * Then  : Un pas tout de suite, sans attendre le délai.
 */
test('Nav_WhenDirectionChanges_StepsAtOnce', () => {
  // Arrange : la droite tenue.
  const nav = createNav(); nav.update({ ...IDLE, right: true }, 0);

  // Act : le bas, 50 ms plus tard.
  const step = nav.update({ ...IDLE, down: true }, 50);

  // Assert : un pas.
  assertEqual(true, !!step);
});

/**
 * Given : Le stick poussé vers le bas à droite (0,6 ; 0,62).
 * When  : On fait un pas.
 * Then  : C'est la diagonale (secteur 1), pas une seule direction.
 */
test('Nav_WhenStickInADiagonal_KeepsTheDiagonal', () => {
  // Arrange : la navigation.
  const nav = createNav();

  // Act : un pas en diagonale.
  const s = nav.update({ ...IDLE, lx: 0.6, ly: 0.62 }, 0);

  // Assert : secteur 1.
  assertEqual(1, sector(s.x, s.y));
});

/**
 * Given : Le stick à 0,45 (sous le seuil de départ de 0,5).
 * When  : On fait un pas.
 * Then  : Rien : le stick ne part qu'au-delà de 0,5.
 */
test('Nav_WhenStickUnderStartThreshold_DoesNotStep', () => {
  // Arrange : la navigation.
  const nav = createNav();

  // Act : 0,45.
  const step = nav.update({ ...IDLE, lx: 0.45 }, 0);

  // Assert : pas de pas.
  assertEqual(null, step);
});

/**
 * Given : Le stick parti à 0,55 puis revenu à 0,4 (entre 0,3 et 0,5) et tenu.
 * When  : Le délai de répétition passe.
 * Then  : Il répète encore : il ne s'arrête que sous 0,3 (pas de clignotement).
 */
test('Nav_WhenStickBackTo04_StillRepeats', () => {
  // Arrange : parti, puis 0,4.
  const nav = createNav(); nav.update({ ...IDLE, lx: 0.55 }, 10); nav.update({ ...IDLE, lx: 0.4 }, 20);

  // Act : toujours 0,4 après le délai.
  const step = nav.update({ ...IDLE, lx: 0.4 }, 20 + REPEAT_DELAY);

  // Assert : un pas.
  assertEqual(true, !!step);
});

/**
 * Given : La gauche tenue, relâchée, puis appuyée de nouveau.
 * When  : On fait un pas.
 * Then  : Un nouveau pas immédiat.
 */
test('Nav_WhenReleasedThenPressedAgain_StepsAtOnce', () => {
  // Arrange : gauche, puis rien.
  const nav = createNav(); nav.update({ ...IDLE, left: true }, 0); nav.update(IDLE, 30);

  // Act : gauche de nouveau.
  const step = nav.update({ ...IDLE, left: true }, 60);

  // Assert : un pas.
  assertEqual(true, !!step);
});

// ---- buttons: their edges come from Gamepads.js (tests/js/pad-input.test.mjs) ----

/**
 * Given : Un objet sur la même ligne à droite, un autre plus proche mais loin en haut.
 * When  : On va à droite.
 * Then  : L'objet de la même ligne.
 */
test('Pick_WhenGoingRight_PrefersTheSameLine', () => {
  // Arrange : deux candidats.
  const list = [box(180, 120), box(330, 300)];

  // Act : à droite depuis (100, 300).
  const chosen = pick(box(100, 300), list, { x: 1, y: 0 });

  // Assert : le second.
  assertEqual(1, chosen);
});

/**
 * Given : Rien à droite.
 * When  : On va à droite.
 * Then  : On ne bouge pas.
 */
test('Pick_WhenNothingInThatDirection_IsNull', () => {
  // Arrange : tout est à gauche.
  const list = [box(100, 300), box(200, 100)];

  // Act : à droite depuis (500, 300).
  const chosen = pick(box(500, 300), list, { x: 1, y: 0 });

  // Assert : rien.
  assertEqual(null, chosen);
});

/**
 * Given : Le bouton « Retour » en haut à gauche, hors du cône, au-dessus d'une rangée de cartes.
 * When  : On va en haut.
 * Then  : On l'atteint quand même.
 */
test('Pick_WhenTargetOutOfTheConeButAbove_StillReachesIt', () => {
  // Arrange : « Retour » loin à gauche en haut.
  const list = [box(80, 60), box(900, 400)];

  // Act : en haut depuis (600, 400).
  const chosen = pick(box(600, 400), list, { x: 0, y: -1 });

  // Assert : le bouton.
  assertEqual(0, chosen);
});

/**
 * Given : Trois objets, dont un en haut à droite.
 * When  : On va en diagonale vers le haut à droite.
 * Then  : L'objet de ce coin.
 */
test('Pick_WhenDiagonal_PicksTheObjectInThatCorner', () => {
  // Arrange : trois objets.
  const list = [box(300, 300), box(100, 100), box(300, 100)];

  // Act : haut-droite depuis (100, 300).
  const chosen = pick(box(100, 300), list, { x: 0.707, y: -0.707 });

  // Assert : le troisième.
  assertEqual(2, chosen);
});

/**
 * Given : Un grand objet juste à côté, un petit plus loin sur la ligne.
 * When  : On va à droite.
 * Then  : Le grand objet voisin.
 */
test('Pick_WhenBigObjectRightBeside_WinsOverSmallFarOne', () => {
  // Arrange : un grand et un petit.
  const list = [box(150, 200, 300, 260), box(700, 300)];

  // Act : à droite depuis (100, 300).
  const chosen = pick(box(100, 300), list, { x: 1, y: 0 });

  // Assert : le grand.
  assertEqual(0, chosen);
});

/**
 * Given : Trois objets sur l'écran, sans préféré.
 * When  : On choisit le premier objet sélectionné.
 * Then  : Celui du milieu.
 */
test('First_WhenNoPreferred_IsTheMiddleOne', () => {
  // Arrange : trois objets.
  const list = [box(0, 0), box(480, 280), box(900, 600)];

  // Act : le premier.
  const chosen = first(box(0, 0, 1000, 600), list);

  // Assert : celui du milieu.
  assertEqual(1, chosen);
});

/**
 * Given : Une manette non standard, le « hat » de l'axe 9 en position 2 (droite).
 * When  : On la lit.
 * Then  : Droite est enfoncé.
 */
test('Read_WhenHatSwitchAtPositionTwo_IsRight', () => {
  // Arrange : axe 9 à la position 2 sur 7.
  const pad = { mapping: '', buttons: buttons(12), axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, (2 / 3.5) - 1] };

  // Act : lire.
  const c = read(pad);

  // Assert : droite.
  assertEqual(true, c.right);
});

/**
 * Given : Une gâchette analogique enfoncée à 30 %.
 * When  : On lit la manette.
 * Then  : Elle ne compte pas encore comme enfoncée.
 */
test('Read_WhenTriggerUnderHalfWay_IsUp', () => {
  // Arrange : la gâchette droite à 0,3.
  const pad = aPad(); pad.buttons[7] = { pressed: false, value: 0.3 };

  // Act : lire.
  const c = read(pad);

  // Assert : relâchée.
  assertEqual(false, c.rt);
});

/**
 * Given : Une manette générique (famille inconnue).
 * When  : On dessine le bouton « confirmer ».
 * Then  : Un bouton de face, sans lettre d'une autre marque.
 */
test('Glyph_WhenGenericConfirm_IsAFaceButton', () => {
  // Arrange : la famille générique.
  const family = 'generic';

  // Act : le symbole de a.
  const g = glyph(family, 'a');

  // Assert : une forme « face ».
  assertEqual('face', g.shape);
});
