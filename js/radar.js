// Flavour radar: how strong each flavour direction is in a cup, on a 0–5 scale.
// The ring (glyphs.js) shows the mix of families; this shows their strength, and can lay one profile over another.
import { noteInfo } from './lexicon.js';
import { esc } from './ui.js';
import { tr } from './i18n.js';

// Flavour-wheel order, so related flavours sit next to each other. Fruit is split where specialty coffee lives.
export const AXES = [
  ['floral', 'Floral'], ['berry', 'Berries'], ['citrus', 'Citrus'], ['stone', 'Stone fruit'], ['tropical', 'Tropical fruit'], ['fruit', 'Other fruit'],
  ['sour', 'Fermented'], ['green', 'Green, herbal'], ['spices', 'Spices'], ['roasted', 'Roasted'], ['nutty', 'Nutty, cocoa'], ['sweet', 'Caramel, honey'],
];
const FRUIT = { Berry: 'berry', Citrus: 'citrus', 'Stone fruit': 'stone', Tropical: 'tropical' };

// Which axis a note counts towards; defect notes (the wheel's "Other" family) count towards none
export function axisOf(info) {
  if (info.cat === 'fruity') return FRUIT[info.group] || 'fruit';
  return info.cat === 'other' ? null : info.cat;
}

// Faint 1, clear 2, dominant 3, added up per axis and capped at 5
export function cupAxes(t, custom = []) {
  const v = Object.fromEntries(AXES.map(([k]) => [k, 0]));
  for (const n of t.notes || []) { const a = axisOf(noteInfo(n.id, custom)); if (a) v[a] += n.intensity || 2; }
  for (const k in v) v[k] = Math.min(5, v[k]);
  return v;
}
export function meanAxes(ts, custom = []) {
  const v = Object.fromEntries(AXES.map(([k]) => [k, 0]));
  if (!ts.length) return v;
  for (const t of ts) { const c = cupAxes(t, custom); for (const k in v) v[k] += c[k] / ts.length; }
  return v;
}

// Zero sits at this fraction of the radius; values run from it to the outer ring
export const RADAR = { base: 0.36, max: 5 };

// series: [{ values, cls: 'cup' | 'avg' }], drawn in order (the main cup last, on top).
// Zero sits on an inner ring, not at the centre, so empty axes don't pull the shape into spikes;
// the core can hold a number, such as the cupping score.
export function flavourRadar(series, { max = RADAR.max, base = RADAR.base, center = null } = {}) {
  const W = 360, H = 292, cx = 180, cy = 146, R = 96, r0 = R * base, n = AXES.length;
  const ang = (i) => -Math.PI / 2 + (2 * Math.PI * i) / n;
  const rad = (v) => r0 + ((R - r0) * Math.min(max, Math.max(0, v))) / max;
  const pt = (i, v) => [cx + Math.cos(ang(i)) * rad(v), cy + Math.sin(ang(i)) * rad(v)];
  const f = (x) => Math.round(x * 10) / 10;
  const ring = (v) => AXES.map((_, i) => pt(i, v).map(f).join(',')).join(' ');
  const shape = (vals) => AXES.map(([k], i) => pt(i, vals[k] || 0).map(f).join(',')).join(' ');
  const main = series.at(-1)?.values || {};
  let s = '';
  for (let r = 1; r <= max; r++) s += `<polygon class="rd-ring${r === max ? ' outer' : ''}" points="${ring(r)}"/>`;
  s += AXES.map((_, i) => { const [x0, y0] = pt(i, 0), [x1, y1] = pt(i, max); return `<line class="rd-spoke" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"/>`; }).join('');
  const ta = -Math.PI / 2 - Math.PI / n;
  for (let r = 0; r <= max; r++) s += `<text class="rd-tick" x="${f(cx + Math.cos(ta) * rad(r))}" y="${f(cy + Math.sin(ta) * rad(r) + 3)}" text-anchor="middle">${r}</text>`;
  for (const { values, cls } of series) {
    // the band between zero and the line carries the colour; the core stays clear
    if (cls === 'cup') s += `<path class="rd-band" fill-rule="evenodd" d="M${shape(values).replace(/ /g, 'L')}ZM${ring(0).replace(/ /g, 'L')}Z"/>`;
    s += `<polygon class="rd-shape ${cls}" points="${shape(values)}"/>`;
    if (cls === 'cup') s += AXES.map(([k], i) => (values[k] > 0 ? `<circle class="rd-dot" cx="${f(pt(i, values[k])[0])}" cy="${f(pt(i, values[k])[1])}" r="3"/>` : '')).join('');
  }
  s += `<polygon class="rd-zero" points="${ring(0)}"/>`;
  // the zero tick sits on the core's edge; redraw it above the core
  s += `<text class="rd-tick" x="${f(cx + Math.cos(ta) * r0)}" y="${f(cy + Math.sin(ta) * r0 + 3)}" text-anchor="middle">0</text>`;
  if (center) s += `<text class="rd-c-val" x="${cx}" y="${cy + (center.label ? 3 : 7)}" text-anchor="middle">${esc(center.value)}</text>${center.label ? `<text class="rd-c-lab" x="${cx}" y="${cy + 16}" text-anchor="middle">${esc(center.label)}</text>` : ''}`;
  s += AXES.map(([k, label], i) => {
    const a = ang(i), c = Math.cos(a), x = cx + c * (R + 12), y = cy + Math.sin(a) * (R + 12) + 4 + Math.sin(a) * 6;
    const anchor = Math.abs(c) < 0.2 ? 'middle' : c > 0 ? 'start' : 'end';
    return `<text class="rd-label${main[k] > 0 ? ' on' : ''}" x="${f(x)}" y="${f(y)}" text-anchor="${anchor}">${esc(label)}</text>`;
  }).join('');
  const said = AXES.filter(([k]) => main[k] > 0).map(([k, l]) => `${tr(l)} ${Math.round(main[k] * 10) / 10}`).join(', ');
  return `<svg class="radar" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${center ? `${center.value} ${center.label || ''}. ` : ''}Flavour profile, 0 to ${max}: ${said || 'no flavour notes'}`)}">${s}</svg>`;
}
