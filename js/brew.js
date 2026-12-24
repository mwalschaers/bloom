// Brew recipes: list, detail with live scaling, editor with pour generator, and the brew timer.
import { db, get, upsert, remove } from './store.js';
import { esc, num, trim0, mmss, field, input, select, textarea, topbar, readout, empty, toast, go, bindDraft, clone, fmtDate, parseNum } from './ui.js';
import { pourChart } from './charts.js';
import { METHODS, newRecipe, recipeWater, beanName, beanShort, waterName, recipeDiff, tastingsFor, tastingScore, tastingOverall, variantOf } from './model.js';
import { shareLink } from './link.js';
import { tr } from './i18n.js';

const ratioTxt = (r) => (r ? `1:${trim0(r, 2)}` : '–');

export function list(el) {
  const rs = [...db.recipes].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  el.innerHTML = `${topbar('Recipes', { actions: `<a class="btn ${rs.length ? 'primary' : ''}" href="#/brew/new">New recipe</a>` })}
  ${rs.length ? `<ul class="rows">${rs.map((r) => {
    const w = recipeWater(r);
    const n = tastingsFor('recipeId', r.id).length;
    return `<li><a class="row" href="#/brew/${r.id}">
      <div class="row-main"><span class="row-title">${esc(r.name || r.method)}</span>
      <span class="row-meta"><span>${esc(r.method)}</span><span>${num(r.dose, 1)} g</span><span>${ratioTxt(r.ratio)}</span><span>${num(w)} g</span>${r.temp ? `<span>${r.temp} °C</span>` : ''}</span>
      ${r.beanId || r.parentId || n ? `<span class="row-sub">${[r.beanId && esc(beanShort(r.beanId)), r.parentId && `variant of ${esc(get('recipes', r.parentId)?.name || 'a recipe')}`, n && `${n} tasting${n > 1 ? 's' : ''}`].filter(Boolean).join(', ')}</span>` : ''}</div>
      <div class="row-side">${pourChart(r.pours, { total: w })}</div></a></li>`;
  }).join('')}</ul>` : empty('Brew a cup first, set things up later. This V60 recipe is ready to go, and the timer tells you when and how much to pour.', '<a class="btn primary big" href="#/brew/try">Try a V60 brew</a>')}
  ${rs.length ? '' : `<div class="empty second"><p>No coffee at hand? Look around with a few example coffees, recipes and tastings. You can remove them in Settings.</p><button type="button" class="btn" data-act="load-examples">Load example data</button></div>`}`;
}

// ---------------- A first brew, before anything is set up ----------------
// The recipe lives only on these screens until you choose to keep it.
const starter = () => ({ ...newRecipe(), name: tr('First V60'), grind: tr('Medium-fine') });
let kept = ''; // the recipe saved from this try, so going back and choosing again doesn't make a second one

export function tryBrew(el) {
  const r = starter(), W = recipeWater(r);
  el.innerHTML = `${topbar('Try a V60 brew', { back: '#/brew' })}
  <div class="pad">
    ${readout([[trim0(r.dose, 1), 'g coffee'], [num(W), 'g water'], [r.temp, '°C'], [mmss(r.targetTime), 'brew time']])}
    <ol class="steps">
      <li>Grind ${trim0(r.dose, 1)} g of coffee medium-fine, about as coarse as table salt.</li>
      <li>Heat the water to ${r.temp} °C. No thermometer? Let it boil, then wait about a minute.</li>
      <li>Rinse the filter, add the coffee, put the V60 on your scale and set it to zero.</li>
    </ol>
    <div class="actions-row"><a class="btn primary big" href="#/brew/try/brew">Start brewing</a></div>
    <p class="hint">Nothing is saved unless you choose to keep it afterwards.</p>
    <h2>Pours</h2>
    ${poursTable(r.pours)}${pourChart(r.pours, { w: 360, h: 150, total: W, end: r.targetTime, axes: true })}
  </div>`;
}

export function tryTimer(el) {
  kept = '';
  return runTimer(el, starter(), { back: '#/brew/try', finish: (s) => `#/brew/try/done${s ? `?time=${s}` : ''}` });
}

export function tryDone(el, q = {}) {
  const time = parseInt(q.time, 10) || 0;
  el.innerHTML = `${topbar('How was it?', { back: '#/brew' })}
  <div class="pad">
    <p class="lede">${time ? `Your brew took ${mmss(time)}.` : 'Enjoy your cup.'}</p>
    <p>Log how it tasted and Considra can suggest what to change next time. Or keep the recipe and come back to it later.</p>
    <div class="actions-row"><button type="button" class="btn primary big" data-act="try-taste">Log how it tasted</button><button type="button" class="btn big" data-act="try-keep">Keep the recipe</button></div>
    <p class="hint">Both save “First V60” to your recipes. You can change anything in it.</p>
    <p><a href="#/brew">Leave without saving</a></p>
  </div>`;
  const keep = () => { if (!get('recipes', kept)) kept = upsert('recipes', starter()).id; return kept; };
  el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'try-taste') go(`#/taste/new?recipe=${keep()}${time ? `&time=${time}` : ''}`);
    if (a === 'try-keep') { const id = keep(); toast('Recipe saved'); go(`#/brew/${id}`); }
  });
}

export function detail(el, id) {
  const r = get('recipes', id);
  if (!r) return notFound(el);
  const s = { dose: r.dose, ratio: r.ratio }; // what-if scaling, not saved until you ask
  const parent = r.parentId ? get('recipes', r.parentId) : null;
  const kids = db.recipes.filter((x) => x.parentId === r.id);
  const ts = tastingsFor('recipeId', r.id);

  const scaled = () => {
    const w0 = recipeWater(r), w1 = (s.dose > 0 && s.ratio > 0) ? s.dose * s.ratio : w0;
    const f = w0 ? w1 / w0 : 1;
    return { w: w1, f, pours: (r.pours || []).map((p) => ({ ...p, to: Math.round(p.to * f) })).sort((a, b) => a.t - b.t) };
  };
  const live = () => {
    const sc = scaled();
    const changed = (s.dose !== r.dose || s.ratio !== r.ratio) && s.dose > 0 && s.ratio > 0;
    el.querySelector('[data-live=readout]').innerHTML = readout([
      [num(s.dose, 1), 'g coffee'], [s.ratio ? `1:${trim0(s.ratio, 1)}` : '–', 'ratio'], [num(sc.w), 'g water'], r.temp ? [r.temp, '°C'] : null,
    ]);
    el.querySelector('[data-live=pours]').innerHTML = poursTable(sc.pours) + pourChart(sc.pours, { w: 360, h: 150, total: sc.w, end: r.targetTime, axes: true });
    el.querySelector('[data-live=scaled]').hidden = !changed;
  };

  el.innerHTML = `${topbar(r.name || r.method, { back: '#/brew', actions: `<a class="btn" href="#/brew/${r.id}/edit">Edit</a>` })}
  <div class="pad">
    <div data-live="readout"></div>
    <div class="actions-row"><a class="btn primary big" href="#/brew/${r.id}/brew">Start brewing</a><a class="btn big" href="#/taste/new?recipe=${r.id}">Log a tasting</a></div>
    <details class="tool"><summary>Scale or try a different ratio</summary>
      <div class="grid2">${field('Coffee', input('dose', s.dose, { type: 'number', unit: 'g' }))}${field('Ratio', input('ratio', s.ratio, { type: 'number', unit: '1:x' }))}</div>
      <div data-live="scaled" hidden><p class="hint">The numbers on this screen now use the values above. The saved recipe hasn't changed.</p><button type="button" class="btn" data-act="save-variant">Save these numbers as a variant</button></div>
    </details>
    <h2>Pours</h2>
    <div data-live="pours"></div>
    <dl class="facts">
      ${fact('Method', esc(r.method))}
      ${fact('Grind', esc([r.grinder, r.grind].filter(Boolean).join(', ')))}
      ${fact('Filter', esc(r.filter))}
      ${fact('Target time', r.targetTime ? mmss(r.targetTime) : '')}
      ${fact('Water', r.waterId ? `<a href="#/water/${r.waterId}">${esc(waterName(r.waterId))}</a>` : '')}
      ${fact('Coffee', r.beanId ? `<a href="#/beans/${r.beanId}">${esc(beanName(r.beanId))}</a>` : '')}
    </dl>
    ${r.notes ? `<p class="notes">${esc(r.notes)}</p>` : ''}
    ${parent ? `<h2>Changes from <a href="#/brew/${parent.id}">${esc(parent.name || parent.method)}</a></h2>${diffList(recipeDiff(parent, r))}` : ''}
    ${kids.length ? `<h2>Variants</h2><ul class="rows compact">${kids.map((k) => `<li><a class="row" href="#/brew/${k.id}"><div class="row-main"><span class="row-title">${esc(k.name)}</span><span class="row-sub">${esc(recipeDiff(r, k).map((d) => `${tr(d[0])} ${tr(d[2])}`).join(', ') || 'no changes yet')}</span></div></a></li>`).join('')}</ul>` : ''}
    ${ts.length ? `<h2>Tastings</h2><ul class="rows compact">${ts.map((t) => `<li><a class="row" href="#/taste/${t.id}"><div class="row-main"><span class="row-title">${esc(fmtDate(t.date))}</span><span class="row-sub">${esc(beanName(t.beanId) || '')}</span></div><div class="row-side score">${tastingScore(t) ?? (tastingOverall(t) ? `${tastingOverall(t)}/9` : '')}</div></a></li>`).join('')}</ul>` : ''}
    <div class="actions-row end"><button type="button" class="btn" data-act="share-link">Share recipe</button><button type="button" class="btn" data-act="variant">Make a variant</button><button type="button" class="btn danger" data-act="delete">Delete</button></div>
  </div>`;
  live();
  bindDraft(el, s, (path) => { if (path === 'dose' || path === 'ratio') live(); });
  el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'share-link') shareLink(r, 'recipe');
    if (a === 'variant') { const v = upsert('recipes', variantOf(r)); go(`#/brew/${v.id}/edit`); }
    if (a === 'save-variant') { const v = upsert('recipes', variantOf(r, { dose: s.dose, ratio: s.ratio })); toast(`Saved as ${v.name}`); go(`#/brew/${v.id}`); }
    if (a === 'delete' && confirm(`Delete "${r.name || r.method}"? Tastings keep their notes but lose the link to this recipe.`)) { remove('recipes', r.id); go('#/brew'); }
  });
}

const fact = (k, v) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '');
const diffList = (d) => (d.length ? `<ul class="diff">${d.map(([k, a, b]) => `<li><span>${esc(k)}</span><s>${esc(a)}</s><b>${esc(b)}</b></li>`).join('')}</ul>` : '<p class="hint">Same as the original so far.</p>');

function poursTable(pours) {
  let prev = 0;
  return `<div class="table-wrap"><table class="pours"><thead><tr><th>Time</th><th>Pour to</th><th>This pour</th><th><span class="sr-only">Note</span></th></tr></thead><tbody>${pours.map((p) => { const d = p.to - prev; prev = p.to; return `<tr><td>${mmss(p.t)}</td><td><b>${num(p.to)} g</b></td><td>+${num(d)} g</td><td class="muted">${esc(p.note || '')}</td></tr>`; }).join('')}</tbody></table></div>`;
}

export function edit(el, id, params = {}) {
  const orig = id ? get('recipes', id) : null;
  if (id && !orig) return notFound(el);
  const d = orig ? clone(orig) : newRecipe();
  if (!orig && params.bean) d.beanId = params.bean;
  d._water = recipeWater(d);
  const gen = { pattern: 'even', bloomX: 3, bloomT: 45, n: 4, interval: 20 };

  const beans = [['', 'None'], ...db.beans.filter((b) => !b.archived || b.id === d.beanId).map((b) => [b.id, [b.roaster, b.name].filter(Boolean).join(' – ') || 'Unnamed'])];
  const waters = [['', 'None'], ...db.waters.map((w) => [w.id, w.name || 'Water'])];

  el.innerHTML = `${topbar(orig ? 'Edit recipe' : 'New recipe', { back: orig ? `#/brew/${orig.id}` : '#/brew', actions: '<button type="button" class="btn primary" data-act="save">Save</button>' })}
  <form class="pad form" onsubmit="return false">
    ${field('Name', input('name', d.name, { placeholder: 'e.g. Daily V60' }))}
    <div class="grid2">${field('Method', select('method', d.method, METHODS.map((m) => [m, m])))}${field('Temperature', input('temp', d.temp, { type: 'number', unit: '°C' }))}</div>
    <div class="grid3">${field('Coffee', input('dose', d.dose, { type: 'number', unit: 'g' }))}${field('Ratio', input('ratio', d.ratio, { type: 'number', unit: '1:x' }))}${field('Water', input('_water', d._water && Math.round(d._water), { type: 'number', unit: 'g' }))}</div>
    <div class="grid2">${field('Grinder', input('grinder', d.grinder, { placeholder: 'e.g. Comandante' }))}${field('Grind setting', input('grind', d.grind, { placeholder: 'e.g. 24 clicks' }), 'A plain number lets the app suggest finer or coarser settings.')}</div>
    <div class="grid2">${field('Filter', input('filter', d.filter, { placeholder: 'e.g. Sibarist Fast' }))}${field('Target time', input('targetTime', mmss(d.targetTime).replace('–', ''), { kind: 'time', placeholder: 'm:ss', inputmode: 'decimal' }), 'Type 3.15 or 3:15, or seconds.')}</div>
    <div class="grid2">${field('Coffee beans', select('beanId', d.beanId, beans))}${field('Water recipe', select('waterId', d.waterId, waters))}</div>
    <h2>Pours</h2>
    <p class="hint">Times are from the start of the brew: type 1.30 or 1:30, or seconds. Weights are what the scale should read after each pour.</p>
    <div data-live="pours"></div>
    <details class="tool"><summary>Generate a pour schedule</summary>
      ${field('Pattern', select('_gen.pattern', gen.pattern, [['even', 'Bloom, then equal pours'], ['46', '4:6 method (Kasuya)'], ['single', 'Bloom, then one pour']]))}
      <div class="grid2" data-gen="even">${field('Bloom water', input('_gen.bloomX', gen.bloomX, { type: 'number', unit: '× dose' }))}${field('Bloom time', input('_gen.bloomT', gen.bloomT, { type: 'number', unit: 's' }))}</div>
      <div class="grid2" data-gen="even">${field('Pours after bloom', input('_gen.n', gen.n, { type: 'number' }))}${field('Every', input('_gen.interval', gen.interval, { type: 'number', unit: 's' }))}</div>
      <button type="button" class="btn" data-act="generate">Replace pours</button>
    </details>
    ${field('Notes', textarea('notes', d.notes, 'Swirls, stirs, kettle, anything you want to remember'))}
  </form>`;
  d._gen = gen;

  const renderPours = () => {
    const ps = d.pours || [];
    const last = ps.length ? Math.max(...ps.map((p) => p.to || 0)) : 0;
    const total = recipeWater(d);
    const off = total && last && Math.abs(last - total) >= 1;
    el.querySelector('[data-live=pours]').innerHTML = `<div class="pour-edit">${ps.map((p, i) => `<div class="pour-row">
        <span class="with-unit">${`<input type="text" inputmode="decimal" data-bind="pours.${i}.t" data-type="time" value="${esc(mmss(p.t))}" aria-label="Time of pour ${i + 1}">`}</span>
        <span class="with-unit"><input type="text" inputmode="decimal" data-bind="pours.${i}.to" data-type="num" value="${esc(p.to ?? '')}" aria-label="Scale reading after pour ${i + 1}"><span class="unit">g</span></span>
        <input type="text" data-bind="pours.${i}.note" data-type="str" value="${esc(p.note || '')}" placeholder="Note" aria-label="Note for pour ${i + 1}">
        <button type="button" class="icon-btn" data-act="del-pour" data-i="${i}" aria-label="Remove pour ${i + 1}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>`).join('')}</div>
      <div class="actions-row"><button type="button" class="btn" data-act="add-pour">Add a pour</button></div>
      ${off ? `<p class="warn">The last pour ends at ${num(last)} g but the recipe totals ${num(total)} g. <button type="button" class="link" data-act="fit">Scale the pours to ${num(total)} g</button></p>` : ''}`;
  };
  renderPours();
  const sync = (k) => {
    if (k === '_water' && d.dose > 0 && d._water > 0) { d.ratio = +(d._water / d.dose).toFixed(2); el.querySelector('[data-bind="ratio"]').value = d.ratio; }
    if (k === 'dose' || k === 'ratio') { const w = recipeWater(d); d._water = w; el.querySelector('[data-bind="_water"]').value = w ? Math.round(w) : ''; }
    if (['_water', 'dose', 'ratio'].includes(k) || k.startsWith('pours.') && k.endsWith('.to')) {
      // refresh only the warning, so the field being typed in keeps focus
      const ps = d.pours || [], last = ps.length ? Math.max(...ps.map((p) => p.to || 0)) : 0, total = recipeWater(d);
      const box = el.querySelector('[data-live=pours]');
      const warn = box.querySelector('.warn');
      const off = total && last && Math.abs(last - total) >= 1;
      if (off && !warn) box.insertAdjacentHTML('beforeend', `<p class="warn"></p>`);
      if (!off && warn) warn.remove();
      if (off) box.querySelector('.warn').innerHTML = `The last pour ends at ${num(last)} g but the recipe totals ${num(total)} g. <button type="button" class="link" data-act="fit">Scale the pours to ${num(total)} g</button>`;
    }
    if (k === '_gen.pattern') el.querySelectorAll('[data-gen]').forEach((x) => (x.hidden = gen.pattern === '46'));
  };
  bindDraft(el, d, sync);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'add-pour') { const ps = d.pours || (d.pours = []); const lp = ps.at(-1); ps.push({ t: lp ? lp.t + 20 : 0, to: recipeWater(d) ? Math.round(recipeWater(d)) : (lp?.to || 0) }); renderPours(); }
    if (a === 'del-pour') { d.pours.splice(+b.dataset.i, 1); renderPours(); }
    if (a === 'fit') { const last = Math.max(...d.pours.map((p) => p.to || 0)); const f = recipeWater(d) / last; d.pours = d.pours.map((p) => ({ ...p, to: Math.round(p.to * f) })); renderPours(); }
    if (a === 'generate') { d.pours = generate(d, gen); renderPours(); toast('Pours replaced'); }
    if (a === 'save') {
      if (!(d.dose > 0) || !(d.ratio > 0)) { toast('Enter a coffee dose and a ratio first'); return; }
      const out = clone(d); delete out._water; delete out._gen;
      out.pours = (out.pours || []).filter((p) => p.to > 0 && p.t != null).sort((a, b) => a.t - b.t);
      const saved = upsert('recipes', out);
      toast('Recipe saved'); go(`#/brew/${saved.id}`);
    }
  });
}

function generate(d, g) {
  const W = recipeWater(d) || 250, dose = d.dose || 15;
  if (g.pattern === '46') {
    const n = 5, step = 45; // 2 pours for the 40 %, 3 for the 60 %
    return Array.from({ length: n }, (_, i) => ({ t: i * step, to: Math.round(((i + 1) / n) * W), note: i === 0 ? 'Bloom' : i < 2 ? 'Balance' : 'Strength' }));
  }
  const bloom = Math.min(W, Math.round(dose * (parseNum(g.bloomX) || 2)));
  const bt = parseNum(g.bloomT) ?? 45;
  const n = g.pattern === 'single' ? 1 : Math.max(1, Math.round(parseNum(g.n) || 3));
  const iv = parseNum(g.interval) ?? 20;
  const out = [{ t: 0, to: bloom, note: 'Bloom' }];
  for (let i = 1; i <= n; i++) out.push({ t: bt + (i - 1) * iv, to: Math.round(bloom + ((W - bloom) * i) / n) });
  return out;
}

// ---------------- Brew timer ----------------
export function timer(el, id) {
  const r = get('recipes', id);
  if (!r) return notFound(el);
  return runTimer(el, r, { back: `#/brew/${r.id}`, finish: (s) => `#/taste/new?recipe=${r.id}${s ? `&time=${s}` : ''}` });
}

function runTimer(el, r, { back, finish }) {
  const pours = [...(r.pours || [])].sort((a, b) => a.t - b.t);
  const W = recipeWater(r);
  const end = Math.max(r.targetTime || 0, (pours.at(-1)?.t || 0) + 30);
  let running = false, t0 = 0, acc = 0, raf = 0, lastIdx = -2, wake = null;

  el.classList.add('timer-screen');
  el.innerHTML = `${topbar(r.name || r.method, { back })}
  <div class="timer">
    <div class="t-elapsed" data-live="elapsed">0:00</div>
    <div class="t-now"><span data-live="verb">Get ready</span><b data-live="target">${pours[0] ? `${num(pours[0].to)} g` : ''}</b></div>
    <p class="sr-only" role="status" data-live="say"></p>
    <div class="t-next" data-live="next"></div>
    <div class="t-bar"><span data-live="bar"></span>${pours.map((p) => `<i style="left:${(100 * p.t) / end}%"></i>`).join('')}</div>
    <ol class="ladder">${pours.map((p, i) => `<li data-i="${i}"><span class="l-time">${mmss(p.t)}</span><span class="l-to">${num(p.to)} g</span><span class="l-note">${esc(p.note || '')}</span></li>`).join('')}<li data-i="${pours.length}"><span class="l-time">${mmss(r.targetTime || end)}</span><span class="l-to">Done</span><span class="l-note">${W ? `${num(W)} g total` : ''}</span></li></ol>
    <div class="t-controls" data-ctx="timer"><button type="button" class="btn" data-act="reset">Reset</button><button type="button" class="btn primary huge" data-act="toggle">Start</button><button type="button" class="btn" data-act="finish">Finish</button></div>
    <p class="hint center">The phone buzzes at each pour and the screen stays on while the timer runs.</p>
  </div>`;
  const $ = (k) => el.querySelector(`[data-live=${k}]`);
  const elapsed = () => acc + (running ? (performance.now() - t0) / 1000 : 0);
  const draw = () => {
    const e = elapsed();
    $('elapsed').textContent = mmss(Math.floor(e));
    let i = -1;
    pours.forEach((p, k) => { if (p.t <= e + 0.05) i = k; });
    const started = running || acc > 0;
    if (!started) i = -1;
    const nextP = pours[i + 1];
    if (!started) { $('verb').textContent = pours[0]?.note === 'Bloom' ? 'Bloom to' : 'Pour to'; $('target').textContent = pours[0] ? `${num(pours[0].to)} g` : ''; }
    else if (i >= 0 && i < pours.length) {
      const last = i === pours.length - 1 && e > pours[i].t + 15;
      $('verb').textContent = last ? 'Let it drain' : pours[i].note === 'Bloom' ? 'Bloom to' : 'Pour to';
      $('target').textContent = last ? (r.targetTime ? `by ${mmss(r.targetTime)}` : '') : `${num(pours[i].to)} g`;
    }
    $('next').textContent = started && nextP ? `Next: ${num(nextP.to)} g at ${mmss(nextP.t)}, in ${mmss(Math.ceil(nextP.t - e))}` : started && r.targetTime && e < r.targetTime ? `Aim to finish by ${mmss(r.targetTime)}` : '';
    $('bar').style.width = `${Math.min(100, (100 * e) / end)}%`;
    if (i !== lastIdx) {
      if (running && lastIdx > -2 && i > lastIdx) { try { navigator.vibrate?.([120, 60, 120]); } catch {} if (!matchMedia('(prefers-reduced-motion: reduce)').matches) el.querySelector('.t-now').animate?.([{ opacity: 0.35 }, { opacity: 1 }], { duration: 400 }); }
      // screen readers hear each new step once, not every frame
      if (started && i >= 0) $('say').textContent = `${$('verb').textContent} ${$('target').textContent}`;
      lastIdx = i;
      el.querySelectorAll('.ladder li').forEach((li) => { const k = +li.dataset.i; li.className = k < i ? 'done' : k === i ? 'now' : ''; });
    }
    if (running) raf = requestAnimationFrame(draw);
  };
  const lock = async () => { try { wake = await navigator.wakeLock?.request('screen'); } catch {} };
  const unlock = () => { try { wake?.release(); } catch {} wake = null; };
  const onVis = () => { if (document.visibilityState === 'visible' && running) lock(); };
  document.addEventListener('visibilitychange', onVis);
  el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    const btn = el.querySelector('[data-act=toggle]');
    if (a === 'toggle') {
      if (running) { acc = elapsed(); running = false; cancelAnimationFrame(raf); btn.textContent = 'Resume'; unlock(); draw(); }
      else { t0 = performance.now(); running = true; btn.textContent = 'Pause'; lock(); if (lastIdx === -2) lastIdx = -1; draw(); }
    }
    if (a === 'reset') { running = false; acc = 0; lastIdx = -2; cancelAnimationFrame(raf); btn.textContent = 'Start'; unlock(); draw(); }
    if (a === 'finish') { const s = Math.round(elapsed()); running = false; cancelAnimationFrame(raf); unlock(); go(finish(s)); }
  });
  draw();
  return () => { running = false; cancelAnimationFrame(raf); unlock(); document.removeEventListener('visibilitychange', onVis); };
}

export function notFound(el) {
  el.innerHTML = `${topbar('Not found', { back: '#/brew' })}<div class="pad">${empty('This item no longer exists. It may have been deleted.')}</div>`;
}
