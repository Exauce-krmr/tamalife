// Small shared UI tools (toast message + JSON requests)
import { drawingOf } from './svg-file.js';
import coinFile from '../../svg/ui/coin.svg?raw';
import gsap from 'gsap';
import { refreshIcons } from './icons.js';

// The game coin: the same drawing as the views (resources/svg/ui/coin.svg)
export const COIN_SVG = `<svg class="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">${drawingOf(coinFile)}</svg>`;

/**
 * Shows a temporary message at the bottom of the screen.
 *   type  : 'ok' | 'error' (colour and default icon)
 *   icon  : name of a Lucide icon to use instead of the default one
 *   coins : number of coins earned, shown as a small gold chip
 */
const MAX_SHOWN = 3;          // at most three messages at once, the others wait their turn
const waiting = [];
let stack = null;

/** The one place where messages appear: a column at the bottom of the screen, so they can never overlap. */
function column() {
  if (stack?.isConnected) return stack;
  stack = document.createElement('div');
  stack.className = 'toast-stack';
  stack.setAttribute('role', 'status'); stack.setAttribute('aria-live', 'polite');
  document.body.appendChild(stack);
  return stack;
}

function showNext() {
  const col = column();
  while (waiting.length && col.children.length < MAX_SHOWN) {
    const { message, type, icon, coins } = waiting.shift();
    const el = document.createElement('div');
    el.className = 'toast card ' + (type === 'error' ? 'text-berry-deep' : 'text-leaf-deep');
    el.dataset.msg = message;
    const symbol = document.createElement('i');
    symbol.dataset.lucide = icon || (type === 'error' ? 'triangle-alert' : 'circle-check');
    symbol.className = 'size-4 shrink-0';
    const text = document.createElement('span');
    text.textContent = message;
    el.append(symbol, text);
    if (coins) {
      const chip = document.createElement('span');
      chip.className = 'ml-1 flex shrink-0 items-center gap-1 rounded-full bg-sand px-2 py-0.5 text-sun-deep';
      chip.innerHTML = `${COIN_SVG}+${coins}`;   // trusted constant + a number
      el.append(chip);
    }
    col.appendChild(el);
    refreshIcons();
    gsap.fromTo(el, { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.25, ease: 'power2.out' });
    // an error stays longer than a good news; a message with coins too
    const stay = type === 'error' ? 4.6 : coins ? 3.6 : 3;
    gsap.to(el, { opacity: 0, duration: 0.3, delay: stay, onComplete: () => { el.remove(); showNext(); } });
  }
}

/**
 * Shows a temporary message at the bottom of the screen, in ONE column (never over another message).
 *   type  : 'ok' | 'error' (colour and default icon)
 *   icon  : name of a Lucide icon to use instead of the default one
 *   coins : number of coins earned, shown as a small gold chip
 * The same message that is already shown or waiting is not repeated; more than three at once wait their turn.
 */
export function toast(message, type = 'ok', { icon, coins } = {}) {
  const col = column();
  if ([...col.children].some((el) => el.dataset.msg === message) || waiting.some((w) => w.message === message)) return;
  waiting.push({ message, type, icon, coins });
  showNext();
}

/**
 * Sends a JSON POST request to the server with the CSRF token.
 * The server always answers with the NEW STATE: the browser computes nothing.
 */
export async function postJson(url, body) {
  const token = document.querySelector('meta[name="csrf-token"]').content;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token, Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  return readAnswer(res);
}

/** Asks the server for something (GET) and returns the JSON answer. */
export async function getJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  return readAnswer(res);
}

/** The server always answers in JSON; an error carries the French message and the HTTP status. */
async function readAnswer(res) {
  const data = await res.json().catch(() => ({ error: 'Réponse invalide du serveur.' }));
  if (!res.ok) {
    const error = new Error(data.error || 'Erreur serveur.');
    error.status = res.status;
    throw error;
  }
  return data;
}
