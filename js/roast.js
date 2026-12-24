// Home roasting, switched on in Settings: a log of roast batches, a roast timer, and a coffee for each
// batch (so brewing, tastings, rest days and Insights work on what you roasted, with no extra typing).
import { db, get, upsert, remove } from './store.js';
import { esc, num, trim0, mmss, field, input, select, textarea, topbar, readout, empty, toast, go, bindDraft, clone, fmtDate, today } from './ui.js';
import { PROCESSES, roastStats, tastingsFor, tastingScore } from './model.js';
import { notFound } from './brew.js';
import { datalists } from './catalog.js';

const DRAFT_KEY = 'considra.roastDraft'; // an unsaved new roast, so a reload in the middle of a roast loses nothing
// the green coffee: the same from batch to batch, so Roast again copies it
const GREEN = ['name', 'origin', 'region', 'producer', 'variety', 'process', 'altitude', 'screen', 'density'];
const SCALES = ['Agtron', 'Lightells', 'ColorTrack', 'DiFluid Omni', 'Tonino'];
const EVENTS = [['yellowTime', 'Yellow'], ['fcTime', 'First crack'], ['endTime', 'Drop']];

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const nextBatch = () => Math.max(0, ...db.roasts.map((r) => +r.batch || 0)) + 1;
const roastName = (r) => r.name || 'Unnamed coffee';
const pct = (v) => (v == null ? '' : `${trim0(v, 1)} %`);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function blank() {
  return { batch: nextBatch(), date: today(), name: '', origin: '', region: '', producer: '', variety: '', process: '', altitude: null, screen: '', density: null,
    green: null, roasted: null, preheat: null, charge: null, yellowTime: null, yellowTemp: null, fcTime: null, fcTemp: null, endTime: null, endTemp: null,
    steps: [], colour: null, colourScale: '', notes: '' };
}
const loadDraft = () => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch { return null; } };
const saveDraft = (d) => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch { /* storage full or off */ } };
const dropDraft = () => { try { localStorage.removeItem(DRAFT_KEY); } catch { /* storage off */ } };

// ---- list ----
export function list(el) {
  const rs = [...db.roasts].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (+b.batch || 0) - (+a.batch || 0));
  const draft = loadDraft();
  el.innerHTML = `${topbar('Roasts', { actions: '<a class="btn primary" href="#/roasts/new">New roast</a>' })}
  ${draft ? `<div class="pad"><a class="guide" href="#/roasts/new"><span class="row-main"><span class="row-title">Unsaved roast${draft.name ? `: ${esc(draft.name)}` : ''}</span><span class="row-sub">Batch ${esc(draft.batch)}${draft.timerStart && !draft.endTime ? ', timer running' : ''}. Tap to carry on.</span></span></a></div>` : ''}
  ${rs.length ? `<ul class="rows">${rs.map((r) => {
    const st = roastStats(r);
    const ts = r.beanId ? tastingsFor('beanId', r.beanId) : [];
    const sc = avg(ts.map(tastingScore).filter((x) => x != null));
    return `<li><a class="row" href="#/roasts/${r.id}"><span class="batch-no" aria-label="Batch ${esc(r.batch)}">#${esc(r.batch)}</span><div class="row-main"><span class="row-title">${esc(roastName(r))}</span>
      <span class="row-meta">${[r.date ? fmtDate(r.date) : '', r.origin, r.process].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('')}</span>
      <span class="row-sub">${[st.duration != null ? `${mmss(st.duration)} roast` : '', st.dtr != null ? `${pct(st.dtr)} development` : '', st.loss != null ? `${pct(st.loss)} loss` : '', ts.length ? plural(ts.length, 'tasting') : ''].filter(Boolean).join(', ')}</span></div>
      <div class="row-side score">${sc != null ? sc.toFixed(1) : ''}</div></a></li>`;
  }).join('')}</ul>` : draft ? '' : empty('Log each batch you roast: the green coffee, its weights, times and temperatures. The roast timer records yellowing, first crack and the drop as they happen, and every batch becomes a coffee you can brew and taste.', '<a class="btn primary" href="#/roasts/new">New roast</a>')}`;
}

// ---- detail ----
export function detail(el, id) {
  const r = get('roasts', id);
  if (!r) return notFound(el);
  const st = roastStats(r);
  const bean = r.beanId ? get('beans', r.beanId) : null;
  const ts = bean ? tastingsFor('beanId', bean.id) : [];
  const sc = avg(ts.map(tastingScore).filter((x) => x != null));
  const at = (t, temp) => [t != null ? mmss(t) : '', temp != null ? `${trim0(temp, 1)} °C` : ''].filter(Boolean).join(' at ');
  const fact = (k, v, ctx = '') => (v ? `<div><dt>${k}</dt><dd${ctx ? ` data-ctx="${ctx}"` : ''}>${esc(v)}</dd></div>` : '');
  const steps = [...(r.steps || [])].sort((a, b) => a.t - b.t);
  el.innerHTML = `${topbar(roastName(r), { back: '#/roasts', actions: `<a class="btn" href="#/roasts/${r.id}/edit">Edit</a>` })}
  <div class="pad">
    <p class="lede">Batch ${esc(r.batch)}${r.date ? `, roasted ${esc(fmtDate(r.date))}` : ''}</p>
    ${readout([st.duration != null ? [mmss(st.duration), 'roast time'] : null, st.dtr != null ? [`${trim0(st.dtr, 1)}%`, 'development'] : null, st.loss != null ? [`${trim0(st.loss, 1)}%`, 'weight loss'] : null, sc != null ? [sc.toFixed(1), 'average score'] : null])}
    <div class="actions-row">${bean ? `<a class="btn primary big" href="#/taste/new?bean=${bean.id}">Log a tasting</a>` : ''}<a class="btn big" href="#/roasts/new?from=${r.id}">Roast again</a></div>
    ${phaseBar(st)}
    ${curve(r)}
    <h2>Roast</h2>
    <dl class="facts">
      ${fact('Preheat', r.preheat != null ? `${trim0(r.preheat, 1)} °C` : '')}${fact('Charge', r.charge != null ? `${trim0(r.charge, 1)} °C` : '')}
      ${fact('Yellow', at(r.yellowTime, r.yellowTemp))}${fact('First crack', at(r.fcTime, r.fcTemp))}${fact('Drop', at(r.endTime, r.endTemp))}
      ${fact('Development', st.dev != null ? `${mmss(st.dev)}, ${pct(st.dtr)} of the roast` : '')}
      ${fact('Weights', r.green ? `${num(r.green)} g green${r.roasted ? `, ${num(r.roasted)} g roasted` : ''}` : '')}
      ${fact('Colour', r.colour != null ? `${trim0(r.colour, 1)}${r.colourScale ? ` ${r.colourScale}` : ''}` : '')}
    </dl>
    ${steps.length ? `<h3 class="sub-h">Set temperature</h3><div class="table-wrap"><table class="pours"><thead><tr><th>Time</th><th>Set to</th><th><span class="sr-only">Note</span></th></tr></thead><tbody>${steps.map((s) => `<tr><td>${mmss(s.t)}</td><td><b>${trim0(s.set, 1)}</b> °C</td><td>${esc(s.note || '')}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <h2>Green coffee</h2>
    <dl class="facts">
      ${fact('Origin', [r.origin, r.region].filter(Boolean).join(', '))}${fact('Farm or producer', r.producer)}${fact('Variety', r.variety)}${fact('Process', r.process, 'process')}
      ${fact('Altitude', r.altitude ? `${num(r.altitude)} m` : '')}${fact('Screen size', r.screen)}${fact('Density', r.density ? `${num(r.density)} g/L` : '')}
    </dl>
    ${r.notes ? `<p class="notes">${esc(r.notes)}</p>` : ''}
    <h2>Its coffee</h2>
    ${bean ? `<ul class="rows compact"><li><a class="row" href="#/beans/${bean.id}"><div class="row-main"><span class="row-title">${esc(bean.name)}</span><span class="row-sub">${ts.length ? `${plural(ts.length, 'tasting')}${sc != null ? `, average ${sc.toFixed(1)}` : ''}` : 'Not tasted yet'}</span></div></a></li></ul>` : '<p class="hint">This batch’s coffee was deleted. Saving the roast again makes a new one.</p>'}
    <div class="actions-row end"><button type="button" class="btn danger" data-act="delete">Delete</button></div>
  </div>`;
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-act]')?.dataset.act !== 'delete') return;
    if (!confirm(`Delete batch ${r.batch}? Its coffee and that coffee's tastings stay.`)) return;
    remove('roasts', r.id); toast('Roast deleted'); go('#/roasts');
  });
}

// Drying, Maillard and development as one bar: start, yellowing, first crack, drop
function phaseBar(st) {
  const end = st.duration;
  if (!(end > 0)) return '';
  const y = st.drying, fc = st.dev != null ? end - st.dev : null;
  const cuts = [[0, 'start'], ...(y != null ? [[y, 'yellow']] : []), ...(fc != null ? [[fc, 'fc']] : []), [end, 'end']];
  if (cuts.length < 3) return '';
  const name = (a, b) => ({ 'start-yellow': 'Drying', 'yellow-fc': 'Maillard', 'fc-end': 'Development', 'start-fc': 'Before first crack', 'yellow-end': 'After yellowing' }[`${a}-${b}`]);
  const segs = cuts.slice(1).map(([t, k], i) => ({ name: name(cuts[i][1], k), d: t - cuts[i][0], cls: `ph-${k}` }));
  return `<section class="phases" aria-label="Roast phases"><div class="phase-bar">${segs.map((s) => `<span class="${s.cls}" style="flex-grow:${s.d}"></span>`).join('')}</div>
    <ul class="phase-key" data-ctx="phase">${segs.map((s) => `<li><i class="key ${s.cls}"></i><span>${s.name}</span><b>${mmss(s.d)}</b><span>${trim0((100 * s.d) / end, 0)} %</span></li>`).join('')}</ul></section>`;
}

// The bean temperatures you noted, against time, with the set temperature as steps
function curve(r) {
  const pts = [['Yellow', r.yellowTime, r.yellowTemp], ['First crack', r.fcTime, r.fcTemp], ['Drop', r.endTime, r.endTemp]].filter(([, t, v]) => t != null && v != null);
  const steps = [...(r.steps || [])].filter((s) => s.t != null && s.set != null).sort((a, b) => a.t - b.t);
  if (pts.length < 2) return '';
  const W = 360, H = 190, L = 40, R = 12, T = 14, B = 28;
  const tMax = Math.max(r.endTime || 0, ...pts.map((p) => p[1]), ...steps.map((s) => s.t)) || 1;
  const temps = [...pts.map((p) => p[2]), ...steps.map((s) => s.set), ...(r.charge != null ? [r.charge] : [])];
  const lo = Math.floor((Math.min(...temps) - 10) / 20) * 20, hi = Math.ceil((Math.max(...temps) + 10) / 20) * 20;
  const x = (t) => L + ((W - L - R) * t) / tMax, yy = (v) => T + ((H - T - B) * (hi - v)) / (hi - lo);
  const every = tMax > 900 ? 180 : tMax > 480 ? 120 : 60;
  const xt = []; for (let t = 0; t <= tMax + 1; t += every) xt.push(t);
  const yt = []; for (let v = lo; v <= hi; v += hi - lo > 120 ? 40 : 20) yt.push(v);
  const setPath = steps.length ? steps.map((s, i) => `${i ? 'H' : 'M'}${x(s.t).toFixed(1)} ${i ? '' : yy(s.set).toFixed(1)}${i ? `V${yy(s.set).toFixed(1)}` : ''}`).join(' ').replace(/ +/g, ' ') + ` H${x(tMax).toFixed(1)}` : '';
  const desc = `Bean temperature: ${pts.map(([n, t, v]) => `${n.toLowerCase()} ${trim0(v, 0)} °C at ${mmss(t)}`).join(', ')}${r.charge != null ? `; charged at ${trim0(r.charge, 0)} °C` : ''}${steps.length ? `; set temperature ${steps.map((s) => `${trim0(s.set, 0)} °C from ${mmss(s.t)}`).join(', ')}` : ''}.`;
  return `<section class="chart-block"><div class="chart-head"><h2>Roast curve</h2></div>
  <p class="chart-sub">From the temperatures you noted, so only a sketch: the beans dip after the charge before they climb to yellowing.</p>
  <svg class="roast-curve" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(desc)}">
    ${yt.map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${yy(v)}" y2="${yy(v)}"/><text class="tick" x="${L - 6}" y="${yy(v) + 4}" text-anchor="end">${v}</text>`).join('')}
    ${xt.map((t) => `<text class="tick" x="${x(t)}" y="${H - 8}" text-anchor="middle">${Math.round(t / 60)}</text>`).join('')}
    <text class="tick" x="${W - R}" y="${H - 8}" text-anchor="end">min</text>
    ${setPath ? `<path class="set-line" d="${setPath}"/>` : ''}
    ${r.charge != null ? `<circle class="charge-dot" cx="${x(0)}" cy="${yy(r.charge)}" r="4"/><text class="pt-label" x="${x(0) + 8}" y="${yy(r.charge) + 4}">Charge</text>` : ''}
    <polyline class="bean-line" points="${pts.map(([, t, v]) => `${x(t).toFixed(1)},${yy(v).toFixed(1)}`).join(' ')}"/>
    ${pts.map(([n, t, v]) => `<circle class="bean-dot" cx="${x(t).toFixed(1)}" cy="${yy(v).toFixed(1)}" r="4"/>${n === 'Drop' ? `<text class="pt-label" x="${(x(t) - 7).toFixed(1)}" y="${(yy(v) - 9).toFixed(1)}" text-anchor="end">${n}</text>` : `<text class="pt-label" x="${(x(t) + 8).toFixed(1)}" y="${(yy(v) + 16).toFixed(1)}">${n}</text>`}`).join('')}
  </svg>
  <div class="legend"><span><i class="key bean"></i>Bean temperature</span>${steps.length ? '<span><i class="key set"></i>Set temperature</span>' : ''}</div></section>`;
}

// ---- form ----
export function edit(el, id, q = {}) {
  const orig = id ? get('roasts', id) : null;
  if (id && !orig) return notFound(el);
  const from = !orig && q.from ? get('roasts', q.from) : null;
  let d, restored = false;
  if (orig) d = clone(orig);
  else if (from) {
    // Roast again: the same green coffee, and last time's settings as a start
    d = blank();
    for (const k of [...GREEN, 'green', 'preheat', 'charge']) d[k] = from[k] ?? d[k];
    d.steps = clone(from.steps || []);
  } else {
    const saved = loadDraft();
    d = saved || blank();
    restored = !!saved;
  }
  const isNew = !orig;
  const keep = () => { if (isNew) saveDraft(d); };
  let timer = null;

  const time = (bind, label) => field(label, input(bind, d[bind] != null ? mmss(d[bind]) : '', { kind: 'time', inputmode: 'decimal', placeholder: 'm:ss' }));
  const temp = (bind, label) => field(label, input(bind, d[bind], { type: 'number', unit: '°C' }));
  function render() {
    el.innerHTML = `${topbar(orig ? `Edit batch ${orig.batch}` : 'New roast', { back: orig ? `#/roasts/${orig.id}` : '#/roasts', actions: '<button type="button" class="btn primary" data-act="save">Save</button>' })}
    <form class="pad form" onsubmit="return false">
      ${restored ? '<p class="hint">Your unsaved roast is back. <button type="button" class="link" data-act="start-over">Start over</button></p>' : ''}
      ${!d.endTime ? `<button type="button" class="btn primary big roast-go" data-act="timer">${d.timerStart ? 'Back to the roast timer' : 'Start the roast timer'}</button>` : ''}
      <h2 class="form-h">Green coffee</h2>
      <div class="grid2">${field('Coffee', input('name', d.name, { placeholder: 'e.g. Ethiopia Guji' }))}${field('Country', input('origin', d.origin, { list: 'dl-countries' }))}</div>
      <div class="grid2">${field('Region', input('region', d.region))}${field('Farm or producer group', input('producer', d.producer))}</div>
      <div class="grid2">${field('Variety', input('variety', d.variety, { list: 'dl-varieties' }))}${field('Process', `<span data-ctx="process">${select('process', d.process, [['', '–'], ...PROCESSES.map((p) => [p, p])])}</span>`)}</div>
      <div class="grid3">${field('Altitude', input('altitude', d.altitude, { type: 'number', unit: 'm' }))}${field('Screen size', input('screen', d.screen, { placeholder: '17/18' }))}${field('Density', input('density', d.density, { type: 'number', unit: 'g/L' }))}</div>
      <h2 class="form-h">Batch</h2>
      <div class="grid2">${field('Batch', input('batch', d.batch, { type: 'number' }))}${field('Roast date', input('date', d.date, { type: 'date' }))}</div>
      <div class="grid2">${field('Green weight', input('green', d.green, { type: 'number', unit: 'g' }))}${field('Roasted weight', input('roasted', d.roasted, { type: 'number', unit: 'g' }))}</div>
      <h2 class="form-h">Roast</h2>
      <div class="grid2">${temp('preheat', 'Preheat')}${temp('charge', 'Charge temperature')}</div>
      <div class="grid2">${time('yellowTime', 'Yellow at')}${temp('yellowTemp', 'Yellow temperature')}</div>
      <div class="grid2">${time('fcTime', 'First crack at')}${temp('fcTemp', 'First crack temperature')}</div>
      <div class="grid2">${time('endTime', 'Drop at')}${temp('endTemp', 'Drop temperature')}</div>
      <p class="hint">Times count from the charge. Type 8.30 or 8:30.</p>
      <div data-live="derived"></div>
      <h3 class="sub-h">Set temperature</h3>
      <div data-live="steps"></div>
      <h2 class="form-h">Result</h2>
      <div class="grid2">${field('Roast colour', input('colour', d.colour, { type: 'number' }))}${field('Colour scale', input('colourScale', d.colourScale, { list: 'dl-scales', placeholder: 'e.g. Agtron' }))}</div>
      ${field('Notes', textarea('notes', d.notes, 'How it went, what to change next time'))}
      <p class="hint">Cupping notes go in tastings: saving this roast makes a coffee for the batch, and its tastings show here.</p>
    </form>`;
    el.querySelector('form').insertAdjacentHTML('beforeend', `${datalists(db.beans)}<datalist id="dl-scales">${SCALES.map((s) => `<option value="${s}">`).join('')}</datalist>`);
    renderSteps();
    derived();
  }
  function derived() {
    const st = roastStats(d);
    const box = el.querySelector('[data-live=derived]');
    if (!box) return;
    const bits = [st.loss != null ? [`${trim0(st.loss, 1)}%`, 'weight loss'] : null, st.duration != null ? [mmss(st.duration), 'roast time'] : null,
      st.dev != null ? [mmss(st.dev), 'development'] : null, st.dtr != null ? [`${trim0(st.dtr, 1)}%`, 'of the roast'] : null];
    box.innerHTML = bits.some(Boolean) ? readout(bits, 'small') : '';
  }
  function renderSteps() {
    const box = el.querySelector('[data-live=steps]');
    if (!box) return;
    const ss = d.steps || (d.steps = []);
    box.innerHTML = `${ss.length ? `<div class="pour-edit">${ss.map((s, i) => `<div class="pour-row">
        <input type="text" inputmode="decimal" data-bind="steps.${i}.t" data-type="time" value="${esc(s.t != null ? mmss(s.t) : '')}" aria-label="Time of change ${i + 1}" placeholder="m:ss">
        <span class="with-unit"><input type="text" inputmode="decimal" data-bind="steps.${i}.set" data-type="num" value="${esc(s.set ?? '')}" aria-label="Set temperature from change ${i + 1}"><span class="unit">°C</span></span>
        <input type="text" data-bind="steps.${i}.note" data-type="str" value="${esc(s.note || '')}" placeholder="Note" aria-label="Note for change ${i + 1}">
        <button type="button" class="icon-btn" data-act="del-step" data-i="${i}" aria-label="Remove change ${i + 1}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>`).join('')}</div>` : '<p class="hint">If you change the set temperature during the roast, note each change: when, and to what.</p>'}
      <div class="actions-row"><button type="button" class="btn" data-act="add-step">Add a change</button></div>`;
  }

  render();
  bindDraft(el, d, () => { derived(); keep(); });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    const a = b?.dataset.act;
    if (a === 'add-step') { const last = d.steps.at(-1); d.steps.push({ t: last ? last.t + 60 : 0, set: last?.set ?? d.preheat ?? null, note: '' }); renderSteps(); keep(); }
    if (a === 'del-step') { d.steps.splice(+b.dataset.i, 1); renderSteps(); keep(); }
    if (a === 'start-over') { dropDraft(); Object.assign(d, blank()); restored = false; render(); }
    if (a === 'timer') timer = openTimer(d, () => { keep(); render(); });
    if (a !== 'save') return;
    if (!d.name) return toast('Name the coffee you roasted');
    if (!(d.batch > 0)) return toast('Give the batch a number');
    if (d.green > 0 && d.roasted > 0 && d.roasted >= d.green) return toast('The roasted weight should be less than the green weight');
    if (d.fcTime != null && d.endTime != null && d.fcTime > d.endTime) return toast('First crack comes after the drop');
    if (d.yellowTime != null && d.fcTime != null && d.yellowTime > d.fcTime) return toast('Yellowing comes after first crack');
    const out = clone(d);
    delete out.timerStart;
    out.steps = (out.steps || []).filter((s) => s.t != null && s.set != null).sort((x, y) => x.t - y.t);
    const r = upsert('roasts', out);
    linkCoffee(r);
    if (isNew) dropDraft();
    toast(isNew ? 'Roast saved, with a coffee for this batch' : 'Roast saved');
    go(`#/roasts/${r.id}`);
  });
  return () => { timer?.close(); };
}

// The batch's coffee, made or brought up to date: brewing, tastings and rest days work on it as on any coffee
function linkCoffee(r) {
  const fields = { name: `${roastName(r)} #${r.batch}`, origin: r.origin || '', region: r.region || '', producer: r.producer || '', variety: r.variety || '', process: r.process || '', altitude: r.altitude ?? null, roastDate: r.date || '' };
  const b = r.beanId ? get('beans', r.beanId) : null;
  if (b) { Object.assign(b, fields); upsert('beans', b); return; }
  const nb = upsert('beans', { roaster: db.settings.roasterName || 'Home roast', roastLevel: '', frozenDate: '', thawDate: '', roasterNotes: '', notes: '', ...fields });
  r.beanId = nb.id;
  upsert('roasts', r);
}

// ---- the roast timer: full screen, tap the moments as they happen ----
function openTimer(d, onClose) {
  const dlg = document.createElement('dialog');
  dlg.className = 'roast-timer';
  dlg.setAttribute('aria-labelledby', 'rt-h');
  const elapsed = () => (d.timerStart ? Math.max(0, Math.floor((Date.now() - d.timerStart) / 1000)) : 0);
  let tick = 0, wake = null;
  const lock = async () => { try { wake = await navigator.wakeLock?.request('screen'); } catch { /* not allowed */ } };
  const unlock = () => { try { wake?.release(); } catch { /* gone */ } wake = null; };
  const buzz = () => { try { navigator.vibrate?.(80); } catch { /* no vibration */ } };
  const tempIn = (bind, label, v = d[bind]) => `<span class="with-unit"><input type="text" inputmode="decimal" data-bind="${bind}" data-type="num" value="${esc(v ?? '')}" aria-label="${esc(label)}"><span class="unit">°C</span></span>`;
  function draw() {
    const started = !!d.timerStart, dropped = d.endTime != null;
    const now = dropped ? d.endTime : elapsed();
    const st = roastStats({ ...d, endTime: now });
    const next = EVENTS.find(([k]) => d[k] == null);
    dlg.innerHTML = `<div class="rt-top"><h2 id="rt-h">Roast timer</h2><button type="button" class="btn" data-rt="close">${dropped ? 'Done' : 'Close'}</button></div>
      <div class="rt-time" data-live="rt-time">${mmss(now)}</div>
      <p class="rt-phase" data-live="rt-phase" data-ctx="phase">${phaseText(st, started, dropped, d)}</p>
      <div class="rt-big">${!started ? '<button type="button" class="btn primary huge" data-rt="charge">Charge</button>'
        : !dropped ? EVENTS.map(([k, label]) => `<button type="button" class="btn huge ${next && next[0] === k ? 'primary' : ''}" data-rt="${k}" ${d[k] != null ? 'disabled' : ''}>${label}</button>`).join('') : ''}</div>
      ${started && !dropped ? '<div class="actions-row"><button type="button" class="btn" data-rt="set">Set temperature changed</button><button type="button" class="btn" data-rt="undo">Undo</button></div>' : ''}
      <ol class="rt-log">
        <li><span>Charge</span><b>${started ? '0:00' : ''}</b>${tempIn('charge', 'Charge temperature')}</li>
        ${EVENTS.map(([k, label]) => (d[k] != null ? `<li><span>${label}</span><b>${mmss(d[k])}</b>${tempIn(k.replace('Time', 'Temp'), `${label} temperature`)}</li>` : '')).join('')}
        ${(d.steps || []).map((s, i) => `<li class="rt-step"><span>Set temperature</span><b>${s.t != null ? mmss(s.t) : ''}</b>${tempIn(`steps.${i}.set`, `Set temperature from ${s.t != null ? mmss(s.t) : 'this change'}`, s.set)}</li>`).join('')}
      </ol>
      <p class="hint">${!started ? 'Tap Charge as the beans go in, then each moment as it happens. Type temperatures whenever you have a hand free; the screen stays on.' : dropped ? 'Type the temperatures you noted, then Done. The roasted weight goes in the form.' : 'Typing a temperature doesn’t stop the clock.'}</p>`;
  }
  const phaseLive = () => {
    if (!d.timerStart || d.endTime != null) return;
    const now = elapsed();
    dlg.querySelector('[data-live=rt-time]').textContent = mmss(now);
    dlg.querySelector('[data-live=rt-phase]').innerHTML = phaseText(roastStats({ ...d, endTime: now }), true, false, d);
  };
  const history = [];
  dlg.addEventListener('click', (e) => {
    const a = e.target.closest('[data-rt]')?.dataset.rt;
    if (!a) return;
    if (a === 'close') { dlg.close(); return; }
    if (a === 'charge') { d.timerStart = Date.now(); history.length = 0; lock(); buzz(); }
    if (EVENTS.some(([k]) => k === a)) { d[a] = elapsed(); history.push(a); buzz(); if (a === 'endTime') unlock(); }
    if (a === 'set') { const last = (d.steps || []).at(-1); (d.steps ||= []).push({ t: elapsed(), set: last?.set ?? d.preheat ?? null, note: '' }); history.push('step'); buzz(); }
    if (a === 'undo') {
      const h = history.pop();
      if (h === 'step') d.steps.pop(); else if (h) d[h] = null; else { d.timerStart = null; unlock(); }
    }
    onClose && saveDraftSafe();
    draw();
  });
  const saveDraftSafe = () => { try { if (!d.id) localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch { /* storage off */ } };
  bindDraft(dlg, d, saveDraftSafe);
  dlg.addEventListener('close', () => { clearInterval(tick); unlock(); dlg.remove(); onClose(); });
  document.body.append(dlg);
  draw();
  dlg.showModal();
  if (d.timerStart && d.endTime == null) lock();
  tick = setInterval(phaseLive, 250);
  const onVis = () => { if (document.visibilityState === 'visible' && d.timerStart && d.endTime == null) lock(); };
  document.addEventListener('visibilitychange', onVis);
  dlg.addEventListener('close', () => document.removeEventListener('visibilitychange', onVis));
  return { close: () => { if (dlg.open) dlg.close(); } };
}

// what the roast is doing now, in words
function phaseText(st, started, dropped, d) {
  if (!started) return 'Ready when the beans go in.';
  if (dropped) return `Dropped at ${mmss(d.endTime)}${st.dev != null ? `: ${mmss(st.dev)} development, ${trim0(st.dtr, 1)} % of the roast` : ''}.`;
  if (d.fcTime != null) return `Development <b>${mmss(st.dev ?? 0)}</b>, ${trim0(st.dtr ?? 0, 1)} % of the roast so far`;
  if (d.yellowTime != null) return `Maillard, ${mmss(Math.max(0, (st.duration ?? 0) - d.yellowTime))} since yellowing`;
  return 'Drying';
}
