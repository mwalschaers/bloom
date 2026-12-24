// Insights: brewing control chart, what moves your scores, flavour fingerprints, best recipes and waters.
import { db, get } from './store.js';
import { esc, num, trim0, topbar, readout, empty, select, scale, bindDraft, fmtDate, hooks } from './ui.js';
import { scatter, chartBlock, dataTable, overallClass, OVERALL_STEPS } from './charts.js';
import { beanLabel, beanName, beanShort, recipeName, waterName, extractionYield, tastingScore, tastingOverall, restDays, waterFor, cupLabel, roastStats, roastForBean } from './model.js';
import { fingerprintBlock, categoryBlock, profileBlock } from './analysis.js';
import { toUnit, UNITS, MM } from './chem.js';
import { yearGuide } from './year.js';

const state = { cups: 'home', bean: '', period: 'all', x: 'ratio', y: 'score' };
// Café cups weren't brewed by you, so by default Insights compares only your own brews
const CUPS = { home: (t) => !t.cafe, cafe: (t) => !!t.cafe, all: () => true };

const XVARS = {
  ratio: ['Ratio (1:x)', (t) => (t.brew?.dose > 0 && t.brew?.water > 0 ? t.brew.water / t.brew.dose : get('recipes', t.recipeId)?.ratio)],
  dose: ['Dose (g)', (t) => t.brew?.dose],
  temp: ['Temperature (°C)', (t) => t.brew?.temp],
  time: ['Brew time (s)', (t) => t.brew?.time],
  ey: ['Extraction yield (%)', extractionYield],
  tds: ['TDS (%)', (t) => t.brew?.tds],
  gh: ['Water GH', (t) => { const c = waterFor(t); return c ? toUnit(c.gh, db.settings.unit || 'ppm') : null; }],
  kh: ['Water KH', (t) => { const c = waterFor(t); return c ? toUnit(c.kh, db.settings.unit || 'ppm') : null; }],
  ca: ['Water calcium share of GH (%)', (t) => { const c = waterFor(t); return c && c.gh > 0.5 ? (100 * (c.ions.Ca / MM.Ca)) / (c.gh / 100.087) : null; }],
  rest: ['Rest days', restDays],
  grind: ['Grind setting (number)', (t) => { const g = String(t.brew?.grind ?? '').match(/-?\d+(?:[.,]\d+)?/); return g ? parseFloat(g[0].replace(',', '.')) : null; }],
  acidity: ['Acidity intensity (0–5)', (t) => t.intensity?.acidity],
  body: ['Body intensity (0–5)', (t) => t.intensity?.body],
  // your own roasts (home roasting): offered once there is a roast
  rdtr: ['Roast: development (% of the roast)', (t) => roastStats(roastForBean(t.beanId)).dtr, 'roast'],
  rdev: ['Roast: development time (s)', (t) => roastStats(roastForBean(t.beanId)).dev, 'roast'],
  rtime: ['Roast: roast time (s)', (t) => roastStats(roastForBean(t.beanId)).duration, 'roast'],
  rloss: ['Roast: weight loss (%)', (t) => roastStats(roastForBean(t.beanId)).loss, 'roast'],
  rfc: ['Roast: first crack temperature (°C)', (t) => roastForBean(t.beanId)?.fcTemp, 'roast'],
  rend: ['Roast: drop temperature (°C)', (t) => roastForBean(t.beanId)?.endTemp, 'roast'],
  rcharge: ['Roast: charge temperature (°C)', (t) => roastForBean(t.beanId)?.charge, 'roast'],
  rcolour: ['Roast: colour', (t) => roastForBean(t.beanId)?.colour, 'roast'],
};
const xOptions = () => Object.entries(XVARS).filter(([, v]) => v[2] !== 'roast' || db.roasts?.length);
const YVARS = { score: ['Cupping score', tastingScore], overall: ['Overall (1–9)', tastingOverall] };

export function view(el) {
  const now = Date.now();
  const inPeriod = (t) => state.period === 'all' || (now - new Date(t.date)) / 864e5 <= +state.period;
  const ts = db.tastings.filter((t) => CUPS[state.cups](t) && (!state.bean || t.beanId === state.bean) && inPeriod(t));
  const cafeCount = db.tastings.filter((t) => t.cafe).length;
  const unitShort = UNITS[db.settings.unit || 'ppm'].short;
  if (!XVARS[state.x] || (XVARS[state.x][2] === 'roast' && !db.roasts?.length)) state.x = 'ratio';
  const xLabel = (k) => (k === 'gh' || k === 'kh' ? `${XVARS[k][0]} (${unitShort})` : XVARS[k][0]);

  const cupsPick = cafeCount || state.cups !== 'home' ? scale('cups', state.cups, ['home', 'cafe', 'all'], { labels: ['Your brews', 'Café cups', 'All cups'], required: true, cls: 'cups', label: 'Which cups' }) : '';
  const filters = `${cupsPick}<div class="filters">${select('bean', state.bean, [['', 'All coffees'], ...db.beans.map((b) => [b.id, beanLabel(b)])], { label: 'Coffee' })}${select('period', state.period, [['all', 'All time'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last year']], { label: 'Period' })}</div>`;
  if (!db.tastings.length) {
    el.innerHTML = `${topbar('Insights')}<div class="pad">${empty('Charts appear here once you’ve logged a few tastings: your brewing control chart, which variables move your scores, and the flavours you keep finding.', '<div class="actions-row"><a class="btn primary" href="#/taste/new">Log a tasting</a><button type="button" class="btn" data-act="load-examples">Load example data</button></div>')}</div>`;
    return;
  }
  const scores = ts.map(tastingScore).filter((x) => x != null);
  const eys = ts.map(extractionYield).filter((x) => x != null);

  // Brewing control chart
  const cc = ts.map((t) => ({ t, ey: extractionYield(t), tds: t.brew?.tds })).filter((p) => p.ey != null && p.tds > 0);
  const control = cc.length ? chartBlock({
    id: 'ins-control', title: 'Brewing control chart',
    sub: 'Each dot is a cup, shaded by your overall score. The box is the classic SCA target: 18–22 % extraction, 1.15–1.35 % TDS.',
    chart: scatter({
      points: cc.map(({ t, ey, tds }) => ({ x: ey, y: tds, cls: overallClass(tastingOverall(t)), tip: `${cupLabel(t) || 'Cup'}, ${fmtDate(t.date)}: EY ${ey.toFixed(1)} %, TDS ${tds.toFixed(2)} %${tastingOverall(t) ? `, overall ${tastingOverall(t)}/9` : ''}` })),
      xLabel: 'Extraction yield (%)', yLabel: 'TDS (%)', zone: { x0: 18, x1: 22, y0: 1.15, y1: 1.35, label: 'SCA target' },
      xDomain: [Math.min(16, ...cc.map((p) => p.ey)), Math.max(24, ...cc.map((p) => p.ey))], yDomain: [Math.min(1.0, ...cc.map((p) => p.tds)), Math.max(1.5, ...cc.map((p) => p.tds))],
      legend: `<div class="legend ramp"><span>Overall</span>${OVERALL_STEPS.map(([l, q]) => `<span><i class="key q${q}"></i>${l}</span>`).join('')}<span><i class="key q0"></i>not scored</span></div>`,
    }).svg,
    table: dataTable(['Tasted', 'Coffee', 'EY %', 'TDS %', 'Overall'], cc.map(({ t, ey, tds }) => [fmtDate(t.date), cupLabel(t), ey.toFixed(1), tds.toFixed(2), tastingOverall(t) ?? '–'])),
  }) : `<section class="chart-block"><div class="chart-head"><h2>Brewing control chart</h2></div><p class="chart-sub">Add a TDS reading and the drink weight to a tasting and it appears here, against the SCA target box.</p></section>`;

  // What moves your scores
  const [yName, yFn] = YVARS[state.y];
  const pts = ts.map((t) => ({ t, x: XVARS[state.x][1](t), y: yFn(t) })).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  let movers;
  if (pts.length >= 2) {
    const r = scatter({
      points: pts.map((p) => ({ x: p.x, y: p.y, cls: 's1', tip: `${cupLabel(p.t) || 'Cup'}, ${fmtDate(p.t.date)}: ${trim0(p.x, 2)}, ${yName.toLowerCase()} ${p.y}` })),
      xLabel: xLabel(state.x), yLabel: yName, trend: true,
    });
    const f = r.fit;
    movers = chartBlock({
      id: 'ins-movers', title: 'What moves your scores',
      sub: f ? `Across ${f.n} cups: correlation r = ${f.r.toFixed(2)}, and the fitted line changes ${yName.toLowerCase()} by ${f.b >= 0 ? '+' : ''}${trim0(f.b, 2)} per unit. With few cups this is a hint, not a law.` : 'Log a few more cups to fit a line.',
      chart: `<div class="filters">${select('x', state.x, xOptions().map(([k]) => [k, xLabel(k)]), { label: 'Horizontal axis' })}${select('y', state.y, Object.entries(YVARS).map(([k, v]) => [k, v[0]]), { label: 'Vertical axis' })}</div>${r.svg}`,
      table: dataTable(['Tasted', 'Coffee', xLabel(state.x), yName], pts.map((p) => [fmtDate(p.t.date), cupLabel(p.t), trim0(p.x, 2), p.y])),
    });
  } else {
    movers = `<section class="chart-block"><div class="chart-head"><h2>What moves your scores</h2></div><div class="filters">${select('x', state.x, xOptions().map(([k]) => [k, xLabel(k)]), { label: 'Horizontal axis' })}${select('y', state.y, Object.entries(YVARS).map(([k, v]) => [k, v[0]]), { label: 'Vertical axis' })}</div><p class="chart-sub">Fewer than two cups have both values. Score more cups, or pick another variable.</p></section>`;
  }

  // Leaderboards
  const board = (key, nameFn, href, what) => {
    const g = new Map();
    for (const t of ts) { if (!t[key]) continue; const s = tastingScore(t); if (s == null) continue; const e = g.get(t[key]) || []; e.push(s); g.set(t[key], e); }
    const rows = [...g.entries()].map(([id, s]) => ({ id, n: s.length, avg: s.reduce((a, b) => a + b, 0) / s.length, best: Math.max(...s) })).sort((a, b) => b.avg - a.avg).slice(0, 8);
    return rows.length ? `<div class="table-wrap"><table class="data board"><thead><tr><th>${what}</th><th>Cups</th><th>Average</th><th>Best</th></tr></thead><tbody>${rows.map((r) => `<tr><td><a href="${href}${r.id}">${esc(nameFn(r.id) || '–')}</a></td><td>${r.n}</td><td><b>${r.avg.toFixed(2)}</b></td><td>${r.best}</td></tr>`).join('')}</tbody></table></div>` : '<p class="chart-sub">Score all eight sections of a few cups to rank these.</p>';
  };

  el.innerHTML = `${topbar('Insights')}
  <div class="pad">
    ${yearGuide()}
    ${filters}
    ${readout([[ts.length, ts.length === 1 ? 'cup' : 'cups'], scores.length ? [(scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1), 'average score'] : null, eys.length ? [`${(eys.reduce((a, b) => a + b, 0) / eys.length).toFixed(1)}%`, 'average extraction'] : null])}
    ${ts.length ? `${control}${movers}
    ${fingerprintBlock(ts, 'ins-fp')}
    ${categoryBlock(ts, 'ins-cat')}
    ${state.bean && db.tastings.length > ts.length ? profileBlock(ts, db.tastings, 'ins-prof', beanShort(state.bean) || 'This coffee', 'All your tastings') : profileBlock(ts, [], 'ins-prof', 'These cups', '')}
    <section class="chart-block"><div class="chart-head"><h2>Best recipes</h2></div>${board('recipeId', recipeName, '#/brew/', 'Recipe')}</section>
    <section class="chart-block"><div class="chart-head"><h2>Best waters</h2></div>${board('waterId', waterName, '#/water/', 'Water')}</section>
    ${!state.bean ? `<section class="chart-block"><div class="chart-head"><h2>Best coffees</h2></div>${board('beanId', beanShort, '#/beans/', 'Coffee')}</section>` : ''}
    ${state.cups !== 'home' ? cafeBoard(ts) : ''}`
    : `<p class="hint">${state.cups === 'home' && cafeCount && !db.tastings.some((t) => !t.cafe) ? 'Your tastings so far are café cups. Choose Café cups or All cups to see them.' : 'No tastings match these filters.'}</p>`}
  </div>`;
  bindDraft(el, state, () => hooks.rerender());
}

// Cafés ranked by the average cupping score of your cups there
function cafeBoard(ts) {
  const g = new Map();
  for (const t of ts) {
    const s = t.cafe && t.cafe.name ? tastingScore(t) : null;
    if (s == null) continue;
    const key = `${t.cafe.name.trim().toLowerCase()}|${(t.cafe.city || '').trim().toLowerCase()}`;
    const e = g.get(key) || { name: [t.cafe.name, t.cafe.city].filter(Boolean).join(', '), s: [] };
    e.s.push(s); g.set(key, e);
  }
  const rows = [...g.values()].map((e) => ({ name: e.name, n: e.s.length, avg: e.s.reduce((a, b) => a + b, 0) / e.s.length, best: Math.max(...e.s) })).sort((a, b) => b.avg - a.avg).slice(0, 8);
  return `<section class="chart-block"><div class="chart-head"><h2>Best cafés</h2></div>${rows.length ? `<div class="table-wrap"><table class="data board"><thead><tr><th>Café</th><th>Cups</th><th>Average</th><th>Best</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.n}</td><td><b>${r.avg.toFixed(2)}</b></td><td>${r.best}</td></tr>`).join('')}</tbody></table></div>` : '<p class="chart-sub">Score all eight sections of a café cup to rank the cafés you’ve been to.</p>'}</section>`;
}
