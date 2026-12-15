// Research export: one anonymised record per tasting, in the format a future open dataset would use.
// Nothing here sends data anywhere. See docs/research-format.md for every field.
import { db, get, save } from './store.js';
import { NOTES, CVA, cvaScore, noteInfo } from './lexicon.js';
import { IONS, SALTS } from './chem.js';
import { composeWater, effective } from './water.js';
import { bottled, tapWater } from './catalog.js';
import { extractionYield, daysOffRoast, restInfo, recipeWater } from './model.js';

export const SCHEMA = 'considra-research/0.2';

// Identity on this phone: a random contributor ID, and a secret used to derive record IDs.
// Neither is linked to a name; both travel with backups so IDs stay stable on a new phone.
function ids() {
  const s = db.settings;
  if (!s.researchId || !s.researchSecret) {
    const rnd = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
    s.researchId ||= rnd();
    s.researchSecret ||= rnd();
    save();
  }
  return { contributor: s.researchId, secret: s.researchSecret };
}

// Record IDs are a hash of the secret and the tasting, so they are stable but reveal nothing (the app's own IDs encode a timestamp).
async function hashId(secret, id) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${secret}:${id}`));
  return Array.from(new Uint8Array(buf).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
}

// User-typed labels (roaster, origin, variety, grinder...) are kept, trimmed and capped in length.
const label = (v) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, 60) : null);
const num = (v, d = 2) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.round(+v * 10 ** d) / 10 ** d : null);
const list = (a) => (Array.isArray(a) && a.length ? [...a] : []);
const month = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}/.test(iso) ? iso.slice(0, 7) : null);

function waterRecord(w) {
  if (!w) return null;
  const eff = effective(w), c = composeWater(w);
  const b = eff.base || { kind: 'distilled' };
  const base = b.kind === 'distilled' ? 'distilled' : b.kind === 'hardness' ? 'tap-from-gh-kh' : bottled(b.brand) ? `bottled:${b.brand}` : tapWater(b.tap) ? `tap:${b.tap}` : 'label';
  return {
    base,
    base_share_pct: b.kind === 'distilled' ? 0 : num(b.fraction ?? 100, 0),
    mode: w.mode === 'target' ? 'target-gh-kh' : 'own-salts',
    salts_mg_per_l: c.salts.map((s) => ({ salt: s.salt, formula: SALTS[s.salt]?.formula || null, mg_per_l: num(s.mgL, 2) })),
    ions_mg_per_l: Object.fromEntries(IONS.map((i) => [i, num(c.ions[i], 2)])),
    gh_ppm_caco3: num(c.gh, 1),
    kh_ppm_caco3: num(c.kh, 1),
    source: 'calculated',
  };
}

async function record(t, contributor, secret) {
  const bean = get('beans', t.beanId), r = get('recipes', t.recipeId);
  const w = get('waters', t.waterId) || get('waters', r?.waterId);
  const b = t.brew || {};
  const dose = num(b.dose ?? r?.dose, 1), water = num(b.water ?? (r ? recipeWater(r) : null), 0);
  const ey = extractionYield(t);
  const notes = (t.notes || []).map((n) => {
    const info = noteInfo(n.id, db.customNotes);
    // own descriptors are free text: only their family is shared
    return NOTES.has(n.id) ? { id: n.id, family: info.cat, sca: !!info.sca, intensity: n.intensity || 2, phases: list(n.phases) } : { id: 'custom', family: info.cat, sca: false, intensity: n.intensity || 2, phases: list(n.phases) };
  });
  const scores = Object.fromEntries(CVA.map(([k]) => [k, t.scores?.[k] >= 1 ? t.scores[k] : null]));
  const it = t.intensity || {};
  const rs = restInfo(t);
  return {
    schema: SCHEMA,
    record_id: await hashId(secret, t.id),
    contributor_id: contributor,
    month: month(t.date),
    coffee: bean ? {
      roaster: label(bean.roaster), country: label(bean.origin), region: label(bean.region), producer: label(bean.producer),
      variety: label(bean.variety), process: label(bean.process), roast_level: label(bean.roastLevel),
      altitude_m: num(bean.altitude, 0), days_off_roast: daysOffRoast(t),
      rest_days: rs?.rest ?? null, frozen: rs ? rs.frozen : null, days_frozen: rs?.frozen ? rs.frozenDays : null,
    } : null,
    brew: {
      method: label(r?.method), dose_g: dose, water_g: water, ratio: dose && water ? num(water / dose, 2) : num(r?.ratio, 2),
      temp_c: num(b.temp ?? r?.temp, 1), grinder: label(r?.grinder), grind: label(b.grind || r?.grind), filter: label(r?.filter),
      brew_time_s: num(b.time, 0), beverage_g: num(b.beverage, 1), tds_pct: num(b.tds, 2), ey_pct: ey != null ? num(ey, 2) : null,
      pours: r ? (r.pours || []).filter((p) => p.to > 0).map((p) => ({ t_s: num(p.t, 0), to_g: num(p.to, 0) })) : [],
    },
    water: waterRecord(w),
    tasting: {
      notes,
      intensity_0_5: { acidity: it.acidity ?? null, sweetness: it.sweetness ?? null, body: it.body ?? null, bitterness: it.bitterness ?? null },
      acidity_kind: list(t.acidityKind), acidity_character: list(t.acidityFeel), mouthfeel: list(t.mouthfeel),
      finish_length: t.finishLength || null, finish: list(t.finish),
      extraction_feel: t.extraction ?? null, strength_feel: t.strength ?? null,
      cva_affective_1_9: scores, cva_score: cvaScore(t.scores),
    },
  };
}

// Tastings worth sharing: not example data, not café cups (no recipe or water of yours, and the café is a place you went),
// and with at least some sensory information.
const shareable = (t) => !t.example && !t.cafe && ((t.notes || []).length || cvaScore(t.scores) != null || t.scores?.overall >= 1 || t.extraction != null);

export async function researchRecords() {
  const { contributor, secret } = ids();
  const ts = db.tastings.filter(shareable).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  return Promise.all(ts.map((t) => record(t, contributor, secret)));
}

export function researchSummary() {
  return { shareable: db.tastings.filter(shareable).length, examples: db.tastings.filter((t) => t.example).length, cafe: db.tastings.filter((t) => !t.example && t.cafe).length, other: db.tastings.filter((t) => !t.example && !t.cafe && !shareable(t)).length };
}

export function toJSON(records) {
  return JSON.stringify({ schema: SCHEMA, exported: new Date().toISOString().slice(0, 7), licence_suggested: 'CC0-1.0', records }, null, 2);
}

// Flat table: one row per tasting. Lists are joined with ';', note entries as id:intensity:phases.
export function toCSV(records) {
  const cols = [
    ['record_id', (r) => r.record_id], ['contributor_id', (r) => r.contributor_id], ['month', (r) => r.month],
    ...['roaster', 'country', 'region', 'producer', 'variety', 'process', 'roast_level', 'altitude_m', 'days_off_roast', 'rest_days', 'frozen', 'days_frozen'].map((k) => [`coffee_${k}`, (r) => r.coffee?.[k]]),
    ...['method', 'dose_g', 'water_g', 'ratio', 'temp_c', 'grinder', 'grind', 'filter', 'brew_time_s', 'beverage_g', 'tds_pct', 'ey_pct'].map((k) => [k, (r) => r.brew[k]]),
    ['pours', (r) => r.brew.pours.map((p) => `${p.t_s}:${p.to_g}`).join(';')],
    ['water_base', (r) => r.water?.base], ['water_base_share_pct', (r) => r.water?.base_share_pct], ['water_mode', (r) => r.water?.mode],
    ['water_salts_mg_per_l', (r) => r.water?.salts_mg_per_l.map((s) => `${s.salt}:${s.mg_per_l}`).join(';')],
    ...IONS.map((i) => [`${i}_mg_per_l`, (r) => r.water?.ions_mg_per_l[i]]),
    ['gh_ppm_caco3', (r) => r.water?.gh_ppm_caco3], ['kh_ppm_caco3', (r) => r.water?.kh_ppm_caco3],
    ['notes', (r) => r.tasting.notes.map((n) => `${n.id}:${n.intensity}:${n.phases.join('+')}`).join(';')],
    ['note_families', (r) => r.tasting.notes.map((n) => n.family).join(';')],
    ...['acidity', 'sweetness', 'body', 'bitterness'].map((k) => [`intensity_${k}`, (r) => r.tasting.intensity_0_5[k]]),
    ['acidity_kind', (r) => r.tasting.acidity_kind.join(';')], ['acidity_character', (r) => r.tasting.acidity_character.join(';')],
    ['mouthfeel', (r) => r.tasting.mouthfeel.join(';')], ['finish_length', (r) => r.tasting.finish_length], ['finish', (r) => r.tasting.finish.join(';')],
    ['extraction_feel', (r) => r.tasting.extraction_feel], ['strength_feel', (r) => r.tasting.strength_feel],
    ...CVA.map(([k]) => [`cva_${k}`, (r) => r.tasting.cva_affective_1_9[k]]), ['cva_score', (r) => r.tasting.cva_score],
  ];
  const cell = (v) => { if (v == null) return ''; const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.map(([h]) => h).join(','), ...records.map((r) => cols.map(([, f]) => cell(f(r))).join(','))].join('\n') + '\n';
}
