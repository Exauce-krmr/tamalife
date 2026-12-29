// Outils de mesure pour les scénarios de performance (tests/browser/perf/) : les intervalles entre deux images, relevés dans la
// page par requestAnimationFrame, les longues tâches, et les compteurs du navigateur (mises en page, recalculs de style,
// mémoire) lus par le protocole DevTools. Un ralentissement du processeur imite un téléphone.

/**
 * Commence l'enregistrement dans la page : chaque intervalle entre deux images, et les longues tâches (plus de 50 ms).
 * Chaque enregistrement a sa propre boucle : celle d'un enregistrement précédent s'arrête d'elle-même et n'ajoute jamais
 * ses images au nouveau.
 */
export function startFrames(browser) {
  return browser.inPage(() => {
    const recording = { intervals: [], longTasks: 0, last: performance.now(), running: true };
    if (window.__frames) {
      window.__frames.running = false;
    }
    window.__frames = recording;

    const loop = (now) => {
      if (!recording.running) {
        return;
      }
      recording.intervals.push(now - recording.last);
      recording.last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);

    try {
      const observer = new PerformanceObserver((list) => {
        window.__frames.longTasks += list.getEntries().length;
      });
      observer.observe({ type: 'longtask', buffered: false });
    } catch {
      // ce navigateur ne sait pas compter les longues tâches
    }
  });
}

/**
 * Arrête l'enregistrement et le résume : images par seconde, médiane et 95e centile de l'intervalle, part des images de plus
 * de 20 ms (vues comme un à-coup), nombre de longues tâches.
 */
export async function stopFrames(browser) {
  const recording = await browser.inPage(() => {
    window.__frames.running = false;
    // le premier intervalle part du lancement, pas d'une image
    return { intervals: window.__frames.intervals.slice(1), longTasks: window.__frames.longTasks };
  });
  const intervals = recording.intervals.sort((a, b) => a - b);
  const count = intervals.length || 1;
  const total = intervals.reduce((sum, interval) => sum + interval, 0);
  const percentile = (part) => intervals[Math.min(count - 1, Math.floor(part * count))] ?? 0;
  const slowFrames = intervals.filter((interval) => interval > 20).length;
  return {
    fps: +((1000 * count) / total).toFixed(1),
    p50: +percentile(0.5).toFixed(1),
    p95: +percentile(0.95).toFixed(1),
    slow: +((100 * slowFrames) / count).toFixed(1),
    long: recording.longTasks,
  };
}

/** Les compteurs du navigateur : mises en page, recalculs de style, mémoire, temps des scripts et des tâches, nœuds. */
export async function metrics(browser) {
  const answer = await browser.send('Performance.getMetrics');
  const valueOf = (name) => answer.result.metrics.find((metric) => metric.name === name)?.value ?? 0;
  return {
    layouts: valueOf('LayoutCount'),
    styles: valueOf('RecalcStyleCount'),
    heapMB: +(valueOf('JSHeapUsedSize') / 1048576).toFixed(1),
    scriptS: valueOf('ScriptDuration'),
    taskS: valueOf('TaskDuration'),
    nodes: valueOf('Nodes'),
  };
}

/** Ce qu'un scénario a coûté : la différence entre deux relevés de metrics(). */
export function delta(before, after) {
  return {
    layouts: after.layouts - before.layouts,
    styles: after.styles - before.styles,
    heapMB: after.heapMB,
    scriptMs: Math.round((after.scriptS - before.scriptS) * 1000),
    taskMs: Math.round((after.taskS - before.taskS) * 1000),
    nodes: after.nodes,
  };
}
