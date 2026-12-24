// Coffees (beans): list, detail with flavour fingerprint, editor.
import { db, get, upsert, remove } from './store.js';
import { esc, num, field, input, select, textarea, topbar, readout, empty, toast, go, bindDraft, clone, fmtDate, today } from './ui.js';
import { PROCESSES, ROASTS, beanLabel, tastingsFor, tastingScore, tastingOverall, recipeName, restFor, roastForBean } from './model.js';
import { fingerprintBlock, profileBlock } from './analysis.js';
import { trailBlock } from './trail.js';
import { notFound } from './brew.js';
import { datalists } from './catalog.js';
import { flavourRing, cupFamilies } from './glyphs.js';

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function list(el, params = {}) {
  const showArchived = params.archived === '1';
  const bs = db.beans.filter((b) => !!b.archived === showArchived).sort((a, b) => (b.roastDate || b.createdAt || '').localeCompare(a.roastDate || a.createdAt || ''));
  const nArch = db.beans.filter((b) => b.archived).length;
  el.innerHTML = `${topbar(showArchived ? 'Finished coffees' : 'Coffees', { back: showArchived ? '#/beans' : '', actions: showArchived ? '' : `<a class="btn primary" href="#/beans/new">New coffee</a>` })}
  ${bs.length ? `<ul class="rows">${bs.map((b) => {
    const ts = tastingsFor('beanId', b.id);
    const sc = avg(ts.map(tastingScore).filter((x) => x != null));
    const rs = restFor(b, today());
    return `<li><a class="row" href="#/beans/${b.id}">${flavourRing(cupFamilies({ notes: ts.flatMap((x) => x.notes || []) }, db.customNotes), { size: 40, stroke: 6 })}<div class="row-main"><span class="row-title">${esc(b.name || 'Unnamed coffee')}</span>
      <span class="row-meta">${[b.roaster, b.origin].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('')}${b.process ? `<span data-ctx="process">${esc(b.process)}</span>` : ''}</span>
      <span class="row-sub">${[rs ? restLine(rs) : '', ts.length ? `${ts.length} tasting${ts.length > 1 ? 's' : ''}` : 'Not tasted yet'].filter(Boolean).join(', ')}</span></div>
      <div class="row-side score">${sc != null ? sc.toFixed(1) : ''}</div></a></li>`;
  }).join('')}</ul>` : empty(showArchived ? 'Nothing finished yet.' : 'Add the coffees you’re brewing: roaster, origin, process and roast date. Tastings link back here so you can compare them.', showArchived ? '' : '<a class="btn primary" href="#/beans/new">New coffee</a>')}
  ${!showArchived && nArch ? `<div class="pad"><a class="link" href="#/beans?archived=1">Finished coffees (${nArch})</a></div>` : ''}`;
}

export function detail(el, id) {
  const b = get('beans', id);
  if (!b) return notFound(el);
  const ts = tastingsFor('beanId', b.id);
  const scores = ts.map(tastingScore).filter((x) => x != null);
  const best = [...ts].filter((t) => tastingScore(t) != null || tastingOverall(t)).sort((x, y) => (tastingScore(y) ?? tastingOverall(y) * 11) - (tastingScore(x) ?? tastingOverall(x) * 11))[0];
  const rs = restFor(b, today());
  const trail = trailBlock(ts); // takes the place of the plain list once there are two brews
  const recipes = db.recipes.filter((r) => r.beanId === b.id);
  el.innerHTML = `${topbar(b.name || 'Coffee', { back: '#/beans', actions: `<a class="btn" href="#/beans/${b.id}/edit">Edit</a>` })}
  <div class="pad">
    ${b.roaster ? `<p class="lede">${esc(b.roaster)}</p>` : ''}
    ${roastForBean(b.id) ? `<p class="hint">From your roast, <a href="#/roasts/${roastForBean(b.id).id}">batch ${esc(roastForBean(b.id).batch)}</a>. Its origin, variety, process and roast date follow the roast.</p>` : ''}
    ${readout([[ts.length, ts.length === 1 ? 'tasting' : 'tastings'], scores.length ? [avg(scores).toFixed(1), 'average score'] : null, rs ? [rs.rest, rs.frozen ? 'days rest' : 'days off roast'] : null])}
    <div class="actions-row"><a class="btn primary big" href="#/taste/new?bean=${b.id}">Log a tasting</a><a class="btn big" href="#/brew/new?bean=${b.id}">New recipe</a></div>
    <dl class="facts">
      ${fact('Origin', [b.origin, b.region].filter(Boolean).join(', '))}
      ${fact('Producer', b.producer)}${fact('Variety', b.variety)}${fact('Process', b.process, 'process')}
      ${fact('Altitude', b.altitude ? `${b.altitude} m` : '')}${fact('Roast', b.roastLevel)}
      ${fact('Roasted', b.roastDate ? fmtDate(b.roastDate) : '')}
      ${fact('Frozen', b.frozenDate ? `${fmtDate(b.frozenDate)}${b.roastDate && b.frozenDate >= b.roastDate ? `, ${plural(restFor(b, b.frozenDate).off, 'day')} after roasting` : ''}` : '')}
      ${fact('Thawed', b.thawDate ? fmtDate(b.thawDate) : '')}
      ${fact('Roaster’s notes', b.roasterNotes)}
    </dl>
    ${b.notes ? `<p class="notes">${esc(b.notes)}</p>` : ''}
    ${best ? `<p class="callout">Best cup so far: <a href="#/taste/${best.id}">${esc(fmtDate(best.date))}</a>${best.recipeId ? ` with <a href="#/brew/${best.recipeId}">${esc(recipeName(best.recipeId))}</a>` : ''}.</p>` : ''}
    ${trail}
    ${fingerprintBlock(ts, 'bean-fp')}
    ${ts.length && db.tastings.length > ts.length ? profileBlock(ts, db.tastings, 'bean-prof', 'This coffee', 'All your tastings') : ''}
    ${!trail && (ts.length ? `<h2>Tastings</h2><ul class="rows compact">${ts.map((t) => `<li><a class="row" href="#/taste/${t.id}"><div class="row-main"><span class="row-title">${esc(fmtDate(t.date))}</span><span class="row-sub">${esc(recipeName(t.recipeId) || (t.cafe ? `at ${[t.cafe.name, t.cafe.city].filter(Boolean).join(', ')}` : ''))}</span></div><div class="row-side score">${tastingScore(t) ?? (tastingOverall(t) ? `${tastingOverall(t)}/9` : '')}</div></a></li>`).join('')}</ul>` : '') || ''}
    ${recipes.length ? `<h2>Recipes for this coffee</h2><ul class="rows compact">${recipes.map((r) => `<li><a class="row" href="#/brew/${r.id}"><div class="row-main"><span class="row-title">${esc(r.name || r.method)}</span></div></a></li>`).join('')}</ul>` : ''}
    <div class="actions-row end"><button type="button" class="btn" data-act="archive">${b.archived ? 'Move back to current coffees' : 'Mark as finished'}</button><button type="button" class="btn danger" data-act="delete">Delete</button></div>
  </div>`;
  el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'archive') { b.archived = !b.archived; upsert('beans', b); toast(b.archived ? 'Moved to finished coffees' : 'Back in current coffees'); go('#/beans'); }
    if (a === 'delete' && confirm(`Delete "${beanLabel(b)}"? Its tastings stay, without the link to this coffee.`)) { remove('beans', b.id); go('#/beans'); }
  });
}
const fact = (k, v, ctx = '') => (v ? `<div><dt>${k}</dt><dd${ctx ? ` data-ctx="${ctx}"` : ''}>${esc(v)}</dd></div>` : '');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
// "12 days off roast", or for frozen coffee "8 days rest (in the freezer)"
const restLine = (rs) => (!rs.frozen ? `${plural(rs.off, 'day')} off roast` : `${plural(rs.rest, 'day')} rest (${rs.inFreezer ? 'in the freezer' : 'thawed'})`);

export function edit(el, id) {
  const orig = id ? get('beans', id) : null;
  if (id && !orig) return notFound(el);
  const d = orig ? clone(orig) : { roaster: '', name: '', origin: '', region: '', producer: '', variety: '', process: '', altitude: null, roastLevel: '', roastDate: '', frozenDate: '', thawDate: '', roasterNotes: '', notes: '' };
  el.innerHTML = `${topbar(orig ? 'Edit coffee' : 'New coffee', { back: orig ? `#/beans/${orig.id}` : '#/beans', actions: '<button type="button" class="btn primary" data-act="save">Save</button>' })}
  <form class="pad form" onsubmit="return false">
    <button type="button" class="btn bag-btn" data-act="bag"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2h6l1.5 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="12.5" r="3.5"/></svg>Fill from the bag</button>
    <div class="grid2">${field('Roaster', input('roaster', d.roaster, { placeholder: 'e.g. Coutume' }))}${field('Coffee', input('name', d.name, { placeholder: 'e.g. Kiamabara AA' }))}</div>
    <div class="grid2">${field('Country', input('origin', d.origin, { placeholder: 'e.g. Kenya' }))}${field('Region', input('region', d.region, { placeholder: 'e.g. Nyeri' }))}</div>
    <div class="grid2">${field('Producer or station', input('producer', d.producer))}${field('Variety', input('variety', d.variety, { placeholder: 'e.g. SL28, SL34' }))}</div>
    <div class="grid2">${field('Process', `<span data-ctx="process">${select('process', d.process, [['', '–'], ...PROCESSES.map((p) => [p, p])])}</span>`)}${field('Altitude', input('altitude', d.altitude, { type: 'number', unit: 'm' }))}</div>
    <div class="grid2">${field('Roast', select('roastLevel', d.roastLevel, [['', '–'], ...ROASTS.map((p) => [p, p])]))}${field('Roast date', input('roastDate', d.roastDate, { type: 'date' }))}</div>
    <div class="grid2">${field('Frozen on', input('frozenDate', d.frozenDate, { type: 'date' }))}${field('Thawed on', input('thawDate', d.thawDate, { type: 'date' }))}</div>
    <p class="hint">Frozen coffee barely ages, so days in the freezer don’t count towards its rest. Leave <b>Thawed on</b> empty if you take out one dose at a time.</p>
    ${field('Roaster’s tasting notes', input('roasterNotes', d.roasterNotes, { placeholder: 'What the bag says' }))}
    ${field('Notes', textarea('notes', d.notes, 'Price, where you bought it, anything else'))}
  </form>`;
  // suggestions while typing: your own entries first, then the built-in lists
  el.querySelector('form').insertAdjacentHTML('beforeend', datalists(db.beans));
  [['roaster', 'dl-roasters'], ['origin', 'dl-countries'], ['variety', 'dl-varieties']].forEach(([k, id]) => el.querySelector(`[data-bind=${k}]`)?.setAttribute('list', id));
  bindDraft(el, d);
  el.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'bag') {
      import('./bagscan.js').then((m) => m.openBagSheet({ form: el, draft: d, roasters: db.beans.map((b) => b.roaster) })).catch(() => toast('This needs a connection the first time'));
      return;
    }
    if (act !== 'save') return;
    if (!d.name && !d.roaster) return toast('Give the coffee a name or a roaster');
    if (d.thawDate && !d.frozenDate) return toast('Add the date you froze it, or clear the thaw date');
    if (d.frozenDate && d.thawDate && d.thawDate < d.frozenDate) return toast('The thaw date is before the freezing date');
    if (d.roastDate && d.frozenDate && d.frozenDate < d.roastDate) return toast('The freezing date is before the roast date');
    const s = upsert('beans', d); toast('Coffee saved'); go(`#/beans/${s.id}`);
  });
}
