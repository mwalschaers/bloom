// Router, tab bar and service-worker wiring.
import * as brew from './brew.js';
import * as water from './water.js';
import * as beans from './beans.js';
import * as taste from './taste.js';
import * as insights from './insights.js';
import * as settings from './settings.js';
import * as share from './share.js';
import * as link from './link.js';
import { hooks, toast, qs } from './ui.js';
import { installTooltip } from './charts.js';
import { loadExamples, removeExamples, hasExamples } from './examples.js';
import { masthead } from './emblem.js';
import * as backup from './backup.js';
import * as roast from './roast.js';
import { db, onChange } from './store.js';
import { initLang, translatePage, watchPage } from './i18n.js';
import { ownWords } from './model.js';
import * as year from './year.js';

const ID = '([\\w-]+)';
const routes = [
  [/^\/brew$/, (el) => brew.list(el), 'brew', true],
  [/^\/brew\/try$/, (el) => brew.tryBrew(el), 'brew'],
  [/^\/brew\/try\/brew$/, (el) => brew.tryTimer(el), 'brew', false, true],
  [/^\/brew\/try\/done$/, (el, m, q) => brew.tryDone(el, q), 'brew'],
  [/^\/brew\/new$/, (el, m, q) => brew.edit(el, null, q), 'brew'],
  [new RegExp(`^/brew/${ID}$`), (el, m) => brew.detail(el, m[1]), 'brew'],
  [new RegExp(`^/brew/${ID}/edit$`), (el, m) => brew.edit(el, m[1]), 'brew'],
  [new RegExp(`^/brew/${ID}/brew$`), (el, m) => brew.timer(el, m[1]), 'brew', false, true],
  [/^\/water$/, (el) => water.list(el), 'water', true],
  [/^\/water\/info$/, (el) => water.info(el), 'water'],
  [/^\/water\/new$/, (el) => water.edit(el, null), 'water'],
  [/^\/water\/conc\/new$/, (el) => water.editConc(el, null), 'water'],
  [new RegExp(`^/water/conc/${ID}$`), (el, m) => water.editConc(el, m[1]), 'water'],
  [new RegExp(`^/water/${ID}$`), (el, m) => water.edit(el, m[1]), 'water'],
  [/^\/beans$/, (el, m, q) => beans.list(el, q), 'beans', true],
  [/^\/beans\/new$/, (el) => beans.edit(el, null), 'beans'],
  [new RegExp(`^/beans/${ID}$`), (el, m) => beans.detail(el, m[1]), 'beans'],
  [new RegExp(`^/beans/${ID}/edit$`), (el, m) => beans.edit(el, m[1]), 'beans'],
  [/^\/taste$/, (el) => taste.list(el), 'taste', true],
  [/^\/taste\/new$/, (el, m, q) => taste.edit(el, null, q), 'taste'],
  [new RegExp(`^/taste/${ID}$`), (el, m) => taste.detail(el, m[1]), 'taste'],
  [new RegExp(`^/taste/${ID}/edit$`), (el, m) => taste.edit(el, m[1]), 'taste'],
  [new RegExp(`^/taste/${ID}/share$`), (el, m) => share.screen(el, m[1]), 'taste'],
  [/^\/(?:i|import)\/([jz23][A-Za-z0-9_-]+)$/, (el, m) => link.importScreen(el, m[1]), 'brew'],
  [/^\/roasts$/, (el) => roast.list(el), 'roasts', true],
  [/^\/roasts\/new$/, (el, m, q) => roast.edit(el, null, q), 'roasts'],
  [new RegExp(`^/roasts/${ID}$`), (el, m) => roast.detail(el, m[1]), 'roasts'],
  [new RegExp(`^/roasts/${ID}/edit$`), (el, m) => roast.edit(el, m[1]), 'roasts'],
  [/^\/insights$/, (el) => insights.view(el), 'insights', true],
  [/^\/insights\/year$/, (el, m, q) => year.screen(el, q), 'insights'],
  [/^\/settings$/, (el) => settings.view(el), 'settings'],
  [/^\/privacy$/, (el) => settings.privacy(el), 'settings'],
];

const view = document.getElementById('view');
const head = masthead();
view.before(head);
let cleanup = null;
let lastPath = '';

function render({ keepScroll = false } = {}) {
  const hash = location.hash.slice(1) || '/brew';
  const path = hash.split('?')[0];
  const y = window.scrollY;
  if (typeof cleanup === 'function') { try { cleanup(); } catch {} }
  cleanup = null;
  const el = document.createElement('section');
  el.className = 'screen';
  view.replaceChildren(el);
  const hit = routes.find(([re]) => re.test(path));
  if (!hit) { location.replace('#/brew'); return; }
  const [re, fn, tab, top, fullscreen] = hit;
  document.body.classList.toggle('timing', !!fullscreen);
  head.style.display = fullscreen ? 'none' : 'flex';
  cleanup = fn(el, path.match(re), qs());
  if (top) addGear(el);
  translatePage(el);
  document.querySelectorAll('#tabs a').forEach((a) => { if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const title = el.querySelector('h1')?.textContent;
  document.title = title ? `${title} – Considra` : 'Considra';
  window.scrollTo(0, keepScroll || path === lastPath ? y : 0);
  lastPath = path;
}

function addGear(el) {
  const box = el.querySelector('.top-actions');
  if (!box) return;
  box.insertAdjacentHTML('beforeend', `<a class="gear" href="#/settings" aria-label="Settings and backup"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></a>`);
}

hooks.rerender = () => render({ keepScroll: true });
// the Roasts tab shows only for people who switched on home roasting in Settings
const roastTab = document.querySelector('#tabs a[data-tab=roasts]');
const showRoastTab = () => { roastTab.hidden = !db.settings.roasting; };
showRoastTab();
onChange(showRoastTab);
window.addEventListener('hashchange', () => render());

// Example data buttons can live on any screen
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-act]')?.dataset.act;
  if (a === 'load-examples') { loadExamples(); toast('Example data added'); render({ keepScroll: true }); }
  if (a === 'remove-examples') { removeExamples(); toast('Example data removed'); render({ keepScroll: true }); }
});
window.bloomHasExamples = hasExamples;

installTooltip();
// the language file, when it isn't English, has to be there before the first screen is drawn
await initLang(db.settings.lang, ownWords);
translatePage();
watchPage();
render();

// Automatic backup or a reminder, when the app opens and when it comes back to the front
setTimeout(() => backup.check(), 1500);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') backup.check(); });

// Offline support and updates
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const ask = (w) => toast('A new version of Considra is ready', { label: 'Update', run: () => w.postMessage('skip-waiting') });
    if (reg.waiting && navigator.serviceWorker.controller) ask(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ask(w); });
    });
  }).catch(() => {});
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
}
