// Languages. The app is written in English; js/lang/fr.js and js/lang/nl.js map each English text to its translation.
// Screens keep producing English: this module translates what lands on the page (text, and labels such as placeholders
// and aria-labels) before it is painted. A text without a translation simply stays in English.
//
// Keys can hold gaps: {0}, {1}… stand for anything, {#} for a number ("{#} days off roast"). A key with tags in it
// ("Leave <b>Thawed on</b> empty…") translates a whole paragraph at once, so the word order can change.
// A word that means different things in different places has a key with its place in front ("tab~Brew"), used inside
// an element with that data-ctx.
export const LANGS = [['', ''], ['en', 'English'], ['fr', 'Français'], ['nl', 'Nederlands']];
const KNOWN = ['en', 'fr', 'nl'];
const LOCALES = { en: 'en-GB', fr: 'fr-FR', nl: 'nl-NL' };

export let lang = 'en';
export const locale = () => LOCALES[lang];

let exact = null;      // Map: English → translation, for texts without gaps
let patterns = [];     // [{ re, parts, out, probe }]
let html = false;      // whether any key holds tags
let mine = () => new Set(); // the user's own words (names, notes), which are never translated
let cache = new Map();

// What the phone asks for, unless a language was chosen in Settings
export function pickLang(setting) {
  if (KNOWN.includes(setting)) return setting;
  for (const l of navigator.languages || [navigator.language || 'en']) { const c = String(l).slice(0, 2).toLowerCase(); if (KNOWN.includes(c)) return c; }
  return 'en';
}

const flat = (s) => s.replace(/[\u00a0\u202f]/g, ' '); // non-breaking spaces count as ordinary ones
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function initLang(setting, ownWords) {
  lang = pickLang(setting);
  document.documentElement.lang = lang;
  if (lang === 'en') return;
  let dict;
  try { dict = (await import(`./lang/${lang}.js`)).default; } catch { lang = 'en'; document.documentElement.lang = 'en'; return; }
  mine = ownWords;
  exact = new Map(); patterns = [];
  for (const [key, v] of Object.entries(dict)) {
    const k = flat(key);
    if (k.includes('<')) html = true;
    if (!/\{[#\d]/.test(k)) { exact.set(k, v); continue; }
    const names = [];
    const re = k.split(/(\{[#\d]+\})/).map((p) => {
      if (!/^\{[#\d]+\}$/.test(p)) return reEsc(p);
      names.push(p);
      return p.startsWith('{#') ? '([−+±-]?\\d[\\d.,:]*(?: \\d{3})*)' : '([\\s\\S]*?)';
    }).join('');
    const probe = k.split(/\{[#\d]+\}/).sort((a, b) => b.length - a.length)[0];
    patterns.push({ re: new RegExp(`^${re}$`), names, out: v, probe, tags: k.includes('<'), weight: k.replace(/\{[#\d]+\}/g, '').length });
  }
  patterns.sort((a, b) => b.weight - a.weight); // the most specific sentence first
  const ask = window.confirm.bind(window);
  window.confirm = (m) => ask(tr(m));
}

function lookup(s, depth) {
  const hit = exact.get(s);
  if (hit != null) return hit;
  const tagged = s.includes('<');
  // a list of known words or phrases: "Silky, Juicy", "variant of V60, 2 tastings"
  for (const sep of ['; ', ', ', ' and ']) {
    if (tagged || depth > 2 || !s.includes(sep)) continue;
    const parts = s.split(sep), done = parts.map((p) => (/\p{L}/u.test(p) ? (mine().has(p) ? p : lookup(p, depth + 1)) : p));
    if (done.every((d) => d != null) && done.some((d, i) => d !== parts[i])) return done.join(sep !== ' and ' ? sep : ` ${exact.get('and') || 'and'} `);
  }
  for (const p of patterns) {
    if (!s.includes(p.probe)) continue;
    if (tagged ? !p.tags && p.probe.length < 20 : p.tags) continue; // tags caught by a short key ("{0} days") would be a false hit
    const m = s.match(p.re);
    if (!m) continue;
    const caught = p.names.map((_, i) => (depth < 3 ? translate(m[i + 1], depth + 1) ?? m[i + 1] : m[i + 1]));
    let i = 0;
    const byName = Object.fromEntries(p.names.map((n, j) => [n, caught[j]]));
    const nums = p.names.map((n, j) => [n, caught[j]]).filter(([n]) => n === '{#}').map(([, v]) => v);
    return p.out.replace(/\{[#\d]+\}/g, (g) => (g === '{#}' ? nums[i++] ?? '' : byName[g] ?? ''));
  }
  // "sweet, clean" inside a sentence: the same words with a small first letter
  if (/^\p{Ll}/u.test(s)) { const up = exact.get(s[0].toUpperCase() + s.slice(1)); if (up != null) return up[0].toLowerCase() + up.slice(1); }
  return null;
}

// Returns the translation, or null when there is none
function translate(s, depth = 0) {
  const core = s.trim();
  if (!core || !/\p{L}/u.test(core) || mine().has(core)) return null;
  let out = cache.get(core);
  if (out === undefined) {
    out = lookup(flat(core), depth);
    if (cache.size > 4000) cache = new Map();
    cache.set(core, out);
    if (out == null) missing?.add(core);
  }
  return out == null ? null : s.replace(core, () => out);
}

// For text that never reaches the page as such, for example words drawn on a canvas
export const tr = (s) => (lang === 'en' || s == null ? s : translate(String(s)) ?? s);

// The texts that found no translation, collected only when a test asks for it
let missing = null;
export const collectMissing = () => (missing = new Set());

const ATTRS = ['aria-label', 'placeholder', 'title', 'alt', 'data-tip', 'label'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'PRE']);
const INLINE = new Set(['A', 'B', 'I', 'EM', 'STRONG', 'S', 'BUTTON', 'BR', 'SPAN']);

function inPlace(s, ctx) {
  const own = ctx && exact.get(`${ctx}~${s.trim()}`);
  return own != null && own !== '' ? s.replace(s.trim(), () => own) : translate(s);
}
const placeOf = (n) => n.parentElement?.closest('[data-ctx]')?.dataset.ctx || '';

function attrs(el) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const t = translate(v);
    if (t != null && t !== v) el.setAttribute(a, t);
  }
}

function walk(node, ctx = '') {
  if (node.nodeType === 3) {
    const t = inPlace(node.nodeValue, ctx);
    if (t != null && t !== node.nodeValue) node.nodeValue = t;
    return;
  }
  if (node.nodeType !== 1 || node.getAttribute('translate') === 'no' || node.isContentEditable) return;
  attrs(node);
  if (node.dataset?.ctx) ctx = node.dataset.ctx;
  if (SKIP.has(node.tagName.toUpperCase())) return;
  // a paragraph with links or bold words in it is translated whole when its key has tags
  if (html && node.firstElementChild && node.childNodes.length > 1 && [...node.children].every((c) => INLINE.has(c.tagName)) && [...node.childNodes].some((c) => c.nodeType === 3 && c.nodeValue.trim())) {
    const src = node.innerHTML, t = translate(src);
    if (t != null && t !== src) { node.innerHTML = t; return; }
  }
  for (const c of [...node.childNodes]) walk(c, ctx);
}

let observer = null;
export function translatePage(root = document.body) {
  if (lang === 'en') return;
  walk(root, placeOf(root));
  observer?.takeRecords();
}

// Parts of a screen are redrawn while you use it. The observer runs before the browser paints, so no English flashes by.
export function watchPage() {
  if (lang === 'en') return;
  observer = new MutationObserver((records) => {
    const seen = new Set();
    for (const r of records) {
      if (r.type === 'childList') r.addedNodes.forEach((n) => { if (n.isConnected && !seen.has(n)) { seen.add(n); if (!n.parentElement?.closest('[translate=no]')) walk(n, placeOf(n)); } });
      else if (r.type === 'characterData') { if (!seen.has(r.target) && r.target.isConnected && !r.target.parentElement?.closest('[translate=no]')) { seen.add(r.target); walk(r.target, placeOf(r.target)); } }
      else if (r.target.isConnected && r.target.getAttribute('translate') !== 'no') attrs(r.target);
    }
    observer.takeRecords();
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
