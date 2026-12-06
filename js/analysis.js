// Aggregations used by the coffee pages and Insights.
import { db } from './store.js';
import { CVA, CAT, CATEGORIES, noteInfo } from './lexicon.js';
import { hbars, dotplot, dataTable, chartBlock } from './charts.js';
import { esc } from './ui.js';
import { famIcon } from './glyphs.js';

export function noteCounts(ts) {
  const m = new Map();
  for (const t of ts) for (const n of t.notes || []) {
    const e = m.get(n.id) || { id: n.id, count: 0, weight: 0 };
    e.count++; e.weight += n.intensity || 2;
    m.set(n.id, e);
  }
  return [...m.values()].sort((a, b) => b.weight - a.weight || b.count - a.count);
}

export function categoryWeights(ts) {
  const w = Object.fromEntries(CATEGORIES.map((c) => [c.id, 0]));
  for (const t of ts) for (const n of t.notes || []) { const info = noteInfo(n.id, db.customNotes); w[info.cat] = (w[info.cat] || 0) + (n.intensity || 2); }
  return CATEGORIES.map((c) => ({ id: c.id, label: c.label, color: c.color, value: w[c.id] })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
}

export function avgScores(ts) {
  const out = {};
  for (const [k] of CVA) {
    const v = ts.map((t) => t.scores?.[k]).filter((x) => x >= 1);
    out[k] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }
  return out;
}

export function fingerprintBlock(ts, id, title = 'Most-noticed flavours') {
  const top = noteCounts(ts).slice(0, 12);
  if (!top.length) return '';
  const rows = top.map((e) => { const info = noteInfo(e.id, db.customNotes); return { label: info.label, value: e.weight, icon: famIcon(info.cat, 'fi sm'), tip: `${info.label}: noted in ${e.count} tasting${e.count > 1 ? 's' : ''}, total intensity ${e.weight}` }; });
  return chartBlock({
    id, title, sub: 'Weighted by how strongly you noted each one: faint 1, clear 2, dominant 3.',
    chart: hbars(rows),
    table: dataTable(['Flavour', 'Tastings', 'Weighted'], top.map((e) => [noteInfo(e.id, db.customNotes).label, e.count, e.weight])),
  });
}

export function categoryBlock(ts, id) {
  const cats = categoryWeights(ts);
  if (!cats.length) return '';
  return chartBlock({
    id, title: 'Flavour families', sub: 'Your notes grouped by the top tier of the flavour wheel.',
    chart: hbars(cats.map((c) => ({ label: c.label, value: c.value, icon: famIcon(c.id, 'fi sm') }))),
    table: dataTable(['Family', 'Weighted notes'], cats.map((c) => [c.label, c.value])),
  });
}

export function profileBlock(tsA, tsB, id, aName, bName) {
  const a = avgScores(tsA), b = avgScores(tsB);
  if (!CVA.some(([k]) => a[k] != null)) return '';
  const rows = CVA.map(([k, label]) => ({ label, a: a[k], b: b[k] }));
  return chartBlock({
    id, title: 'Average scores', sub: tsB.length ? `<span class="legend inline"><span><i class="key s1"></i>${esc(aName)}</span><span><i class="key s2"></i>${esc(bName)}</span></span>` : 'Mean of each section, 1–9.',
    chart: dotplot(rows, { aName, bName }),
    // without a comparison there is no second column
    table: tsB.length ? dataTable(['Section', aName, bName], rows.map((r) => [r.label, r.a?.toFixed(1) ?? '–', r.b?.toFixed(1) ?? '–'])) : dataTable(['Section', aName], rows.map((r) => [r.label, r.a?.toFixed(1) ?? '–'])),
  });
}
