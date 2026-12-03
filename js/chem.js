// Brew-water chemistry. All concentrations in mg/L; hardness and alkalinity in mg/L as CaCO3 ("ppm").

export const MM = { Ca: 40.078, Mg: 24.305, Na: 22.990, K: 39.098, HCO3: 61.016, SO4: 96.058, Cl: 35.453 };
export const IONS = ['Ca', 'Mg', 'Na', 'K', 'HCO3', 'SO4', 'Cl'];
export const ION_LABEL = { Ca: 'Calcium', Mg: 'Magnesium', Na: 'Sodium', K: 'Potassium', HCO3: 'Bicarbonate', SO4: 'Sulfate', Cl: 'Chloride' };
const CACO3 = 100.087;

export const SALTS = {
  epsom:  { label: 'Epsom salt',              formula: 'MgSO4·7H2O', mm: 246.47,  ions: { Mg: 1, SO4: 1 }, role: 'mg' },
  mgcl2:  { label: 'Magnesium chloride',      formula: 'MgCl2·6H2O', mm: 203.30,  ions: { Mg: 1, Cl: 2 },  role: 'mg' },
  cacl2:  { label: 'Calcium chloride',        formula: 'CaCl2·2H2O', mm: 147.01,  ions: { Ca: 1, Cl: 2 },  role: 'ca' },
  cacl2a: { label: 'Calcium chloride, anhydrous', formula: 'CaCl2',  mm: 110.98,  ions: { Ca: 1, Cl: 2 },  role: 'ca' },
  gypsum: { label: 'Gypsum',                  formula: 'CaSO4·2H2O', mm: 172.17,  ions: { Ca: 1, SO4: 1 }, role: 'ca', solubility: 2.4 },
  nahco3: { label: 'Baking soda',             formula: 'NaHCO3',     mm: 84.007,  ions: { Na: 1, HCO3: 1 }, role: 'buffer', solubility: 90 },
  khco3:  { label: 'Potassium bicarbonate',   formula: 'KHCO3',      mm: 100.115, ions: { K: 1, HCO3: 1 },  role: 'buffer' },
};

export const zeroIons = () => Object.fromEntries(IONS.map((i) => [i, 0]));

export function ionsFromSalt(salt, mgL) {
  const s = SALTS[salt];
  const out = zeroIons();
  if (!s || !(mgL > 0)) return out;
  const mmol = mgL / s.mm;
  for (const [ion, n] of Object.entries(s.ions)) out[ion] += mmol * n * MM[ion];
  return out;
}

export function addIons(a, b, f = 1) {
  const o = zeroIons();
  for (const i of IONS) o[i] = (a?.[i] || 0) + f * (b?.[i] || 0);
  return o;
}

export const gh = (ions) => CACO3 * ((ions.Ca || 0) / MM.Ca + (ions.Mg || 0) / MM.Mg);
export const kh = (ions) => (CACO3 / 2) * (ions.HCO3 || 0) / MM.HCO3;
export const ionSum = (ions) => IONS.reduce((s, i) => s + (ions[i] || 0), 0);

// Hardness units
export const UNITS = {
  ppm: { label: 'ppm CaCO₃', short: 'ppm', per: 1 },
  fH:  { label: '°f (French)', short: '°f', per: 10.009 },
  dH:  { label: '°dH (German)', short: '°dH', per: 17.848 },
};
export const toUnit = (ppm, u) => ppm / UNITS[u].per;
export const fromUnit = (v, u) => v * UNITS[u].per;

// Ions implied by a GH/KH measurement (e.g. a tap-water report), with a given Ca share of the hardness
export function ionsFromHardness(GH, KH, caSharePct = 70) {
  const f = Math.min(1, Math.max(0, caSharePct / 100));
  const hard = Math.max(0, GH || 0) / CACO3;
  return { ...zeroIons(), Ca: f * hard * MM.Ca, Mg: (1 - f) * hard * MM.Mg, HCO3: (Math.max(0, KH || 0) / (CACO3 / 2)) * MM.HCO3 };
}

// Base water contribution: label ions scaled by the fraction of the batch that is base water
export function baseIons(base) {
  if (!base || base.kind === 'distilled') return zeroIons();
  const f = base.fraction == null ? 1 : base.fraction / 100;
  return addIons(zeroIons(), base.ions || {}, f);
}

// Full composition of a water recipe: { ions, gh, kh, sum, salts:[{salt, mgL}] , warnings }
export function compose(w) {
  const warnings = [];
  const b = baseIons(w.base);
  let salts = [];
  if (w.mode === 'target') {
    const r = solve(w.target || {}, b);
    salts = r.salts;
    warnings.push(...r.warnings);
  } else {
    salts = (w.salts || []).filter((s) => SALTS[s.salt] && s.mgL > 0);
  }
  let ions = b;
  for (const s of salts) ions = addIons(ions, ionsFromSalt(s.salt, s.mgL));
  for (const s of salts) {
    const sol = SALTS[s.salt].solubility;
    if (sol && s.mgL / 1000 > sol) warnings.push(`${SALTS[s.salt].label} won't fully dissolve above about ${sol} g/L.`);
  }
  if (ions.Na > 30) warnings.push(`Sodium is ${ions.Na.toFixed(0)} mg/L; most brew-water guides keep it lower, around 10 mg/L.`);
  return { ions, gh: gh(ions), kh: kh(ions), sum: ionSum(ions), salts, warnings, base: b };
}

// Inverse problem: hit target GH/KH (ppm CaCO3) with a chosen Ca share of the hardness and chosen salts.
export function solve(t, base = zeroIons()) {
  const warnings = [];
  const GH = Math.max(0, +t.gh || 0), KH = Math.max(0, +t.kh || 0);
  const share = Math.min(1, Math.max(0, (t.caShare ?? 0) / 100));
  const hard = GH / CACO3; // mmol/L of Ca+Mg
  const wantCa = share * hard, wantMg = (1 - share) * hard;
  const haveCa = (base.Ca || 0) / MM.Ca, haveMg = (base.Mg || 0) / MM.Mg;
  const wantHCO3 = KH / (CACO3 / 2), haveHCO3 = (base.HCO3 || 0) / MM.HCO3;
  const salts = [];
  // below 0.5 mg/L an addition changes GH or KH by well under 1 ppm and can't be weighed, so it is left out
  const add = (salt, mmol) => { if (mmol * SALTS[salt].mm >= 0.5) salts.push({ salt, mgL: mmol * SALTS[salt].mm }); };
  // GH comes first: calcium or magnesium already in the base water counts toward it, so the share may shift
  let ca = wantCa, mg = wantMg;
  if (haveCa > ca) { ca = haveCa; mg = Math.max(haveMg, hard - ca); }
  if (haveMg > mg) { mg = haveMg; ca = Math.max(haveCa, hard - mg); }
  if (haveCa + haveMg > hard + 1e-9) warnings.push('Your base water is already harder than the target. Dilute it with more distilled water.');
  else if (ca + mg > 0 && Math.abs(ca / (ca + mg) - share) > 0.005) warnings.push(`The base water brings its own calcium and magnesium, so the calcium share of the GH comes out at ${Math.round((100 * ca) / (ca + mg))} % instead of ${Math.round(100 * share)} %. The GH is on target.`);
  if (haveHCO3 > wantHCO3 + 1e-9) warnings.push('Your base water already has more alkalinity than the target. Dilute it with more distilled water.');
  add(t.mgSalt || 'epsom', mg - haveMg);
  add(t.caSalt || 'cacl2', ca - haveCa);
  add(t.bufferSalt || 'nahco3', wantHCO3 - haveHCO3);
  return { salts, warnings };
}

// Concentrates: grams of salt made up to volumeMl of solution
export const concMgPerMl = (c) => (c.grams * 1000) / c.volumeMl;
export function concPerMlPerL(c) {
  const ions = ionsFromSalt(c.salt, concMgPerMl(c)); // 1 mL into 1 L
  return { gh: gh(ions), kh: kh(ions), ions };
}

// Preset targets: the Barista Hustle "DIY water recipes redux" recipes (Epsom + baking soda, 1000 ppm concentrates).
export const TARGETS = [
  { id: 'melbourne', label: 'Melbourne', gh: 23.7, kh: 11.5 },
  { id: 'budapest', label: 'WOC Budapest', gh: 51.2, kh: 40.1 },
  { id: 'sca', label: 'SCA', gh: 68.6, kh: 40.1 },
  { id: 'rao', label: 'Rao', gh: 75.7, kh: 50.1 },
  { id: 'bh', label: 'Barista Hustle', gh: 80.7, kh: 40.1 },
  { id: 'hendon', label: 'Hendon', gh: 99.9, kh: 30.8 },
  { id: 'prettyhard', label: 'Pretty Hard', gh: 126.1, kh: 35.1 },
  { id: 'hardaf', label: 'Hard dot AF', gh: 176.8, kh: 45.2 },
];

export const PRESET_CONCENTRATES = [
  { name: 'Hardness (BH)', salt: 'epsom', grams: 2.45, volumeMl: 1000 },
  { name: 'Buffer (BH)', salt: 'nahco3', grams: 1.68, volumeMl: 1000 },
];
