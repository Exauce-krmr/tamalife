// La session de jeu côté navigateur : l'état envoyé par le serveur et toutes les demandes faites à PHP.
//
// Règle du jeu : le navigateur ne calcule jamais une statistique. PHP décide chaque action (un tour) et renvoie le nouvel état
// complet. L'animal vit en temps réel sur le serveur : on redemande l'état quand l'onglet redevient visible, chaque minute tant
// qu'il est visible, et après chaque action.
//
// Entrées : l'état initial (lu par game.js dans #game data-state), la vue de l'animal (quelques événements se voient sur lui)
//           et onState(nextState, previousState, options), appelée à chaque nouvel état accepté pour redessiner l'écran.
// Ce qu'il change : il ne touche pas au DOM du jeu. Il garde l'état courant, le décalage entre l'horloge du serveur et celle du
//           navigateur, et le drapeau « une demande de soin est en route » (busy). Il affiche les messages (toast) des
//           événements et renvoie vers /login quand la session PHP a expiré (réponse 401).
// Sorties : createGameSession() renvoie getState, isSleeping, isAlive, isBusy, setBusy, serverNow, serverSeconds, adopt,
//           showEvents, refresh, startAutoRefresh, stopAutoRefresh, requestAction, requestCare, interact, dispelNightmare ;
//           redirectIfLoggedOut() est exportée pour les autres modules.
// Dépendances : ui.js (postJson, getJson, toast).
// Points d'entrée PHP : GET /game/state, POST /game/action, /game/care, /game/interact, /game/dream.
import { toast, postJson, getJson } from '../shared/ui.js';

const REFRESH_SECONDS = 60;            // lent exprès : pas de boucle serrée vers le serveur

/** Renvoie vers la page de connexion quand le serveur répond 401 (session expirée). Dit si c'était le cas. */
export function redirectIfLoggedOut(error) {
  if (error.status !== 401) return false;
  window.location.href = '/login';
  return true;
}

export function createGameSession({ initialState, petView, onState }) {
  let state = initialState;
  let busy = false;                    // une demande de soin est en route (le directeur la lit comme « engagée »)
  let lastServerTime = 0;              // les réponses plus anciennes que celle affichée sont ignorées (plusieurs requêtes à la fois)
  let clockOffset = 0;                 // heure du serveur - heure du navigateur, en secondes
  let refreshTimer = null;

  const getState = () => state;
  const isSleeping = () => state.activity.type === 'sleep';
  const isAlive = () => state.pet.alive;
  const isBusy = () => busy;
  const serverNow = () => Date.now() / 1000 + clockOffset;
  const serverSeconds = () => Math.floor(Date.now() / 1000) + clockOffset;

  function setBusy(isWaiting) {
    busy = isWaiting;
  }

  /** Prend un nouvel état du serveur, sauf si une réponse plus récente est déjà affichée. Dit s'il a été pris. */
  function adopt(nextState, renderOptions) {
    const isOlderThanShown = nextState.server_time < lastServerTime;
    if (isOlderThanShown) return false;
    const previousState = state;
    state = nextState;
    lastServerTime = nextState.server_time;
    clockOffset = nextState.server_time - Math.floor(Date.now() / 1000);
    onState(nextState, previousState, renderOptions);
    return true;
  }

  // ---- Les événements : ce qui s'est passé tout seul depuis le dernier regard (endormi, réveillé, un souvenir...) ----

  function showEvents(events = []) {
    events.forEach(showEvent);
  }

  function showEvent(event) {
    const petName = state.pet.name;
    switch (event.type) {
      case 'sleep_start':
        if (event.auto) toast(`${petName} s'est endormi tout seul : il était épuisé.`, 'ok', { icon: 'moon' });
        break;
      case 'sleep_end':
        if (event.complete) showWakeUp(petName, event);
        break;
      case 'welcome_back':
        if (state.pet.alive && !isSleeping()) petView.greet();
        break;
      case 'tier_up':
        petView.tierUp();
        toast(`${petName} est maintenant ${state.bond.tiers?.[event.tier - 1] ?? 'plus proche de toi'}.`, 'ok', { icon: 'heart' });
        break;
      case 'illness_start':
        toast(`${petName} a l'air patraque. La pharmacie de la salle de bain peut l'aider.`, 'ok', { icon: 'heart-pulse' });
        break;
      case 'illness_end':
        petView.recovered();
        toast(`${petName} est remis sur pied.`, 'ok', { icon: 'heart' });
        break;
      case 'memory':
        toast(`Nouveau souvenir : ${event.memory.title}`, 'ok', { icon: 'book-heart' });
        break;
      case 'unlock':
        toast(`Récompense débloquée : ${event.name}. Elle est dans ton inventaire.`, 'ok', { icon: 'star' });
        break;
    }
  }

  function showWakeUp(petName, event) {
    const bonusText = event.nightmare_bonus ? ' (un cauchemar chassé : petit bonus)' : '';
    toast(`${petName} s'est réveillé, bien reposé${bonusText}.`, 'ok', { icon: 'sun', coins: event.coins });
  }

  // ---- Rafraîchissement : silencieux ; s'il échoue, le prochain essai a lieu dans une minute ----

  async function refresh() {
    if (busy || !state.pet.alive) return;
    try {
      const nextState = await getJson('/game/state');
      if (busy) return;                // un soin a commencé pendant la requête : c'est sa réponse qui comptera
      if (adopt(nextState)) showEvents(nextState.events);
    } catch (error) {
      redirectIfLoggedOut(error);
    }
  }

  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refreshThenReschedule, REFRESH_SECONDS * 1000);
  }

  async function refreshThenReschedule() {
    if (!document.hidden) await refresh();     // un onglet caché ne demande rien : il redemande quand il réapparaît
    scheduleRefresh();
  }

  function refreshWhenVisible() {
    if (document.hidden) return;
    refresh();
    scheduleRefresh();
  }

  function startAutoRefresh() {
    document.addEventListener('visibilitychange', refreshWhenVisible);
    scheduleRefresh();
  }

  function stopAutoRefresh() {
    clearTimeout(refreshTimer);
    document.removeEventListener('visibilitychange', refreshWhenVisible);
  }

  // ---- Les demandes au serveur (il valide tout ; ces fonctions ne font que transmettre) ----

  /** Un soin du joueur (feed, play, clean, sleep, wake) ; la promesse rejette si le serveur refuse. */
  function requestAction(action, item) {
    return postJson('/game/action', { action, item });
  }

  /** Un remède de la pharmacie ; la promesse rejette si le serveur refuse. */
  function requestCare(care) {
    return postJson('/game/care', { care });
  }

  /**
   * Signale un toucher (tape, caresse, objet, geste autonome). Le navigateur dit seulement CE qui s'est passé : le serveur
   * décide la réaction et l'affection (GameEngine::interact). Renvoie la réponse (avec la réaction de l'animal), ou null.
   */
  async function interact(kind, details = {}) {
    try {
      const nextState = await postJson('/game/interact', { kind, ...details });
      adopt(nextState);
      showEvents(nextState.events);
      return nextState;
    } catch (error) {
      const loggedOut = redirectIfLoggedOut(error);
      if (!loggedOut && error.status === 422) refresh();     // l'état a changé entre-temps (l'animal est parti...)
      return null;
    }
  }

  /** Le joueur chasse un cauchemar (pet/bubbles/dreams.js). Dit si le serveur l'a accepté. */
  async function dispelNightmare(eventId) {
    try {
      const nextState = await postJson('/game/dream', { event: eventId });
      adopt(nextState);
      showEvents(nextState.events);
      if (nextState.dispelled) toast(`${state.pet.name} dort de nouveau tranquille. Petit bonus au réveil.`, 'ok', { icon: 'moon' });
      return nextState.dispelled;
    } catch (error) {
      redirectIfLoggedOut(error);
      return false;
    }
  }

  return {
    getState,
    isSleeping,
    isAlive,
    isBusy,
    setBusy,
    serverNow,
    serverSeconds,
    adopt,
    showEvents,
    refresh,
    startAutoRefresh,
    stopAutoRefresh,
    requestAction,
    requestCare,
    interact,
    dispelNightmare,
  };
}
