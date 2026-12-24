// Hand-built SVG/HTML charts (no libraries, so the app works offline).
// Marks wear series colours; all text wears ink tokens. Every mark carries data-tip for tap/hover/focus.
import { esc } from './ui.js';

export function niceTicks(min, max, count = 5) {
  if (!(max > min)) { max = min + 1; }
  const span = max - min;
  const step0 = span / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(step0));
  const err = step0 / mag;
  const step = (err >= 7.07 ? 10 : err >= 3.16 ? 5 : err >= 1.41 ? 2 : 1) * mag;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(10));
  return out;
}
const fmtTick = (v) => (Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v)) : String(+v.toFixed(2)));

// Cumulative water vs time, as a small step-like line (pours drawn as ~10 s ramps)
export function pourChart(pours, { w = 120, h = 34, total = null, end = null, axes = false } = {}) {
  const ps = [...(pours || [])].filter((p) => p.to > 0).sort((a, b) => a.t - b.t);
  if (!ps.length) return '';
  const T = Math.max(end || 0, (ps.at(-1).t || 0) + 40);
  const W = Math.max(total || 0, ...ps.map((p) => p.to));
  const pad = axes ? { l: 34, r: 8, t: 8, b: 20 } : { l: 2, r: 2, t: 3, b: 3 };
  const X = (t) => pad.l + (t / T) * (w - pad.l - pad.r);
  const Y = (g) => h - pad.b - (g / W) * (h - pad.t - pad.b);
  let d = `M${X(0)},${Y(0)}`; let prev = 0;
  ps.forEach((p, i) => {
    const next = ps[i + 1]?.t ?? T;
    const dur = Math.min(10, Math.max(3, (next - p.t) * 0.5));
    d += ` L${X(p.t)},${Y(prev)} L${X(Math.min(p.t + dur, T))},${Y(p.to)}`;
    prev = p.to;
  });
  d += ` L${X(T)},${Y(prev)}`;
  let ax = '';
  if (axes) {
    const yt = niceTicks(0, W, 4).filter((v) => v <= W * 1.001);
    const tStep = [15, 30, 60, 120, 300].find((st) => T / st <= 5) || 600;
    const xt = Array.from({ length: Math.floor(T / tStep) + 1 }, (_, i) => i * tStep);
    ax += yt.map((v) => `<line class="grid" x1="${pad.l}" x2="${w - pad.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="tick" x="${pad.l - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('');
    ax += xt.map((v) => `<text class="tick" x="${X(v)}" y="${h - 4}" text-anchor="middle">${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')}</text>`).join('');
    ax += `<line class="axis" x1="${pad.l}" x2="${w - pad.r}" y1="${Y(0)}" y2="${Y(0)}"/>`;
    ax += ps.map((p, i) => { const nx = ps[i + 1]?.t ?? T; const dur = Math.min(10, Math.max(3, (nx - p.t) * 0.5)); return `<circle class="pt" cx="${X(Math.min(p.t + dur, T))}" cy="${Y(p.to)}" r="4" tabindex="0" role="img" aria-label="${esc(`${p.to} g, pour starts at ${Math.floor(p.t / 60)}:${String(Math.round(p.t % 60)).padStart(2, '0')}`)}" data-tip="${esc(`${p.to} g, pour starts at ${Math.floor(p.t / 60)}:${String(Math.round(p.t % 60)).padStart(2, '0')}`)}"/>`; }).join('');
  }
  return `<svg class="pourchart ${axes ? 'big' : ''}" viewBox="0 0 ${w} ${h}" ${axes ? 'role="img" aria-label="Pour schedule: cumulative water over time"' : 'aria-hidden="true"'} preserveAspectRatio="${axes ? 'xMidYMid meet' : 'none'}">${ax}<path class="pourline" d="${d}"/></svg>`;
}

// Scatter with optional reference zone and least-squares line.
// points: [{x, y, tip, cls?, color?, label?}]; line joins them in the order given
export function scatter({ points, xLabel, yLabel, xDomain, yDomain, zone, trend = false, line = false, w = 360, h = 260, legend = '' }) {
  const pts = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  let [x0, x1] = xDomain || [Math.min(...xs), Math.max(...xs)];
  let [y0, y1] = yDomain || [Math.min(...ys), Math.max(...ys)];
  if (zone) { x0 = Math.min(x0, zone.x0); x1 = Math.max(x1, zone.x1); y0 = Math.min(y0, zone.y0); y1 = Math.max(y1, zone.y1); }
  if (x0 === x1) { x0 -= 1; x1 += 1; }
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const xt = niceTicks(x0, x1, 5), yt = niceTicks(y0, y1, 4);
  x0 = xt[0]; x1 = xt.at(-1); y0 = yt[0]; y1 = yt.at(-1);
  const pad = { l: 40, r: 12, t: 12, b: 38 };
  const X = (v) => pad.l + ((v - x0) / (x1 - x0)) * (w - pad.l - pad.r);
  const Y = (v) => h - pad.b - ((v - y0) / (y1 - y0)) * (h - pad.t - pad.b);
  let s = '';
  s += yt.map((v) => `<line class="grid" x1="${pad.l}" x2="${w - pad.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="tick" x="${pad.l - 6}" y="${Y(v) + 4}" text-anchor="end">${fmtTick(v)}</text>`).join('');
  s += xt.map((v) => `<text class="tick" x="${X(v)}" y="${h - pad.b + 16}" text-anchor="middle">${fmtTick(v)}</text>`).join('');
  s += `<line class="axis" x1="${pad.l}" x2="${w - pad.r}" y1="${Y(y0)}" y2="${Y(y0)}"/>`;
  if (zone) {
    s += `<rect class="zone" x="${X(zone.x0)}" y="${Y(zone.y1)}" width="${X(zone.x1) - X(zone.x0)}" height="${Y(zone.y0) - Y(zone.y1)}" rx="3"/>`;
    if (zone.label) s += `<text class="zone-label" x="${X(zone.x1) - 6}" y="${Y(zone.y0) - 6}" text-anchor="end">${esc(zone.label)}</text>`;
  }
  let fit = null;
  if (trend && pts.length >= 3) {
    fit = linfit(pts);
    if (fit) s += `<line class="trend" x1="${X(x0)}" x2="${X(x1)}" y1="${Y(fit.a + fit.b * x0)}" y2="${Y(fit.a + fit.b * x1)}" />`;
  }
  s += `<text class="axis-title" x="${(pad.l + w - pad.r) / 2}" y="${h - 4}" text-anchor="middle">${esc(xLabel)}</text>`;
  s += `<text class="axis-title" x="12" y="${(pad.t + h - pad.b) / 2}" text-anchor="middle" transform="rotate(-90 12 ${(pad.t + h - pad.b) / 2})">${esc(yLabel)}</text>`;
  if (line && pts.length > 1) s += `<polyline class="joined" points="${pts.map((p) => `${X(p.x)},${Y(p.y)}`).join(' ')}"/>`;
  s += pts.map((p) => `<g class="dot ${p.cls || ''}" tabindex="0" role="img" aria-label="${esc(p.tip || '')}" data-tip="${esc(p.tip || '')}"><circle class="hit" cx="${X(p.x)}" cy="${Y(p.y)}" r="12"/><circle class="mark" cx="${X(p.x)}" cy="${Y(p.y)}" r="5" ${p.color ? `style="fill:${p.color}"` : ''}/>${p.label ? (X(p.x) > w * 0.55 ? `<text class="dot-label" x="${X(p.x) - 9}" y="${Y(p.y) - 8}" text-anchor="end">${esc(p.label)}</text>` : `<text class="dot-label" x="${X(p.x) + 9}" y="${Y(p.y) - 8}">${esc(p.label)}</text>`) : ''}</g>`).join('');
  return { svg: `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(`${yLabel} against ${xLabel}`)}">${s}</svg>${legend}`, fit };
}

export function linfit(pts) {
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p.x, 0) / n, my = pts.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0, sxy = 0, syy = 0;
  for (const p of pts) { sxx += (p.x - mx) ** 2; sxy += (p.x - mx) * (p.y - my); syy += (p.y - my) ** 2; }
  if (sxx === 0) return null;
  const b = sxy / sxx, a = my - b * mx;
  const r = syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy);
  return { a, b, r, n };
}

// Horizontal bars in HTML. rows: [{label, value, dot? or icon?, tip?}]
export function hbars(rows, { max = null, fmt = (v) => v } = {}) {
  const M = max || Math.max(1, ...rows.map((r) => r.value));
  return `<div class="hbars">${rows.map((r) => `<div class="hbar" tabindex="0" role="img" aria-label="${esc(r.tip || `${r.label}: ${fmt(r.value)}`)}" data-tip="${esc(r.tip || `${r.label}: ${fmt(r.value)}`)}"><span class="hbar-label">${r.icon || (r.dot ? `<i class="cat-dot" style="background:${r.dot}"></i>` : '')}${esc(r.label)}</span><span class="hbar-track"><span class="hbar-fill" style="width:${(100 * r.value) / M}%"></span></span><span class="hbar-val">${esc(fmt(r.value))}</span></div>`).join('')}</div>`;
}

// Dot plot on a 1–9 scale; rows: [{label, a, b}] for two series
export function dotplot(rows, { min = 1, max = 9, w = 360, aName = 'A', bName = 'B' } = {}) {
  const rowH = 30, pad = { l: 92, r: 14, t: 6, b: 24 };
  const h = pad.t + pad.b + rows.length * rowH;
  const X = (v) => pad.l + ((v - min) / (max - min)) * (w - pad.l - pad.r);
  let s = '';
  for (let v = min; v <= max; v++) s += `<line class="grid" x1="${X(v)}" x2="${X(v)}" y1="${pad.t}" y2="${h - pad.b}"/><text class="tick" x="${X(v)}" y="${h - 6}" text-anchor="middle">${v}</text>`;
  rows.forEach((r, i) => {
    const y = pad.t + rowH * i + rowH / 2;
    s += `<text class="row-label" x="${pad.l - 10}" y="${y + 4}" text-anchor="end">${esc(r.label)}</text>`;
    if (Number.isFinite(r.a) && Number.isFinite(r.b)) s += `<line class="connector" x1="${X(r.a)}" x2="${X(r.b)}" y1="${y}" y2="${y}"/>`;
    if (Number.isFinite(r.b)) s += `<g class="dot s2" tabindex="0" role="img" aria-label="${esc(`${bName}, ${r.label}: ${r.b.toFixed(1)}`)}" data-tip="${esc(`${bName}, ${r.label}: ${r.b.toFixed(1)}`)}"><circle class="hit" cx="${X(r.b)}" cy="${y}" r="12"/><circle class="mark" cx="${X(r.b)}" cy="${y}" r="5"/></g>`;
    if (Number.isFinite(r.a)) s += `<g class="dot s1" tabindex="0" role="img" aria-label="${esc(`${aName}, ${r.label}: ${r.a.toFixed(1)}`)}" data-tip="${esc(`${aName}, ${r.label}: ${r.a.toFixed(1)}`)}"><circle class="hit" cx="${X(r.a)}" cy="${y}" r="12"/><circle class="mark" cx="${X(r.a)}" cy="${y}" r="5"/></g>`;
  });
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Average scores">${s}</svg>`;
}

export function dataTable(cols, rows) {
  return `<div class="table-wrap"><table class="data"><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// A chart block with a "Show as table" toggle
export function chartBlock({ title, sub = '', chart, table, id }) {
  return `<section class="chart-block" id="${id}"><div class="chart-head"><h2>${esc(title)}</h2><button type="button" class="link small tbl-toggle" data-act="toggle-table" data-target="${id}" aria-label="Table: ${esc(title)}">Table</button></div>${sub ? `<p class="chart-sub">${sub}</p>` : ''}<div class="chart-body">${chart}</div><div class="chart-table" hidden>${table}</div></section>`;
}

// One tooltip for the whole app; works with pointer, touch and keyboard focus
export function installTooltip() {
  // "Table" swaps a chart for its data, "Chart" swaps it back
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act=toggle-table]');
    const box = b && document.getElementById(b.dataset.target);
    if (!box) return;
    const table = box.querySelector('.chart-table'), body = box.querySelector('.chart-body');
    const show = table.hidden;
    table.hidden = !show; if (body) body.hidden = show;
    const word = show ? 'Chart' : 'Table';
    b.textContent = word;
    b.setAttribute('aria-label', `${word}: ${box.querySelector('.chart-head h2')?.textContent || ''}`);
  });
  const tip = document.getElementById('tip');
  let current = null;
  const show = (el) => {
    const text = el.getAttribute('data-tip');
    if (!text) return;
    current = el;
    tip.textContent = text;
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = r.left + r.width / 2 - tw / 2;
    x = Math.max(8, Math.min(window.innerWidth - tw - 8, x));
    let y = r.top - th - 8;
    if (y < 8) y = r.bottom + 8;
    tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    el.classList.add('hover');
  };
  const hide = () => { tip.hidden = true; current?.classList.remove('hover'); current = null; };
  document.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') { const el = e.target.closest('[data-tip]'); if (el) show(el); } });
  document.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse' && current && !current.contains(e.relatedTarget)) hide(); });
  document.addEventListener('pointerdown', (e) => { const el = e.target.closest('[data-tip]'); if (el && e.pointerType !== 'mouse') { if (current === el) hide(); else { hide(); show(el); } } else if (!el) hide(); });
  document.addEventListener('focusin', (e) => { const el = e.target.closest?.('[data-tip]'); if (el) show(el); });
  document.addEventListener('focusout', hide);
  window.addEventListener('scroll', hide, true);
  window.addEventListener('hashchange', hide);
}

// Overall impression (1–9) → sequential blue step (ordinal ramp; lightest step still clears 2:1 on the surface)
export const OVERALL_STEPS = [['5 or less', 1], ['6', 2], ['7', 3], ['8', 4], ['9', 5]];
export function overallClass(o) {
  if (!Number.isFinite(o) || o == null) return 'q0';
  return 'q' + Math.min(5, Math.max(1, Math.round(o) - 4));
}
