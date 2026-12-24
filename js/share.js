// Share a tasting as an image: a card drawn on the phone, for an Instagram post (4:5) or Story (9:16).
// Nothing is uploaded: the image goes to the phone's share sheet, or is downloaded.
import { db, get } from './store.js';
import { num, trim0, mmss, topbar, toast, scale, bindDraft } from './ui.js';
import { noteInfo, slug } from './lexicon.js';
import { tastingScore, tastingOverall, waterFor } from './model.js';
import { famIcon } from './glyphs.js';
import { sprig } from './emblem.js';
import { UNITS, toUnit } from './chem.js';
import { AXES, RADAR, cupAxes } from './radar.js';
import { notFound } from './brew.js';
import { tr } from './i18n.js';

// A fixed light palette, so a shared card looks the same whatever the phone's theme
export const P = {
  paper: '#f3f4ef', surface: '#ffffff', ink: '#2a1d17', 'ink-2': '#6b5f58', line: '#dcdcd4', grid: '#e2e2dc', axis: '#bdbdb6', cherry: '#a3172f',
  'f-floral': '#b865a3', 'f-fruity': '#bd0f22', 'f-sour': '#a28c1e', 'f-green': '#366e28', 'f-other': '#2c84b9',
  'f-roasted': '#be5616', 'f-spices': '#931a62', 'f-nutty': '#864718', 'f-sweet': '#b87a23',
};
// Stories keep their content clear of the top and bottom bands that Instagram covers
export const FORMATS = { post: { w: 1080, h: 1350, top: 76, bottom: 60 }, story: { w: 1080, h: 1920, top: 250, bottom: 250 } };
export const SIDE = 84;
export const COND = '"Barlow Condensed", "Barlow", sans-serif', SANS = '"Barlow", sans-serif', SERIF = 'Georgia, "Times New Roman", serif';

// An inline SVG (a pictogram, the sprig) as an image the canvas can draw, with the palette's colours filled in
export async function svgImage(svg, w, h) {
  const s = svg.replace(/var\(--([\w-]+)\)/g, (m, k) => P[k] || P.ink).replace(/\s(width|height)="[^"]*"/g, '')
    .replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" `);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`;
  await img.decode();
  return img;
}

// Break text into lines no wider than maxW; the last allowed line ends in an ellipsis if text is left over
export function wrap(ctx, text, maxW, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean), lines = [];
  let cur = '';
  for (const w of words) {
    const tryLine = cur ? `${cur} ${w}` : w;
    if (!cur || ctx.measureText(tryLine).width <= maxW) cur = tryLine; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxW)) return { lines, cut: false };
  const keep = lines.slice(0, maxLines);
  let last = keep.at(-1);
  while (last && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
  keep[keep.length - 1] = `${last.trimEnd()}…`;
  return { lines: keep, cut: true };
}

// What goes on the card, given the switches
function cardData(t, o) {
  const b = get('beans', t.beanId) || {}, r = t.cafe ? null : get('recipes', t.recipeId), br = t.brew || {}, c = t.cafe || null;
  const sc = tastingScore(t), ov = tastingOverall(t);
  const score = !o.score ? null : sc != null ? [String(sc), tr('cupping score')] : ov ? [`${ov}/9`, tr('overall')] : null;
  const at = c && o.cafe && c.name ? tr('At {0}').replace('{0}', [c.name, c.city].filter(Boolean).join(', ')) : '';
  const origin = [at, [b.region, b.origin].filter(Boolean).join(', '), [b.variety, b.process && (b.process === 'Honey' ? 'honey' : tr(b.process).toLowerCase())].filter(Boolean).join(', ')].filter(Boolean).join('. ');
  const notes = [...(t.notes || [])].sort((x, y) => (y.intensity || 2) - (x.intensity || 2)).slice(0, 6).map((n) => noteInfo(n.id, db.customNotes));
  const ratio = br.dose > 0 && br.water > 0 ? br.water / br.dose : r?.ratio;
  const strip = [];
  if (o.recipe) {
    if (r?.method || c?.method) strip.push([tr(r?.method || c.method), tr('method')]);
    if (br.dose > 0) strip.push([`${num(br.dose, br.dose % 1 ? 1 : 0)} g`, tr('coffee')]);
    if (ratio > 0) strip.push([`1:${trim0(ratio, 1)}`, tr('ratio')]);
    if (br.temp) strip.push([`${br.temp} °C`, tr('water')]);
    if (br.time) strip.push([mmss(br.time), tr('brew time')]);
  }
  if (o.water) {
    const w = waterFor(t), u = db.settings.unit || 'ppm', d = u === 'ppm' ? 0 : 1;
    if (w) strip.push([`${trim0(toUnit(w.gh, u), d)}/${trim0(toUnit(w.kh, u), d)}`, `GH/KH ${UNITS[u].short}`]);
  }
  return { roaster: b.roaster || c?.roaster || '', name: b.name || c?.coffee || tr('A cup of coffee'), origin: origin ? `${origin}.` : '', score, notes, strip, axes: cupAxes(t, db.customNotes) };
}

// The radar, as on the tasting page: zero on a tinted inner ring, the band to the line in the same tint.
// ticks: the 0–5 numbers; left out when the shape is relative (the year card)
export function drawRadar(ctx, v, cx, cy, R, { ticks = true } = {}) {
  const { base, max } = RADAR, n = AXES.length, k = R / 96, r0 = R * base;
  const ang = (i) => -Math.PI / 2 + (2 * Math.PI * i) / n;
  const rad = (x) => r0 + ((R - r0) * Math.min(max, Math.max(0, x))) / max;
  const pt = (i, x) => [cx + Math.cos(ang(i)) * rad(x), cy + Math.sin(ang(i)) * rad(x)];
  const path = (fn) => { ctx.beginPath(); AXES.forEach(([key], i) => { const [x, y] = pt(i, fn(key)); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath(); };
  ctx.save();
  ctx.lineJoin = 'round';
  for (let r = 1; r <= max; r++) { path(() => r); ctx.strokeStyle = r === max ? P.axis : P.grid; ctx.lineWidth = k; ctx.stroke(); }
  ctx.strokeStyle = P.grid; ctx.lineWidth = k;
  AXES.forEach((_, i) => { const [a, b] = pt(i, 0), [c, d] = pt(i, max); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); });
  // band from zero to the line, then the core, both in the same tint
  ctx.beginPath();
  AXES.forEach(([key], i) => { const [x, y] = pt(i, v[key] || 0); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  ctx.closePath();
  AXES.forEach((_, i) => { const [x, y] = pt(i, 0); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  ctx.closePath();
  ctx.globalAlpha = 0.16; ctx.fillStyle = P.cherry; ctx.fill('evenodd');
  path(() => 0); ctx.fill(); ctx.globalAlpha = 0.5; ctx.strokeStyle = P.cherry; ctx.lineWidth = k; ctx.stroke(); ctx.globalAlpha = 1;
  path((key) => v[key] || 0); ctx.strokeStyle = P.cherry; ctx.lineWidth = 2 * k; ctx.stroke();
  AXES.forEach(([key], i) => {
    if (!(v[key] > 0)) return;
    const [x, y] = pt(i, v[key]);
    ctx.beginPath(); ctx.arc(x, y, 3 * k, 0, 2 * Math.PI); ctx.fillStyle = P.cherry; ctx.fill(); ctx.strokeStyle = P.paper; ctx.lineWidth = 1.5 * k; ctx.stroke();
  });
  // scale numbers on the bisector between the last and the first axis
  const ta = -Math.PI / 2 - Math.PI / n;
  ctx.font = `400 ${9 * k}px ${SANS}`; ctx.textAlign = 'center';
  for (let r = 0; ticks && r <= max; r++) {
    const x = cx + Math.cos(ta) * rad(r), y = cy + Math.sin(ta) * rad(r) + 3 * k;
    ctx.lineWidth = 3 * k; ctx.strokeStyle = P.paper; ctx.strokeText(String(r), x, y); ctx.fillStyle = P['ink-2']; ctx.fillText(String(r), x, y);
  }
  AXES.forEach(([key, label], i) => {
    const a = ang(i), c = Math.cos(a), s = Math.sin(a), on = v[key] > 0;
    ctx.font = `${on ? 600 : 400} ${12.5 * k}px ${SANS}`; ctx.fillStyle = on ? P.ink : P['ink-2'];
    ctx.textAlign = Math.abs(c) < 0.2 ? 'center' : c > 0 ? 'left' : 'right';
    ctx.fillText(tr(label), cx + c * (R + 12 * k), cy + s * (R + 12 * k) + 4 * k + s * 6 * k);
  });
  ctx.restore();
}

// A blank card of the chosen format, once the fonts are there
export async function newCard(format) {
  const F = FORMATS[format] || FORMATS.post, W = F.w, H = F.h;
  if (document.fonts?.load) await Promise.all([`600 84px "Barlow Condensed"`, '400 30px Barlow', '500 30px Barlow', '600 30px Barlow'].map((f) => document.fonts.load(f).catch(() => {})));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = P.paper; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';
  return { F, W, H, cv, ctx };
}

// Foot: the sprig, name and motto, and the address. Returns where the space above it ends.
export async function drawFoot(ctx, F) {
  const { w: W, h: H } = F, footTop = H - F.bottom - 78;
  const sp = await svgImage(sprig(120), 120, 78);
  ctx.textAlign = 'left';
  ctx.drawImage(sp, SIDE, footTop);
  ctx.fillStyle = P.ink; ctx.font = `600 44px ${COND}`; ctx.fillText('Considra', SIDE + 134, footTop + 42);
  ctx.fillStyle = P['ink-2']; ctx.font = `italic 400 24px ${SERIF}`; ctx.fillText('Coffea atypica', SIDE + 134, footTop + 72);
  ctx.textAlign = 'right'; ctx.font = `500 26px ${SANS}`; ctx.fillText('coffee.walschaers.com', W - SIDE, footTop + 56); ctx.textAlign = 'left';
  return footTop - 30;
}

// Notes with their family pictograms, on at most two lines: first measure (rows), then draw
export function noteRows(ctx, notes, width) {
  ctx.font = `500 34px ${SANS}`;
  const rows = [[]];
  let rw = 0;
  for (const n of notes) {
    const w = 44 + ctx.measureText(tr(n.label)).width;
    if (rw && rw + 30 + w > width) { if (rows.length === 2) break; rows.push([]); rw = 0; }
    rows.at(-1).push({ n, w }); rw += (rw ? 30 : 0) + w;
  }
  return rows;
}
export async function drawNotes(ctx, rows, top) {
  const cats = [...new Set(rows.flat().map(({ n }) => n.cat))];
  const icons = Object.fromEntries(await Promise.all(cats.map(async (c) => [c, await svgImage(famIcon(c), 34, 34)])));
  ctx.font = `500 34px ${SANS}`; ctx.textAlign = 'left';
  rows.forEach((row, ri) => {
    let x = SIDE; const yy = top + ri * 58;
    row.forEach(({ n, w }) => { ctx.drawImage(icons[n.cat], x, yy + 4, 34, 34); ctx.fillStyle = P.ink; ctx.fillText(tr(n.label), x + 44, yy + 34); x += w + 30; });
  });
}

// One column per value, spread across the width between two rules; 136 px high, ending at bottom
export function drawStrip(ctx, strip, bottom, W) {
  const top = bottom - 136;
  ctx.fillStyle = P.line; ctx.fillRect(SIDE, top, W - 2 * SIDE, 2); ctx.fillRect(SIDE, bottom - 2, W - 2 * SIDE, 2);
  let vs = 54, cols;
  const measure = () => strip.map(([v, l]) => { ctx.font = `600 ${vs}px ${COND}`; const a = ctx.measureText(v).width; ctx.font = `400 24px ${SANS}`; return Math.max(a, ctx.measureText(l).width); });
  for (vs of [54, 48, 42, 36]) { cols = measure(); if (cols.reduce((a, b) => a + b, 0) + 24 * (cols.length - 1) <= W - 2 * SIDE) break; }
  const sp = cols.length > 1 ? (W - 2 * SIDE - cols.reduce((a, b) => a + b, 0)) / (cols.length - 1) : 0;
  let x = SIDE;
  strip.forEach(([v, l], i) => {
    ctx.fillStyle = P.ink; ctx.font = `600 ${vs}px ${COND}`; ctx.fillText(v, x, top + 28 + vs * 0.82);
    ctx.fillStyle = P['ink-2']; ctx.font = `400 24px ${SANS}`; ctx.fillText(l, x, top + 28 + vs * 0.82 + 38);
    x += cols[i] + sp;
  });
}

export async function drawCard(t, o) {
  const { F, W, cv, ctx } = await newCard(o.format);
  const d = cardData(t, o);

  // Head: roaster, name, origin on the left; the score on the right
  let y = F.top, scoreW = 0, scoreBottom = y;
  if (d.score) {
    ctx.textAlign = 'right'; ctx.fillStyle = P.ink; ctx.font = `600 116px ${COND}`;
    const w1 = ctx.measureText(d.score[0]).width;
    ctx.fillText(d.score[0], W - SIDE, y + 96);
    ctx.font = `500 24px ${SANS}`; ctx.fillStyle = P['ink-2'];
    ctx.fillText(d.score[1], W - SIDE, y + 132);
    scoreW = Math.max(w1, ctx.measureText(d.score[1]).width) + 40; scoreBottom = y + 140;
  }
  ctx.textAlign = 'left';
  const headW = W - 2 * SIDE - scoreW;
  if (d.roaster) { ctx.font = `500 30px ${SANS}`; ctx.fillStyle = P['ink-2']; ctx.fillText(wrap(ctx, d.roaster, headW, 1).lines[0], SIDE, y + 28); y += 44; }
  let size = 84, name;
  for (size of [84, 76, 68, 60]) { ctx.font = `600 ${size}px ${COND}`; name = wrap(ctx, d.name, headW, 2); if (!name.cut) break; }
  ctx.fillStyle = P.ink;
  name.lines.forEach((l, i) => ctx.fillText(l, SIDE, y + size * 0.8 + i * size * 0.98));
  y += size * 0.98 * name.lines.length;
  if (d.origin) {
    ctx.font = `400 30px ${SANS}`; ctx.fillStyle = P['ink-2'];
    const o2 = wrap(ctx, d.origin, headW, 2).lines;
    o2.forEach((l, i) => ctx.fillText(l, SIDE, y + 46 + i * 38));
    y += 22 + 38 * o2.length;
  }
  const headBottom = Math.max(y, scoreBottom) + 24;

  const stackBottom = await drawFoot(ctx, F);

  // Measure the notes and the recipe strip first, so spare height can be spread evenly
  const rows = noteRows(ctx, d.notes, W - 2 * SIDE);
  const stripH = d.strip.length ? 136 + 30 : 0;
  const notesH = d.notes.length ? rows.length * 46 + (rows.length - 1) * 12 + 24 : 0;
  const avail0 = stackBottom - stripH - notesH - headBottom;
  // the radar with its labels takes about 3.04 R; it is never wider than the card allows
  const R = Math.max(60, Math.min((W - 120) / 3.75, avail0 / 3.04));
  const gap = Math.max(0, avail0 - 3.04 * R) / 3;
  let bottom = stackBottom - gap;

  // Recipe strip: one column per value, spread across the width
  if (d.strip.length) { drawStrip(ctx, d.strip, bottom, W); bottom -= 136 + 30; }

  // Top notes with their family pictograms
  if (d.notes.length) await drawNotes(ctx, rows, bottom - notesH + 24);

  // The radar sits in what is left between the head and the notes
  drawRadar(ctx, d.axes, W / 2, headBottom + gap + 1.54 * R, R);
  return cv;
}

// A screen that makes an image: preview, format, what to show, then Share or Download.
// draw(o) gives the canvas, name() the file name, alt(o) the words for the preview; switches are [key, label] pairs.
export function imageScreen(el, { title, back, o, switches, before = '', hint = '', draw, name, alt }) {
  const sw = ([key, label]) => `<label class="switch"><input type="checkbox" data-bind="${key}" data-type="bool" ${o[key] ? 'checked' : ''}> <span>${label}</span></label>`;
  el.innerHTML = `${topbar(title, { back })}
  <div class="pad">
    ${before}
    <img class="share-preview" data-live="img" alt="">
    <div class="struct"><div class="struct-head"><span>Format</span></div>${scale('format', o.format, ['post', 'story'], { labels: ['Post, 4:5', 'Story, 9:16'], required: true, label: 'Format' })}</div>
    ${switches.map(sw).join('')}
    <div class="actions-row"><button type="button" class="btn primary big" data-act="share">Share</button><button type="button" class="btn big" data-act="download">Download</button></div>
    ${hint}
    <p class="hint">The image is made on your phone and goes only where you send it.</p>
  </div>`;
  let blob = null, url = null, turn = 0;
  const img = el.querySelector('[data-live=img]');
  const render = async () => {
    const my = ++turn;
    const cv = await draw(o);
    const out = await new Promise((res) => cv.toBlob(res, 'image/png'));
    if (my !== turn || !out) return;
    blob = out;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(blob);
    img.src = url;
    img.style.aspectRatio = `${cv.width} / ${cv.height}`;
    img.alt = alt(o);
  };
  const download = () => {
    const a = Object.assign(document.createElement('a'), { href: url, download: name() });
    document.body.append(a); a.click(); a.remove();
    toast('Image downloaded');
  };
  el.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if ((a !== 'share' && a !== 'download') || !blob) return;
    if (a === 'download') return download();
    // share straight away, while the tap still counts as the user's gesture
    const file = new File([blob], name(), { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (err) { if (err?.name !== 'AbortError') toast('Sharing didn’t work. Try Download.'); }
    } else download();
  });
  bindDraft(el, o, () => render());
  render();
  return () => { turn++; if (url) URL.revokeObjectURL(url); };
}

// Share one tasting
export function screen(el, id) {
  const t = get('tastings', id);
  if (!t) return notFound(el);
  const b = get('beans', t.beanId);
  const has = {
    score: tastingScore(t) != null || !!tastingOverall(t),
    recipe: !!((!t.cafe && t.recipeId) || t.cafe?.method || t.brew?.dose || t.brew?.temp || t.brew?.time),
    water: !t.cafe && !!waterFor(t), cafe: !!t.cafe?.name,
  };
  return imageScreen(el, {
    title: 'Share as image', back: `#/taste/${t.id}`, o: { format: 'post', ...has },
    switches: [['score', 'Show the score'], ['recipe', 'Show the recipe'], ['water', 'Show the water hardness'], ['cafe', 'Show the café']].filter(([k]) => has[k]),
    draw: (o) => drawCard(t, o),
    name: () => `considra-${slug(b?.name || t.cafe?.coffee || t.cafe?.name || 'tasting') || 'tasting'}-${(t.date || '').slice(0, 10)}.png`,
    alt: (o) => {
      const d = cardData(t, o);
      return `Preview of the image: ${[d.name, d.roaster, t.cafe?.name && o.cafe ? t.cafe.name : '', d.score ? d.score.join(' ') : '', ...d.notes.map((n) => tr(n.label))].filter(Boolean).join(', ')}.`;
    },
  });
}
