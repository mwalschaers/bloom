// Water: recipes from targets or from salts, base waters, concentrates, and a GH/KH map.
import { db, get, upsert, remove, setSetting } from './store.js';
import { esc, num, trim0, field, input, select, textarea, topbar, readout, empty, toast, go, bindDraft, clone, scale, hooks, fmtDate } from './ui.js';
import { SALTS, IONS, ION_LABEL, UNITS, TARGETS, compose, toUnit, fromUnit, concMgPerMl, concPerMlPerL, ionsFromHardness, MM, gh as ghOf, kh as khOf } from './chem.js';
import { scatter, dataTable } from './charts.js';
import { notFound } from './brew.js';
import { tr } from './i18n.js';
import { BOTTLED, bottled, TAP, tapWater, baseWaterName } from './catalog.js';
import { shareLink } from './link.js';

const unit = () => db.settings.unit || 'ppm';
const u = (ppm, d = null) => trim0(toUnit(ppm, unit()), d ?? (unit() === 'ppm' ? 0 : 1));
const uShort = () => UNITS[unit()].short;
const saltOpts = (role) => Object.entries(SALTS).filter(([, s]) => !role || s.role === role).map(([k, s]) => [k, `${s.label} (${s.formula})`]);
const grams = (g) => (g < 1 ? g.toFixed(3) : g < 10 ? g.toFixed(2) : g.toFixed(1));

// Dropper: one drop's weight comes from weighing several drops (Water page), or from a concentrate's own setting.
// Brewing-water concentrates are dilute, so 1 mL weighs about 1 g: drops = mL / drop weight in g.
const MAX_DROPS = 300;
const dropDefault = () => { const st = db.settings; return st.dropCount > 0 && st.dropMass > 0 ? st.dropMass / st.dropCount : null; };
const dropW = (c) => (c?.dropWeight > 0 ? c.dropWeight : dropDefault());
const dropsToMl = (c, n) => { const w = dropW(c); return w ? n * w : 0; };
const mlToDrops = (c, ml) => { const w = dropW(c); return w ? ml / w : null; };
const dropsTxt = (n) => (n === 1 ? '1 drop' : `${n} drops`);

function subline(w, c) {
  const salts = c.salts.map((s) => SALTS[s.salt].label).join(', ');
  const base = w.base?.kind && w.base.kind !== 'distilled' ? (baseWaterName(w.base) || 'a base water') : '';
  if (!base) return salts || 'No additions';
  return salts ? `${salts}, on ${base}` : `${base}, as it comes`;
}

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
    if (s.conc) {
      const c = get('concentrates', s.conc);
      if (!c) return null;
      const ml = s.unit === 'drops' ? dropsToMl(c, s.drops || 0) : (s.ml || 0);
      return { salt: c.salt, mgL: (concMgPerMl(c) * ml) / v };
    }
    return s;
  }).filter(Boolean);
  const base = clone(w.base || { kind: 'distilled' });
  if (base.kind === 'hardness') base.ions = ionsFromHardness(base.gh, base.kh, base.caShare);
  return { ...w, salts, base };
}
export const composeWater = (w) => compose(effective(w));

const caShareOf = (c) => (c.gh > 0 ? (100 * (c.ions.Ca / MM.Ca)) / (c.gh / 100.087) : 0);

function nextWaterName(name) {
  const m = name.match(/^(.*?)(?:\s+v(\d+))?$/);
  let n = m[2] ? +m[2] + 1 : 2;
  while (db.waters.some((x) => x.name === `${m[1]} v${n}`)) n++;
  return `${m[1]} v${n}`;
}

// Water changes that answer what was tasted, as an alternative to changing the recipe.
// Magnesium and calcium (GH) pull flavour out of the coffee; bicarbonate (KH) neutralises its acids;
// calcium leans to body, magnesium to clarity. Returns null, or { items, hint, water } where water is a ready variant.
export function waterAdvice(t, sug) {
  const af = t.acidityFeel || [], fin = t.finish || [], mf = t.mouthfeel || [], it = t.intensity || {};
  const want = { gh: 0, kh: 0, ca: 0 };
  if (sug.under && !sug.over) want.gh = 1;
  if (sug.over && !sug.under) want.gh = -1;
  const sharp = !sug.under && (af.includes('Sharp') || af.includes('Sour') || fin.includes('Sour'));
  const muted = (it.acidity != null && it.acidity <= 1) || fin.includes('Chalky');
  if (sharp && !muted) want.kh = 1;
  if (muted && !sharp) want.kh = -1;
  if (!sug.weak && (mf.includes('Thin') || mf.includes('Watery') || (it.body != null && it.body <= 1))) want.ca = 1;

  const w = get('waters', t.waterId);
  if (!w) {
    const items = [
      want.gh > 0 && 'Harder water, with more magnesium, extracts more',
      want.gh < 0 && 'Softer water extracts less',
      want.kh > 0 && 'A little more buffer (baking soda) tames sharp acidity',
      want.kh < 0 && 'Less buffer lets more of the acidity through',
      want.ca > 0 && 'More calcium gives a fuller body',
    ].filter(Boolean);
    return items.length ? { items, hint: 'Add the water you used to this tasting to get exact amounts.', water: null } : null;
  }

  const c = composeWater(w);
  const eff = effective(w);
  // calcium share of what you add: the recipe's own setting, or what your salts give (a bottle's own calcium doesn't count)
  const ca0 = w.mode === 'target' ? (w.target?.caShare ?? 0) : caShareOf(compose({ mode: 'salts', base: { kind: 'distilled' }, salts: eff.salts }));
  const big = Math.abs(t.extraction ?? 0) === 2 ? 1.5 : 1;
  // very soft water is rarely the cause of over-extraction, and there is little left to take out
  if (want.gh < 0 && c.gh < 30) want.gh = 0;
  if (want.kh < 0 && c.kh < 5) want.kh = 0;
  if (want.ca > 0 && ca0 > 95) want.ca = 0;
  if (!want.gh && !want.kh && !want.ca) return null;
  let gh1 = want.gh ? Math.round(Math.max(0, c.gh + want.gh * big * Math.max(15, 0.2 * c.gh))) : c.gh;
  let kh1 = want.kh ? Math.round(Math.max(0, c.kh + want.kh * Math.max(5, 0.25 * c.kh))) : c.kh;
  const ca1 = want.ca ? Math.min(100, Math.round(ca0 + 30)) : Math.round(ca0);

  // if the base water alone is already above the new targets, use less of it
  const frac0 = eff.base.kind === 'distilled' ? 100 : (eff.base.fraction ?? 100);
  const bGH = ghOf(c.base), bKH = khOf(c.base);
  const ratio = Math.min(1, bGH > gh1 + 0.5 ? gh1 / bGH : 1, bKH > kh1 + 0.5 ? kh1 / bKH : 1);
  const frac1 = ratio < 1 ? Math.floor((frac0 * ratio) / 5) * 5 : frac0;
  // aim exactly at what the diluted base gives, so no crumbs of salt are needed to make up the rounding
  if (frac1 < frac0) {
    const f = frac1 / frac0;
    if (bGH > gh1 + 0.5) gh1 = Math.round(bGH * f * 10) / 10;
    if (bKH > kh1 + 0.5) kh1 = Math.round(bKH * f * 10) / 10;
  }

  const pick = (role, k, dflt) => (w.mode === 'target' && w.target?.[k]) || eff.salts.map((s) => s.salt).find((s) => SALTS[s]?.role === role) || dflt;
  const mgSalt = pick('mg', 'mgSalt', 'epsom'), caSalt = pick('ca', 'caSalt', 'cacl2'), bufferSalt = pick('buffer', 'bufferSalt', 'nahco3');
  const baseName = baseWaterName(eff.base) || 'base water';
  const sl = (k) => (k === 'epsom' ? 'Epsom salt' : SALTS[k].label.toLowerCase());
  const items = [
    want.gh > 0 && `Harder water extracts more: GH ${u(c.gh)} to ${u(gh1)} ${uShort()}, with more ${sl(mgSalt)}`,
    want.gh < 0 && `Softer water extracts less: GH ${u(c.gh)} to ${u(gh1)} ${uShort()}`,
    want.kh > 0 && `More buffer tames sharp acidity: KH ${u(c.kh)} to ${u(kh1)} ${uShort()}, with more ${sl(bufferSalt)}`,
    want.kh < 0 && `Less buffer lets the acidity through: KH ${u(c.kh)} to ${u(kh1)} ${uShort()}`,
    want.ca > 0 && `More calcium for a fuller body: calcium share of the GH ${Math.round(ca0)} to ${ca1} %, with ${sl(caSalt)}`,
    frac1 < frac0 && `Use ${frac1} % ${baseName} and the rest distilled water`,
  ].filter(Boolean);
  const water = {
    name: nextWaterName(w.name || 'Water'), volume: w.volume > 0 ? w.volume : 1, mode: 'target', parentId: w.id,
    notes: `Adjusted from ${w.name || 'Water'} after the tasting of ${fmtDate(t.date)}.`,
    base: { ...clone(w.base || { kind: 'distilled' }), fraction: frac1 },
    target: { gh: gh1, kh: kh1, caShare: ca1, mgSalt, caSalt, bufferSalt },
    salts: [],
  };
  return { items, hint: 'Magnesium and calcium pull flavour out of the coffee. Bicarbonate neutralises its acids. Calcium leans to body, magnesium to clarity.', water };
}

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
    <a class="guide" href="#/water/info"><svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c3.6 4.6 6 7.9 6 11.2a6 6 0 0 1-12 0C6 10.9 8.4 7.6 12 3z"/><path d="M9.4 14.4l1.8 1.8 3.5-3.7"/></svg><span class="row-main"><span class="row-title">Safe water</span><span class="row-sub">Food-grade salts, where to buy them, and how to keep made water fresh</span></span><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></a>
    <h2>Your waters</h2>
    <div class="unit-row"><span>Show hardness in</span>${scale('unit', unit(), Object.keys(UNITS), { labels: Object.values(UNITS).map((x) => x.short), required: true, label: 'Show hardness in' })}</div>
    ${ws.length ? `<ul class="rows">${comps.map(({ w, c }) => `<li><a class="row" href="#/water/${w.id}"><div class="row-main"><span class="row-title">${esc(w.name || 'Water')}</span>
      <span class="row-meta"><span>GH ${u(c.gh)}</span><span>KH ${u(c.kh)} ${uShort()}</span><span>${num(c.sum)} mg/L minerals</span></span>
      <span class="row-sub">${esc(subline(w, c))}</span></div></a></li>`).join('')}</ul>`
      : empty('Build brew water from distilled water and a few salts. Pick a target hardness and alkalinity and the app works out the grams, or enter the salts you already use.', '<a class="btn primary" href="#/water/new">New water</a>')}
    <h3 class="sub-h">Map</h3>
    ${gkMap(comps.map(({ w, c }, i) => ({ x: toUnit(c.kh, unit()), y: toUnit(c.gh, unit()), cls: 's1', label: comps.length <= 4 ? w.name || 'Water' : '', tip: `${w.name || 'Water'}: GH ${u(c.gh)}, KH ${u(c.kh)} ${uShort()}` })))}
    <h2>Bottled waters</h2>
    <p class="hint">Label values. Tap one to brew with it as it comes, or choose it as the starting water in a recipe and add minerals.</p>
    <ul class="rows compact">${BOTTLED.map((b) => { const c = compose({ mode: 'salts', base: { kind: 'label', fraction: 100, ions: b.ions }, salts: [] }); return `<li><button type="button" class="row" data-act="use-bottled" data-id="${b.id}" style="width:100%;background:none;border:0;text-align:left;font:inherit;color:inherit;cursor:pointer"><div class="row-main"><span class="row-title">${esc(b.name)}</span><span class="row-meta"><span>GH ${u(c.gh)}</span><span>KH ${u(c.kh)} ${uShort()}</span><span>${num(b.tds)} mg/L dry residue</span></span><span class="row-sub">${esc(b.origin)}</span></div></button></li>`; }).join('')}</ul>
    <h2>Concentrates</h2>
    <p class="hint">Stock solutions you dose with a syringe or a dropper. The app converts grams to millilitres, or to drops once your dropper is set below.</p>
    <div data-live="concs"></div>
    <div class="actions-row"><a class="btn" href="#/water/conc/new">New concentrate</a></div>
    <h3 class="sub-h">Dropper</h3>
    <p class="hint">Put a few drops of a concentrate on your scale, then enter how many drops and what they weigh. Water recipes then also give doses in drops. The app takes 1 mL of concentrate to weigh 1 g, which is right within a few percent.</p>
    <div class="grid2">${field('Drops weighed', input('dropCount', db.settings.dropCount ?? 20, { type: 'number' }))}${field('Their total weight', input('dropMass', db.settings.dropMass, { type: 'number', unit: 'g' }))}</div>
    <p class="ey" data-live="drop"></p>
  </div>`;
  const concRows = () => {
    const w0 = dropDefault();
    el.querySelector('[data-live=drop]').innerHTML = w0 ? `One drop weighs <b>${trim0(w0 * 1000, 1)} mg</b>.` : 'Enter both numbers to dose in drops.';
    el.querySelector('[data-live=concs]').innerHTML = `<ul class="rows compact">${db.concentrates.map((c) => {
      const p = concPerMlPerL(c), w = dropW(c);
      const per = (f) => (p.gh > 0 ? `GH ${trim0(toUnit(p.gh * f, unit()), 2)}` : `KH ${trim0(toUnit(p.kh * f, unit()), 2)}`);
      return `<li><a class="row" href="#/water/conc/${c.id}"><div class="row-main"><span class="row-title">${esc(c.name)}</span><span class="row-sub">${esc(SALTS[c.salt]?.label || c.salt)}, ${trim0(c.grams, 3)} g in ${num(c.volumeMl)} mL. In 1 L, 1 mL adds ${per(1)}${w ? ` and 1 drop adds ${per(w)}` : ''} ${uShort()}</span></div></a></li>`;
    }).join('')}</ul>`;
  };
  concRows();
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act=use-bottled]');
    if (!b) return;
    // reuse a saved "as it comes" water for this brand, or make one
    const id = b.dataset.id, info = bottled(id);
    const found = db.waters.find((w) => w.base?.brand === id && w.mode === 'salts' && !(w.salts || []).length && (w.base.fraction ?? 100) === 100);
    const w = found || upsert('waters', { name: info.name, volume: 1, mode: 'salts', notes: '', salts: [], base: { kind: 'label', brand: id, fraction: 100, ions: { ...info.ions }, caShare: 70 }, target: { gh: 80.7, kh: 40.1, caShare: 0, mgSalt: 'epsom', caSalt: 'cacl2', bufferSalt: 'nahco3' } });
    if (!found) toast(`${info.name} added to your waters`);
    go(`#/water/${w.id}`);
  });
  const st = { unit: unit(), dropCount: db.settings.dropCount ?? 20, dropMass: db.settings.dropMass ?? null };
  bindDraft(el, st, (path) => {
    if (path === 'unit') { setSetting('unit', st.unit || unit()); hooks.rerender(); return; }
    db.settings.dropCount = st.dropCount; setSetting('dropMass', st.dropMass);
    concRows();
  });
}

// Safe water: food-grade salts, a drinkable base, and keeping low-mineral water clean.
const SAFE_SALTS = [
  ['Epsom salt', 'magnesium sulfate, E518', 'Pharmacies sell it for internal use. Skip bath salts: many are scented or marked “do not ingest”.'],
  ['Baking soda', 'sodium bicarbonate, E500', 'The food-grade box from the baking aisle (alimentaire). Not the cleaning grade (technique or ménager), not washing soda (sodium carbonate, cristaux de soude), which irritates skin and eyes, and not baking powder.'],
  ['Potassium bicarbonate', 'E501', 'Beer- and wine-making shops sell it food grade.'],
  ['Calcium chloride', 'E509', 'Beer- and cheese-making suppliers. Never de-icing salt or the crystals from a moisture absorber. The anhydrous form gets hot as it dissolves, so add it to the water slowly.'],
  ['Magnesium chloride', 'E511', 'Pharmacies sell it in 20 g sachets. Unrefined nigari also holds other sea salts, so the app’s numbers would be off with it.'],
  ['Gypsum', 'calcium sulfate, E516', 'Beer-making shops (brewing salts) or tofu suppliers. Never plaster or garden gypsum.'],
];
const SAFE_SOURCES = [
  ['WHO: boiling water', 'https://www.who.int/publications/i/item/WHO-FWC-WSH-15.02'],
  ['Barista Hustle: DIY water recipes', 'https://www.baristahustle.com/blog/diy-water-recipes-redux/'],
  ['Third Wave Water: storing mixed water', 'https://support.thirdwavewater.com/en-US/how-do-i-store-my-third-wave-water-after-it-has-been-mixed-76618'],
];

export function info(el) {
  const ext = (label, href) => `<a href="${href}" target="_blank" rel="noopener">${esc(label)}</a>`;
  el.innerHTML = `${topbar('Safe water', { back: '#/water' })}
  <div class="pad">
    <p>Home-made brew water is as safe as tap water when two things hold: every ingredient is sold to be eaten, and the water stays clean until you brew with it.</p>
    <h2>Use food-grade salts only</h2>
    <p class="warn">Buy salts sold to be eaten: marked food grade (<i>alimentaire</i>), carrying their E number, or sold in a pharmacy for internal use. The same chemicals sold for cleaning, baths, gardens, de-icing or drying the air can carry impurities and are not tested for eating.</p>
    <ul class="rows compact">${SAFE_SALTS.map(([name, what, where]) => `<li><div class="row"><div class="row-main"><span class="row-title">${esc(name)} <span class="hint">(${esc(what)})</span></span><span class="row-sub">${esc(where)}</span></div></div></li>`).join('')}</ul>
    <p class="hint">Mineral drops and packets made for coffee are a simple alternative. Weigh salts on a scale that reads 0.01 g, label every jar and bottle with what is in it and the date, and keep them out of reach of children.</p>
    <h2>Start from drinking water</h2>
    <p>Distilled or demineralised water must be sold for drinking or for food. The cans sold for steam irons, batteries and car washes are not drinking water: they are often marked <i>non alimentaire</i>, and the process that removes minerals leaves bacteria and organic matter behind. A low-mineral bottled water, such as Montcalm or Mont Roucous, is a safe base.</p>
    <h2>Keep low-mineral water cold and clean</h2>
    <p>Tap water usually carries a trace of chlorine that keeps bacteria in check. Bottled, distilled and home-made waters have none, so once a bottle is open, germs from the air, your hands or the bottle can grow in it, faster when it is warm or in the light.</p>
    <ul class="steps">
      <li>Mix in clean bottles with tight caps. Rinse them with boiling water, or run them through the dishwasher, first.</li>
      <li>Keep made water and concentrates in the fridge, away from light.</li>
      <li>Make small batches: use made water within about a week and concentrates within about a month.</li>
      <li>Pour out what you need. Never put a spoon, finger or dropper that has touched something else into the bottle.</li>
      <li>Throw it away if it turns cloudy or slimy, smells, or anything floats in it.</li>
    </ul>
    <h2>Heat it before you drink it</h2>
    <p>Above 70 °C, bacteria and most viruses die within a minute, so pour-over water at 90 to 96 °C is well past the point that matters. Don’t drink made water cold, and don’t leave it standing in the kettle for days. For cold brew, use a freshly opened bottle and keep the brew in the fridge. For anyone with a weakened immune system, bring the water to a full boil first.</p>
    <p class="hint">General advice, not medical advice. Sources: ${SAFE_SOURCES.map(([l, h]) => ext(l, h)).join('; ')}.</p>
  </div>`;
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
    base: d.base.kind === 'label' && d.base.brand ? `brand:${d.base.brand}` : d.base.kind === 'label' && d.base.tap != null ? 'tap' : d.base.kind,
  };
  d._v = view;

  const renderStatic = () => {
    el.innerHTML = `${topbar(orig ? (d.name || 'Water') : 'New water', { back: '#/water', actions: '<button type="button" class="btn primary" data-act="save">Save</button>' })}
    <form class="pad form" onsubmit="return false">
      <div class="grid2">${field('Name', input('name', d.name, { placeholder: 'e.g. Light Mg water' }))}${field('Batch size', input('volume', d.volume, { type: 'number', unit: 'L' }))}</div>
      <h2>Starting water</h2>
      ${field('Base', select('_v.base', view.base, [['distilled', 'Distilled or reverse-osmosis water'], { group: 'Bottled water', options: BOTTLED.map((b) => [`brand:${b.id}`, b.name]) }, { group: 'Tap water', options: [['tap', 'A city’s tap water'], ['hardness', 'From GH and KH (TH and TAC)']] }, { group: 'Any other water', options: [['label', 'From its mineral values (mg/L)']] }], { label: 'Base' }))}
      <div data-live="base"></div>
      <h2>Minerals</h2>
      <p class="hint">Use food-grade salts only, and keep made water in the fridge. <a href="#/water/info">Safe water</a> says which to buy and how to store it.</p>
      ${scale('mode', d.mode, ['target', 'salts'], { labels: ['Aim for a GH and KH', 'Enter my own salts'], cls: 'wide', required: true, label: 'How to set the minerals' })}
      <div data-live="mode"></div>
      ${field('Notes', textarea('notes', d.notes, 'Where you buy the salts, how you store it, how it tastes'))}
    </form>
    <section class="result" data-live="result"></section>
    ${orig ? '<div class="pad"><div class="actions-row end"><button type="button" class="btn" data-act="share-link">Share water</button><button type="button" class="btn danger" data-act="delete">Delete water</button></div></div>' : ''}`;
    renderBase(); renderMode(); renderResult();
  };

  // cities matching what's typed: name, country or another name for the city, ignoring accents and case;
  // cities whose own name matches come first, so "paris" finds Paris before a suburb with "Pariset" in it
  let autoName = ''; // the name filled in for a city, replaced when another city is picked
  const fold = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const cityRank = (t, f) => {
    const n = fold(t.name);
    if (n.startsWith(f) || fold(tr(t.name)).startsWith(f)) return 0;
    if (n.includes(f)) return 1;
    if ((t.aliases || []).some((a) => fold(a).startsWith(f))) return 2;
    return 3;
  };
  const renderCities = (q) => {
    const ul = el.querySelector('[data-live=city-results]');
    if (!ul) return;
    const f = fold(q).trim();
    const hits = TAP.filter((t) => !f || [t.name, t.country, tr(t.name), tr(t.country), ...(t.aliases || [])].some((n) => fold(n).includes(f)))
      .map((t, i) => [f ? cityRank(t, f) : 0, i, t]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
    const shown = hits.slice(0, 12);
    ul.innerHTML = shown.map((t) => `<li><button type="button" class="city-pick" data-act="pick-city" data-id="${esc(t.id)}"><span>${esc(t.name)}</span><span class="muted">${esc(t.country)}</span></button></li>`).join('')
      + (hits.length > shown.length ? `<li class="hint">and ${hits.length - shown.length} more; type to narrow it down</li>` : '')
      + (!hits.length ? '<li class="hint">No city by that name yet.</li>' : '');
  };
  // start a city's water at a share that keeps the batch below about 60 ppm GH and 40 ppm KH
  let prevCity = '';
  const cityShare = (tp) => {
    const neat = compose({ mode: 'salts', base: { kind: 'label', fraction: 100, ions: tp.ions }, salts: [] });
    const f = Math.min(6000 / Math.max(neat.gh, 1), 4000 / Math.max(neat.kh, 1));
    return Math.max(5, Math.min(100, 5 * Math.floor(f / 5)));
  };
  const renderBase = () => {
    const b = d.base, box = el.querySelector('[data-live=base]');
    if (b.kind === 'distilled') { box.innerHTML = ''; return; }
    const frac = field('Share of the batch', input('base.fraction', b.fraction, { type: 'number', unit: '%' }), 'The rest is distilled water. Use less than 100 % to dilute hard water.');
    if (b.kind === 'label' && b.tap != null && !tapWater(b.tap)) {
      // a city's tap water, city not picked yet
      box.innerHTML = `<div class="field"><label class="field-label" for="city-q">Find your city</label>
        <input type="search" id="city-q" data-live="city-q" placeholder="City or country" autocomplete="off" aria-describedby="city-hint"></div>
        <ul class="city-results" data-live="city-results" aria-live="polite"></ul>
        <p class="hint" id="city-hint">${TAP.length} cities so far, each with the published values of its water company. Missing yours? Choose “From GH and KH” and copy the figures from your water bill or your water company’s website, or send that link to <a href="mailto:considra@walschaers.com">considra@walschaers.com</a> and the city may join the list.</p>`;
      renderCities('');
      return;
    }
    if (b.kind === 'label') {
      const br = bottled(b.brand), tp = !br && tapWater(b.tap);
      let note = br ? `Values from the ${esc(br.name)} label, in mg/L. Change them if your bottle says otherwise.` : 'Copy the mineral values from the label, in mg/L.';
      if (tp) {
        const neat = compose({ mode: 'salts', base: { kind: 'label', fraction: 100, ions: tp.ions }, salts: [] });
        const hard = neat.gh > 120 || neat.kh > 80;
        note = `<span class="city-line"><b>${esc(tp.name)}, ${esc(tp.country)}</b> <button type="button" class="btn small" data-act="change-city">Change city</button></span></p>
          <p class="hint">${esc(tp.source)}, ${esc(tp.year)}, in mg/L. <a href="${esc(tp.url)}" target="_blank" rel="noopener">Source</a>. On its own it has a GH of about ${u(neat.gh)} and a KH of about ${u(neat.kh)} ${uShort()}, ${hard ? 'far harder than brewing water, so use a small share and make up the rest with distilled water.' : 'soft enough to make up most of the batch.'}</p>
          <p class="hint">${esc(tp.note)} Your water bill gives the values for your area; change them below if they differ. Tap water also carries a trace of chlorine, which a carbon filter jug takes out.`;
      }
      box.innerHTML = `${frac}<p class="hint">${note}</p><div class="grid3">${IONS.map((i) => field(ION_LABEL[i], input(`base.ions.${i}`, b.ions?.[i], { type: 'number', unit: 'mg/L' }))).join('')}</div>`;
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
        <div class="salt-rows">${(d.salts || []).map((s, i) => `<div class="salt-row" ${s.conc ? 'style="grid-template-columns: 1fr 70px 84px 36px"' : ''}>
          <select data-act-sel="src" data-i="${i}" aria-label="Mineral ${i + 1}">${srcOpts.map(([k, l]) => `<option value="${esc(k)}" ${(s.conc ? `conc:${s.conc}` : `salt:${s.salt}`) === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
          ${s.conc ? `<input type="text" inputmode="decimal" data-amt="${i}" value="${esc(s.unit === 'drops' ? String(s.drops ?? 0) : trim0(s.ml ?? 0, 2))}" aria-label="${s.unit === 'drops' ? 'Drops' : 'Millilitres'}"><select data-act-sel="unit" data-i="${i}" aria-label="Unit"><option value="ml" ${s.unit !== 'drops' ? 'selected' : ''}>mL</option><option value="drops" ${s.unit === 'drops' ? 'selected' : ''}>drops</option></select>`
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
      const alts = db.concentrates.filter((k) => k.salt === s.salt).map((k) => {
        const ml = (s.mgL * v) / concMgPerMl(k);
        const dr = mlToDrops(k, ml);
        if (dr != null && dr < 0.5) return `<em>${esc(k.name)} is too strong for this: less than 1 drop</em>`;
        if (dr != null && dr <= MAX_DROPS) return `<em>or <strong>${dropsTxt(Math.round(dr))}</strong> of ${esc(k.name)} (${trim0(ml, 2)} mL)</em>`;
        return `<em>or ${trim0(ml, 1)} mL of ${esc(k.name)}</em>`;
      });
      return `<li><b>${grams(g)} g</b> <span>${esc(SALTS[s.salt].label)}</span>${alts.join('')}</li>`;
    });
    // What you actually get when each mineral that can be dropped is rounded to whole drops
    let whole = null;
    if (d.mode === 'target') {
      let used = false;
      const salts = c.salts.map((s) => {
        const pick = db.concentrates.find((k) => { const dr = mlToDrops(k, (s.mgL * v) / concMgPerMl(k)); return k.salt === s.salt && dr != null && dr >= 0.5 && dr <= MAX_DROPS; });
        if (!pick) return s;
        used = true;
        const n = Math.round(mlToDrops(pick, (s.mgL * v) / concMgPerMl(pick)));
        return { salt: s.salt, mgL: (concMgPerMl(pick) * dropsToMl(pick, n)) / v };
      });
      if (used) whole = compose({ mode: 'salts', base: effective(d).base, salts });
    }
    const dropsNoWeight = d.mode === 'salts' && (d.salts || []).some((s) => s.conc && s.unit === 'drops' && !dropW(get('concentrates', s.conc)));
    const baseL = d.base.kind !== 'distilled' ? (v * (d.base.fraction ?? 100)) / 100 : 0;
    const baseName = esc(baseWaterName(d.base) || 'your base water');
    const usesConc = d.mode === 'salts' && (d.salts || []).some((s) => s.conc);
    const ionRows = IONS.map((i) => [ION_LABEL[i], `${trim0(c.ions[i], 1)} mg/L`, c.base[i] > 0.05 ? `${trim0(c.base[i], 1)} mg/L` : '']);
    const caPct = c.gh > 0 ? (100 * (c.ions.Ca / MM.Ca)) / (c.gh / 100.087) : null;
    box.innerHTML = `<div class="pad">
      <h2>To make ${trim0(v, 2)} L</h2>
      ${d.mode === 'target' || !usesConc ? `<ol class="steps">
        <li>${!baseL ? `Start with <b>${trim0(v, 2)} L</b> of distilled water.` : baseL >= v - 1e-9 ? `Start with <b>${trim0(v, 2)} L</b> of ${baseName}.` : `Start with <b>${trim0(baseL, 2)} L</b> of ${baseName} and top up to ${trim0(v, 2)} L with distilled water.`}</li>
        ${lines.length ? `<li>Dissolve<ul class="dose">${lines.join('')}</ul></li>` : ''}
      </ol>
      ${whole ? `<p class="hint">Rounded to whole drops, the water comes out at GH ${u(whole.gh)} and KH ${u(whole.kh)} ${uShort()}.</p>` : ''}` : `<p class="hint">Mix the amounts above into ${!baseL ? `${trim0(v, 2)} L of distilled water` : baseL >= v - 1e-9 ? `${trim0(v, 2)} L of ${baseName}` : `${trim0(baseL, 2)} L of ${baseName} topped up to ${trim0(v, 2)} L with distilled water`}.</p>`}
      ${dropsNoWeight ? '<p class="warn">Set your drop weight under Dropper on the Water page so drops can be counted.</p>' : ''}
      ${c.warnings.map((w) => `<p class="warn">${esc(w)}</p>`).join('')}
      ${readout([[u(c.gh), `GH ${uShort()}`], [u(c.kh), `KH ${uShort()}`], [num(c.sum), 'mg/L minerals'], caPct != null ? [`${Math.round(caPct)}%`, 'of GH is calcium'] : null])}
      ${gkMap([{ x: toUnit(c.kh, unit()), y: toUnit(c.gh, unit()), cls: 's1', label: d.name || 'This water', tip: `GH ${u(c.gh)}, KH ${u(c.kh)} ${uShort()}` }])}
      <details class="tool"><summary>Ion breakdown</summary>${dataTable(['Ion', 'In the water', 'From the base'], ionRows)}<p class="hint">Minerals are the sum of dissolved ions. A TDS pen reads conductivity on its own scale, so it will show a different number.</p></details>
    </div>`;
  };

  renderStatic();
  bindDraft(el, d, (k) => {
    if (k === '_v.base') {
      const v = view.base || 'distilled';
      if (v.startsWith('brand:')) {
        const br = bottled(v.slice(6));
        Object.assign(d.base, { kind: 'label', brand: br.id, ions: { ...br.ions } });
        delete d.base.tap;
        if (!d.name) { d.name = tr(`${br.name} based`); el.querySelector('[data-bind=name]').value = d.name; }
      } else if (v === 'tap') {
        // pick the city next, in the search below
        if (!(d.base.kind === 'label' && d.base.tap != null)) Object.assign(d.base, { kind: 'label', tap: '', ions: {} });
        delete d.base.brand;
      } else { d.base.kind = v; delete d.base.brand; delete d.base.tap; }
      renderBase();
    }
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
    if (s.conc && s.unit === 'drops') s.drops = val; else if (s.conc) s.ml = val; else s.mgL = (val * 1000) / (d.volume > 0 ? d.volume : 1);
    renderResult();
  });
  el.addEventListener('change', (e) => {
    const sel = e.target.dataset.actSel;
    if (sel !== 'src' && sel !== 'unit') return;
    const i = +e.target.dataset.i;
    if (sel === 'src') {
      const [kind, key] = e.target.value.split(':');
      // keep the same amount of mineral when switching between a salt and a concentrate of it
      const prev = effective({ ...d, salts: [d.salts[i]] }).salts[0];
      if (kind === 'conc') {
        const c = get('concentrates', key);
        const ml = prev && prev.salt === c.salt ? (prev.mgL * (d.volume > 0 ? d.volume : 1)) / concMgPerMl(c) : null;
        d.salts[i] = dropW(c) ? { conc: key, unit: 'drops', drops: ml != null ? Math.round(mlToDrops(c, ml)) : 10 } : { conc: key, ml: ml != null ? +ml.toFixed(2) : 10 };
      } else {
        d.salts[i] = { salt: key, mgL: prev && prev.salt === key ? prev.mgL : prev?.mgL || 50 };
      }
    } else {
      const s = d.salts[i], c = get('concentrates', s.conc);
      if (e.target.value === 'drops') { s.drops = dropW(c) ? Math.round(mlToDrops(c, s.ml || 0)) : 0; s.unit = 'drops'; delete s.ml; }
      else { s.ml = +dropsToMl(c, s.drops || 0).toFixed(2); delete s.unit; delete s.drops; }
    }
    renderMode(); renderResult();
  });
  el.addEventListener('input', (e) => { if (e.target.matches('[data-live=city-q]')) renderCities(e.target.value); });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'add-salt') { (d.salts ||= []).push({ salt: 'cacl2', mgL: 20 }); renderMode(); renderResult(); }
    if (a === 'del-salt') { d.salts.splice(+b.dataset.i, 1); renderMode(); renderResult(); }
    if (a === 'pick-city') {
      const tp = tapWater(b.dataset.id); if (!tp) return;
      // a new city gets its own starting share (hard water a small share, soft water most of the batch)
      const sameCity = d.base.tap === tp.id || (d.base.tap === '' && prevCity === tp.id);
      Object.assign(d.base, { kind: 'label', tap: tp.id, ions: sameCity ? d.base.ions : { ...tp.ions } });
      delete d.base.brand;
      if (!sameCity) d.base.fraction = cityShare(tp);
      if (!d.name || d.name === autoName || / tap water based$/.test(d.name)) { d.name = autoName = tr(`${tp.name} tap water based`); el.querySelector('[data-bind=name]').value = d.name; }
      renderBase(); renderResult();
      el.querySelector('[data-act=change-city]')?.focus();
    }
    if (a === 'change-city') {
      prevCity = d.base.tap; d.base.tap = ''; renderBase();
      el.querySelector('[data-live=city-q]')?.focus();
    }
    if (a === 'save') {
      if (d.base.kind === 'label' && d.base.tap != null && !tapWater(d.base.tap)) { toast('Pick a city, or choose another starting water'); el.querySelector('[data-live=city-q]')?.focus(); return; }
      const out = clone(d); delete out._v;
      if (out.base.kind !== 'label' || !out.base.tap) delete out.base.tap;
      if (!out.name) out.name = 'Water';
      const saved = upsert('waters', out); toast('Water saved'); go(`#/water/${saved.id}`);
    }
    if (a === 'share-link') shareLink(d, 'water');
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
    <p class="hint">Use a food-grade salt, and keep the bottle in the fridge. See <a href="#/water/info">Safe water</a>.</p>
    <div class="grid2">${field('Amount of salt', input('grams', d.grams, { type: 'number', unit: 'g' }))}${field('Made up to', input('volumeMl', d.volumeMl, { type: 'number', unit: 'mL' }))}</div>
    ${field('Drop weight for this bottle', input('dropWeight', d.dropWeight, { type: 'number', unit: 'g', placeholder: dropDefault() ? trim0(dropDefault(), 4) : '' }), 'Leave empty to use the dropper weight from the Water page. Fill it in if this bottle has a different dropper.')}
    <div data-live="out"></div>
    ${orig ? '<div class="actions-row end"><button type="button" class="btn danger" data-act="delete">Delete concentrate</button></div>' : ''}
  </form>`;
  const out = () => {
    const ok = d.grams > 0 && d.volumeMl > 0;
    const p = ok ? concPerMlPerL(d) : null;
    const sol = SALTS[d.salt]?.solubility;
    const gL = ok ? (d.grams * 1000) / d.volumeMl : 0;
    const w = dropW(d);
    el.querySelector('[data-live=out]').innerHTML = ok ? `${readout([[trim0(concMgPerMl(d), 3), 'mg per mL'], p.gh > 0 ? [trim0(toUnit(p.gh, unit()), 3), `GH ${uShort()} per mL/L`] : null, p.kh > 0 ? [trim0(toUnit(p.kh, unit()), 3), `KH ${uShort()} per mL/L`] : null, w && p.gh > 0 ? [trim0(toUnit(p.gh * w, unit()), 3), `GH ${uShort()} per drop/L`] : null, w && p.kh > 0 ? [trim0(toUnit(p.kh * w, unit()), 3), `KH ${uShort()} per drop/L`] : null])}
      <p class="hint">Adding 1 mL, or 1 drop, of this to 1 L of water raises it by the amounts above.</p>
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
