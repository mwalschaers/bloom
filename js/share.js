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

// A fixed light palette, so a shared card looks the same whatever the phone's theme
const P = {
  paper: '#f3f4ef', surface: '#ffffff', ink: '#2a1d17', 'ink-2': '#6b5f58', line: '#dcdcd4', grid: '#e2e2dc', axis: '#bdbdb6', cherry: '#a3172f',
  'f-floral': '#b865a3', 'f-fruity': '#bd0f22', 'f-sour': '#a28c1e', 'f-green': '#366e28', 'f-other': '#2c84b9',
  'f-roasted': '#be5616', 'f-spices': '#931a62', 'f-nutty': '#864718', 'f-sweet': '#b87a23',
};
// Stories keep their content clear of the top and bottom bands that Instagram covers
const FORMATS = { post: { w: 1080, h: 1350, top: 76, bottom: 60 }, story: { w: 1080, h: 1920, top: 250, bottom: 250 } };
const SIDE = 84;
const COND = '"Barlow Condensed", "Barlow", sans-serif', SANS = '"Barlow", sans-serif', SERIF = 'Georgia, "Times New Roman", serif';

// An inline SVG (a pictogram, the sprig) as an image the canvas can draw, with the palette's colours filled in
async function svgImage(svg, w, h) {
  const s = svg.replace(/var\(--([\w-]+)\)/g, (m, k) => P[k] || P.ink).replace(/\s(width|height)="[^"]*"/g, '')
    .replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" `);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`;
  await img.decode();
  return img;
}

// Break text into lines no wider than maxW; the last allowed line ends in an ellipsis if text is left over
function wrap(ctx, text, maxW, maxLines) {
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
  const score = !o.score ? null : sc != null ? [String(sc), 'cupping score'] : ov ? [`${ov}/9`, 'overall'] : null;
  const at = c && o.cafe && c.name ? `At ${[c.name, c.city].filter(Boolean).join(', ')}` : '';
  const origin = [at, [b.region, b.origin].filter(Boolean).join(', '), [b.variety, b.process && b.process.toLowerCase()].filter(Boolean).join(', ')].filter(Boolean).join('. ');
  const notes = [...(t.notes || [])].sort((x, y) => (y.intensity || 2) - (x.intensity || 2)).slice(0, 6).map((n) => noteInfo(n.id, db.customNotes));
  const ratio = br.dose > 0 && br.water > 0 ? br.water / br.dose : r?.ratio;
  const strip = [];
  if (o.recipe) {
    if (r?.method || c?.method) strip.push([r?.method || c.method, 'method']);
    if (br.dose > 0) strip.push([`${num(br.dose, br.dose % 1 ? 1 : 0)} g`, 'coffee']);
    if (ratio > 0) strip.push([`1:${trim0(ratio, 1)}`, 'ratio']);
    if (br.temp) strip.push([`${br.temp} °C`, 'water']);
    if (br.time) strip.push([mmss(br.time), 'brew time']);
  }
  if (o.water) {
    const w = waterFor(t), u = db.settings.unit || 'ppm', d = u === 'ppm' ? 0 : 1;
    if (w) strip.push([`${trim0(toUnit(w.gh, u), d)}/${trim0(toUnit(w.kh, u), d)}`, `GH/KH ${UNITS[u].short}`]);
  }
  return { roaster: b.roaster || c?.roaster || '', name: b.name || c?.coffee || 'A cup of coffee', origin: origin ? `${origin}.` : '', score, notes, strip, axes: cupAxes(t, db.customNotes) };
}

// The radar, as on the tasting page: zero on a tinted inner ring, the band to the line in the same tint
function drawRadar(ctx, v, cx, cy, R) {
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
  for (let r = 0; r <= max; r++) {
    const x = cx + Math.cos(ta) * rad(r), y = cy + Math.sin(ta) * rad(r) + 3 * k;
    ctx.lineWidth = 3 * k; ctx.strokeStyle = P.paper; ctx.strokeText(String(r), x, y); ctx.fillStyle = P['ink-2']; ctx.fillText(String(r), x, y);
  }
  AXES.forEach(([key, label], i) => {
    const a = ang(i), c = Math.cos(a), s = Math.sin(a), on = v[key] > 0;
    ctx.font = `${on ? 600 : 400} ${12.5 * k}px ${SANS}`; ctx.fillStyle = on ? P.ink : P['ink-2'];
    ctx.textAlign = Math.abs(c) < 0.2 ? 'center' : c > 0 ? 'left' : 'right';
    ctx.fillText(label, cx + c * (R + 12 * k), cy + s * (R + 12 * k) + 4 * k + s * 6 * k);
  });
  ctx.restore();
}

export async function drawCard(t, o) {
  const F = FORMATS[o.format] || FORMATS.post, W = F.w, H = F.h;
  if (document.fonts?.load) await Promise.all([`600 84px "Barlow Condensed"`, '400 30px Barlow', '500 30px Barlow', '600 30px Barlow'].map((f) => document.fonts.load(f).catch(() => {})));
  const d = cardData(t, o);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = P.paper; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';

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

  // Foot: the sprig, name and motto, and the address
  const footTop = H - F.bottom - 78;
  const sp = await svgImage(sprig(120), 120, 78);
  ctx.drawImage(sp, SIDE, footTop);
  ctx.fillStyle = P.ink; ctx.font = `600 44px ${COND}`; ctx.fillText('Considra', SIDE + 134, footTop + 42);
  ctx.fillStyle = P['ink-2']; ctx.font = `italic 400 24px ${SERIF}`; ctx.fillText('Coffea atypica', SIDE + 134, footTop + 72);
  ctx.textAlign = 'right'; ctx.font = `500 26px ${SANS}`; ctx.fillText('coffee.walschaers.com', W - SIDE, footTop + 56); ctx.textAlign = 'left';
  const stackBottom = footTop - 30;

  // Measure the notes and the recipe strip first, so spare height can be spread evenly
  ctx.font = `500 34px ${SANS}`;
  const rows = [[]];
  if (d.notes.length) {
    let rw = 0;
    for (const n of d.notes) {
      const w = 44 + ctx.measureText(n.label).width;
      if (rw && rw + 30 + w > W - 2 * SIDE) { if (rows.length === 2) break; rows.push([]); rw = 0; }
      rows.at(-1).push({ n, w }); rw += (rw ? 30 : 0) + w;
    }
  }
  const stripH = d.strip.length ? 136 + 30 : 0;
  const notesH = d.notes.length ? rows.length * 46 + (rows.length - 1) * 12 + 24 : 0;
  const avail0 = stackBottom - stripH - notesH - headBottom;
  // the radar with its labels takes about 3.04 R; it is never wider than the card allows
  const R = Math.max(60, Math.min((W - 120) / 3.75, avail0 / 3.04));
  const gap = Math.max(0, avail0 - 3.04 * R) / 3;
  let bottom = stackBottom - gap;

  // Recipe strip: one column per value, spread across the width
  if (d.strip.length) {
    const top = bottom - 136;
    ctx.fillStyle = P.line; ctx.fillRect(SIDE, top, W - 2 * SIDE, 2); ctx.fillRect(SIDE, bottom - 2, W - 2 * SIDE, 2);
    let vs = 54, cols;
    const measure = () => d.strip.map(([v, l]) => { ctx.font = `600 ${vs}px ${COND}`; const a = ctx.measureText(v).width; ctx.font = `400 24px ${SANS}`; return Math.max(a, ctx.measureText(l).width); });
    for (vs of [54, 48, 42, 36]) { cols = measure(); if (cols.reduce((a, b) => a + b, 0) + 24 * (cols.length - 1) <= W - 2 * SIDE) break; }
    const sp = cols.length > 1 ? (W - 2 * SIDE - cols.reduce((a, b) => a + b, 0)) / (cols.length - 1) : 0;
    let x = SIDE;
    d.strip.forEach(([v, l], i) => {
      ctx.fillStyle = P.ink; ctx.font = `600 ${vs}px ${COND}`; ctx.fillText(v, x, top + 28 + vs * 0.82);
      ctx.fillStyle = P['ink-2']; ctx.font = `400 24px ${SANS}`; ctx.fillText(l, x, top + 28 + vs * 0.82 + 38);
      x += cols[i] + sp;
    });
    bottom = top - 30;
  }

  // Top notes with their family pictograms, on at most two lines
  if (d.notes.length) {
    const top = bottom - notesH + 24;
    const icons = Object.fromEntries(await Promise.all([...new Set(d.notes.map((n) => n.cat))].map(async (c) => [c, await svgImage(famIcon(c), 34, 34)])));
    ctx.font = `500 34px ${SANS}`;
    rows.forEach((row, ri) => {
      let x = SIDE; const yy = top + ri * 58;
      row.forEach(({ n, w }) => { ctx.drawImage(icons[n.cat], x, yy + 4, 34, 34); ctx.fillStyle = P.ink; ctx.fillText(n.label, x + 44, yy + 34); x += w + 30; });
    });
  }

  // The radar sits in what is left between the head and the notes
  drawRadar(ctx, d.axes, W / 2, headBottom + gap + 1.54 * R, R);
  return cv;
}

// The share screen: preview, format, what to show, then Share or Download
export function screen(el, id) {
  const t = get('tastings', id);
  if (!t) return notFound(el);
  const b = get('beans', t.beanId);
  const hasScore = tastingScore(t) != null || !!tastingOverall(t);
  const hasRecipe = !!((!t.cafe && t.recipeId) || t.cafe?.method || t.brew?.dose || t.brew?.temp || t.brew?.time);
  const hasWater = !t.cafe && !!waterFor(t);
  const hasCafe = !!t.cafe?.name;
  const o = { format: 'post', score: hasScore, recipe: hasRecipe, water: hasWater, cafe: hasCafe };
  const sw = (key, label) => `<label class="switch"><input type="checkbox" data-bind="${key}" data-type="bool" checked> <span>${label}</span></label>`;
  el.innerHTML = `${topbar('Share as image', { back: `#/taste/${t.id}` })}
  <div class="pad">
    <img class="share-preview" data-live="img" alt="">
    <div class="struct"><div class="struct-head"><span>Format</span></div>${scale('format', o.format, ['post', 'story'], { labels: ['Post, 4:5', 'Story, 9:16'], required: true, label: 'Format' })}</div>
    ${hasScore ? sw('score', 'Show the score') : ''}${hasRecipe ? sw('recipe', 'Show the recipe') : ''}${hasWater ? sw('water', 'Show the water hardness') : ''}${hasCafe ? sw('cafe', 'Show the café') : ''}
    <div class="actions-row"><button type="button" class="btn primary big" data-act="share">Share</button><button type="button" class="btn big" data-act="download">Download</button></div>
    <p class="hint">The image is made on your phone and goes only where you send it.</p>
  </div>`;
  let blob = null, url = null, turn = 0;
  const img = el.querySelector('[data-live=img]');
  const fname = () => `considra-${slug(b?.name || t.cafe?.coffee || t.cafe?.name || 'tasting') || 'tasting'}-${(t.date || '').slice(0, 10)}.png`;
  const render = async () => {
    const my = ++turn;
    const cv = await drawCard(t, o);
    const out = await new Promise((res) => cv.toBlob(res, 'image/png'));
    if (my !== turn || !out) return;
    blob = out;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(blob);
    img.src = url;
    img.style.aspectRatio = `${cv.width} / ${cv.height}`;
    const d = cardData(t, o);
    img.alt = `Preview of the image: ${d.name}${d.roaster ? ` from ${d.roaster}` : ''}${t.cafe?.name && o.cafe ? `, at ${t.cafe.name}` : ''}${d.score ? `, ${d.score[0]} ${d.score[1]}` : ''}, with its flavour profile${d.notes.length ? ` and ${d.notes.map((n) => n.label).join(', ')}` : ''}.`;
  };
  const download = () => {
    const a = Object.assign(document.createElement('a'), { href: url, download: fname() });
    document.body.append(a); a.click(); a.remove();
    toast('Image downloaded');
  };
  el.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if ((a !== 'share' && a !== 'download') || !blob) return;
    if (a === 'download') return download();
    // share straight away, while the tap still counts as the user's gesture
    const file = new File([blob], fname(), { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (err) { if (err?.name !== 'AbortError') toast('Sharing didn’t work. Try Download.'); }
    } else download();
  });
  bindDraft(el, o, () => render());
  render();
  return () => { turn++; if (url) URL.revokeObjectURL(url); };
}
