// Flavour lexicon.
// Base layer: the descriptors of the SCA / WCR Coffee Taster's Flavor Wheel (marked with `1`).
// Extended layer: finer descriptors that tasters commonly reach for but the wheel lacks.
// Each note entry is either 'Label' (extension) or ['Label', 1] (on the SCA wheel).

import { tr } from './i18n.js';

export const CATEGORIES = [
  { id: 'floral', label: 'Floral', color: 'var(--f-floral)', groups: [
    { label: 'Flowers', notes: [['Chamomile', 1], ['Rose', 1], ['Jasmine', 1], 'Orange blossom', 'Honeysuckle', 'Lavender', 'Hibiscus', 'Elderflower', 'Violet', 'Lilac', 'Geranium', 'Coffee blossom'] },
    { label: 'Tea', notes: [['Black tea', 1], 'Earl Grey', 'Darjeeling', 'Oolong', 'Green tea', 'White tea', 'Jasmine tea', 'Rooibos'] },
  ]},
  { id: 'fruity', label: 'Fruity', color: 'var(--f-fruity)', groups: [
    { label: 'Berry', notes: [['Blackberry', 1], ['Raspberry', 1], ['Blueberry', 1], ['Strawberry', 1], 'Blackcurrant', 'Redcurrant', 'Cranberry', 'Gooseberry', 'Mulberry', 'Boysenberry', 'Elderberry'] },
    { label: 'Citrus', notes: [['Grapefruit', 1], ['Orange', 1], ['Lemon', 1], ['Lime', 1], 'Bergamot', 'Yuzu', 'Mandarin', 'Tangerine', 'Blood orange', 'Kumquat', 'Citrus zest'] },
    { label: 'Stone fruit', notes: [['Peach', 1], ['Cherry', 1], 'Apricot', 'Nectarine', 'Plum', 'Mirabelle', 'Black cherry', 'Sour cherry'] },
    { label: 'Pome fruit', notes: [['Apple', 1], ['Pear', 1], 'Green apple', 'Red apple', 'Baked apple', 'Quince'] },
    { label: 'Grape', notes: [['Grape', 1], 'White grape', 'Red grape', 'Concord grape', 'Muscat'] },
    { label: 'Tropical', notes: [['Pineapple', 1], ['Coconut', 1], 'Mango', 'Passion fruit', 'Papaya', 'Lychee', 'Guava', 'Banana', 'Kiwi', 'Jackfruit'] },
    { label: 'Other fruit', notes: [['Pomegranate', 1], 'Watermelon', 'Cantaloupe', 'Honeydew', 'Rhubarb', 'Tamarind'] },
    { label: 'Dried fruit', notes: [['Raisin', 1], ['Prune', 1], 'Date', 'Fig', 'Dried apricot', 'Dried cherry', 'Dried mango', 'Sultana'] },
    { label: 'Cooked & preserved', notes: ['Jam', 'Marmalade', 'Compote', 'Candied fruit', 'Fruit leather'] },
  ]},
  { id: 'sour', label: 'Sour / fermented', color: 'var(--f-sour)', groups: [
    { label: 'Sour', notes: [['Sour aromatics', 1], ['Acetic acid', 1], ['Butyric acid', 1], ['Isovaleric acid', 1], ['Citric acid', 1], ['Malic acid', 1]] },
    { label: 'Alcohol', notes: [['Winey', 1], ['Whiskey', 1], ['Fermented', 1], ['Overripe', 1], 'Red wine', 'White wine', 'Rum', 'Brandy', 'Cider', 'Liqueur', 'Sake'] },
    { label: 'Ferment-forward', notes: ['Kombucha', 'Yogurt', 'Yeasty', 'Cheesy', 'Bubblegum', 'Cola', 'Funky'] },
  ]},
  { id: 'green', label: 'Green / vegetative', color: 'var(--f-green)', groups: [
    { label: 'Green', notes: [['Olive oil', 1], ['Raw', 1], ['Beany', 1], ['Under-ripe', 1], ['Peapod', 1], ['Fresh', 1], ['Dark green', 1], ['Vegetative', 1], ['Hay-like', 1], ['Herb-like', 1]] },
    { label: 'Herbs', notes: ['Mint', 'Basil', 'Thyme', 'Sage', 'Lemongrass', 'Eucalyptus', 'Tomato leaf'] },
    { label: 'Vegetal', notes: ['Cucumber', 'Green pepper', 'Tomato', 'Celery', 'Grassy'] },
  ]},
  { id: 'other', label: 'Other', color: 'var(--f-other)', groups: [
    { label: 'Papery / musty', notes: [['Stale', 1], ['Cardboard', 1], ['Papery', 1], ['Woody', 1], ['Moldy / damp', 1], ['Musty / dusty', 1], ['Musty / earthy', 1], ['Animalic', 1], ['Meaty brothy', 1], ['Phenolic', 1]] },
    { label: 'Chemical', notes: [['Bitter', 1], ['Salty', 1], ['Medicinal', 1], ['Petroleum', 1], ['Skunky', 1], ['Rubber', 1]] },
    { label: 'Storage & defects', notes: ['Potato', 'Baggy', 'Past crop', 'Quakery', 'Metallic', 'Soapy'] },
  ]},
  { id: 'roasted', label: 'Roasted', color: 'var(--f-roasted)', groups: [
    { label: 'Tobacco', notes: [['Pipe tobacco', 1], ['Tobacco', 1]] },
    { label: 'Burnt', notes: [['Acrid', 1], ['Ashy', 1], ['Smoky', 1], ['Brown roast', 1]] },
    { label: 'Cereal', notes: [['Grain', 1], ['Malt', 1], 'Toast', 'Bread crust', 'Biscuit', 'Graham cracker', 'Oat', 'Rye'] },
  ]},
  { id: 'spices', label: 'Spices', color: 'var(--f-spices)', groups: [
    { label: 'Pungent', notes: [['Pungent', 1], ['Pepper', 1], 'Black pepper', 'Pink peppercorn', 'Ginger'] },
    { label: 'Brown spice', notes: [['Anise', 1], ['Nutmeg', 1], ['Cinnamon', 1], ['Clove', 1], 'Cardamom', 'Star anise', 'Allspice', 'Licorice', 'Baking spice'] },
  ]},
  { id: 'nutty', label: 'Nutty / cocoa', color: 'var(--f-nutty)', groups: [
    { label: 'Nutty', notes: [['Peanuts', 1], ['Hazelnut', 1], ['Almond', 1], 'Walnut', 'Pecan', 'Macadamia', 'Cashew', 'Pistachio', 'Chestnut'] },
    { label: 'Cocoa', notes: [['Chocolate', 1], ['Dark chocolate', 1], 'Milk chocolate', 'Cocoa powder', 'Cacao nib', 'Bittersweet chocolate', 'White chocolate'] },
    { label: 'Nut confection', notes: ['Praline', 'Marzipan', 'Nougat', 'Nut butter'] },
  ]},
  { id: 'sweet', label: 'Sweet', color: 'var(--f-sweet)', groups: [
    { label: 'Brown sugar', notes: [['Molasses', 1], ['Maple syrup', 1], ['Caramelized', 1], ['Honey', 1], 'Brown sugar', 'Cane sugar', 'Panela', 'Toffee', 'Butterscotch', 'Dulce de leche', 'Treacle'] },
    { label: 'Vanilla', notes: [['Vanilla', 1], ['Vanillin', 1], 'Custard', 'Cream soda'] },
    { label: 'Sweet', notes: [['Overall sweet', 1], ['Sweet aromatics', 1], 'Marshmallow', 'Candy floss', 'Jelly candy', 'Sweet-tart candy', 'Fudge'] },
  ]},
];

export const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

// Flat index: id -> { id, label, cat, group, sca }
export const NOTES = new Map();
for (const c of CATEGORIES) {
  for (const g of c.groups) {
    for (const n of g.notes) {
      const label = Array.isArray(n) ? n[0] : n;
      const sca = Array.isArray(n) && n[1] === 1;
      const id = slug(label);
      if (NOTES.has(id)) throw new Error('Duplicate flavour id ' + id);
      NOTES.set(id, { id, label, cat: c.id, group: g.label, sca });
    }
  }
}
export const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

// Structure vocabulary (beyond the wheel)
export const ACIDITY_KIND = ['Citric', 'Malic', 'Tartaric', 'Phosphoric', 'Lactic', 'Acetic'];
export const ACIDITY_FEEL = ['Bright', 'Juicy', 'Crisp', 'Sparkling', 'Tart', 'Soft', 'Round', 'Sharp', 'Sour'];
export const MOUTHFEEL = ['Tea-like', 'Light', 'Silky', 'Juicy', 'Syrupy', 'Creamy', 'Round', 'Velvety', 'Buttery', 'Oily', 'Heavy', 'Thin', 'Watery'];
export const FINISH = ['Clean', 'Sweet', 'Lingering', 'Fruity', 'Savoury', 'Bitter', 'Drying', 'Astringent', 'Chalky', 'Sour'];
export const FINISH_LENGTH = ['Short', 'Medium', 'Long'];
export const PHASES = ['Aroma', 'Hot', 'Cooling', 'Finish'];

// SCA-104 (CVA affective) sections, each scored 1–9
export const CVA = [
  ['fragrance', 'Fragrance'], ['aroma', 'Aroma'], ['flavor', 'Flavour'], ['aftertaste', 'Aftertaste'],
  ['acidity', 'Acidity'], ['sweetness', 'Sweetness'], ['mouthfeel', 'Mouthfeel'], ['overall', 'Overall'],
];
export const CVA_WORDS = ['', 'Extremely low', 'Very low', 'Moderately low', 'Slightly low', 'Neither high nor low', 'Slightly high', 'Moderately high', 'Very high', 'Extremely high'];

// Descriptive intensities, 0–5
export const INTENSITY = [['acidity', 'Acidity'], ['sweetness', 'Sweetness'], ['body', 'Body'], ['bitterness', 'Bitterness']];

// CVA cupping score, SCA-104: S = 0.65625·Σh + 52.75 − 2u − 4d (u, d = 0 for a single brewed cup)
export function cvaScore(scores) {
  if (!scores) return null;
  let sum = 0;
  for (const [k] of CVA) {
    const v = scores[k];
    if (!(v >= 1 && v <= 9)) return null;
    sum += v;
  }
  return Math.round((0.65625 * sum + 52.75) * 4) / 4;
}

// A descriptor of your own: its family, and a group within it ("Stone fruit") when you chose one.
// The group places it in the picker and on the radar (stone fruit has its own axis).
export const groupOf = (c) => (CAT[c.cat]?.groups.some((g) => g.label === c.group) ? c.group : '');
const customInfo = (c) => ({ id: c.id, label: c.label, cat: c.cat, group: groupOf(c) || 'Your notes', ownGroup: groupOf(c), sca: false, custom: true });

// Resolve a note id against the lexicon and the user's custom notes
export function noteInfo(id, custom = []) {
  const n = NOTES.get(id);
  if (n) return n;
  const c = custom.find((x) => x.id === id);
  if (c) return customInfo(c);
  return { id, label: id, cat: 'other', group: '', sca: false };
}

// Search in the app's language as well as in English
export function searchNotes(q, custom = [], scaOnly = false) {
  const plain = (x) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const s = plain(q.trim());
  if (!s) return [];
  const first = (n) => (plain(tr(n.label)).startsWith(s) || plain(n.label).startsWith(s) ? 0 : 1);
  const all = [...NOTES.values(), ...custom.map(customInfo)];
  return all
    .filter((n) => (!scaOnly || n.sca || n.custom) && [n.label, tr(n.label), n.group, tr(n.group)].some((x) => plain(x).includes(s)))
    .sort((a, b) => first(a) - first(b) || tr(a.label).localeCompare(tr(b.label)))
    .slice(0, 24);
}
