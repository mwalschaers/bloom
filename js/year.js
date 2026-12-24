// Your year in coffee: one image with the year's cups, best coffee, water and flavours, to keep or share.
import { db, get } from './store.js';
import { topbar, empty, select, trim0 } from './ui.js';
import { noteInfo } from './lexicon.js';
import { cupCoffee, tastingScore, tastingOverall, waterName } from './model.js';
import { noteCounts } from './analysis.js';
import { AXES, RADAR, meanAxes } from './radar.js';
import { P, SIDE, COND, SANS, newCard, drawFoot, drawRadar, drawStrip, noteRows, drawNotes, wrap, imageScreen } from './share.js';
import { tr } from './i18n.js';

const MIN = 3; // cups in a year before a card makes sense
const yearOf = (t) => +(t.date || '').slice(0, 4);
const own = () => db.tastings.filter((t) => !t.example);

// Years with enough cups, latest first
export function years() {
  const n = new Map();
  own().forEach((t) => { const y = yearOf(t); if (y) n.set(y, (n.get(y) || 0) + 1); });
  return [...n].filter(([, c]) => c >= MIN).map(([y]) => y).sort((a, b) => b - a);
}

// The year worth showing now: in January that is still the year that just ended
export function currentYear(now = new Date()) {
  const ys = years(), y = now.getFullYear();
  if (now.getMonth() === 0 && ys.includes(y - 1)) return y - 1;
  return ys[0] || null;
}

export function yearGuide() {
  const y = currentYear();
  return y ? `<a class="guide" href="#/insights/year?y=${y}"><svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/><path d="M9 15l2.2 2 4-4"/></svg><span class="row-main"><span class="row-title">Your ${y} in coffee</span><span class="row-sub">Your cups, best coffee and flavours in one image.</span></span><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></a>` : '';
}

const countBy = (xs) => { const m = new Map(); xs.forEach((x) => x && m.set(x, (m.get(x) || 0) + 1)); return [...m].sort((a, b) => b[1] - a[1]); };

export function yearData(y) {
  const ts = own().filter((t) => yearOf(t) === y);
  const norm = (v) => (v || '').trim().toLowerCase();
  const key = (t) => (get('beans', t.beanId) ? t.beanId : t.cafe?.coffee ? `cafe|${norm(t.cafe.roaster)}|${norm(t.cafe.coffee)}` : '');
  const groups = new Map();
  ts.forEach((t) => { const k = key(t); if (k) groups.set(k, [...(groups.get(k) || []), t]); });
  // best coffee: the highest average, by cupping score where there are such scores, else by Overall
  const useScore = ts.some((t) => tastingScore(t) != null), val = useScore ? tastingScore : tastingOverall;
  let best = null;
  for (const cups of groups.values()) {
    const v = cups.map(val).filter((x) => x != null);
    if (!v.length) continue;
    const avg = v.reduce((a, b) => a + b, 0) / v.length;
    if (!best || avg > best.avg || (avg === best.avg && v.length > best.n)) best = { avg, n: v.length, name: cupCoffee(cups[0]), roaster: get('beans', cups[0].beanId)?.roaster || cups[0].cafe?.roaster || '' };
  }
  const waters = countBy(ts.map((t) => (get('waters', t.waterId) ? t.waterId : '')));
  const origins = new Set([...groups.values()].map((c) => norm(get('beans', c[0].beanId)?.origin)).filter(Boolean));
  const withNotes = ts.filter((t) => (t.notes || []).length);
  // relative shape: the year's strongest direction reaches the outer ring
  const mean = meanAxes(withNotes, db.customNotes), top = Math.max(...Object.values(mean));
  return {
    y, cups: ts.length, cafes: ts.filter((t) => t.cafe).length, coffees: groups.size, origins: origins.size,
    best: best && { ...best, shown: useScore ? trim0(best.avg, 1) : `${trim0(best.avg, 1)}/9` },
    water: waters.length ? { name: waterName(waters[0][0]), n: waters[0][1] } : null,
    notes: noteCounts(withNotes).slice(0, 6).map((e) => noteInfo(e.id, db.customNotes)),
    axes: top > 0 ? Object.fromEntries(AXES.map(([k]) => [k, (mean[k] / top) * RADAR.max])) : null,
  };
}

const plural = (n, one, many) => [String(n), tr(n === 1 ? one : many)];
const strip = (d) => [plural(d.cups, 'cup', 'cups'), d.coffees ? plural(d.coffees, 'coffee', 'coffees') : null, d.origins > 1 ? plural(d.origins, 'country', 'countries') : null, d.cafes ? plural(d.cafes, 'café cup', 'café cups') : null].filter(Boolean);

export async function drawYear(d, o) {
  const { F, W, cv, ctx } = await newCard(o.format);
  const wide = W - 2 * SIDE;
  ctx.textAlign = 'left'; ctx.fillStyle = P.ink;
  const title = tr(`My ${d.y} in coffee`);
  let size = 104;
  for (size of [104, 92, 80, 68]) { ctx.font = `600 ${size}px ${COND}`; if (ctx.measureText(title).width <= wide) break; }
  ctx.fillText(title, SIDE, F.top + size * 0.8);
  let top = F.top + size + 34;
  drawStrip(ctx, strip(d), top + 136, W);
  top += 136 + 24;

  const stackBottom = await drawFoot(ctx, F);
  const facts = [];
  if (o.best && d.best) facts.push([tr('Best coffee'), d.best.name, [d.best.roaster, o.score ? d.best.shown : ''].filter(Boolean).join(', ')]);
  if (o.water && d.water) facts.push([tr('Most-used water'), d.water.name, tr(d.water.n === 1 ? '1 cup' : `${d.water.n} cups`)]);
  const rows = noteRows(ctx, d.notes, wide);
  const notesH = d.notes.length ? rows.length * 46 + (rows.length - 1) * 12 + 24 : 0, factsH = facts.length ? 150 : 0;
  const avail = stackBottom - notesH - factsH - top;
  const R = d.axes ? Math.max(60, Math.min((W - 120) / 3.75, avail / 3.04)) : 0;
  const gap = Math.max(0, avail - 3.04 * R) / 3;
  if (d.axes) drawRadar(ctx, d.axes, W / 2, top + gap + 1.54 * R, R, { ticks: false });
  let bottom = stackBottom - gap;
  if (facts.length) {
    const colW = (wide - 40 * (facts.length - 1)) / facts.length, y0 = bottom - factsH + 30;
    facts.forEach(([l, v, s], i) => {
      const x = SIDE + i * (colW + 40);
      ctx.fillStyle = P['ink-2']; ctx.font = `400 24px ${SANS}`; ctx.fillText(l, x, y0 + 18);
      ctx.fillStyle = P.ink; ctx.font = `600 46px ${COND}`; ctx.fillText(wrap(ctx, v, colW, 1).lines[0], x, y0 + 66);
      ctx.fillStyle = P['ink-2']; ctx.font = `400 26px ${SANS}`; if (s) ctx.fillText(wrap(ctx, s, colW, 1).lines[0], x, y0 + 102);
    });
    bottom -= factsH;
  }
  if (d.notes.length) await drawNotes(ctx, rows, bottom - notesH + 24);
  return cv;
}

export function screen(el, q = {}) {
  const ys = years(), y = ys.includes(+q.y) ? +q.y : currentYear();
  if (!y) {
    el.innerHTML = `${topbar('Your year in coffee', { back: '#/insights' })}<div class="pad">${empty(`Log at least ${MIN} cups in a year and its card appears here. Example data doesn’t count.`, '<a class="btn primary" href="#/taste/new">New tasting</a>')}</div>`;
    return null;
  }
  const d = yearData(y);
  const has = { best: !!d.best, score: !!d.best, water: !!d.water };
  const off = imageScreen(el, {
    title: `Your ${y} in coffee`, back: '#/insights', o: { format: 'post', ...has },
    before: ys.length > 1 ? `<div class="filters">${select('_year', y, ys.map((v) => [v, v]), { label: 'Year' })}</div>` : '',
    switches: [['best', 'Show the best coffee'], ['score', 'Show its score'], ['water', 'Show the water']].filter(([k]) => has[k]),
    hint: `<p class="hint">Best coffee: the highest average score. The radar shows the balance of your flavour notes, with the strongest one at the edge.</p>`,
    draw: (o) => drawYear(d, o),
    name: () => `considra-${y}.png`,
    alt: (o) => `Preview of the image: ${[tr(`My ${y} in coffee`), ...strip(d).map((s) => s.join(' ')), o.best && d.best ? `${tr('Best coffee')}: ${d.best.name}` : '', o.water && d.water ? `${tr('Most-used water')}: ${d.water.name}` : '', ...d.notes.map((n) => tr(n.label))].filter(Boolean).join(', ')}.`,
  });
  el.addEventListener('change', (e) => { if (e.target.dataset.bind === '_year') location.replace(`#/insights/year?y=${e.target.value}`); });
  return off;
}
