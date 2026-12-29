// What the player sees of the controller, besides the paw: the symbols of its buttons (the right ones for its pad: never "A" on a
// PlayStation pad), ONE small note when a controller is plugged in, and the window of the controls, opened only on purpose (the
// entry « Commandes » of the menu, or the button View / Create / Select). There is no bar of controls and no sign of the device.
// Everything here is drawn in SVG in the colours of TamaLife; nothing is shown to a player who does not use a controller.
import { glyph, FAMILY_NAMES } from './map.js';

const INK = '#4a3426';

/** SVG of one control for a family of pads. */
export function glyphSvg(family, key) {
  const g = glyph(family, key);
  const label = `aria-label="${g.name}" role="img"`;
  switch (g.shape) {
    case 'letter':
      return `<svg class="pad-glyph" viewBox="0 0 24 24" ${label}><circle cx="12" cy="12" r="10.5" fill="${g.color}" stroke="${INK}" stroke-width="1.6"/><text x="12" y="16.2" text-anchor="middle" font-size="12" font-weight="800" fill="#fff" font-family="Nunito, sans-serif">${g.text}</text></svg>`;
    case 'cross': case 'circle': case 'square': case 'triangle': {
      const sym = {
        cross: `<path d="M8 8L16 16M16 8L8 16" stroke="${g.color}" stroke-width="2.6" stroke-linecap="round"/>`,
        circle: `<circle cx="12" cy="12" r="4.6" fill="none" stroke="${g.color}" stroke-width="2.4"/>`,
        square: `<rect x="7.6" y="7.6" width="8.8" height="8.8" rx="1" fill="none" stroke="${g.color}" stroke-width="2.4"/>`,
        triangle: `<path d="M12 6.8L17.2 15.8H6.8Z" fill="none" stroke="${g.color}" stroke-width="2.3" stroke-linejoin="round"/>`,
      }[g.shape];
      return `<svg class="pad-glyph" viewBox="0 0 24 24" ${label}><circle cx="12" cy="12" r="10.5" fill="#3b2c24" stroke="${INK}" stroke-width="1.6"/>${sym}</svg>`;
    }
    case 'face': {
      const at = [[12, 18], [18, 12], [6, 12], [12, 6]];
      return `<svg class="pad-glyph" viewBox="0 0 24 24" ${label}><circle cx="12" cy="12" r="10.5" fill="#fffaf1" stroke="${INK}" stroke-width="1.6"/>${at.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="2.7" fill="${i === g.pos ? INK : 'none'}" stroke="${INK}" stroke-width="1.4"/>`).join('')}</svg>`;
    }
    case 'dpad':
      return `<svg class="pad-glyph" viewBox="0 0 24 24" ${label}><path d="M9 3.5h6v5.5h5.5v6H15v5.5H9V15H3.5V9H9Z" fill="#fffaf1" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    case 'stick':
      return `<svg class="pad-glyph" viewBox="0 0 24 24" ${label}><circle cx="12" cy="12" r="10.5" fill="#fffaf1" stroke="${INK}" stroke-width="1.6"/><circle cx="12" cy="12" r="6" fill="#eadccb" stroke="${INK}" stroke-width="1.4"/><text x="12" y="15.4" text-anchor="middle" font-size="8.5" font-weight="900" fill="${INK}" font-family="Nunito, sans-serif">${g.text}</text></svg>`;
    default: {
      const w = Math.max(24, 8 + g.text.length * 7.2);
      return `<svg class="pad-glyph is-pill" viewBox="0 0 ${w} 24" style="width:${w / 24 * 1.35}em" ${label}><rect x=".8" y="3" width="${w - 1.6}" height="18" rx="9" fill="#fffaf1" stroke="${INK}" stroke-width="1.6"/><text x="${w / 2}" y="16.2" text-anchor="middle" font-size="10.5" font-weight="900" fill="${INK}" font-family="Nunito, sans-serif">${g.text}</text></svg>`;
    }
  }
}

const PAD_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7.5h10a5 5 0 0 1 4.9 6l-.8 3.6a2.4 2.4 0 0 1-4.2 1L14.8 16H9.2l-2.1 2.1a2.4 2.4 0 0 1-4.2-1l-.8-3.6A5 5 0 0 1 7 7.5Z" fill="#fffaf1" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><path d="M7 11v3M5.5 12.5h3" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/><circle cx="16" cy="11.4" r="1.1" fill="${INK}"/><circle cx="18" cy="13.4" r="1.1" fill="${INK}"/></svg>`;
export function createHints() {
  let family = 'generic';
  let note = null; let noteTimer = 0;
  let help = null;

  /** The one note about devices: « Manette prête » when a controller is plugged in. Small, top centre, gone in 1.5 s; nothing else
      is ever said about devices (no sign when the player goes from the controller to the mouse or the keyboard). */
  function ready(text = 'Manette prête') {
    if (!note?.isConnected) {
      note = document.createElement('div');
      note.className = 'pad-note'; note.setAttribute('role', 'status'); note.setAttribute('aria-live', 'polite');
      document.body.appendChild(note);
    }
    note.innerHTML = `<span class="pad-note-icon">${PAD_ICON}</span><span>${text}</span>`;
    note.classList.remove('is-on'); void note.offsetWidth; note.classList.add('is-on');
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => note?.classList.remove('is-on'), 1500);
  }

  /** Fills every [data-pad-glyph="a"] of the page (the controls of the page À propos) with the symbols of the pad in use. */
  function fillPage() {
    document.querySelectorAll('[data-pad-glyph]').forEach((el) => {
      el.innerHTML = el.dataset.padGlyph.split(' ').map((x) => glyphSvg(family, x)).join('');
    });
    document.querySelectorAll('[data-pad-family]').forEach((el) => { el.textContent = FAMILY_NAMES[family]; });
  }

  /** The window of the controls (rows: [[keys], what it does]). It is a real dialog: the pad stays inside it, back closes it. */
  function toggleHelp(rows) {
    if (help && !help.hidden) return closeHelp();
    if (!help) {
      help = document.createElement('div');
      help.id = 'pad-help'; help.className = 'pad-ui pad-help';
      help.setAttribute('role', 'dialog'); help.setAttribute('aria-modal', 'true'); help.setAttribute('aria-label', 'Commandes de la manette');
      document.body.appendChild(help);
      // it closes like every window of the game: Escape (wherever the focus is, it may have been opened with the mouse), a click
      // beside the card, the button Fermer
      // (Escape and B: a layer of the stack of « back », registered by resources/js/pad/index.js)
      help.addEventListener('click', (e) => { if (e.target === help) closeHelp(); });
    }
    help.innerHTML = `<div class="pad-help-card"><p class="pad-help-title">${PAD_ICON}<span>Manette ${FAMILY_NAMES[family]}</span></p>
      <ul>${rows.map(([keys, text]) => `<li><span class="pad-help-keys">${keys.map((x) => glyphSvg(family, x)).join('')}</span><span>${text}</span></li>`).join('')}</ul>
      <button type="button" class="btn btn-soft pad-help-close" data-pad-first>${glyphSvg(family, 'b')} Fermer</button></div>`;
    help.querySelector('.pad-help-close').addEventListener('click', closeHelp);
    help.hidden = false;
    help.querySelector('.pad-help-close').focus({ preventScroll: true });
    return true;
  }
  function closeHelp() { if (help) help.hidden = true; return false; }

  return {
    setFamily(f) { if (f !== family) { family = f; fillPage(); } },
    get family() { return family; },
    ready, fillPage, toggleHelp, closeHelp,
    get helpOpen() { return !!help && !help.hidden; },
    destroy() { note?.remove(); help?.remove(); },
  };
}
