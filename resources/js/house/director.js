// Le directeur des activités : le SEUL endroit qui dit ce que l'animal a le droit de faire maintenant
// (voir docs/conception/historique-des-decisions.md).
//
// Reçoit : une fonction qui donne la pièce courante, et deux rappels optionnels (onRefuse quand une demande est
// refusée, onChange quand l'activité en cours change).
// Modifie : rien dans la page ; il arrête les activités qui doivent céder la place en appelant leurs nettoyages.
// Renvoie : run(), track(), l'activité courante et quelques questions (occupied, busy, allows, leaveRoom...).
// Dépend de : rien d'autre.
//
// Chaque activité a un genre, déclaré une seule fois :
//   autonomy  une idée de l'animal (aller voir un objet) : toute demande du joueur la remplace, un changement de pièce l'annule
//   visit     un objet de la salle de jeux ou du jardin, le repos, la balançoire : une autre demande du joueur la remplace
//             (l'animal descend proprement), un changement de pièce l'annule
//   panel     le frigo, la planche, l'étagère, la pharmacie : ouvert jusqu'à sa fermeture ; un changement de pièce le
//             ferme (sans rien utiliser)
//   engaged   une porte, un repas servi, le bain, le brossage, la balle, le jeu de mémoire : va jusqu'au bout (ou se
//             quitte par sa propre sortie) ; pendant ce temps rien d'autre ne commence, et une demande est refusée par un
//             geste (jamais en silence, jamais avec des mots)
//
// Les activités courtes du joueur passent PAR le directeur (run) : leur corps reçoit ctx.alive(), qui devient false dès
// que l'activité est remplacée, annulée ou que la pièce a changé ; elle s'arrête alors aussitôt et n'envoie rien au
// serveur. Les modules longs (bain, brossage, balle, mémoire, frigo...) gardent leur propre logique et sont SUIVIS
// (track) : le directeur demande à chacun s'il est en cours.
const KINDS = ['autonomy', 'visit', 'panel', 'engaged'];

/** Les genres qui cèdent la place à une nouvelle demande du joueur. */
const YIELDS = new Set(['autonomy', 'visit']);

export function createDirector({ room, onRefuse = () => {}, onChange = () => {} }) {
  let running = null;                  // { id, name, kind, room, alive, cancel: [] } d'une activité lancée par run()
  const trackedModules = [];           // [{ name, kind, active(), close() }] modules qui disent s'ils sont en cours
  let activityCount = 0;

  /** L'activité en cours (d'abord celle de run, sinon le premier module suivi qui se dit actif), ou null. */
  function current() {
    if (running) return running;
    for (const trackedModule of trackedModules) {
      if (trackedModule.active()) {
        return { name: trackedModule.name, kind: trackedModule.kind, tracked: trackedModule };
      }
    }
    return null;
  }

  /** Arrête proprement une activité : son corps l'apprend tout de suite (ctx.alive() devient false) et ses nettoyages s'exécutent. */
  function stop(activity, reason) {
    if (!activity) return;
    if (activity.tracked) {
      activity.tracked.close?.(reason);
      return;
    }
    if (!activity.alive) return;
    activity.alive = false;
    if (running === activity) running = null;
    activity.cancel.forEach((cleanUp) => {
      try {
        cleanUp(reason);
      } catch {
        // Un nettoyage qui échoue ne doit jamais casser le jeu.
      }
    });
    onChange(current());
  }

  /**
   * Une nouvelle activité de ce genre peut-elle commencer ? Celle en cours, si elle cède, est arrêtée tout de suite ;
   * un panneau ouvert n'est fermé que par un changement de pièce ou par un autre panneau ; tout le reste refuse.
   * `forRoom` : la demande est un changement de pièce.
   */
  function makeWayFor(kind, { forRoom = false } = {}) {
    const activity = current();
    if (!activity) return true;
    const stopReason = forRoom ? 'room' : 'replaced';

    if (YIELDS.has(activity.kind)) {
      stop(activity, stopReason);
      // Une autre activité (un module suivi) peut encore être en cours derrière : on recommence avec elle.
      return !current() || makeWayFor(kind, { forRoom });
    }
    const panelMustClose = activity.kind === 'panel' && (forRoom || kind === 'panel');
    if (panelMustClose) {
      stop(activity, stopReason);
      return !current();
    }
    return false;
  }

  /**
   * Lance une activité. body(ctx) est asynchrone ; ctx.alive() dit si c'est toujours l'activité de l'animal (et s'il est
   * toujours dans sa pièce) ; ctx.onCancel(callback) enregistre un nettoyage. Renvoie ce que renvoie le corps, ou false
   * si l'activité a été refusée.
   */
  async function run(name, kind, body, { quiet = false } = {}) {
    if (!KINDS.includes(kind)) throw new Error(`director: unknown kind ${kind}`);
    if (!makeWayFor(kind)) {
      // Les idées de l'animal sont abandonnées sans geste : seul le joueur doit voir un refus.
      if (!quiet && kind !== 'autonomy') onRefuse(name, current());
      return false;
    }

    activityCount += 1;
    const activity = { id: activityCount, name, kind, room: room(), alive: true, cancel: [] };
    running = activity;
    onChange(activity);
    const activityContext = {
      alive: () => activity.alive && running === activity && room() === activity.room,
      onCancel: (cleanUp) => activity.cancel.push(cleanUp),
      name,
      kind,
    };
    try {
      return await body(activityContext);
    } finally {
      if (running === activity) {
        running = null;
        activity.alive = false;
        onChange(current());
      }
    }
  }

  /** Une nouvelle activité de ce genre serait-elle acceptée maintenant (sans la lancer) ? */
  function allows(kind = 'visit') {
    const activity = current();
    if (!activity) return true;
    const panelReplacesPanel = activity.kind === 'panel' && kind === 'panel';
    return YIELDS.has(activity.kind) || panelReplacesPanel;
  }

  return {
    run,
    /** Un module qui dit s'il est en cours (et comment le fermer, pour un panneau). */
    track(name, kind, active, close = null) {
      trackedModules.push({ name, kind, active, close });
    },
    get current() {
      return current();
    },
    /** Quelque chose est-il en cours qu'une nouvelle demande du joueur ne pourrait PAS remplacer ? */
    occupied: () => {
      const activity = current();
      return !!activity && !YIELDS.has(activity.kind);
    },
    /** Quelque chose est-il en cours, même ce qui céderait la place ? */
    busy: () => !!current(),
    /** La pièce peut-elle changer ? Ce qui cède est annulé et les panneaux fermés ; une activité engagée refuse. */
    leaveRoom: () => makeWayFor('engaged', { forRoom: true }),
    allows,
    /** Arrête ce qui est en cours si cela cède (le joueur a touché l'animal, par exemple). */
    yieldNow: (reason = 'replaced') => {
      const activity = current();
      if (activity && YIELDS.has(activity.kind)) stop(activity, reason);
    },
    cancel: (reason = 'cancelled') => stop(current(), reason),
  };
}
