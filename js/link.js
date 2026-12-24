// Share links: a brew or water recipe packed into the part of a link after #, which browsers never send to a server.
// Opening such a link shows the recipe and saves it only when the person asks. Everything in a link is untrusted:
// each field is checked and cut to size before it is shown or saved.
import { tr } from './i18n.js';
import { db, upsert } from './store.js';
import { esc, num, trim0, topbar, toast, go } from './ui.js';
import { METHODS, recipeWater } from './model.js';
import { SALTS, IONS, ION_LABEL, UNITS, compose, toUnit } from './chem.js';
import { effective } from './water.js';
import { bottled, tapWater, baseWaterName } from './catalog.js';
import { qrSvg } from './qr.js';

const MAX_LINK = 8000; // characters of packed data accepted
const MAX_JSON = 64000; // bytes once unpacked

// Format 2 (since 1.17.0) packs a recipe into bytes: numbers as variable-length integers, choices as positions in these
// lists. The lists only ever grow at the end, so old links keep their meaning. Format 1 (1.16.0, JSON) still opens.
const METHOD_CODES = ['V60', 'Kalita Wave', 'Origami', 'Orea', 'Chemex', 'April', 'Hario Switch', 'Clever', 'AeroPress', 'French press', 'Espresso', 'Moka pot', 'Cold brew', 'Other', 'Batch brew'];
const SALT_CODES = ['epsom', 'mgcl2', 'cacl2', 'cacl2a', 'gypsum', 'nahco3', 'khco3'];
const ION_CODES = ['Ca', 'Mg', 'Na', 'K', 'HCO3', 'SO4', 'Cl'];
const BRAND_CODES = ['montcalm', 'mont-roucous', 'spa-reine', 'volvic', 'wattwiller', 'evian'];
const TAP_CODES = ['paris'];

// ---- packing: JSON, deflated where the browser can, in base64url ----
const b64url = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64url = (s) => { const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(bin, (c) => c.charCodeAt(0)); };

async function pipe(bytes, stream) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const parts = []; let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > MAX_JSON) { reader.cancel(); throw new Error('too big'); }
    parts.push(value);
  }
  const out = new Uint8Array(n); let i = 0;
  for (const p of parts) { out.set(p, i); i += p.length; }
  return out;
}

export async function pack(obj) {
  const json = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === 'function') {
    try { return 'z' + b64url(await pipe(json, new CompressionStream('deflate-raw'))); } catch { /* fall back to plain */ }
  }
  return 'j' + b64url(json);
}

export async function unpack(s) {
  if (!s || s.length > MAX_LINK || !/^[jz23][A-Za-z0-9_-]+$/.test(s)) throw new Error('bad link');
  let bytes = unb64url(s.slice(1));
  if (s[0] === 'z' || s[0] === '3') {
    if (typeof DecompressionStream !== 'function') throw new Error('old browser');
    bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  }
  if (bytes.length > MAX_JSON) throw new Error('too big');
  return s[0] === '2' || s[0] === '3' ? decode2(bytes) : JSON.parse(new TextDecoder().decode(bytes));
}

// format 2, deflated only when that makes it shorter (long notes)
async function pack2(payload) {
  const raw = encode2(payload);
  let best = '2' + b64url(raw);
  if (typeof CompressionStream === 'function') {
    try { const z = '3' + b64url(await pipe(raw, new CompressionStream('deflate-raw'))); if (z.length < best.length) best = z; } catch { /* keep raw */ }
  }
  return best;
}

// ---- format 2: bytes ----
class Out {
  constructor() { this.b = []; }
  u(n) { n = Math.max(0, Math.round(n)); while (n >= 0x80) { this.b.push((n % 0x80) | 0x80); n = Math.floor(n / 0x80); } this.b.push(n); }
  z(n) { n = Math.round(n); this.u(n >= 0 ? n * 2 : -n * 2 - 1); }
  opt(v, scale = 1) { this.u(typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v * scale) + 1 : 0); }
  str(v) { const e = new TextEncoder().encode(typeof v === 'string' ? v : ''); this.u(e.length); this.b.push(...e); }
}
class In {
  constructor(b) { this.b = b; this.i = 0; }
  byte() { if (this.i >= this.b.length) throw new Error('short'); return this.b[this.i++]; }
  u() { let n = 0, f = 1; for (let k = 0; k < 8; k++) { const c = this.byte(); n += (c & 0x7f) * f; if (c < 0x80) return n; f *= 0x80; } throw new Error('varint'); }
  z() { const n = this.u(); return n % 2 ? -(n + 1) / 2 : n / 2; }
  opt(scale = 1) { const n = this.u(); return n ? (n - 1) / scale : null; }
  str() { const n = this.u(); if (n > 4000 || this.i + n > this.b.length) throw new Error('str'); const s = new TextDecoder().decode(this.b.slice(this.i, this.i + n)); this.i += n; return s; }
}

function encode2({ recipe, water }) {
  const o = new Out();
  o.u(0x20 | (recipe ? 1 : 0) | (water ? 2 : 0));
  if (recipe) {
    const r = recipe;
    const mi = METHOD_CODES.indexOf(r.method);
    o.str(r.name); o.u(mi >= 0 ? mi : METHOD_CODES.length - 1);
    o.opt(r.dose, 10); o.opt(r.ratio, 100); o.opt(r.temp, 10);
    o.str(r.grinder); o.str(r.grind); o.str(r.filter); o.opt(r.targetTime); o.str(r.notes);
    const ps = r.pours || []; o.u(ps.length);
    let t = 0, to = 0;
    for (const p of ps) { o.z((+p.t || 0) - t); o.z(Math.round((+p.to || 0) * 10) - to); o.str(p.note); t = +p.t || 0; to = Math.round((+p.to || 0) * 10); }
  }
  if (water) {
    const w = water, b = w.base || {};
    o.str(w.name); o.opt(w.volume, 100); o.u(w.mode === 'salts' ? 1 : 0);
    o.u(b.kind === 'label' ? 1 : b.kind === 'hardness' ? 2 : 0); o.opt(b.fraction ?? 100, 10);
    if (b.kind === 'label') {
      // a water made from a city's tap water travels as its minerals only, so the link never names the city
      const bi = BRAND_CODES.indexOf(b.brand), ti = -1;
      const ref = bi >= 0 ? bottled(b.brand) : ti >= 0 ? tapWater(b.tap) : null;
      o.u(bi >= 0 ? 1 + bi : ti >= 0 ? 64 + ti : 0);
      const same = ref && ION_CODES.every((i) => (+b.ions?.[i] || 0) === (+ref.ions[i] || 0));
      o.u(same ? 0 : 1);
      if (!same) ION_CODES.forEach((i) => o.opt(b.ions?.[i], 10));
    }
    if (b.kind === 'hardness') { o.opt(b.gh, 10); o.opt(b.kh, 10); o.opt(b.caShare); }
    if (w.mode === 'salts') {
      const ss = (w.salts || []).filter((x) => SALT_CODES.includes(x.salt)); o.u(ss.length);
      ss.forEach((x) => { o.u(SALT_CODES.indexOf(x.salt)); o.u((+x.mgL || 0) * 100); });
    } else {
      const t = w.target || {};
      o.opt(t.gh, 10); o.opt(t.kh, 10); o.opt(t.caShare, 10);
      o.u(Math.max(0, SALT_CODES.indexOf(t.mgSalt))); o.u(Math.max(0, SALT_CODES.indexOf(t.caSalt))); o.u(Math.max(0, SALT_CODES.indexOf(t.bufferSalt)));
    }
    o.str(w.notes);
  }
  return Uint8Array.from(o.b);
}

function decode2(bytes) {
  const r = new In(bytes), head = r.byte();
  if (head >> 4 !== 2) throw new Error('format');
  const out = { v: 1 };
  if (head & 1) {
    const x = { name: r.str(), method: METHOD_CODES[r.u()] || 'Other', dose: r.opt(10), ratio: r.opt(100), temp: r.opt(10), grinder: r.str(), grind: r.str(), filter: r.str(), targetTime: r.opt(), notes: r.str(), pours: [] };
    const n = r.u(); if (n > 40) throw new Error('pours');
    let t = 0, to = 0;
    for (let k = 0; k < n; k++) { t += r.z(); to += r.z(); const note = r.str(); x.pours.push({ t, to: to / 10, ...(note ? { note } : {}) }); }
    out.recipe = x;
  }
  if (head & 2) {
    const w = { name: r.str(), volume: r.opt(100), mode: r.u() === 1 ? 'salts' : 'target' };
    const kind = ['distilled', 'label', 'hardness'][r.u()] || 'distilled';
    const base = { kind, fraction: r.opt(10) ?? 100 };
    if (kind === 'label') {
      const src = r.u(), brand = src >= 1 && src < 64 ? BRAND_CODES[src - 1] : null, tap = src >= 64 ? TAP_CODES[src - 64] : null;
      if (brand) base.brand = brand; if (tap) base.tap = tap;
      if (r.u() === 0) base.ions = { ...((brand && bottled(brand)?.ions) || (tap && tapWater(tap)?.ions) || {}) };
      else { base.ions = {}; ION_CODES.forEach((i) => { const v = r.opt(10); if (v != null) base.ions[i] = v; }); }
    }
    if (kind === 'hardness') { base.gh = r.opt(10); base.kh = r.opt(10); base.caShare = r.opt(); }
    w.base = base;
    if (w.mode === 'salts') {
      const n = r.u(); if (n > 12) throw new Error('salts');
      w.salts = Array.from({ length: n }, () => ({ salt: SALT_CODES[r.u()], mgL: r.u() / 100 }));
    } else {
      w.target = { gh: r.opt(10), kh: r.opt(10), caShare: r.opt(10), mgSalt: SALT_CODES[r.u()], caSalt: SALT_CODES[r.u()], bufferSalt: SALT_CODES[r.u()] };
    }
    w.notes = r.str();
    out.water = w;
  }
  return out;
}

// ---- what goes into a link: the recipe itself, never coffees, tastings or anything about the phone ----
function waterOut(w) {
  const eff = effective(w); // concentrate rows become plain salts, so the link stands on its own
  const b = eff.base || { kind: 'distilled' };
  const base = { kind: b.kind, fraction: b.fraction ?? 100 };
  if (b.kind === 'label') Object.assign(base, { ions: b.ions || {}, ...(b.brand ? { brand: b.brand } : {}), ...(b.tap ? { tap: b.tap } : {}) });
  if (b.kind === 'hardness') Object.assign(base, { gh: b.gh, kh: b.kh, caShare: b.caShare });
  const out = { name: w.name, volume: w.volume, mode: w.mode, notes: w.notes, base };
  if (w.mode === 'target') out.target = w.target;
  else out.salts = eff.salts.map((s) => ({ salt: s.salt, mgL: +(+s.mgL).toFixed(3) }));
  return out;
}
function recipeOut(r) {
  const keys = ['name', 'method', 'dose', 'ratio', 'temp', 'grinder', 'grind', 'filter', 'targetTime', 'notes'];
  const out = Object.fromEntries(keys.map((k) => [k, r[k]]));
  out.pours = (r.pours || []).map((p) => ({ t: p.t, to: p.to, ...(p.note ? { note: p.note } : {}) }));
  return out;
}

export async function linkFor({ recipe = null, water = null }) {
  return `${new URL('./', location.href).href}#/i/${await pack2({ recipe: recipe && recipeOut(recipe), water: water && waterOut(water) })}`;
}

const QR_MAX = 600; // longer links make QR codes too dense to scan from a screen

export async function shareLink(item, kind) {
  const water = kind === 'water' ? item : db.waters.find((w) => w.id === item.waterId) || null;
  const recipe = kind === 'recipe' ? item : null;
  let url;
  try { url = await linkFor({ recipe, water }); } catch { toast('The link could not be made'); return; }
  const name = item.name || (kind === 'water' ? 'Water' : item.method) || 'Recipe';
  const text = kind === 'water' ? tr(`My water recipe "${name}" in Considra:`) : tr(`My brew recipe "${name}" in Considra${water ? ', with its water' : ''}:`);
  let qr = '';
  if (url.length <= QR_MAX) { try { qr = qrSvg(url, { label: `QR code with the link to ${name}`, dark: '#1f1712' }); } catch { qr = ''; } }
  document.querySelector('dialog.sheet')?.remove();
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet';
  dlg.setAttribute('aria-labelledby', 'share-h');
  dlg.innerHTML = `<h2 id="share-h">Share ${esc(name)}</h2>
    <p class="hint">${qr ? 'A friend can scan this with their phone camera, or you can send the link.' : 'This one is too long for a QR code, mostly because of its notes. Send the link instead.'}${water && recipe ? ' Its water comes along.' : ''}</p>
    ${qr ? `<div class="qr-box">${qr}</div>` : ''}
    <div class="actions-row">${navigator.share ? '<button type="button" class="btn primary" data-act="send">Send link</button>' : ''}<button type="button" class="btn${navigator.share ? '' : ' primary'}" data-act="copy">Copy link</button></div>
    <div class="close-row"><button type="button" class="link" data-act="close">Close</button></div>`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', async (e) => {
    if (e.target === dlg) { dlg.close(); return; } // a tap on the backdrop
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'close') dlg.close();
    if (a === 'send') { try { await navigator.share({ title: `${name} – Considra`, text, url }); dlg.close(); } catch (err) { if (err?.name !== 'AbortError') toast('Sharing didn’t work. Copy the link instead.'); } }
    if (a === 'copy') { try { await navigator.clipboard.writeText(url); toast('Link copied. Paste it in a message.'); dlg.close(); } catch { toast('This browser can’t copy the link'); } }
  });
  dlg.showModal();
}

// ---- reading a link: every field checked, cut to size, or dropped ----
const str = (v, max = 80) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');
const text = (v, max = 1000) => (typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').slice(0, max) : '');
const nr = (v, lo, hi) => { const x = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN; return Number.isFinite(x) && x >= lo && x <= hi ? x : null; };
const saltOf = (k, role) => (typeof k === 'string' && Object.hasOwn(SALTS, k) && (!role || SALTS[k].role === role) ? k : null);

function cleanRecipe(r) {
  if (!r || typeof r !== 'object') return null;
  const pours = (Array.isArray(r.pours) ? r.pours : []).slice(0, 40).map((p) => {
    const t = nr(p?.t, 0, 3600), to = nr(p?.to, 0, 5000);
    return t == null || to == null ? null : { t: Math.round(t), to: Math.round(to * 10) / 10, ...(str(p.note, 40) ? { note: str(p.note, 40) } : {}) };
  }).filter(Boolean).sort((a, b) => a.t - b.t);
  return {
    name: str(r.name) || 'Shared recipe', method: METHODS.includes(r.method) ? r.method : 'Other',
    dose: nr(r.dose, 0.1, 2000), ratio: nr(r.ratio, 1, 100), temp: nr(r.temp, 0, 100),
    grinder: str(r.grinder, 60), grind: str(r.grind, 40), filter: str(r.filter, 60), targetTime: nr(r.targetTime, 0, 36000),
    notes: text(r.notes), pours, beanId: '', waterId: '', parentId: '',
  };
}

function cleanWater(w) {
  if (!w || typeof w !== 'object') return null;
  const b = w.base && typeof w.base === 'object' ? w.base : {};
  const kind = ['distilled', 'label', 'hardness'].includes(b.kind) ? b.kind : 'distilled';
  const base = { kind, fraction: nr(b.fraction, 0, 100) ?? 100, ions: {}, gh: null, kh: null, caShare: nr(b.caShare, 0, 100) ?? 70 };
  if (kind === 'label') {
    for (const i of IONS) { const x = nr(b.ions?.[i], 0, 5000); if (x != null) base.ions[i] = x; }
    if (bottled(b.brand)) base.brand = b.brand;
    else if (tapWater(b.tap)) base.tap = b.tap;
  }
  if (kind === 'hardness') { base.gh = nr(b.gh, 0, 2000); base.kh = nr(b.kh, 0, 2000); }
  const t = w.target && typeof w.target === 'object' ? w.target : {};
  const target = {
    gh: nr(t.gh, 0, 1000) ?? 80.7, kh: nr(t.kh, 0, 1000) ?? 40.1, caShare: nr(t.caShare, 0, 100) ?? 0,
    mgSalt: saltOf(t.mgSalt, 'mg') || 'epsom', caSalt: saltOf(t.caSalt, 'ca') || 'cacl2', bufferSalt: saltOf(t.bufferSalt, 'buffer') || 'nahco3',
  };
  const salts = (Array.isArray(w.salts) ? w.salts : []).slice(0, 12)
    .map((s) => ({ salt: saltOf(s?.salt), mgL: nr(s?.mgL, 0, 10000) })).filter((s) => s.salt && s.mgL != null);
  return { name: str(w.name) || 'Shared water', volume: nr(w.volume, 0.05, 100) ?? 1, mode: w.mode === 'salts' ? 'salts' : 'target', notes: text(w.notes), base, target, salts };
}

// ---- the screen a link opens ----
const unitName = () => db.settings.unit || 'ppm';
const u = (ppm) => trim0(toUnit(ppm, unitName()), unitName() === 'ppm' ? 0 : 1);
const uShort = () => UNITS[unitName()].short;
const mmss = (s) => (s > 0 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');
const fact = (k, v) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '');
const unique = (name, col) => (db[col].some((x) => (x.name || '') === name) ? `${name} (shared)` : name);

function recipeHtml(r) {
  const w = recipeWater(r);
  return `<h2>${esc(r.name)}</h2>
    <dl class="facts">
      ${fact('Method', esc(r.method))}
      ${fact('Coffee', r.dose ? `${num(r.dose, 1)} g` : '')}
      ${fact('Ratio', r.ratio ? `1:${esc(trim0(r.ratio, 2))}` : '')}
      ${fact('Water', w ? `${num(w)} g` : '')}
      ${fact('Temperature', r.temp != null ? `${esc(trim0(r.temp, 1))} °C` : '')}
      ${fact('Grind', esc([r.grinder, r.grind].filter(Boolean).join(', ')))}
      ${fact('Filter', esc(r.filter))}
      ${fact('Target time', esc(mmss(r.targetTime)))}
    </dl>
    ${r.pours.length ? `<h3 class="sub-h">Pours</h3><ul class="rows compact">${r.pours.map((p) => `<li><div class="row"><div class="row-main"><span class="row-title">${esc(mmss(p.t) || '0:00')}: up to ${num(p.to)} g</span>${p.note ? `<span class="row-sub">${esc(p.note)}</span>` : ''}</div></div></li>`).join('')}</ul>` : ''}
    ${r.notes ? `<p class="notes">${esc(r.notes)}</p>` : ''}`;
}

function waterHtml(w) {
  const c = compose(effective(w));
  const v = w.volume > 0 ? w.volume : 1;
  const baseName = w.base.kind === 'distilled' ? 'Distilled or reverse-osmosis water' : w.base.kind === 'hardness' ? 'Tap water, from GH and KH' : baseWaterName(w.base) || 'A water entered from its mineral values';
  const share = w.base.kind !== 'distilled' && (w.base.fraction ?? 100) < 100 ? `, ${num(w.base.fraction)} % of the batch` : '';
  return `<h2>${esc(w.name)}</h2>
    <dl class="facts">
      ${fact('GH', `${u(c.gh)} ${uShort()}`)}
      ${fact('KH', `${u(c.kh)} ${uShort()}`)}
      ${fact('Starting water', esc(baseName + share))}
      ${c.salts.length ? fact(`Salts for ${esc(trim0(v, 2))} L`, c.salts.map((s) => `${esc(trim0((s.mgL * v) / 1000, 3))} g ${esc(s.salt === 'epsom' ? 'Epsom salt' : SALTS[s.salt].label.toLowerCase())}`).join('<br>')) : ''}
    </dl>
    ${w.base.kind === 'label' && !w.base.brand && !w.base.tap ? `<p class="hint">Starting water in mg/L: ${IONS.filter((i) => w.base.ions[i] > 0).map((i) => `${esc(ION_LABEL[i])} ${esc(trim0(w.base.ions[i], 1))}`).join(', ') || 'none given'}.</p>` : ''}
    ${w.notes ? `<p class="notes">${esc(w.notes)}</p>` : ''}`;
}

export function importScreen(el, packed) {
  el.innerHTML = `${topbar('Shared recipe', { back: '#/brew' })}<div class="pad" data-live="body"><p class="hint">Opening the link…</p></div>`;
  const body = el.querySelector('[data-live=body]');
  unpack(packed).then((p) => {
    if (!p || typeof p !== 'object' || p.v !== 1) throw new Error('format');
    const recipe = cleanRecipe(p.recipe), water = cleanWater(p.water);
    if (!recipe && !water) throw new Error('empty');
    const what = recipe ? (water ? 'a brew recipe and its water' : 'a brew recipe') : 'a water recipe';
    body.innerHTML = `<p>Someone shared ${what} with you. Check it, then save it to your recipes. Nothing is saved until you do.</p>
      ${recipe ? recipeHtml(recipe) : ''}
      ${water ? `${recipe ? '<h3 class="sub-h">Its water</h3>' : ''}${waterHtml(water)}` : ''}
      <div class="actions-row"><button type="button" class="btn primary big" data-act="save">${recipe ? 'Save recipe' : 'Save water'}</button><a class="btn big" href="#/brew">Not now</a></div>
      <p class="hint">Coffee names, tastings and notes about the coffee never travel in a link.</p>`;
    body.querySelector('[data-act=save]').addEventListener('click', () => {
      let wid = '';
      if (water) wid = upsert('waters', { ...water, name: unique(water.name, 'waters') }).id;
      if (recipe) {
        const r = upsert('recipes', { ...recipe, name: unique(recipe.name, 'recipes'), waterId: wid });
        toast(`Saved ${r.name}`); go(`#/brew/${r.id}`);
      } else { toast('Water saved'); go(`#/water/${wid}`); }
    }, { once: true });
  }).catch(() => {
    body.innerHTML = `<p>This link can’t be opened. It may have been cut off when it was copied: ask for a new one.</p><div class="actions-row"><a class="btn" href="#/brew">Go to my recipes</a></div>`;
  });
}
