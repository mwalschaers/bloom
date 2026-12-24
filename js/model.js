// Domain helpers shared across screens.
import { db, get, onChange } from './store.js';
import { cvaScore } from './lexicon.js';
import { compose } from './chem.js';
import { daysBetween } from './ui.js';

export const METHODS = ['V60', 'Kalita Wave', 'Origami', 'Orea', 'Chemex', 'April', 'Hario Switch', 'Clever', 'AeroPress', 'French press', 'Batch brew', 'Espresso', 'Moka pot', 'Cold brew', 'Other'];
// Café cups can also be café styles made on an espresso machine
export const CAFE_METHODS = METHODS.flatMap((m) => (m === 'Espresso' ? [m, 'Spro', 'Filter shot'] : [m]));
export const PROCESSES = ['Washed', 'Natural', 'Honey', 'Anaerobic', 'Carbonic maceration', 'Wet-hulled', 'Co-fermented', 'Experimental', 'Other'];
export const ROASTS = ['Ultra-light', 'Light', 'Medium-light', 'Medium', 'Medium-dark', 'Dark'];

// Home roasting (an option in Settings): what a roast's weights and times work out to
export function roastStats(r) {
  const n = (v) => (v == null || v === '' || !isFinite(v) ? null : +v);
  const g = n(r?.green), w = n(r?.roasted), y = n(r?.yellowTime), fc = n(r?.fcTime), end = n(r?.endTime);
  const loss = g > 0 && w > 0 && w < g ? (100 * (g - w)) / g : null;
  const dev = fc != null && end != null && end > fc ? end - fc : null;
  return {
    loss, duration: end, dev, dtr: dev != null && end > 0 ? (100 * dev) / end : null,
    drying: y != null && (end == null || y < end) ? y : null,
    maillard: y != null && fc != null && fc > y ? fc - y : null,
  };
}
export const roastForBean = (id) => (id ? (db.roasts || []).find((r) => r.beanId === id) : null);

export const recipeWater = (r) => (r?.dose > 0 && r?.ratio > 0 ? r.dose * r.ratio : null);

export function newRecipe() {
  return {
    name: '', method: 'V60', beanId: '', waterId: '', dose: 15, ratio: 16.67, temp: 94,
    grinder: '', grind: '', filter: '', targetTime: 180, notes: '', parentId: '',
    pours: [{ t: 0, to: 50, note: 'Bloom' }, { t: 45, to: 100 }, { t: 70, to: 150 }, { t: 90, to: 200 }, { t: 110, to: 250 }],
  };
}

export const beanLabel = (b) => (b ? [b.roaster, b.name].filter(Boolean).join(' – ') || 'Unnamed coffee' : '');
export const beanName = (id) => beanLabel(get('beans', id));
export const beanShort = (id) => { const b = get('beans', id); return b ? b.name || b.roaster || 'Unnamed coffee' : ''; };
export const recipeName = (id) => { const r = get('recipes', id); return r ? r.name || r.method || 'Recipe' : ''; };

// Café cups: a tasting with t.cafe = { name, city, coffee, roaster, method } was poured at a café, not brewed at home.
// The coffee is one of your own (beanId) or what the café served, typed on the tasting.
export const isCafe = (t) => !!(t && t.cafe);
export const cafeLabel = (c) => (c ? [c.name, c.city].filter(Boolean).join(', ') : '');
export const cupCoffee = (t) => beanShort(t?.beanId) || (t?.cafe?.coffee || '');
export const cupCoffeeFull = (t) => beanName(t?.beanId) || (t?.cafe ? [t.cafe.roaster, t.cafe.coffee].filter(Boolean).join(' – ') : '');
// A label for charts and lists: the coffee, else the café
export const cupLabel = (t) => cupCoffeeFull(t) || (t?.cafe ? `A cup at ${t.cafe.name || 'a café'}` : '');
// Words you typed yourself, which a translation of the app must leave alone. Built again whenever something is saved.
let words = null;
onChange(() => { words = null; });
export function ownWords() {
  if (words) return words;
  words = new Set();
  const add = (...xs) => xs.forEach((x) => { const v = typeof x === 'string' ? x.trim() : ''; if (v) words.add(v); });
  db.beans.forEach((b) => add(b.name, b.roaster, beanLabel(b), b.region, b.producer, b.variety, b.roasterNotes, b.notes));
  db.recipes.forEach((r) => add(r.name === r.method ? '' : r.name, r.grinder, r.filter, r.notes));
  db.waters.forEach((w) => add(w.name));
  db.customNotes.forEach((n) => add(n.label));
  db.tastings.forEach((t) => add(t.comment, t.cooling, t.cafe?.name, t.cafe?.city, t.cafe?.coffee, t.cafe?.roaster));
  (db.roasts || []).forEach((r) => add(r.name, r.region, r.producer, r.variety, r.notes));
  return words;
}
export const waterName = (id) => { const w = get('waters', id); return w ? w.name || 'Water' : ''; };

export function tastingScore(t) { return cvaScore(t?.scores); }
export const tastingOverall = (t) => (t?.scores?.overall >= 1 ? t.scores.overall : null);

export function extractionYield(t) {
  const b = t?.brew || {};
  if (!(b.tds > 0 && b.beverage > 0 && b.dose > 0)) return null;
  return (b.tds * b.beverage) / b.dose;
}

// Whole calendar days between two dates (times are ignored)
const days = (a, b) => daysBetween(a.slice(0, 10), b.slice(0, 10));

export function daysOffRoast(t) {
  const bean = get('beans', t?.beanId);
  return bean?.roastDate && t?.date ? days(bean.roastDate, t.date) : null;
}

// Rest: how long the coffee has aged since roasting. Frozen coffee barely ages, so freezer days don't count.
// A dose taken from the freezer has rested the days before freezing, plus the days since thawing if the
// whole bag was thawed. Returns { off, rest, frozen, frozenDays, before, after } or null.
export function restFor(bean, date, fromFreezer = true) {
  if (!bean?.roastDate || !date) return null;
  const day = date.slice(0, 10), off = days(bean.roastDate, day);
  if (!(bean.frozenDate && day >= bean.frozenDate && fromFreezer)) return { off, rest: off, frozen: false, frozenDays: 0 };
  const thawed = bean.thawDate && day >= bean.thawDate ? bean.thawDate : null;
  const before = Math.max(0, days(bean.roastDate, bean.frozenDate)), after = thawed ? days(thawed, day) : 0;
  return { off, rest: before + after, frozen: true, frozenDays: days(bean.frozenDate, thawed || day), before, after, inFreezer: !thawed };
}
export const restInfo = (t) => restFor(get('beans', t?.beanId), t?.date, t?.fromFreezer !== false);
export const restDays = (t) => restInfo(t)?.rest ?? null;

export function waterFor(t) {
  const w = get('waters', t?.waterId);
  return w ? compose(w) : null;
}

// Fields compared when showing what a variant changed relative to its parent
export function recipeDiff(a, b) {
  const out = [];
  const cmp = (label, x, y, f = (v) => v) => { if ((x ?? '') !== (y ?? '')) out.push([label, f(x), f(y)]); };
  cmp('Method', a.method, b.method);
  cmp('Dose', a.dose, b.dose, (v) => (v == null ? '–' : `${v} g`));
  cmp('Ratio', a.ratio, b.ratio, (v) => (v == null ? '–' : `1:${+(+v).toFixed(2)}`));
  cmp('Temperature', a.temp, b.temp, (v) => (v == null ? '–' : `${v} °C`));
  cmp('Grinder', a.grinder, b.grinder, (v) => v || '–');
  cmp('Grind', a.grind, b.grind, (v) => v || '–');
  cmp('Filter', a.filter, b.filter, (v) => v || '–');
  cmp('Water', a.waterId, b.waterId, (v) => waterName(v) || 'none');
  cmp('Coffee', a.beanId, b.beanId, (v) => beanName(v) || 'none');
  const ps = (r) => (r.pours || []).map((p) => `${p.t}:${p.to}`).join(',');
  if (ps(a) !== ps(b)) {
    const desc = (r) => { const p = r.pours || []; return p.length ? `${p.length} pours to ${Math.max(...p.map((x) => x.to || 0))} g by ${Math.floor(p.at(-1).t / 60)}:${String(Math.round(p.at(-1).t % 60)).padStart(2, '0')}` : 'none'; };
    out.push(['Pours', desc(a), desc(b)]);
  }
  return out;
}

export function tastingsFor(field, id) {
  return db.tastings.filter((t) => t[field] === id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

// Brewing suggestions from the cup. Returns [{text, change}] where change can be applied to make a variant.
export function suggestions(t) {
  const out = [];
  const r = get('recipes', t.recipeId);
  const ey = extractionYield(t);
  const tds = t.brew?.tds;
  const ext = t.extraction; // −2 under … +2 over
  const str = t.strength;   // −2 weak … +2 strong
  const espresso = r && r.method === 'Espresso';
  let under = ext != null && ext < 0, over = ext != null && ext > 0;
  let weak = str != null && str < 0, strong = str != null && str > 0;
  const why = [];
  if (ey != null && !espresso) {
    if (ey < 18) { under = true; why.push(`extraction yield ${ey.toFixed(1)} % is under 18 %`); }
    if (ey > 22) { over = true; why.push(`extraction yield ${ey.toFixed(1)} % is over 22 %`); }
  }
  if (tds > 0 && !espresso) {
    if (tds < 1.15) { weak = true; why.push(`TDS ${tds.toFixed(2)} % is under 1.15 %`); }
    if (tds > 1.45) { strong = true; why.push(`TDS ${tds.toFixed(2)} % is over 1.45 %`); }
  }
  const g = parseFloat(String(r?.grind ?? '').replace(',', '.'));
  const gNum = isFinite(g) && /^\s*[\d.,]+\s*$/.test(String(r?.grind ?? ''));
  const step = r?.grindStep > 0 ? r.grindStep : 1;
  if (under && !over) {
    if (gNum) out.push({ text: `Grind finer: ${r.grind} to ${+(g - step).toFixed(2)}`, change: { grind: String(+(g - step).toFixed(2)) } });
    else out.push({ text: 'Grind finer', change: null });
    if (r?.temp && r.temp < 99) out.push({ text: `Brew hotter: ${r.temp} to ${Math.min(100, r.temp + 2)} °C`, change: { temp: Math.min(100, r.temp + 2) } });
    out.push({ text: 'Or agitate more: swirl after each pour', change: null });
  }
  if (over && !under) {
    if (gNum) out.push({ text: `Grind coarser: ${r.grind} to ${+(g + step).toFixed(2)}`, change: { grind: String(+(g + step).toFixed(2)) } });
    else out.push({ text: 'Grind coarser', change: null });
    if (r?.temp && r.temp > 85) out.push({ text: `Brew cooler: ${r.temp} to ${r.temp - 2} °C`, change: { temp: r.temp - 2 } });
    out.push({ text: 'Or agitate less, and pour more gently', change: null });
  }
  if (weak && !strong && r?.ratio) out.push({ text: `Use less water per gram: 1:${+r.ratio.toFixed(2)} to 1:${+(r.ratio - 1).toFixed(2)}`, change: { ratio: +(r.ratio - 1).toFixed(2) } });
  if (strong && !weak && r?.ratio) out.push({ text: `Use more water per gram: 1:${+r.ratio.toFixed(2)} to 1:${+(r.ratio + 1).toFixed(2)}`, change: { ratio: +(r.ratio + 1).toFixed(2) } });
  return { items: out, why, under, over, weak, strong };
}

// Make a variant of a recipe, optionally applying a change, and keep the pours in proportion
export function variantOf(r, change = {}) {
  const v = JSON.parse(JSON.stringify(r));
  delete v.id; delete v.createdAt; delete v.updatedAt;
  v.parentId = r.id;
  const oldW = recipeWater(r);
  Object.assign(v, change);
  const newW = recipeWater(v);
  if (oldW && newW && oldW !== newW) v.pours = (v.pours || []).map((p) => ({ ...p, to: Math.round((p.to * newW) / oldW) }));
  v.name = nextName(r.name || r.method || 'Recipe');
  return v;
}
function nextName(name) {
  const m = name.match(/^(.*?)(?:\s+v(\d+))?$/);
  const base = m[1];
  let n = m[2] ? +m[2] + 1 : 2;
  while (db.recipes.some((x) => x.name === `${base} v${n}`)) n++;
  return `${base} v${n}`;
}
