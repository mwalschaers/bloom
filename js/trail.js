// Dial-in trail: the brews of one coffee in order, what changed from each to the next, and where the score went.
import { get } from './store.js';
import { esc, fmtDate, mmss, trim0 } from './ui.js';
import { recipeName, recipeWater, restInfo, tastingScore, tastingOverall, waterName, cafeLabel } from './model.js';
import { scatter, chartBlock, dataTable } from './charts.js';

// What a cup was brewed with: the values noted on the tasting, else those of its recipe
export function setup(t) {
  const r = get('recipes', t.recipeId) || {}, b = t.brew || {};
  const dose = b.dose > 0 ? +b.dose : r.dose > 0 ? +r.dose : null;
  const water = b.water > 0 ? +b.water : recipeWater(r);
  const pours = (r.pours || []).map((p) => `${p.t}:${p.to}`).join(',');
  return {
    method: r.method || '', dose, ratio: dose && water ? +(water / dose).toFixed(1) : null,
    temp: b.temp > 0 ? +b.temp : r.temp > 0 ? +r.temp : null,
    grind: String(b.grind || [r.grinder, r.grind].filter(Boolean).join(' ') || '').trim(),
    filter: r.filter || '', water: waterName(t.waterId), pours, nPours: (r.pours || []).length,
  };
}

// The changes from one setup to the next: [label, before, after]. A value missing on either side is unknown, not a change.
export function changes(a, b) {
  const out = [];
  const cmp = (label, k, f = (v) => v) => { if (a[k] != null && a[k] !== '' && b[k] != null && b[k] !== '' && a[k] !== b[k]) out.push([label, String(f(a[k])), String(f(b[k]))]); };
  cmp('Method', 'method');
  cmp('Grind', 'grind');
  cmp('Temperature', 'temp', (v) => `${trim0(v, 1)} °C`);
  cmp('Dose', 'dose', (v) => `${trim0(v, 1)} g`);
  cmp('Ratio', 'ratio', (v) => `1:${trim0(v, 1)}`);
  cmp('Water', 'water');
  cmp('Filter', 'filter');
  // a different dose moves every pour, so only the pattern itself counts then
  if (a.pours && b.pours && a.pours !== b.pours) {
    if (a.nPours !== b.nPours) out.push(['Pours', String(a.nPours), String(b.nPours)]);
    else if (a.dose === b.dose && a.ratio === b.ratio) out.push(['Pours', '', 'new timing']);
  }
  // "Hand grinder 24 → Hand grinder 23" says the grinder twice
  for (const c of out) {
    if (c[0] !== 'Grind') continue;
    const x = c[1].split(' '), y = c[2].split(' ');
    if (x.length > 1 && x.length === y.length && x.slice(0, -1).join(' ') === y.slice(0, -1).join(' ')) { c[1] = x.at(-1); c[2] = y.at(-1); }
  }
  return out;
}

const signed = (d) => (d === 0 ? '±0' : `${d > 0 ? '+' : '−'}${trim0(Math.abs(d), 2)}`);

// One entry per brew, oldest first. A score is compared with the last brew scored the same way.
export function trail(ts) {
  const brews = ts.filter((t) => !t.cafe).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const last = {};
  return brews.map((t, i) => {
    const kind = tastingScore(t) != null ? 'score' : tastingOverall(t) ? 'overall' : null;
    const val = kind === 'score' ? tastingScore(t) : kind ? tastingOverall(t) : null;
    const delta = kind && last[kind] != null ? val - last[kind] : null;
    if (kind) last[kind] = val;
    return { t, n: i + 1, kind, val, delta, changed: i ? changes(setup(brews[i - 1]), setup(t)) : null };
  });
}

// The block on a coffee's page, in place of the plain list of tastings. Empty until there are two brews to compare.
export function trailBlock(ts) {
  const steps = trail(ts);
  if (steps.length < 2) return '';
  // chart the way of scoring used most
  const count = (k) => steps.filter((s) => (k === 'score' ? s.kind === 'score' : tastingOverall(s.t))).length;
  const y = count('score') >= Math.max(2, count('overall')) ? 'score' : 'overall';
  const pts = steps.map((s) => ({ s, y: y === 'score' ? tastingScore(s.t) : tastingOverall(s.t) })).filter((p) => p.y != null);
  const yName = y === 'score' ? 'Cupping score' : 'Overall (1–9)';
  const top = pts.length ? Math.max(...pts.map((p) => p.y)) : null;
  const best = pts.length > 1 ? pts.filter((p) => p.y === top).at(-1).s : null;
  const chart = pts.length > 2 ? chartBlock({
    id: 'bean-trail', title: 'Dial-in trail', sub: 'The score of each brew, from the first to the latest.',
    chart: scatter({ points: pts.map(({ s, y: v }) => ({ x: s.n, y: v, cls: 's1', tip: `Brew ${s.n}, ${fmtDate(s.t.date)}: ${v}` })), xLabel: 'Brew', yLabel: yName, line: true, h: 200, xDomain: [1, Math.max(5, steps.length)] }).svg,
    table: dataTable(['Brew', 'Tasted', yName], pts.map(({ s, y: v }) => [s.n, fmtDate(s.t.date), v])),
  }) : '<h2>Dial-in trail</h2>';
  const item = (s) => {
    const { t } = s, rest = restInfo(t);
    const facts = [recipeName(t.recipeId) && `<span translate="no">${esc(recipeName(t.recipeId))}</span>`, t.brew?.time ? `<span>${mmss(t.brew.time)}</span>` : '', rest && rest.off >= 0 ? `<span>${rest.rest === 1 ? '1 day of rest' : `${rest.rest} days of rest`}</span>` : ''].filter(Boolean).join('');
    const chg = s.changed == null ? '<li class="same">First brew</li>' : s.changed.length ? s.changed.map(([k, a, b]) => `<li><span>${esc(k)}</span>${a ? ` <s translate="no">${esc(a)}</s> ` : ' '}<b${a ? ' translate="no"' : ''}>${esc(b)}</b></li>`).join('') : '<li class="same">Same setup</li>';
    return `<li class="${s === best ? 'best' : ''}"><a class="row" href="#/taste/${t.id}"><div class="row-main"><span class="row-title">${esc(fmtDate(t.date))}${s === best ? ' <span class="tag">Best so far</span>' : ''}</span>
      ${facts ? `<span class="row-sub row-facts">${facts}</span>` : ''}<ul class="chg">${chg}</ul></div>
      <div class="row-side trail-score"><span class="score">${s.val != null ? (s.kind === 'score' ? s.val : `${s.val}/9`) : ''}</span>${s.delta != null ? `<span class="delta ${s.delta > 0 ? 'up' : s.delta < 0 ? 'down' : ''}">${signed(s.delta)}</span>` : ''}</div></a></li>`;
  };
  const cafes = ts.filter((t) => t.cafe);
  return `${chart}
    <p class="hint">Newest first. Under each brew: what you changed from the one before.</p>
    <ol class="rows compact trail" reversed>${[...steps].reverse().map(item).join('')}</ol>
    ${cafes.length ? `<h3 class="sub-h">At cafés</h3><ul class="rows compact">${cafes.map((t) => `<li><a class="row" href="#/taste/${t.id}"><div class="row-main"><span class="row-title">${esc(fmtDate(t.date))}</span><span class="row-sub">${esc(`at ${cafeLabel(t.cafe)}`)}</span></div><div class="row-side score">${tastingScore(t) ?? (tastingOverall(t) ? `${tastingOverall(t)}/9` : '')}</div></a></li>`).join('')}</ul>` : ''}`;
}
