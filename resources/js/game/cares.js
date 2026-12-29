// Les soins que le joueur donne : nourrir (la nourriture tombe dans la gamelle), jouer (le jeu de la balle), laver (la brosse,
// le bain), soigner (la pharmacie), coucher et réveiller, et la liste « avec quel objet ? » qui les précède.
//
// Le serveur décide toujours en premier : l'animation (la gamelle qui se remplit, l'animal qui mange, qui joue) ne se joue
// qu'une fois que PHP a accepté le soin ; rien n'est versé ni brossé pour rien.
//
// Entrées : le cadre de la pièce, l'élément de l'animal et sa vue, le catalogue des objets, la session (état et demandes au
//           serveur), la liste de choix (game/picker.js), l'affichage des besoins (pour réactiver les boutons), la navigation
//           dans la maison, le directeur des activités, et des fonctions de game.js pour ce qui est créé plus tard
//           (getHouse, getKitchen, getBathroom, getBath, la caméra du téléphone, l'activation des objets de la pièce).
// Ce qu'il change : le drapeau busy de la session, la classe is-playing de #game (une pièce plus haute pour jouer sur un
//           téléphone), le contenu de la liste de choix ; il crée la gamelle (kitchen/bowl.js) et la brosse (pet/care/groom.js),
//           et une partie de balle (pet/ball/fetch.js) à chaque lancer.
// Sorties : createCares() renvoie send, releaseBusy, goFeed, goClean, startFetch, isFetchActive, isGroomActive, brushWith,
//           startBath, giveCare, openCarePicker, askWake, toyOptions, ownedToys.
// Dépendances : ui.js (toast), kitchen/bowl.js, pet/care/groom.js, pet/ball/fetch.js, game/ball-session.js, bathroom/care-art.js,
//           motion.js, game/session.js (redirectIfLoggedOut).
import { toast } from '../shared/ui.js';
import { createBowl } from '../kitchen/bowl.js';
import { createGroom } from '../pet/care/groom.js';
import { createFetch } from '../pet/ball/fetch.js';
import { ballSession } from './ball-session.js';
import { TOOLS } from '../bathroom/care-art.js';
import { reducedMotion } from '../shared/motion.js';
import { redirectIfLoggedOut } from './session.js';

// Les soins qui ont une animation de l'animal une fois acceptés
const ANIMATED_ACTIONS = ['feed', 'play', 'clean'];

/** Combien cet animal aime un aliment. Ce n'est qu'une façon de le MONTRER (une petite différence dans le repas) : le serveur l'ignore. */
const DISLIKED_FOOD = { kitty: 'apple', sprout: 'burger', flame: 'apple', blob: 'treat', rabbit: 'burger' };

// Le bon remède pour chaque maladie : l'animal le montre quand il le reçoit
const REMEDY_FOR_ILLNESS = { cold: 'tisane', chill: 'compress', weary: 'syrup' };

export function createCares({
  root, roomFrame, petElement, items, session, petView, picker, needsView, navigation, director,
  getHouse, getKitchen, getBathroom, getBath, focusRoom, unfocusRoom, setZonesEnabled,
}) {
  let fetchGame = null;                // la partie de balle en cours (pet/ball/fetch.js)
  let groomItem = null;                // le produit choisi pour le brossage en cours

  // ---- Le drapeau « une demande est en route » : rien d'autre ne se lance pendant ce temps ----

  function holdBusy() {
    session.setBusy(true);
    needsView.syncButtons();
  }

  function releaseBusy() {
    session.setBusy(false);
    needsView.syncButtons();
  }

  // ---- Envoyer un soin au serveur ----

  /** Envoie le soin au serveur (PHP valide tout) puis montre le résultat. Dit si le soin a été accepté. */
  async function send(action, item, { groomed = false, serve = null } = {}) {
    if (session.isBusy()) return false;
    const mustBrushFirst = action === 'clean' && !groomed;
    if (mustBrushFirst) return groomThenClean(item);    // le joueur brosse d'abord l'animal (pet/care/groom.js)
    holdBusy();
    picker.hide();
    let accepted = false;
    try {
      const nextState = await session.requestAction(action, item);
      let food;
      if (action === 'feed') food = await pourFood(item, serve);   // la nourriture tombe dans la gamelle, l'animal la remarque et vient
      if (ANIMATED_ACTIONS.includes(action)) petView.playAction(action, { toy: toyOptions(item), food });
      session.adopt(nextState, { deltas: true });
      session.showEvents(nextState.events);
      toast(nextState.message, 'ok', { coins: nextState.earned, icon: actionToastIcon(action, nextState) });
      accepted = true;
    } catch (error) {
      toast(error.message, 'error');
      if (action === 'clean') petView.restoreDirt();
      const loggedOut = redirectIfLoggedOut(error);
      if (!loggedOut) {
        session.setBusy(false);
        await session.refresh();       // l'état a pu changer entre-temps (le sommeil s'est terminé...)
      }
    }
    releaseBusy();
    return accepted;
  }

  function actionToastIcon(action, nextState) {
    if (!nextState.pet.alive) return 'heart-crack';
    if (action === 'sleep') return 'moon';
    if (action === 'wake') return 'sun';
    return undefined;
  }

  // ---- Nourrir : la nourriture est versée dans la gamelle (le serveur a déjà dit oui), l'animal la remarque et mange ----

  const bowl = createBowl({ frame: roomFrame, iconOf: (item) => items[item]?.icon });

  /** La nourriture tombe dans la gamelle puis forme un tas ; renvoie ce dont le repas a besoin (rien si animations réduites ou endormi). */
  async function pourFood(item, serve = null) {
    if (reducedMotion() || session.isSleeping()) return undefined;
    const pile = await bowl.pour(item, serve);
    return { pile, taste: foodTaste(item), hungry: session.getState().pet.hunger };
  }

  /** « meh » pour l'aliment que l'espèce n'aime pas, « love » pour celui qui va avec son trait le plus fort, sinon « ok ». */
  function foodTaste(item) {
    const food = item ?? 'kibble';
    const state = session.getState();
    if (DISLIKED_FOOD[state.pet.species] === food) return 'meh';
    const tendencies = state.bond.tendencies;
    // chaque aliment va avec un trait de caractère : le trait le plus fort désigne l'aliment préféré
    const fondness = {
      treat: tendencies.playful,
      cake: tendencies.cuddly,
      burger: tendencies.curious,
      apple: tendencies.calm,
      kibble: tendencies.independent,
    };
    const favoriteFood = Object.entries(fondness).sort((first, second) => second[1] - first[1])[0][0];
    return food === favoriteFood ? 'love' : 'ok';
  }

  /**
   * Nourrir est l'activité de la cuisine, quelle que soit l'entrée (le dock, la gamelle de la chambre, la gamelle ou le frigo
   * de la cuisine) : y aller (une fois que l'animal a fini ce qu'il fait), puis ouvrir le frigo.
   */
  async function goFeed() {
    focusRoom();                       // (téléphone : toute la pièce est montrée pendant une activité)
    const { pet, limits } = session.getState();
    if (!pet.alive) return;
    if (session.isSleeping()) return petView.react('asleep');
    if (pet.hunger >= limits.feed_above) return toast(`${pet.name} n'a plus faim.`, 'error');
    return openPanelOfCareRoom({ room: 'kitchen', panelName: 'fridge', openPanel: () => getKitchen().openFridge() });
  }

  /** Laver est l'activité de la salle de bain : y aller, ouvrir l'étagère (les brosses). Le bain et la brosse partent des objets. */
  async function goClean() {
    focusRoom();                       // (téléphone : toute la pièce est montrée pendant une activité)
    const { pet, limits } = session.getState();
    if (!pet.alive) return;
    if (session.isSleeping()) return petView.react('asleep');
    if (pet.cleanliness >= limits.clean_above) return toast(`${pet.name} est déjà tout propre.`, 'error');
    return openPanelOfCareRoom({ room: 'bathroom', panelName: 'shelf', openPanel: () => getBathroom().openShelf() });
  }

  /**
   * Déjà dans la pièce : le panneau s'ouvre tout de suite (une promenade cède, un autre panneau est remplacé ; une activité
   * engagée refuse). Ailleurs : le chemin vers la pièce est « engagé » (une deuxième demande pendant ce temps ne fait rien) ;
   * quitter la pièce d'abord : une visite cède, un panneau ouvert se ferme, une activité engagée refuse (par un geste, jamais
   * en silence).
   */
  async function openPanelOfCareRoom({ room, panelName, openPanel }) {
    const house = getHouse();
    if (house.current === room) {
      if (!director.allows('panel')) return navigation.refuseGesture(panelName);
      director.yieldNow();
      return openPanel();
    }
    const walkName = `to-${room}`;
    if (!director.leaveRoom()) return navigation.refuseGesture(walkName);
    await director.run(walkName, 'engaged', async () => {
      const arrived = house.current === room || (await navigation.goWhenFree(room));
      if (!arrived) return;
      openPanel();
    }, { quiet: director.current?.name === walkName });
  }

  // ---- Jouer : le jeu de la balle dans la pièce (pet/ball/fetch.js). Le serveur ouvre et juge une session « balle ». ----

  const isFetchActive = () => !!fetchGame?.isActive();

  async function startFetch() {
    focusRoom();                       // (téléphone : toute la pièce est montrée pendant une activité)
    const pet = session.getState().pet;
    picker.hide();
    if (!pet.alive || session.isBusy()) return;
    if (session.isSleeping()) return petView.react('asleep');
    if (fetchGame?.isActive()) return;
    fetchGame = createFetch({
      frame: roomFrame,
      petView,
      species: pet.species,
      getTendencies: () => session.getState().bond.tendencies,
      getEnergy: () => session.getState().pet.energy,
      ...ballSession(),
      onEnd: finishFetch,
    });
    holdBusy();                        // rien d'autre pendant le jeu (caresse, soin) : la croix l'arrête
    setZonesEnabled(false);            // la balle de la pièce est le jeu : aucun autre objet à toucher pendant ce temps
    root.classList.add('is-playing');  // une pièce plus haute sur un téléphone tenu droit : plus de sol pour jouer
    const answer = await fetchGame.start();
    if (!answer.ok) {
      leaveFetchMode();
      // l'animal répond avec son corps, sans un mot : trop faible, trop fatigué, ou simplement pas d'humeur
      if (!answer.reason) petView.react(fetchRefusalReaction(session.getState().pet), 0);
    }
  }

  function leaveFetchMode() {
    releaseBusy();
    setZonesEnabled(session.isAlive());
    root.classList.remove('is-playing');
  }

  /** Fin de la partie : `answer` est le nouvel état jugé par le serveur, ou rien (on redemande alors l'état). */
  function finishFetch(answer) {
    leaveFetchMode();
    if (!answer) {
      session.refresh();
      return;
    }
    session.adopt(answer);
    session.showEvents(answer.events);
    const ballResult = answer.result;
    toast(fetchMessage(ballResult.rating, session.getState().pet.name), 'ok', { icon: 'circle-dot', coins: ballResult.coins });
  }

  function fetchMessage(rating, petName) {
    if (rating === 'try') return `${petName} a bien couru avec toi.`;
    if (rating === 'great') return 'Belle séance de jeu !';
    return 'Bonne séance de jeu.';
  }

  function fetchRefusalReaction(pet) {
    if (pet.health < 30) return 'weak';
    if (pet.energy < 25) return 'sleepy';
    return 'aloof';
  }

  // ---- Laver : le joueur brosse l'animal (pet/care/groom.js), puis le serveur est consulté, comme le faisait l'ancien bouton ----

  const groom = createGroom({
    frame: document.querySelector('.room-frame'),
    petElement,
    petView,
    onDone() {
      releaseBusy();
      send('clean', groomItem, { groomed: true });
    },
    onCancel() {
      releaseBusy();
    },
  });

  const isGroomActive = () => groom.isActive();

  async function groomThenClean(item, toolKey = 'brush') {
    unfocusRoom();                     // (téléphone : brosser n'a besoin que de l'animal, en grand ; la pièce suit l'animal)
    const { pet, limits } = session.getState();
    if (!pet.alive || session.isSleeping()) {
      return toast(session.isSleeping() ? `${pet.name} dort.` : `${pet.name} n'est plus là.`, 'error');
    }
    if (pet.cleanliness >= limits.clean_above) {
      picker.hide();
      return toast(`${pet.name} est déjà tout propre.`, 'error');
    }
    holdBusy();                        // rien d'autre tant que la brosse est dans la main
    picker.hide();
    groomItem = item;
    const brushArt = TOOLS[toolKey]?.art ?? TOOLS.brush.art;
    const started = await groom.start({ key: toolKey, art: brushArt });
    if (!started) releaseBusy();
  }

  /** L'animal est brossé avec un outil de l'étagère (et le produit choisi) : le nettoyage habituel quand c'est fini. */
  async function brushWith(toolKey, product = null) {
    const { pet, limits } = session.getState();
    if (!pet.alive || session.isBusy()) return;
    if (session.isSleeping()) return petView.react('asleep');
    if (pet.cleanliness >= limits.clean_above) return toast(`${pet.name} est déjà tout propre.`, 'error');
    getBathroom().close();
    await groomThenClean(product, toolKey);
  }

  /** Le bain : six gestes ; à la fin, le MÊME nettoyage est demandé au serveur (avec le bain moussant s'il a été versé). */
  async function startBath() {
    focusRoom();                       // (téléphone : toute la pièce est montrée pendant une activité)
    const bath = getBath();
    if (!session.isAlive() || session.isBusy() || bath.isActive()) return;
    if (session.isSleeping()) return petView.react('asleep');
    getBathroom().close();
    holdBusy();
    const started = await bath.start();
    if (!started) releaseBusy();
  }

  // ---- Soigner : un remède de la pharmacie. Le serveur décide ; vrai s'il a été donné. ----

  async function giveCare(care) {
    const illnessBefore = session.getState().illness?.kind;
    try {
      const nextState = await session.requestCare(care);
      petView.takeCare(REMEDY_FOR_ILLNESS[illnessBefore] === care);
      session.adopt(nextState, { deltas: true });
      session.showEvents(nextState.events);
      toast(nextState.message, 'ok', { icon: 'heart-pulse' });
      return true;
    } catch (error) {
      toast(error.message, 'error');
      redirectIfLoggedOut(error);
      return false;
    }
  }

  // ---- La liste « avec quel objet ? » ----

  /** Propose les objets possédés qui conviennent au soin. Sans objet possédé : le soin de base (pour jouer : la balle). */
  function openCarePicker(action, type) {
    // inutile de proposer un aliment ou un savon que l'animal refuserait (le serveur vérifie de toute façon)
    const ownedItems = Object.entries(session.getState().inventory).filter(([itemKey]) => items[itemKey]?.type === type);
    if (!ownedItems.length) return action === 'play' ? startFetch() : send(action, null);

    const choices = [basicChoice(action), ...ownedItems.map(([itemKey, quantity]) => itemChoice(action, itemKey, quantity))];
    picker.show(choices, { animated: true });
  }

  function basicChoice(action) {
    if (action === 'play') {
      // le même jeu de balle que sans jouet (l'ancien code envoyait par erreur un jeu simple, sans balle)
      return { label: 'Lancer la balle', icon: 'circle-dot', onSelect: () => startFetch() };
    }
    return { label: 'Sans objet', icon: 'hand-heart', onSelect: () => send(action, null) };
  }

  function itemChoice(action, itemKey, quantity) {
    const item = items[itemKey];
    const label = item.category === 'consumable' ? `${item.name} ×${quantity}` : item.name;
    return { label, icon: item.icon, onSelect: () => send(action, itemKey) };
  }

  /** Le lit d'un animal endormi : le réveiller, ou le laisser dormir (un toucher par erreur ne coupe pas son sommeil). */
  function askWake() {
    picker.show([
      { label: 'Réveiller', icon: 'sun', onSelect: () => send('wake', null) },
      { label: 'Le laisser dormir', icon: 'moon', onSelect: () => picker.hide() },
    ]);
  }

  // ---- Les jouets du joueur (ils sont dessinés dans la pièce) ----

  /** Ce dont l'animal a besoin pour jouer avec un jouet réutilisable possédé (rien pour un autre objet). */
  function toyOptions(itemKey) {
    const item = items[itemKey];
    if (!itemKey || item?.category !== 'toy') return undefined;
    return {
      key: itemKey,
      spot: item.toy.spot,
      trait: item.toy.trait,
      origin: `${item.art.x + item.art.w / 2} ${item.art.y + item.art.h / 2}`,
      element: roomFrame.querySelector(`#room-toy-${itemKey}`),
    };
  }

  function ownedToys() {
    return Object.keys(session.getState().inventory)
      .filter((itemKey) => items[itemKey]?.category === 'toy')
      .map((itemKey) => ({ ...toyOptions(itemKey), element: () => toyOptions(itemKey).element }));
  }

  return {
    send,
    releaseBusy,
    goFeed,
    goClean,
    startFetch,
    isFetchActive,
    isGroomActive,
    brushWith,
    startBath,
    giveCare,
    openCarePicker,
    askWake,
    toyOptions,
    ownedToys,
  };
}
