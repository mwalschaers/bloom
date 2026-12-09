// Tasting log: list, the tasting form (flavour picker, structure, extraction feel, CVA scores) and the tasting page.
import { db, get, upsert, remove, uid } from './store.js';
import { esc, num, trim0, mmss, field, input, select, textarea, topbar, readout, empty, toast, go, bindDraft, clone, fmtDate, nowLocal, chips, scale } from './ui.js';
import { CATEGORIES, CAT, NOTES, CVA, CVA_WORDS, INTENSITY, ACIDITY_KIND, ACIDITY_FEEL, MOUTHFEEL, FINISH, FINISH_LENGTH, PHASES, cvaScore, noteInfo, searchNotes, slug } from './lexicon.js';
import { beanLabel, beanName, beanShort, recipeName, waterName, recipeWater, extractionYield, tastingScore, tastingOverall, suggestions, variantOf, restFor, restInfo } from './model.js';
import { dotplot } from './charts.js';
import { notFound } from './brew.js';
import { waterAdvice } from './water.js';
import { famIcon, flavourRing, cupFamilies } from './glyphs.js';
import { cupAxes, meanAxes, flavourRadar } from './radar.js';

const EXT_LABELS = ['Sour, thin', 'A bit sour', 'Balanced', 'A bit bitter', 'Bitter, drying'];
const STR_LABELS = ['Watery', 'A bit weak', 'Right', 'A bit strong', 'Heavy'];
const INT_LABELS = ['Faint', 'Clear', 'Dominant'];
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function list(el) {
  const ts = [...db.tastings].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  el.innerHTML = `${topbar('Tastings', { actions: `<a class="btn primary" href="#/taste/new">New tasting</a>` })}
  ${ts.length ? `<ul class="rows">${ts.map((t) => {
    const top = [...(t.notes || [])].sort((a, b) => (b.intensity || 2) - (a.intensity || 2)).slice(0, 4).map((n) => noteInfo(n.id, db.customNotes));
    const sc = tastingScore(t);
    return `<li><a class="row" href="#/taste/${t.id}">${flavourRing(cupFamilies(t, db.customNotes), { size: 40, stroke: 6 })}<div class="row-main"><span class="row-title">${esc(beanShort(t.beanId) || 'Unknown coffee')}</span>
      <span class="row-meta"><span>${esc(fmtDate(t.date))}</span>${t.recipeId ? `<span>${esc(recipeName(t.recipeId))}</span>` : ''}</span>
      ${top.length ? `<span class="row-notes">${top.map((n) => `<span>${famIcon(n.cat, 'fi sm')}${esc(n.label)}</span>`).join('')}</span>` : ''}</div>
      <div class="row-side score">${sc != null ? sc : tastingOverall(t) ? `${tastingOverall(t)}/9` : ''}</div></a></li>`;
  }).join('')}</ul>` : empty('Log each cup: what you tasted, how it felt, and a score. Over time the Insights tab shows which recipes and waters work best for each coffee.', '<a class="btn primary" href="#/taste/new">New tasting</a>')}`;
}

function blank(params) {
  const t = {
    date: nowLocal(), beanId: params.bean || '', recipeId: params.recipe || '', waterId: '',
    brew: { dose: null, water: null, temp: null, grind: '', time: params.time ? +params.time : null, beverage: null, tds: null },
    notes: [], intensity: {}, acidityKind: [], acidityFeel: [], mouthfeel: [], finishLength: null, finish: [],
    extraction: null, strength: null, scores: {}, cooling: '', comment: '',
  };
  if (t.recipeId) prefill(t, true);
  return t;
}

function prefill(t, force = false) {
  const r = get('recipes', t.recipeId);
  if (!r) return;
  const b = t.brew;
  if (force || b.dose == null) b.dose = r.dose;
  if (force || b.water == null) b.water = recipeWater(r) ? Math.round(recipeWater(r)) : null;
  if (force || b.temp == null) b.temp = r.temp;
  if (force || !b.grind) b.grind = r.grind ? [r.grinder, r.grind].filter(Boolean).join(' ') : '';
  if (!t.beanId && r.beanId) t.beanId = r.beanId;
  if (!t.waterId && r.waterId) t.waterId = r.waterId;
}

export function edit(el, id, params = {}) {
  const orig = id ? get('tastings', id) : null;
  if (id && !orig) return notFound(el);
  const d = orig ? clone(orig) : blank(params);
  d.brew ||= {}; d.scores ||= {}; d.intensity ||= {}; d.notes ||= [];
  const pick = { cat: '', q: '', scaOnly: false };

  const beans = [['', 'Choose a coffee'], ...db.beans.filter((b) => !b.archived || b.id === d.beanId).map((b) => [b.id, beanLabel(b)])];
  const recipes = [['', 'None'], ...db.recipes.map((r) => [r.id, r.name || r.method])];
  const waters = [['', 'None'], ...db.waters.map((w) => [w.id, w.name || 'Water'])];

  el.innerHTML = `${topbar(orig ? 'Edit tasting' : 'New tasting', { back: orig ? `#/taste/${orig.id}` : '#/taste', actions: '<button type="button" class="btn primary" data-act="save">Save</button>' })}
  <form class="pad form" onsubmit="return false">
    <section class="block">
      <h2>The cup</h2>
      ${field('When', input('date', d.date, { type: 'datetime-local' }))}
      ${field('Coffee', select('beanId', d.beanId, beans), db.beans.length ? '' : 'No coffees yet. <a href="#/beans/new">Add one first</a>, or log this cup without it.')}
      <div data-live="freezer"></div>
      <div class="grid2">${field('Recipe', select('recipeId', d.recipeId, recipes))}${field('Water', select('waterId', d.waterId, waters))}</div>
      <details class="tool" ${orig || d.recipeId ? 'open' : ''}><summary>Brew details and measurements</summary><div data-live="brew"></div></details>
    </section>

    <section class="block">
      <h2>Flavour</h2>
      <p class="hint">Start from the SCA wheel families, then go as fine as you like. Tap a note to add it. Mark how strong it was and when you noticed it.</p>
      <div class="search"><input type="search" data-pick="q" placeholder="Search: lychee, bergamot, cacao nib…" aria-label="Search flavours" autocomplete="off"></div>
      <label class="switch"><input type="checkbox" data-pick="sca"> <span>SCA wheel descriptors only</span></label>
      <div class="cats" data-live="cats"></div>
      <div data-live="picker"></div>
      <div data-live="selected"></div>
      <details class="tool"><summary>Add a descriptor of your own</summary>
        <div class="grid2">${field('Descriptor', '<input type="text" data-custom="label" placeholder="e.g. Rose hip">')}${field('Family', `<select data-custom="cat">${CATEGORIES.map((c) => `<option value="${c.id}">${esc(c.label)}</option>`).join('')}</select>`)}</div>
        <button type="button" class="btn" data-act="add-custom">Add and select</button>
      </details>
    </section>

    <section class="block">
      <h2>Structure</h2>
      ${INTENSITY.map(([k, label]) => `<div class="struct"><div class="struct-head"><span>${label}</span><span class="muted">0 none, 5 very high</span></div>${scale(`intensity.${k}`, d.intensity[k], [0, 1, 2, 3, 4, 5], { cls: 'meter', label: `${label}, 0 to 5` })}
        ${k === 'acidity' ? `<p class="sublabel">Kind</p>${chips('acidityKind', d.acidityKind, ACIDITY_KIND, 'Kind of acidity')}<p class="sublabel">Character</p>${chips('acidityFeel', d.acidityFeel, ACIDITY_FEEL, 'Character of the acidity')}` : ''}
        ${k === 'body' ? `<p class="sublabel">Texture</p>${chips('mouthfeel', d.mouthfeel, MOUTHFEEL, 'Texture')}` : ''}</div>`).join('')}
      <div class="struct"><div class="struct-head"><span>Finish</span></div>${scale('finishLength', d.finishLength, FINISH_LENGTH, { label: 'Length of the finish' })}<p class="sublabel">Character</p>${chips('finish', d.finish, FINISH, 'Character of the finish')}</div>
    </section>

    <section class="block">
      <h2>Extraction and strength</h2>
      <p class="hint">How the cup felt. The app turns this into a suggestion for your next brew.</p>
      <div class="struct"><div class="struct-head"><span>Extraction</span></div>${scale('extraction', d.extraction, [-2, -1, 0, 1, 2], { labels: EXT_LABELS, cls: 'words', label: 'Extraction' })}</div>
      <div class="struct"><div class="struct-head"><span>Strength</span></div>${scale('strength', d.strength, [-2, -1, 0, 1, 2], { labels: STR_LABELS, cls: 'words', label: 'Strength' })}</div>
    </section>

    <section class="block">
      <h2>Scores</h2>
      <p class="hint">SCA Coffee Value Assessment scale: 1 extremely low, 5 neither high nor low, 9 extremely high. Score all eight to get a cupping score, or just Overall.</p>
      ${CVA.map(([k, label]) => `<div class="struct"><div class="struct-head"><span>${label}</span><span class="muted" data-word="${k}">${esc(CVA_WORDS[d.scores[k]] || '')}</span></div>${scale(`scores.${k}`, d.scores[k], [1, 2, 3, 4, 5, 6, 7, 8, 9], { cls: 'nine meter', label: `${label}, 1 to 9` })}</div>`).join('')}
      <div class="score-live" data-live="score"></div>
    </section>

    <section class="block">
      <h2>Notes</h2>
      ${field('As it cooled', textarea('cooling', d.cooling, 'How the cup changed from hot to cool'))}
      ${field('Comments', textarea('comment', d.comment, 'Anything else'))}
    </section>
  </form>`;

  // Only for a coffee that was in the freezer by the tasting date
  const restHint = () => {
    const rs = restFor(get('beans', d.beanId), d.date, d.fromFreezer !== false);
    if (!rs) return 'Add the roast date to the coffee to see how long it has rested.';
    return rs.frozen ? `${plural(rs.rest, 'day')} of rest: ${rs.before} before freezing${rs.after ? `, ${rs.after} since thawing` : ''}.${rs.frozenDays > 1 ? ` The ${rs.frozenDays} days in the freezer don’t count.` : ''}` : `Counted as a dose that was never frozen: ${plural(rs.off, 'day')} off roast.`;
  };
  const renderFreezer = () => {
    const box = el.querySelector('[data-live=freezer]'), bean = get('beans', d.beanId), day = (d.date || '').slice(0, 10);
    if (!bean?.frozenDate || !day || day < bean.frozenDate) { delete d.fromFreezer; box.innerHTML = ''; return; }
    box.innerHTML = `<label class="switch"><input type="checkbox" data-bind="fromFreezer" data-type="bool" ${d.fromFreezer !== false ? 'checked' : ''}> <span>From the freezer</span></label><p class="hint" data-live="rest">${esc(restHint())}</p>`;
  };
  const renderBrew = () => {
    const b = d.brew;
    const ey = extractionYield(d);
    el.querySelector('[data-live=brew]').innerHTML = `
      <div class="grid3">${field('Coffee', input('brew.dose', b.dose, { type: 'number', unit: 'g' }))}${field('Water', input('brew.water', b.water, { type: 'number', unit: 'g' }))}${field('Temperature', input('brew.temp', b.temp, { type: 'number', unit: '°C' }))}</div>
      <div class="grid2">${field('Grind', input('brew.grind', b.grind))}${field('Brew time', input('brew.time', b.time != null ? mmss(b.time) : '', { kind: 'time', placeholder: 'm:ss', inputmode: 'decimal' }), 'Type 3.15 or 3:15, or seconds.')}</div>
      <div class="grid2">${field('Drink weight', input('brew.beverage', b.beverage, { type: 'number', unit: 'g' }), 'Weigh what ended up in the server.')}${field('TDS', input('brew.tds', b.tds, { type: 'number', unit: '%' }), 'From a refractometer, if you have one.')}</div>
      <p class="ey" data-live="ey">${eyText(ey, d)}</p>`;
  };
  const eyText = (ey, t) => (ey != null ? `Extraction yield <b>${ey.toFixed(1)} %</b> (TDS × drink weight ÷ dose)` : t.brew?.tds ? 'Add the drink weight and dose to get the extraction yield.' : '');

  const renderCats = () => {
    el.querySelector('[data-live=cats]').innerHTML = CATEGORIES.map((c) => `<button type="button" class="cat ${pick.cat === c.id ? 'on' : ''}" data-act="cat" data-cat="${c.id}" aria-pressed="${pick.cat === c.id}">${famIcon(c.id)}${esc(c.label)}</button>`).join('');
  };
  const isOn = (nid) => d.notes.some((n) => n.id === nid);
  const noteChip = (n) => `<button type="button" class="note ${isOn(n.id) ? 'on' : ''} ${n.sca ? 'sca' : ''}" data-act="note" data-id="${esc(n.id)}" aria-pressed="${isOn(n.id)}">${esc(n.label)}</button>`;
  const renderPicker = () => {
    const box = el.querySelector('[data-live=picker]');
    if (pick.q) {
      const res = searchNotes(pick.q, db.customNotes, pick.scaOnly);
      box.innerHTML = res.length ? `<div class="notes-grid">${res.map(noteChip).join('')}</div>` : `<p class="hint">Nothing matches “${esc(pick.q)}”. You can add it as your own descriptor below.</p>`;
      return;
    }
    const c = CAT[pick.cat];
    if (!c) { box.innerHTML = ''; return; }
    const customs = db.customNotes.filter((x) => x.cat === c.id).map((x) => ({ id: x.id, label: x.label, sca: false }));
    const groups = c.groups.map((g) => ({ label: g.label, notes: g.notes.map((n) => NOTES.get(slug(Array.isArray(n) ? n[0] : n))).filter((n) => !pick.scaOnly || n.sca) })).filter((g) => g.notes.length);
    if (customs.length) groups.push({ label: 'Your notes', notes: customs });
    box.innerHTML = `<div class="groups" style="--cat:${c.color}">${groups.map((g) => `<div class="group"><p class="group-label">${esc(g.label)}</p><div class="notes-grid">${g.notes.map(noteChip).join('')}</div></div>`).join('')}</div>`;
  };
  const renderSelected = () => {
    const box = el.querySelector('[data-live=selected]');
    if (!d.notes.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<h3 class="sel-title">In this cup (${d.notes.length})</h3><ul class="selected">${d.notes.map((n, i) => {
      const info = noteInfo(n.id, db.customNotes);
      return `<li><div class="sel-head">${famIcon(info.cat)}<b>${esc(info.label)}</b><span class="muted">${esc(CAT[info.cat]?.label || '')}</span>
        <button type="button" class="icon-btn" data-act="unnote" data-id="${esc(n.id)}" aria-label="Remove ${esc(info.label)}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
        <div class="sel-controls">${scale(`notes.${i}.intensity`, n.intensity, [1, 2, 3], { labels: INT_LABELS, required: true, cls: 'meter', label: `${info.label}: intensity` })}${chips(`notes.${i}.phases`, n.phases || [], PHASES, `${info.label}: when you noticed it`)}</div></li>`;
    }).join('')}</ul>`;
  };
  const renderScore = () => {
    const s = cvaScore(d.scores);
    const n = CVA.filter(([k]) => d.scores[k] >= 1).length;
    el.querySelector('[data-live=score]').innerHTML = s != null ? `<b>${s}</b><span>cupping score</span>` : `<span class="muted">${n} of 8 sections scored${n ? '' : ''}</span>`;
    CVA.forEach(([k]) => { const w = el.querySelector(`[data-word="${k}"]`); if (w) w.textContent = CVA_WORDS[d.scores[k]] || ''; });
  };

  renderFreezer(); renderBrew(); renderCats(); renderPicker(); renderSelected(); renderScore();

  bindDraft(el, d, (k) => {
    if (k === 'recipeId') { prefill(d); renderBrew(); el.querySelector('[data-bind=waterId]').value = d.waterId || ''; el.querySelector('[data-bind=beanId]').value = d.beanId || ''; }
    if (k === 'recipeId' || k === 'beanId' || k === 'date') renderFreezer();
    if (k === 'fromFreezer') el.querySelector('[data-live=rest]').textContent = restHint();
    if (k.startsWith('brew.')) el.querySelector('[data-live=ey]').innerHTML = eyText(extractionYield(d), d);
    if (k.startsWith('scores.')) renderScore();
  });
  el.addEventListener('input', (e) => {
    const p = e.target.dataset.pick;
    if (p === 'q') { pick.q = e.target.value; renderPicker(); }
    if (p === 'sca') { pick.scaOnly = e.target.checked; renderPicker(); }
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'cat') { pick.cat = pick.cat === b.dataset.cat ? '' : b.dataset.cat; pick.q = ''; el.querySelector('[data-pick=q]').value = ''; renderCats(); renderPicker(); }
    if (a === 'note') {
      const nid = b.dataset.id;
      if (isOn(nid)) d.notes = d.notes.filter((n) => n.id !== nid); else d.notes.push({ id: nid, intensity: 2, phases: [] });
      b.classList.toggle('on', isOn(nid)); b.setAttribute('aria-pressed', isOn(nid));
      renderSelected();
    }
    if (a === 'unnote') { d.notes = d.notes.filter((n) => n.id !== b.dataset.id); renderSelected(); renderPicker(); }
    if (a === 'add-custom') {
      const label = el.querySelector('[data-custom=label]').value.trim();
      const cat = el.querySelector('[data-custom=cat]').value;
      if (!label) return toast('Type the descriptor first');
      const existing = [...NOTES.values(), ...db.customNotes].find((n) => n.label.toLowerCase() === label.toLowerCase());
      const nid = existing ? existing.id : `c-${uid()}`;
      if (!existing) upsert('customNotes', { id: nid, label, cat });
      if (!isOn(nid)) d.notes.push({ id: nid, intensity: 2, phases: [] });
      el.querySelector('[data-custom=label]').value = '';
      renderSelected(); renderPicker(); toast(existing ? `${existing.label} added` : `${label} saved to your descriptors`);
    }
    if (a === 'save') {
      const out = clone(d);
      const saved = upsert('tastings', out);
      toast('Tasting saved'); go(`#/taste/${saved.id}`);
    }
  });
}

export function detail(el, id) {
  const t = get('tastings', id);
  if (!t) return notFound(el);
  const sc = tastingScore(t), ov = tastingOverall(t), ey = extractionYield(t);
  const sug = suggestions(t);
  const r = get('recipes', t.recipeId);
  const appl = sug.items.filter((s) => s.change);
  const wa = waterAdvice(t, sug);
  // this coffee's other cups with notes give the dashed average
  const same = db.tastings.filter((x) => x.beanId && x.beanId === t.beanId && (x.notes || []).length);
  const series = [...(same.length > 1 ? [{ values: meanAxes(same, db.customNotes), cls: 'avg' }] : []), { values: cupAxes(t, db.customNotes), cls: 'cup' }];
  const notesByPhase = (t.notes || []).map((n) => ({ ...n, info: noteInfo(n.id, db.customNotes) }));
  const line = (label, intensity, words) => (intensity != null || words?.length ? `<li><span>${label}</span><b>${intensity != null ? `${intensity}/5` : ''}</b><em>${esc((words || []).join(', '))}</em></li>` : '');
  const scoreRows = CVA.map(([k, label]) => ({ label, a: t.scores?.[k] }));
  const rs = restInfo(t);

  el.innerHTML = `${topbar(beanShort(t.beanId) || 'Tasting', { back: '#/taste', actions: `<a class="btn" href="#/taste/${t.id}/edit">Edit</a>` })}
  <div class="pad">
    <dl class="meta">
      <div><dt>Tasted</dt><dd>${esc(fmtDate(t.date, true))}</dd></div>
      ${get('beans', t.beanId) ? `<div><dt>Coffee</dt><dd><a href="#/beans/${t.beanId}">${esc(beanLabel(get('beans', t.beanId)))}</a></dd></div>` : ''}
      ${rs && rs.off >= 0 ? `<div><dt>Rest</dt><dd>${esc(rs.frozen ? `${plural(rs.rest, 'day')}, plus ${rs.frozenDays} in the freezer` : `${plural(rs.off, 'day')} off roast`)}</dd></div>` : ''}
      ${t.recipeId ? `<div><dt>Recipe</dt><dd><a href="#/brew/${t.recipeId}">${esc(recipeName(t.recipeId))}</a></dd></div>` : ''}
      ${t.waterId ? `<div><dt>Water</dt><dd><a href="#/water/${t.waterId}">${esc(waterName(t.waterId))}</a></dd></div>` : ''}
    </dl>
    ${(t.notes || []).length || sc != null || ov ? `<div class="cup-radar">${flavourRadar(series, { center: sc != null ? { value: sc, label: 'cupping score' } : ov ? { value: `${ov}/9`, label: 'overall' } : null })}
      <p class="hint">${(t.notes || []).length ? 'How strong each flavour was, 0 to 5, from your notes: faint 1, clear 2, dominant 3.' : 'Add flavour notes to see this cup’s flavour profile.'}</p>
      ${same.length > 1 && (t.notes || []).length ? `<div class="legend"><span><i class="kl"></i>This cup</span><span><i class="kl avg"></i>Average of ${same.length} cups of this coffee</span></div>` : ''}
      <div class="actions-row"><a class="btn" href="#/taste/${t.id}/share">Share as image</a></div></div>` : ''}
    ${readout([ey != null ? [`${ey.toFixed(1)}%`, 'extraction'] : null, t.brew?.tds ? [`${trim0(t.brew.tds, 2)}%`, 'TDS'] : null, t.brew?.time ? [mmss(t.brew.time), 'brew time'] : null], 'small')}
    ${notesByPhase.length ? `<h2>Flavour</h2><ul class="tasted">${notesByPhase.sort((a, b) => (b.intensity || 2) - (a.intensity || 2)).map((n) => `<li>${famIcon(n.info.cat)}<b>${esc(n.info.label)}</b><span class="pips" role="img" aria-label="${INT_LABELS[(n.intensity || 2) - 1]}">${[1, 2, 3].map((k) => `<i class="${k <= (n.intensity || 2) ? 'on' : ''}"></i>`).join('')}</span><span class="muted">${esc((n.phases || []).join(', '))}</span></li>`).join('')}</ul>` : ''}
    <h2>Structure</h2>
    <ul class="struct-sum">
      ${line('Acidity', t.intensity?.acidity, [...(t.acidityKind || []), ...(t.acidityFeel || [])])}
      ${line('Sweetness', t.intensity?.sweetness, [])}
      ${line('Body', t.intensity?.body, t.mouthfeel)}
      ${line('Bitterness', t.intensity?.bitterness, [])}
      ${t.finishLength || t.finish?.length ? `<li><span>Finish</span><b></b><em>${esc([t.finishLength, ...(t.finish || [])].filter(Boolean).map((w, i) => (i ? w.toLowerCase() : w)).join(', '))}</em></li>` : ''}
      ${t.extraction != null ? `<li><span>Extraction</span><b></b><em>${EXT_LABELS[t.extraction + 2]}</em></li>` : ''}
      ${t.strength != null ? `<li><span>Strength</span><b></b><em>${STR_LABELS[t.strength + 2]}</em></li>` : ''}
    </ul>
    ${sug.items.length ? `<section class="next"><h2>For the next brew</h2>${sug.why.length ? `<p class="hint">Because ${esc(sug.why.join(' and '))}.</p>` : ''}<ul>${sug.items.map((s) => `<li>${esc(s.text)}</li>`).join('')}</ul>${r && appl.length ? `<button type="button" class="btn primary" data-act="tweak">Make a variant of ${esc(r.name || r.method)} with ${appl.length === 1 ? 'this change' : 'these changes'}</button>` : ''}</section>`
      : t.extraction === 0 && t.strength === 0 ? '<section class="next"><h2>For the next brew</h2><p>Balanced and the right strength. Keep this recipe.</p></section>' : ''}
    ${wa ? `<section class="next"><h2>${sug.items.length ? 'Or change the water' : 'Try changing the water'}</h2><ul>${wa.items.map((s) => `<li>${esc(s)}</li>`).join('')}</ul><p class="hint">${esc(wa.hint)}</p>${wa.water ? `<button type="button" class="btn${appl.length ? '' : ' primary'}" data-act="water">${r ? `Make ${esc(wa.water.name)} and a variant of ${esc(r.name || r.method)} that uses it` : `Make ${esc(wa.water.name)}`}</button>` : ''}</section>` : ''}
    ${scoreRows.some((x) => x.a) ? `<h2>Scores</h2>${dotplot(scoreRows, { aName: 'This cup' })}` : ''}
    ${t.cooling ? `<h2>As it cooled</h2><p class="notes">${esc(t.cooling)}</p>` : ''}
    ${t.comment ? `<h2>Comments</h2><p class="notes">${esc(t.comment)}</p>` : ''}
    <div class="actions-row end"><button type="button" class="btn" data-act="again">Log another cup like this</button><button type="button" class="btn danger" data-act="delete">Delete</button></div>
  </div>`;
  el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'tweak') {
      const change = Object.assign({}, ...appl.map((s) => s.change));
      const v = upsert('recipes', variantOf(r, change));
      toast(`Made ${v.name}`); go(`#/brew/${v.id}`);
    }
    if (a === 'water') {
      const w = upsert('waters', wa.water);
      const v = r ? upsert('recipes', variantOf(r, { waterId: w.id })) : null;
      toast(v ? `Made ${w.name} and ${v.name}` : `Made ${w.name}`); go(`#/water/${w.id}`);
    }
    if (a === 'again') go(`#/taste/new?${new URLSearchParams({ ...(t.beanId && { bean: t.beanId }), ...(t.recipeId && { recipe: t.recipeId }) })}`);
    if (a === 'delete' && confirm('Delete this tasting?')) { remove('tastings', t.id); go('#/taste'); }
  });
}
