// Flavour-family pictograms and the per-cup flavour ring.
import { CATEGORIES, CAT, noteInfo } from './lexicon.js';
import { esc } from './ui.js';

// One line drawing per family of the flavour wheel, 24 × 24, drawn in the family colour (currentColor).
const PATHS = {
  // five petals around a heart
  floral: `${[0, 72, 144, 216, 288].map((a) => `<path transform="rotate(${a} 12 12)" d="M12 9.8C9.9 8.2 9.9 4.9 12 3c2.1 1.9 2.1 5.2 0 6.8z"/>`).join('')}<circle cx="12" cy="12" r="1.9"/>`,
  // a pair of cherries
  fruity: '<circle cx="7.6" cy="16.4" r="3.6"/><circle cx="16.4" cy="17" r="3.6"/><path d="M7.6 12.8C8.6 8.6 10.8 5.6 14 3.6M16.4 13.4C16 9.4 15.2 6.2 14 3.6M14 3.6c1.6-1.2 3.8-1.2 5.4.4-1.8 1-3.8.9-5.4-.4z"/>',
  // rising bubbles of a ferment
  sour: '<circle cx="9" cy="15.5" r="4.5"/><circle cx="16.6" cy="9.4" r="2.8"/><circle cx="10.4" cy="5.2" r="1.7"/><circle cx="17.4" cy="17.6" r="1.4"/>',
  // a leaf with its midrib
  green: '<path d="M5 19C5 10.5 10.5 5 19 5c0 8.5-5.5 14-14 14z"/><path d="M5 19 13.5 10.5"/>',
  // a lab flask for papery, chemical and musty notes
  other: '<path d="M9.5 3h5M10.5 3v6.2L5.4 17.6A2.3 2.3 0 0 0 7.4 21h9.2a2.3 2.3 0 0 0 2-3.4L13.5 9.2V3"/><path d="M7.6 15h8.8"/>',
  // a flame
  roasted: '<path d="M12 21c-3.8 0-6.4-2.6-6.4-6.2 0-3.4 2.3-5.4 3.7-7.9.6 1.8 1.6 2.9 2.9 3.4.5-2.6.8-5.2.1-7.3 3.6 2 6.2 6.1 6.2 10.4 0 4.6-2.6 7.6-6.5 7.6z"/><path d="M12 21c-1.6 0-2.7-1.1-2.7-2.7 0-1.6 1.3-2.6 2.2-3.9.9 1 1.5 1.3 2.1 1.4.5.6.9 1.4.9 2.4 0 1.7-1 2.8-2.5 2.8z"/>',
  // star anise
  spices: '<path d="M12 2.8 13.3 8.86 18.51 5.49 15.14 10.7 21.2 12 15.14 13.3 18.51 18.51 13.3 15.14 12 21.2 10.7 15.14 5.49 18.51 8.86 13.3 2.8 12 8.86 10.7 5.49 5.49 10.7 8.86z"/><circle cx="12" cy="12" r="1.3"/>',
  // an acorn-shaped nut
  nutty: '<path d="M4.8 10.6C4.8 7.2 8 5 12 5s7.2 2.2 7.2 5.6z"/><path d="M12 5V2.8"/><path d="M6.4 10.6c0 4.8 2.4 8.6 5.6 10.4 3.2-1.8 5.6-5.6 5.6-10.4"/>',
  // a sugar cube
  sweet: '<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
};

export function famIcon(cat, cls = 'fi') {
  const id = PATHS[cat] ? cat : 'other';
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" style="color:var(--f-${id})"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${PATHS[id]}</g></svg>`;
}

// Family weights of one cup: each note counts by its intensity (faint 1, clear 2, dominant 3), in wheel order.
export function cupFamilies(t, custom = []) {
  const w = Object.fromEntries(CATEGORIES.map((c) => [c.id, 0]));
  for (const n of t.notes || []) { const cat = noteInfo(n.id, custom).cat; if (cat in w) w[cat] += n.intensity || 2; }
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  return CATEGORIES.filter((c) => w[c.id] > 0).map((c) => ({ id: c.id, label: c.label, weight: w[c.id], share: w[c.id] / total }));
}

// A ring split by flavour family, starting at the top and running clockwise in wheel order.
// size and stroke in px; gap is the surface-coloured gap between segments, in px.
export function flavourRing(fams, { size = 40, stroke = 6, gap = 2, center = '', cls = '' } = {}) {
  const r = (size - stroke) / 2, C = 2 * Math.PI * r, c = size / 2;
  const label = fams.length ? `Flavour families: ${fams.map((f) => `${f.label} ${Math.round(f.share * 100)} %`).join(', ')}` : 'No flavour notes';
  let at = 0;
  const segs = fams.map((f) => {
    const len = f.share * C, g = fams.length > 1 ? Math.min(gap, len / 2) : 0;
    const s = `<circle cx="${c}" cy="${c}" r="${r}" fill="none" style="stroke:var(--f-${f.id})" stroke-width="${stroke}" stroke-dasharray="${(len - g).toFixed(2)} ${(C - len + g).toFixed(2)}" stroke-dashoffset="${(-at - g / 2).toFixed(2)}" transform="rotate(-90 ${c} ${c})"><title>${esc(`${f.label} ${Math.round(f.share * 100)} %`)}</title></circle>`;
    at += len;
    return s;
  }).join('');
  return `<span class="ring ${cls}" style="width:${size}px;height:${size}px" role="img" aria-label="${esc(label)}"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><circle cx="${c}" cy="${c}" r="${r}" fill="none" style="stroke:var(--line)" stroke-width="${stroke}"/>${segs}</svg>${center ? `<span class="ring-c">${center}</span>` : ''}</span>`;
}

export const catOf = (id, custom = []) => CAT[noteInfo(id, custom).cat] ? noteInfo(id, custom).cat : 'other';
