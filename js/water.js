// Water: recipes from targets or from salts, base waters, concentrates, and a GH/KH map.
import { db, get, upsert, remove, setSetting } from './store.js';
import { esc, num, trim0, field, input, select, textarea, topbar, readout, empty, toast, go, bindDraft, clone, scale, hooks } from './ui.js';
import { SALTS, IONS, ION_LABEL, UNITS, TARGETS, compose, toUnit, fromUnit, concMgPerMl, concPerMlPerL, ionsFromHardness, MM } from './chem.js';
import { scatter, dataTable } from './charts.js';
import { notFound } from './brew.js';

const unit = () => db.settings.unit || 'ppm';
const u = (ppm, d = null) => trim0(toUnit(ppm, unit()), d ?? (unit() === 'ppm' ? 0 : 1));
const uShort = () => UNITS[unit()].short;
const saltOpts = (role) => Object.entries(SALTS).filter(([, s]) => !role || s.role === role).map(([k, s]) => [k, `${s.label} (${s.formula})`]);
const grams = (g) => (g < 1 ? g.toFixed(3) : g < 10 ? g.toFixed(2) : g.toFixed(1));

function newWater() {
  return {
    name: '', volume: 1, mode: 'target', notes: '',
    base: { kind: 'distilled', fraction: 100, ions: {}, gh: null, kh: null, caShare: 70 },
    target: { gh: 80.7, kh: 40.1, caShare: 0, mgSalt: 'epsom', caSalt: 'cacl2', bufferSalt: 'nahco3' },
    salts: [{ salt: 'epsom', mgL: 80 }, { salt: 'nahco3', mgL: 30 }],
  };
}

// Turn concentrate rows into salt rows before composing
export function effective(w) {
  const v = w.volume > 0 ? w.volume : 1;
  const salts = (w.salts || []).map((s) => {
    if (s.conc) { const c = get('concentrates', s.conc); return c ? { salt: c.salt, mgL: (concMgPerMl(c) * (s.ml || 0)) / v } : null; }
    return s;
  }).filter(Boolean);
  const base = clone(w.base || { kind: 'distilled' });
  if (base.kind === 'hardness') base.ions = ionsFromHardness(base.gh, base.kh, base.caShare);
  return { ...w, salts, base };
}
export const composeWater = (w) => compose(effective(w));

function gkMap(points, w = 360, h = 230) {
  const pts = [
    ...TARGETS.map((t) => ({ x: toUnit(t.kh, unit()), y: toUnit(t.gh, unit()), cls: 'ref', tip: `${t.label}: GH ${u(t.gh)}, KH ${u(t.kh)} ${uShort()}` })),
    ...points,
  ];
  const max = (k) => Math.max(...pts.map((p) => p[k]));
  return scatter({
    points: pts, w, h,
    xLabel: `KH, alkalinity (${uShort()})`, yLabel: `GH, hardness (${uShort()})`,
    xDomain: [0, max('x') * 1.1], yDomain: [0, max('y') * 1.08],
    legend: `<div class="legend"><span><i class="key s1"></i>Your water</span><span><i class="key ref"></i>Barista Hustle recipes</span></div>`,
  }).svg;
}

export function list(el) {
  const ws = [...db.waters].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  const comps = ws.map((w) => ({ w, c: composeWater(w) }));
  el.innerHTML = `${topbar('Water', { actions: `<a class="btn primary" href="#/water/new">New water</a>` })}
  <div class="pad">
    <div class="unit-row"><span>Show hardness in</span>${scale('unit', unit(), Object.keys(UNITS), { labels: Object.values(UNITS).map((x) => x.short), required: true })}</div>
    ${ws.length ? `<ul class="rows">${comps.map(({ w, c }) => `<li><a class="row" href="#/water/${w.id}"><div class="row-main"><span class="row-title">${esc(w.name || 'Water')}</span>
      <span class="row-meta"><span>GH ${u(c.gh)}</span><span>KH ${u(c.kh)} ${uShort()}</span><span>${num(c.sum)} mg/L minerals</span></span>
      <span class="row-sub">${esc(c.salts.map((s) => SALTS[s.salt].label).join(', ') || 'No additions')}${w.base?.kind && w.base.kind !== 'distilled' ? ', on a base water' : ''}</span></div></a></li>`).join('')}</ul>`
      : empty('Build brew water from distilled water and a few salts. Pick a target hardness and alkalinity and the app works out the grams, or enter the salts you already use.', '<a class="btn primary" href="#/water/new">New water</a>')}
    <h2>Map</h2>
    ${gkMap(comps.map(({ w, c }, i) => ({ x: toUnit(c.kh, unit()), y: toUnit(c.gh, unit()), cls: 's1', label: comps.length <= 4 ? w.name || 'Water' : '', tip: `${w.name || 'Water'}: GH ${u(c.gh)}, KH ${u(c.kh)} ${uShort()}` })))}
    <h2>Concentrates</h2>
    <p class="hint">Stock solutions you dose with a pipette or syringe. The app converts grams to millilitres for you.</p>
    <ul class="rows compact">${db.concentrates.map((c) => { const p = concPerMlPerL(c); return `<li><a class="row" href="#/water/conc/${c.id}"><div class="row-main"><span class="row-title">${esc(c.name)}</span><span class="row-sub">${esc(SALTS[c.salt]?.label || c.salt)}, ${trim0(c.grams, 3)} g in ${num(c.volumeMl)} mL. 1 mL per litre adds ${p.gh > 0 ? `GH ${trim0(toUnit(p.gh, unit()), 2)}` : `KH ${trim0(toUnit(p.kh, unit()), 2)}`} ${uShort()}</span></div></a></li>`; }).join('')}</ul>
    <div class="actions-row"><a class="btn" href="#/water/conc/new">New concentrate</a></div>
  </div>`;
  const st = { unit: unit() };
  bindDraft(el, st, () => { setSetting('unit', st.unit || unit()); hooks.rerender(); });
}

export function edit(el, id) {
  const orig = id ? get('waters', id) : null;
  if (id && !orig) return notFound(el);
  const d = orig ? clone(orig) : newWater();
  d.base = { kind: 'distilled', fraction: 100, ions: {}, caShare: 70, ...d.base };
  d.target = { caShare: 0, mgSalt: 'epsom', caSalt: 'cacl2', bufferSalt: 'nahco3', ...d.target };
  // display-unit mirrors of hardness inputs
  const view = {
    tgh: +trim0(toUnit(d.target.gh || 0, unit()), 2), tkh: +trim0(toUnit(d.target.kh || 0, unit()), 2),
    bgh: d.base.gh != null ? +trim0(toUnit(d.base.gh, unit()), 2) : null, bkh: d.base.kh != null ? +trim0(toUnit(d.base.kh, unit()), 2) : null,
    preset: '',
  };
  d._v = view;

  const renderStatic = () => {
    el.innerHTML = `${topbar(orig ? (d.name || 'Water') : 'New water', { back: '#/water', actions: '<button type="button" class="btn primary" data-act="save">Save</button>' })}
    <form class="pad form" onsubmit="return false">
      <div class="grid2">${field('Name', input('name', d.name, { placeholder: 'e.g. Light Mg water' }))}${field('Batch size', input('volume', d.volume, { type: 'number', unit: 'L' }))}</div>
      <h2>Starting water</h2>
      ${field('Base', select('base.kind', d.base.kind, [['distilled', 'Distilled or reverse-osmosis water'], ['label', 'Bottled or tap water, from its label'], ['hardness', 'Tap water, from GH and KH (TH and TAC)']]))}
      <div data-live="base"></div>
      <h2>Minerals</h2>
      ${scale('mode', d.mode, ['target', 'salts'], { labels: ['Aim for a GH and KH', 'Enter my own salts'], cls: 'wide', required: true })}
      <div data-live="mode"></div>
      ${field('Notes', textarea('notes', d.notes, 'Where you buy the salts, how you store it, how it tastes'))}
    </form>
    <section class="result" data-live="result"></section>
    ${orig ? '<div class="pad"><div class="actions-row end"><button type="button" class="btn danger" data-act="delete">Delete water</button></div></div>' : ''}`;
    renderBase(); renderMode(); renderResult();
  };

  const renderBase = () => {
    const b = d.base, box = el.querySelector('[data-live=base]');
    if (b.kind === 'distilled') { box.innerHTML = ''; return; }
    const frac = field('Share of the batch', input('base.fraction', b.fraction, { type: 'number', unit: '%' }), 'The rest is distilled water. Use less than 100 % to dilute hard water.');
    if (b.kind === 'label') {
      box.innerHTML = `${frac}<p class="hint">Copy the mineral values from the label, in mg/L.</p><div class="grid3">${IONS.map((i) => field(ION_LABEL[i], input(`base.ions.${i}`, b.ions?.[i], { type: 'number', unit: 'mg/L' }))).join('')}</div>`;
    } else {
      box.innerHTML = `${frac}<div class="grid2">${field('GH or TH', input('_v.bgh', view.bgh, { type: 'number', unit: uShort() }))}${field('KH or TAC', input('_v.bkh', view.bkh, { type: 'number', unit: uShort() }))}</div>${field('Calcium share of the hardness', input('base.caShare', b.caShare, { type: 'number', unit: '%' }), 'Tap water is mostly calcium. 70 % is a reasonable guess if you don’t know.')}`;
    }
  };

  const renderMode = () => {
    const box = el.querySelector('[data-live=mode]');
    if (d.mode === 'target') {
      const t = d.target;
      box.innerHTML = `${field('Start from a recipe', select('_v.preset', '', [['', 'Choose…'], ...TARGETS.map((x) => [x.id, `${x.label}: GH ${u(x.gh)}, KH ${u(x.kh)} ${uShort()}`])]))}
        <div class="grid2">${field('Target GH', input('_v.tgh', view.tgh, { type: 'number', unit: uShort() }))}${field('Target KH', input('_v.tkh', view.tkh, { type: 'number', unit: uShort() }))}</div>
        ${field('Calcium share of the hardness', input('target.caShare', t.caShare, { type: 'number', unit: '%' }), '0 % means all magnesium, as in the Barista Hustle recipes. Calcium tends to give more body, magnesium more clarity.')}
        ${field('Magnesium from', select('target.mgSalt', t.mgSalt, saltOpts('mg')))}
        ${field('Calcium from', select('target.caSalt', t.caSalt, saltOpts('ca')))}
        ${field('Alkalinity from', select('target.bufferSalt', t.bufferSalt, saltOpts('buffer')))}`;
    } else {
      const v = d.volume > 0 ? d.volume : 1;
      const srcOpts = [...Object.entries(SALTS).map(([k, s]) => [`salt:${k}`, `${s.label} (${s.formula})`]), ...db.concentrates.map((c) => [`conc:${c.id}`, `${c.name} (concentrate)`])];
      box.innerHTML = `<p class="hint">Amounts are for the whole batch of ${trim0(v, 2)} L.</p>
        <div class="salt-rows">${(d.salts || []).map((s, i) => `<div class="salt-row">
          <select data-act-sel="src" data-i="${i}" aria-label="Mineral ${i + 1}">${srcOpts.map(([k, l]) => `<option value="${esc(k)}" ${(s.conc ? `conc:${s.conc}` : `salt:${s.salt}`) === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
          ${s.conc ? `<span class="with-unit"><input type="text" inputmode="decimal" data-amt="${i}" value="${esc(trim0(s.ml ?? 0, 2))}" aria-label="Millilitres"><span class="unit">mL</span></span>`
            : `<span class="with-unit"><input type="text" inputmode="decimal" data-amt="${i}" value="${esc(trim0(((s.mgL || 0) * v) / 1000, 3))}" aria-label="Grams"><span class="unit">g</span></span>`}
          <button type="button" class="icon-btn" data-act="del-salt" data-i="${i}" aria-label="Remove"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`).join('')}</div>
        <div class="actions-row"><button type="button" class="btn" data-act="add-salt">Add a mineral</button></div>`;
    }
  };

  const renderResult = () => {
    const c = composeWater(d);
    const v = d.volume > 0 ? d.volume : 1;
    const box = el.querySelector('[data-live=result]');
    const lines = c.salts.map((s) => {
      const g = (s.mgL * v) / 1000;
      const conc = db.concentrates.find((k) => k.salt === s.salt);
      const ml = conc ? (s.mgL * v) / concMgPerMl(conc) : null;
      return `<li><b>${grams(g)} g</b> <span>${esc(SALTS[s.salt].label)}</span>${conc ? `<em>or ${trim0(ml, 1)} mL of ${esc(conc.name)}</em>` : ''}</li>`;
    });
    const baseL = d.base.kind !== 'distilled' ? (v * (d.base.fraction ?? 100)) / 100 : 0;
    const usesConc = d.mode === 'salts' && (d.salts || []).some((s) => s.conc);
    const ionRows = IONS.map((i) => [ION_LABEL[i], `${trim0(c.ions[i], 1)} mg/L`, c.base[i] > 0.05 ? `${trim0(c.base[i], 1)} from base` : '']);
    const caPct = c.gh > 0 ? (100 * (c.ions.Ca / MM.Ca)) / (c.gh / 100.087) : null;
    box.innerHTML = `<div class="pad">
      <h2>To make ${trim0(v, 2)} L</h2>
      ${d.mode === 'target' || !usesConc ? `<ol class="steps">
        <li>${baseL ? `Start with <b>${trim0(baseL, 2)} L</b> of your base water and top up to ${trim0(v, 2)} L with distilled water.` : `Start with <b>${trim0(v, 2)} L</b> of distilled water.`}</li>
        ${lines.length ? `<li>Dissolve<ul class="dose">${lines.join('')}</ul></li>` : ''}
      </ol>` : `<p class="hint">Mix the amounts above into ${baseL ? `${trim0(baseL, 2)} L of base water topped up` : 'distilled water'} to ${trim0(v, 2)} L.</p>`}
      ${c.warnings.map((w) => `<p class="warn">${esc(w)}</p>`).join('')}
      ${readout([[u(c.gh), `GH ${uShort()}`], [u(c.kh), `KH ${uShort()}`], [num(c.sum), 'mg/L minerals'], caPct != null ? [`${Math.round(caPct)}%`, 'of GH is calcium'] : null])}
      ${gkMap([{ x: toUnit(c.kh, unit()), y: toUnit(c.gh, unit()), cls: 's1', label: d.name || 'This water', tip: `GH ${u(c.gh)}, KH ${u(c.kh)} ${uShort()}` }])}
      <details class="tool"><summary>Ion breakdown</summary>${dataTable(['Ion', 'In the water', ''], ionRows)}<p class="hint">Minerals are the sum of dissolved ions. A TDS pen reads conductivity on its own scale, so it will show a different number.</p></details>
    </div>`;
  };

  renderStatic();
  bindDraft(el, d, (k) => {
    if (k === 'base.kind') { renderBase(); }
    if (k === 'mode') {
      // start "own salts" from what the target calculation gave, so you can tweak it
      if (d.mode === 'salts') d.salts = compose(effective({ ...d, mode: 'target' })).salts.map((s) => ({ salt: s.salt, mgL: +s.mgL.toFixed(2) }));
      renderMode();
    }
    if (k === '_v.tgh') d.target.gh = fromUnit(view.tgh || 0, unit());
    if (k === '_v.tkh') d.target.kh = fromUnit(view.tkh || 0, unit());
    if (k === '_v.bgh') d.base.gh = view.bgh == null ? null : fromUnit(view.bgh, unit());
    if (k === '_v.bkh') d.base.kh = view.bkh == null ? null : fromUnit(view.bkh, unit());
    if (k === '_v.preset' && view.preset) {
      const p = TARGETS.find((x) => x.id === view.preset);
      Object.assign(d.target, { gh: p.gh, kh: p.kh, caShare: 0, mgSalt: 'epsom', bufferSalt: 'nahco3' });
      view.tgh = +trim0(toUnit(p.gh, unit()), 2); view.tkh = +trim0(toUnit(p.kh, unit()), 2);
      if (!d.name) d.name = p.label;
      renderMode();
      el.querySelector('[data-bind=name]').value = d.name;
    }
    if (k === 'volume' && d.mode === 'salts') { /* keep concentrations; re-show batch grams */ renderMode(); }
    renderResult();
  });
  el.addEventListener('input', (e) => {
    const i = e.target.dataset.amt;
    if (i == null) return;
    const s = d.salts[+i]; const val = parseFloat(String(e.target.value).replace(',', '.')) || 0;
    if (s.conc) s.ml = val; else s.mgL = (val * 1000) / (d.volume > 0 ? d.volume : 1);
    renderResult();
  });
  el.addEventListener('change', (e) => {
    if (e.target.dataset.actSel !== 'src') return;
    const i = +e.target.dataset.i; const [kind, key] = e.target.value.split(':');
    d.salts[i] = kind === 'conc' ? { conc: key, ml: 10 } : { salt: key, mgL: d.salts[i].mgL || 50 };
    renderMode(); renderResult();
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'add-salt') { (d.salts ||= []).push({ salt: 'cacl2', mgL: 20 }); renderMode(); renderResult(); }
    if (a === 'del-salt') { d.salts.splice(+b.dataset.i, 1); renderMode(); renderResult(); }
    if (a === 'save') {
      const out = clone(d); delete out._v;
      if (!out.name) out.name = 'Water';
      const saved = upsert('waters', out); toast('Water saved'); go(`#/water/${saved.id}`);
    }
    if (a === 'delete' && confirm(`Delete "${d.name || 'this water'}"?`)) { remove('waters', orig.id); go('#/water'); }
  });
}

export function editConc(el, id) {
  const orig = id ? get('concentrates', id) : null;
  if (id && !orig) return notFound(el);
  const d = orig ? clone(orig) : { name: '', salt: 'epsom', grams: 2.45, volumeMl: 1000 };
  el.innerHTML = `${topbar(orig ? 'Concentrate' : 'New concentrate', { back: '#/water', actions: '<button type="button" class="btn primary" data-act="save">Save</button>' })}
  <form class="pad form" onsubmit="return false">
    ${field('Name', input('name', d.name, { placeholder: 'e.g. Magnesium stock' }))}
    ${field('Salt', select('salt', d.salt, saltOpts()))}
    <div class="grid2">${field('Amount of salt', input('grams', d.grams, { type: 'number', unit: 'g' }))}${field('Made up to', input('volumeMl', d.volumeMl, { type: 'number', unit: 'mL' }))}</div>
    <div data-live="out"></div>
    ${orig ? '<div class="actions-row end"><button type="button" class="btn danger" data-act="delete">Delete concentrate</button></div>' : ''}
  </form>`;
  const out = () => {
    const ok = d.grams > 0 && d.volumeMl > 0;
    const p = ok ? concPerMlPerL(d) : null;
    const sol = SALTS[d.salt]?.solubility;
    const gL = ok ? (d.grams * 1000) / d.volumeMl : 0;
    el.querySelector('[data-live=out]').innerHTML = ok ? `${readout([[trim0(concMgPerMl(d), 3), 'mg per mL'], p.gh > 0 ? [trim0(toUnit(p.gh, unit()), 3), `GH ${uShort()} per mL/L`] : null, p.kh > 0 ? [trim0(toUnit(p.kh, unit()), 3), `KH ${uShort()} per mL/L`] : null])}
      <p class="hint">Adding 1 mL of this to 1 L of water raises it by the amounts above.</p>
      ${sol && gL > sol ? `<p class="warn">${esc(SALTS[d.salt].label)} won't fully dissolve above about ${sol} g/L. Use more water.</p>` : ''}` : '';
  };
  out();
  bindDraft(el, d, out);
  el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'save') { if (!(d.grams > 0 && d.volumeMl > 0)) return toast('Enter grams and volume'); if (!d.name) d.name = SALTS[d.salt].label; upsert('concentrates', d); toast('Concentrate saved'); go('#/water'); }
    if (a === 'delete' && confirm(`Delete "${d.name}"? Waters that use it will lose that mineral.`)) { remove('concentrates', orig.id); go('#/water'); }
  });
}
