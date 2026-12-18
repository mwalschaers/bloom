// Local persistence. Everything lives on the phone in localStorage; export/import gives backups.
import { PRESET_CONCENTRATES } from './chem.js';

const KEY = 'bloom.v1';
const listeners = new Set();

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function empty() {
  return {
    version: 1,
    beans: [], recipes: [], waters: [], tastings: [], roasts: [],
    concentrates: PRESET_CONCENTRATES.map((c) => ({ ...c, id: uid() })),
    customNotes: [],
    settings: { unit: 'ppm' },
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    return { ...empty(), ...JSON.parse(raw) };
  } catch {
    return empty();
  }
}

export let db = load();
let memoryOnly = false;

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    memoryOnly = true;
  }
  listeners.forEach((f) => f());
}
export const isMemoryOnly = () => memoryOnly;
export const onChange = (f) => listeners.add(f);

const COLLECTIONS = ['beans', 'recipes', 'waters', 'tastings', 'concentrates', 'customNotes', 'roasts'];

export const get = (col, id) => db[col].find((x) => x.id === id);
export function upsert(col, item) {
  const now = new Date().toISOString();
  if (!item.id) item.id = uid();
  item.updatedAt = now;
  const i = db[col].findIndex((x) => x.id === item.id);
  if (i >= 0) db[col][i] = item;
  else { item.createdAt = item.createdAt || now; db[col].push(item); }
  save();
  return item;
}
export function remove(col, id) {
  db[col] = db[col].filter((x) => x.id !== id);
  // Unlink references so nothing dangles
  if (col === 'beans') { db.recipes.forEach((r) => r.beanId === id && (r.beanId = '')); db.tastings.forEach((t) => t.beanId === id && (t.beanId = '')); db.roasts.forEach((r) => r.beanId === id && (r.beanId = '')); }
  if (col === 'recipes') { db.recipes.forEach((r) => r.parentId === id && (r.parentId = '')); db.tastings.forEach((t) => t.recipeId === id && (t.recipeId = '')); }
  if (col === 'waters') { db.recipes.forEach((r) => r.waterId === id && (r.waterId = '')); db.tastings.forEach((t) => t.waterId === id && (t.waterId = '')); }
  save();
}
export function setSetting(k, v) { db.settings[k] = v; save(); }

export function exportJSON() {
  return JSON.stringify({ app: 'Considra', exportedAt: new Date().toISOString(), ...db }, null, 2);
}

// Merge keeps everything you have and adds or updates items from the file by id.
export function importJSON(text, mode = 'merge') {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.tastings) || !Array.isArray(data.recipes)) throw new Error('This file is not a backup from Considra.');
  if (mode === 'replace') {
    db = { ...empty(), ...data };
    delete db.app; delete db.exportedAt;
  } else {
    for (const col of COLLECTIONS) {
      for (const item of data[col] || []) {
        const i = db[col].findIndex((x) => x.id === item.id);
        if (i >= 0) db[col][i] = item; else db[col].push(item);
      }
    }
    // keep research IDs stable when moving to a new phone
    const s = data.settings || {};
    if (s.researchId && s.researchSecret && !db.settings.researchId) Object.assign(db.settings, { researchId: s.researchId, researchSecret: s.researchSecret });
    // roasts in the backup: bring the Roasts tab back with them
    if (data.roasts?.length && !db.settings.roasting) Object.assign(db.settings, { roasting: true, ...(s.roasterName && !db.settings.roasterName ? { roasterName: s.roasterName } : {}) });
  }
  save();
  return COLLECTIONS.reduce((n, c) => n + (data[c]?.length || 0), 0);
}

export async function requestPersistence() {
  try { if (navigator.storage?.persist) return await navigator.storage.persist(); } catch {}
  return false;
}
