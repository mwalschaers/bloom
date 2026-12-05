// Example data so the charts have something to show. Every item is tagged example: true and can be removed in one go.
import { db, save, uid } from './store.js';

export const hasExamples = () => ['beans', 'recipes', 'waters', 'tastings'].some((c) => db[c].some((x) => x.example));

export function removeExamples() {
  for (const c of ['beans', 'recipes', 'waters', 'tastings']) db[c] = db[c].filter((x) => !x.example);
  save();
}

export function loadExamples() {
  const ex = { example: true };
  const day = (n, h = 8) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(h, 15, 0, 0); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const kenya = { ...ex, id: uid(), roaster: 'Example Roasters', name: 'Example Kenya AA', origin: 'Kenya', region: 'Nyeri', variety: 'SL28, SL34', process: 'Washed', altitude: 1800, roastLevel: 'Light', roastDate: day(24).slice(0, 10), roasterNotes: 'Blackcurrant, grapefruit, cane sugar' };
  const eth = { ...ex, id: uid(), roaster: 'Example Roasters', name: 'Example Ethiopia Guji', origin: 'Ethiopia', region: 'Guji', variety: 'Heirloom', process: 'Natural', altitude: 2100, roastLevel: 'Light', roastDate: day(45).slice(0, 10), frozenDate: day(37).slice(0, 10), roasterNotes: 'Strawberry, jasmine, cacao' };
  const wBH = { ...ex, id: uid(), name: 'Example: Barista Hustle', volume: 4, mode: 'target', base: { kind: 'distilled', fraction: 100, ions: {} }, target: { gh: 80.7, kh: 40.1, caShare: 0, mgSalt: 'epsom', caSalt: 'cacl2', bufferSalt: 'nahco3' }, salts: [] };
  const wCa = { ...ex, id: uid(), name: 'Example: softer, some calcium', volume: 4, mode: 'target', base: { kind: 'distilled', fraction: 100, ions: {} }, target: { gh: 55, kh: 25, caShare: 40, mgSalt: 'epsom', caSalt: 'cacl2', bufferSalt: 'khco3' }, salts: [] };
  const r1 = { ...ex, id: uid(), name: 'Example V60', method: 'V60', dose: 15, ratio: 16.67, temp: 94, grinder: 'Hand grinder', grind: '24', filter: 'Hario tabbed', targetTime: 180, beanId: kenya.id, waterId: wBH.id, parentId: '',
    pours: [{ t: 0, to: 45, note: 'Bloom' }, { t: 45, to: 100 }, { t: 65, to: 150 }, { t: 85, to: 200 }, { t: 105, to: 250 }] };
  const r2 = { ...ex, id: uid(), name: 'Example V60 v2', method: 'V60', dose: 15, ratio: 16.67, temp: 96, grinder: 'Hand grinder', grind: '23', filter: 'Hario tabbed', targetTime: 180, beanId: kenya.id, waterId: wBH.id, parentId: r1.id,
    pours: r1.pours.map((p) => ({ ...p })) };
  const r3 = { ...ex, id: uid(), name: 'Example Orea, 1:15', method: 'Orea', dose: 16, ratio: 15, temp: 93, grinder: 'Hand grinder', grind: '26', filter: 'Orea fast', targetTime: 165, beanId: eth.id, waterId: wCa.id, parentId: '',
    pours: [{ t: 0, to: 50, note: 'Bloom' }, { t: 40, to: 140 }, { t: 70, to: 240 }] };
  const T = (o) => ({ ...ex, id: uid(), notes: [], intensity: {}, acidityKind: [], acidityFeel: [], mouthfeel: [], finish: [], cooling: '', comment: '', ...o });
  const n = (id, intensity = 2, phases = []) => ({ id, intensity, phases });
  const s = (f, a, fl, af, ac, sw, m, o) => ({ fragrance: f, aroma: a, flavor: fl, aftertaste: af, acidity: ac, sweetness: sw, mouthfeel: m, overall: o });
  const tastings = [
    T({ date: day(14), beanId: kenya.id, recipeId: r1.id, waterId: wBH.id, brew: { dose: 15, water: 250, temp: 94, grind: '24', time: 170, beverage: 212, tds: 1.24 }, notes: [n('grapefruit', 3, ['Hot']), n('blackcurrant', 2, ['Cooling']), n('black-tea', 1)], intensity: { acidity: 4, sweetness: 2, body: 2, bitterness: 1 }, acidityKind: ['Citric'], acidityFeel: ['Sharp'], mouthfeel: ['Tea-like'], finishLength: 'Short', finish: ['Sour'], extraction: -1, strength: 0, scores: s(7, 7, 6, 5, 5, 5, 6, 6), comment: 'Bright but a little hollow.' }),
    T({ date: day(12), beanId: kenya.id, recipeId: r2.id, waterId: wBH.id, brew: { dose: 15, water: 250, temp: 96, grind: '23', time: 182, beverage: 210, tds: 1.33 }, notes: [n('blackcurrant', 3, ['Hot', 'Cooling']), n('grapefruit', 2), n('cane-sugar', 2, ['Cooling']), n('rhubarb', 1, ['Finish'])], intensity: { acidity: 4, sweetness: 4, body: 3, bitterness: 1 }, acidityKind: ['Malic', 'Citric'], acidityFeel: ['Juicy'], mouthfeel: ['Silky'], finishLength: 'Long', finish: ['Sweet', 'Clean'], extraction: 0, strength: 0, scores: s(8, 8, 8, 7, 8, 7, 7, 8), cooling: 'Blackcurrant opens up as it cools.' }),
    T({ date: day(10), beanId: kenya.id, recipeId: r2.id, waterId: wCa.id, brew: { dose: 15, water: 250, temp: 96, grind: '23', time: 178, beverage: 211, tds: 1.29 }, notes: [n('blackcurrant', 2), n('red-grape', 2), n('brown-sugar', 2), n('tomato-leaf', 1, ['Finish'])], intensity: { acidity: 3, sweetness: 3, body: 4, bitterness: 1 }, acidityKind: ['Malic'], acidityFeel: ['Round'], mouthfeel: ['Creamy'], finishLength: 'Medium', finish: ['Savoury'], extraction: 0, strength: 0, scores: s(7, 7, 7, 7, 6, 7, 8, 7) }),
    T({ date: day(8), beanId: kenya.id, recipeId: r2.id, waterId: wBH.id, brew: { dose: 15, water: 250, temp: 96, grind: '22', time: 205, beverage: 207, tds: 1.41 }, notes: [n('blackcurrant', 2), n('dark-chocolate', 2), n('ashy', 1, ['Finish'])], intensity: { acidity: 3, sweetness: 2, body: 4, bitterness: 3 }, mouthfeel: ['Heavy'], finishLength: 'Long', finish: ['Bitter', 'Drying'], extraction: 1, strength: 1, scores: s(7, 7, 6, 5, 6, 5, 6, 6), comment: 'Went one step too fine.' }),
    T({ date: day(6), beanId: eth.id, recipeId: r3.id, waterId: wCa.id, brew: { dose: 16, water: 240, temp: 93, grind: '26', time: 160, beverage: 204, tds: 1.38 }, notes: [n('strawberry', 3, ['Aroma', 'Hot']), n('jasmine', 2, ['Aroma']), n('milk-chocolate', 2, ['Cooling']), n('winey', 1)], intensity: { acidity: 3, sweetness: 4, body: 3, bitterness: 1 }, acidityKind: ['Tartaric'], acidityFeel: ['Soft'], mouthfeel: ['Syrupy'], finishLength: 'Long', finish: ['Sweet', 'Fruity'], extraction: 0, strength: 1, scores: s(9, 8, 8, 7, 7, 8, 8, 8) }),
    T({ date: day(4), beanId: eth.id, recipeId: r3.id, waterId: wBH.id, brew: { dose: 16, water: 240, temp: 93, grind: '26', time: 158, beverage: 205, tds: 1.36 }, notes: [n('strawberry', 2), n('blueberry', 2), n('bergamot', 2, ['Aroma']), n('cacao-nib', 1, ['Finish'])], intensity: { acidity: 4, sweetness: 3, body: 3, bitterness: 1 }, acidityKind: ['Citric'], acidityFeel: ['Bright'], mouthfeel: ['Juicy'], finishLength: 'Medium', finish: ['Clean'], extraction: 0, strength: 1, scores: s(8, 8, 8, 7, 8, 7, 7, 8) }),
    T({ date: day(2), beanId: eth.id, recipeId: r3.id, waterId: wCa.id, brew: { dose: 16, water: 240, temp: 91, grind: '27', time: 150, beverage: 206, tds: 1.22 }, notes: [n('strawberry', 2), n('peapod', 1), n('lemon', 1)], intensity: { acidity: 3, sweetness: 2, body: 2, bitterness: 0 }, acidityFeel: ['Sour'], mouthfeel: ['Thin'], finishLength: 'Short', extraction: -1, strength: -1, scores: s(8, 7, 6, 5, 5, 5, 5, 6), comment: 'Cooler and coarser was a step back.' }),
  ];
  db.beans.push(kenya, eth); db.waters.push(wBH, wCa); db.recipes.push(r1, r2, r3); db.tastings.push(...tastings);
  const now = new Date().toISOString();
  for (const c of ['beans', 'waters', 'recipes', 'tastings']) db[c].forEach((x) => { if (x.example) { x.createdAt ||= now; x.updatedAt ||= now; } });
  save();
}
