// Ready-made choices: bottled waters (label values, mg/L), producing countries, varieties and roasters.

// Values as printed on current labels (Montcalm: Montcalm and shop labels, 2026; Mont Roucous, Volvic,
// Wattwiller, Evian: Nestlé Waters label table, June 2024; Spa Reine: current Belgian label). Edit in the app if your bottle differs.
export const BOTTLED = [
  { id: 'montcalm', name: 'Montcalm', origin: 'France, Ariège', tds: 32, ions: { Ca: 3, Mg: 0.7, Na: 2.2, K: 0.6, HCO3: 5.2, SO4: 10, Cl: 0.6 } },
  { id: 'mont-roucous', name: 'Mont Roucous', origin: 'France, Tarn', tds: 30, ions: { Ca: 2.6, Mg: 0.4, Na: 3.2, K: 0.4, HCO3: 6.3, SO4: 2.4, Cl: 3 } },
  { id: 'spa-reine', name: 'Spa Reine', origin: 'Belgium, Spa', tds: 38, ions: { Ca: 5, Mg: 2, Na: 3, K: 0.5, HCO3: 17, SO4: 4, Cl: 5 } },
  { id: 'volvic', name: 'Volvic', origin: 'France, Auvergne', tds: 130, ions: { Ca: 12, Mg: 8, Na: 12, K: 6, HCO3: 74, SO4: 9, Cl: 15 } },
  { id: 'wattwiller', name: 'Wattwiller', origin: 'France, Alsace', tds: 155, ions: { Ca: 3, Mg: 11, Na: 3, K: 1, HCO3: 135, SO4: 34 } },
  { id: 'evian', name: 'Evian', origin: 'France, Haute-Savoie', tds: 345, ions: { Ca: 80, Mg: 26, Na: 6.5, K: 1, HCO3: 360, SO4: 15, Cl: 10 } },
];
export const bottled = (id) => BOTTLED.find((b) => b.id === id);

// Tap water of a few cities: typical values in mg/L. They vary by district and month, so the app says so and lets you edit them.
// Paris: Eau de Paris's published average (laboratory analyses). The ARS's monthly checks in 2025 and 2026 found a hardness
// of 25 to 29 °f depending on district and month (cdn.paris.fr reports by distribution unit).
export const TAP = [
  { id: 'paris', name: 'Paris', source: 'Eau de Paris average', range: 'The ARS’s monthly checks in 2025 and 2026 found a hardness between 25 and 29 °f, depending on district and month.', ions: { Ca: 90, Mg: 6, Na: 10, K: 2, HCO3: 220, SO4: 30, Cl: 20 } },
];
export const tapWater = (id) => TAP.find((t) => t.id === id);
// The name to show for a base water, or '' when it has none (distilled, or values typed in by hand)
export const baseWaterName = (b) => (b?.brand && bottled(b.brand)?.name) || (b?.tap && tapWater(b.tap) ? `${tapWater(b.tap).name} tap water` : '');

export const COUNTRIES = [
  'Ethiopia', 'Kenya', 'Rwanda', 'Burundi', 'Uganda', 'Tanzania', 'DR Congo', 'Malawi', 'Zambia', 'Yemen',
  'Colombia', 'Brazil', 'Peru', 'Bolivia', 'Ecuador', 'Panama', 'Costa Rica', 'Guatemala', 'Honduras', 'El Salvador',
  'Nicaragua', 'Mexico', 'Jamaica', 'Dominican Republic', 'Hawaii (USA)',
  'Indonesia', 'Papua New Guinea', 'India', 'China', 'Taiwan', 'Thailand', 'Myanmar', 'Vietnam', 'Laos', 'Philippines', 'Timor-Leste',
];

export const VARIETIES = [
  'Gesha', 'Bourbon', 'Pink Bourbon', 'Red Bourbon', 'Yellow Bourbon', 'Typica', 'Caturra', 'Catuaí', 'Mundo Novo', 'Pacamara',
  'Pacas', 'Maragogype', 'SL28', 'SL34', 'SL28, SL34', 'Ruiru 11', 'Batian', 'Castillo', 'Tabi', 'Sidra', 'Wush Wush', 'Java',
  'Laurina', 'Mokka', 'Heirloom', '74110', '74112', '74158', 'Kurume', 'Dega', 'Wolisho', 'Catimor', 'Sarchimor',
  'Parainema', 'Marsellesa', 'Centroamericano', 'Eugenioides', 'Liberica',
];

// [name, city]
export const ROASTERS = [
  ['Substance', 'Paris'], ['Datura', 'Paris'], ['Tanat', 'Paris'], ['Terres de Café', 'Paris'], ['The Picky Chemist', 'Beaufays'],
  ['Goût & Co', 'Chengdu'], ['Big Sur', 'Shanghai'], ['Coutume', 'Paris'], ['Belleville Brûlerie', 'Paris'], ['Café Lomi', 'Paris'],
  ['KB Coffee Roasters', 'Paris'], ['Kawa', 'Paris'], ['Hexagone', 'Paris'], ['OR Coffee', 'Ghent'], ['Caffènation', 'Antwerp'],
  ['MOK', 'Brussels'], ['Tim Wendelboe', 'Oslo'], ['April', 'Copenhagen'], ['Coffee Collective', 'Copenhagen'],
  ['Prolog', 'Copenhagen'], ['La Cabra', 'Aarhus'], ['The Barn', 'Berlin'], ['Bonanza', 'Berlin'], ['Friedhats', 'Amsterdam'],
  ['Dak Coffee Roasters', 'Amsterdam'], ['Manhattan Coffee Roasters', 'Rotterdam'], ['Gardelli', 'Forlì'], ['Nomad', 'Barcelona'],
  ['Square Mile', 'London'], ['Sey', 'New York'],
];

const opt = (v, label = '') => `<option value="${String(v).replace(/"/g, '&quot;')}"${label ? ` label="${label}"` : ''}></option>`;

// Suggestion lists for the coffee form. Your own roasters, countries and varieties come first.
export function datalists(beans = []) {
  const uniq = (xs) => [...new Set(xs.filter(Boolean).map((x) => x.trim()))];
  const mine = (k) => uniq(beans.map((b) => b[k]));
  const known = new Set(ROASTERS.map(([n]) => n.toLowerCase()));
  const roasters = [...mine('roaster').filter((r) => !known.has(r.toLowerCase())).map((r) => opt(r)), ...ROASTERS.map(([n, c]) => opt(n, c))];
  const countries = uniq([...mine('origin'), ...COUNTRIES]).map((c) => opt(c));
  const varieties = uniq([...mine('variety'), ...VARIETIES]).map((v) => opt(v));
  return `<datalist id="dl-roasters">${roasters.join('')}</datalist><datalist id="dl-countries">${countries.join('')}</datalist><datalist id="dl-varieties">${varieties.join('')}</datalist>`;
}
