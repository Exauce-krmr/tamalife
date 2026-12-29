// A place of the game (the shop, the bag, the album: layouts/place.blade.php). Two small things only:
//   - the sections of the panel are tabs: one shown at a time, chosen by a tab or by the address (#jouets, #chambre...: the links of the
//     other places still work), with the arrows between the tabs as in any tablist;
//   - Escape (B on a controller: resources/js/pad sends Escape) goes back home, unless something of the page used it first (a field).

function initTabs() {
  const tabs = [...document.querySelectorAll('.place-tab[data-tab]')];
  if (!tabs.length) return;
  const panelOf = (tab) => document.getElementById(tab.getAttribute('aria-controls'));

  function show(tab, { focus = false } = {}) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      const panel = panelOf(t);
      if (panel) panel.hidden = !on;
    });
    if (focus) tab.focus();
    document.querySelector('.place-panel')?.scrollTo({ top: 0 });
  }

  // the address may name a tab (#jouets) or something inside one (#chambre): the tab that holds it is shown
  function fromHash() {
    const id = decodeURIComponent(location.hash.slice(1));
    const target = id ? document.getElementById(id) : null;          // (null, not '': no address means the first tab)
    const tab = target ? (tabs.find((t) => t.dataset.tab === id) ?? tabs.find((t) => panelOf(t)?.contains(target))) : null;
    show(tab ?? tabs.find((t) => t.getAttribute('aria-selected') === 'true') ?? tabs[0]);
    // (the browser scrolls the panel to the anchor by itself: a whole tab is shown from its top, a thing inside it is brought into view)
    requestAnimationFrame(() => {
      if (target && !target.matches('[role="tabpanel"]')) target.scrollIntoView({ block: 'start' });
      else document.querySelector('.place-panel')?.scrollTo({ top: 0 });
    });
  }

  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => { show(tab); history.replaceState(null, '', `#${tab.dataset.tab}`); });
    tab.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const next = tabs[(i + step + tabs.length) % tabs.length];
      show(next, { focus: true });
      history.replaceState(null, '', `#${next.dataset.tab}`);
    });
  });
  window.addEventListener('hashchange', fromHash);
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  fromHash();
  window.addEventListener('load', () => fromHash(), { once: true });
}

function initWayHome() {
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    e.preventDefault();
    location.href = document.querySelector('[data-place-home]')?.getAttribute('href') ?? '/game';
  });
}

initTabs();
initWayHome();
