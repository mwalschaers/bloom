// Small UI helpers shared by all screens.
import { lang, locale } from './i18n.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function num(v, d = 0) {
  if (v == null || v === '' || !isFinite(v)) return '–';
  // decimals keep the point in every language, as in the fields you type in; "1,000" would read as 1.0 in French and Dutch
  const s = Number(v).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
  return lang === 'en' ? s : s.replace(/,/g, '\u00a0');
}
export const trim0 = (v, d = 1) => (v == null || !isFinite(v) ? '–' : String(+Number(v).toFixed(d)));

export function mmss(s) {
  if (s == null || !isFinite(s)) return '–';
  const neg = s < 0; s = Math.abs(Math.round(s));
  return (neg ? '−' : '') + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
// "2:30", "2.30" and "2,30" are 2 min 30 s (phone number pads often have no colon); a plain number is seconds
export function parseTime(str) {
  if (str == null || str === '') return null;
  const s = String(str).trim();
  const m = s.match(/^(\d+)\s*[:.,]\s*(\d{1,2})$/);
  if (m) return +m[1] * 60 + +m[2];
  const n = parseFloat(s);
  return /^\d+(\.\d+)?$/.test(s) && isFinite(n) ? n : null;
}
export const parseNum = (v) => { if (v === '' || v == null) return null; const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };

export const today = () => new Date().toISOString().slice(0, 10);
export function nowLocal() {
  const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
export function fmtDate(iso, withTime = false) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  const opts = { day: 'numeric', month: 'short' };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  if (withTime) { opts.hour = '2-digit'; opts.minute = '2-digit'; }
  return d.toLocaleString(locale(), opts);
}
export function daysBetween(a, b) {
  if (!a || !b) return null;
  const d = (new Date(b) - new Date(a)) / 864e5;
  return isFinite(d) ? Math.floor(d) : null;
}

// Path helpers for binding inputs to a draft object: "brew.dose" etc.
export function getPath(o, p) { return p.split('.').reduce((x, k) => (x == null ? x : x[k]), o); }
export function setPath(o, p, v) {
  const ks = p.split('.'); let x = o;
  for (let i = 0; i < ks.length - 1; i++) { if (x[ks[i]] == null || typeof x[ks[i]] !== 'object') x[ks[i]] = {}; x = x[ks[i]]; }
  x[ks.at(-1)] = v;
}

// Field builders. data-bind connects the control to the screen's draft; data-type says how to parse.
export function field(label, control, hint = '') {
  return `<label class="field"><span class="field-label">${esc(label)}</span>${control}${hint ? `<span class="field-hint">${hint}</span>` : ''}</label>`;
}
export function input(bind, value, { type = 'text', unit = '', placeholder = '', inputmode = '', step = 'any', kind = '', list = '' } = {}) {
  const isNum = type === 'number';
  const t = isNum ? 'text' : type;
  const im = inputmode || (isNum ? 'decimal' : '');
  const control = `<input type="${t}" data-bind="${bind}" data-type="${kind || (isNum ? 'num' : 'str')}" value="${esc(value ?? '')}" ${im ? `inputmode="${im}"` : ''} ${placeholder ? `placeholder="${esc(placeholder)}"` : ''} ${list ? `list="${esc(list)}" autocomplete="off"` : ''} ${isNum ? 'autocomplete="off"' : ''}>`;
  return unit ? `<span class="with-unit">${control}<span class="unit">${esc(unit)}</span></span>` : control;
}
// options: [value, label] pairs, or { group, options } for a titled group of them
export function select(bind, value, options, { kind = 'str', label = '' } = {}) {
  const opt = ([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${esc(l)}</option>`;
  return `<select data-bind="${bind}" data-type="${kind}"${label ? ` aria-label="${esc(label)}"` : ''}>${options.map((o) => (Array.isArray(o) ? opt(o) : `<optgroup label="${esc(o.group)}">${o.options.map(opt).join('')}</optgroup>`)).join('')}</select>`;
}
export function textarea(bind, value, placeholder = '') {
  return `<textarea data-bind="${bind}" data-type="str" rows="3" placeholder="${esc(placeholder)}">${esc(value ?? '')}</textarea>`;
}
// Multi-select chips bound to an array
export function chips(bind, values = [], options, label = '') {
  return `<div class="chips" role="group"${label ? ` aria-label="${esc(label)}"` : ''}>${options.map((o) => `<button type="button" class="chip ${values.includes(o) ? 'on' : ''}" data-act="chip" data-bind="${bind}" data-val="${esc(o)}" aria-pressed="${values.includes(o)}">${esc(o)}</button>`).join('')}</div>`;
}
// Single-choice segmented row bound to a number/string; tapping the selected value clears it
export function scale(bind, value, options, { labels = null, cls = '', required = false, label = '' } = {}) {
  return `<div class="scale ${cls}" role="radiogroup" ${required ? 'data-req="1"' : ''}${label ? ` aria-label="${esc(label)}"` : ''}>${options.map((o, i) => `<button type="button" role="radio" class="seg ${String(o) === String(value) ? 'on' : ''}" data-act="seg" data-bind="${bind}" data-val="${esc(o)}" aria-checked="${String(o) === String(value)}">${esc(labels ? labels[i] : o)}</button>`).join('')}</div>`;
}

export function topbar(title, { back = '', actions = '' } = {}) {
  return `<header class="topbar">${back ? `<a class="back" href="${back}" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></a>` : ''}<h1>${esc(title)}</h1><div class="top-actions" data-ctx="top">${actions}</div></header>`;
}

export function readout(items, cls = '') {
  return `<div class="readout${cls ? ` ${cls}` : ''}">${items.filter(Boolean).map(([v, l]) => `<div><b>${v}</b><span>${esc(l)}</span></div>`).join('')}</div>`;
}

export function empty(text, action = '') {
  return `<div class="empty"><p>${text}</p>${action}</div>`;
}

let toastTimer;
export function toast(msg, action) {
  const t = document.getElementById('toast');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  t.hidden = false;
  if (action) t.querySelector('button').onclick = () => { t.hidden = true; action.run(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), action?.ms || (action ? 6000 : 2600));
}

export const go = (hash) => { location.hash = hash; };

export function qs() {
  const q = location.hash.split('?')[1] || '';
  return Object.fromEntries(new URLSearchParams(q));
}

// Generic binding: wires [data-bind] inputs, chips and segmented scales in `root` to `draft`.
export function bindDraft(root, draft, onChange) {
  root.addEventListener('input', (e) => {
    const el = e.target.closest('[data-bind]');
    if (!el || el.tagName === 'BUTTON') return;
    let v = el.value;
    const k = el.dataset.type;
    if (k === 'num') v = parseNum(v);
    else if (k === 'time') v = parseTime(v);
    else if (k === 'pct') v = parseNum(v);
    else if (k === 'bool') v = el.checked;
    setPath(draft, el.dataset.bind, v);
    onChange?.(el.dataset.bind, el);
  });
  root.addEventListener('change', (e) => {
    const el = e.target.closest('[data-type="time"]');
    const v = el && parseTime(el.value);
    if (v != null) el.value = mmss(v);
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act="chip"], button[data-act="seg"]');
    if (!b) return;
    const path = b.dataset.bind;
    if (b.dataset.act === 'chip') {
      const arr = getPath(draft, path) || [];
      const v = b.dataset.val;
      const next = arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
      setPath(draft, path, next);
      b.classList.toggle('on', next.includes(v));
      b.setAttribute('aria-pressed', next.includes(v));
    } else {
      const raw = b.dataset.val;
      const cur = getPath(draft, path);
      const v = isNaN(+raw) || raw === '' ? raw : +raw;
      if (String(cur) === String(v) && b.parentElement.dataset.req) return;
      const next = String(cur) === String(v) ? null : v;
      setPath(draft, path, next);
      b.parentElement.querySelectorAll('.seg').forEach((s) => { const on = next != null && s.dataset.val === String(next); s.classList.toggle('on', on); s.setAttribute('aria-checked', on); });
    }
    onChange?.(path, b);
  });
}

export const clone = (o) => JSON.parse(JSON.stringify(o));

// Set by the router so screens can ask to be drawn again from scratch
export const hooks = { rerender: () => {} };
