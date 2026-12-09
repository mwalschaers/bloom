// Backups: the manual export, and an automatic one that overwrites a file you chose once.
// Browsers can't run a web app on a schedule, so the automatic backup happens when the app opens and the last one is due.
// Where a browser can't write to a chosen file (Samsung Internet, Safari), the app reminds you instead.
import { db, exportJSON } from './store.js';
import { toast } from './ui.js';

const KEY = 'considra.backup'; // kept apart from the data, so importing a backup never changes these settings
const DAY = 864e5;
export const EVERY = [[0, 'Off'], [3, '3 days'], [7, 'Week'], [14, '2 weeks']];

// The File System Access API: pick a file once, then write to it again later
export const canWriteFile = 'showSaveFilePicker' in window && 'FileSystemFileHandle' in window && (() => { try { return window.self === window.top; } catch { return false; } })();

export function state() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
  return { every: 7, last: null, start: null, file: null, nagged: null, ...s };
}
function setState(patch) {
  const s = { ...state(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {}
  return s;
}
export const setEvery = (every) => setState({ every });

// The file handle can't go in localStorage; IndexedDB can hold it
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('considra', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('handles');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function handleOp(mode, fn) {
  const d = await idb();
  try {
    return await new Promise((res, rej) => {
      const tx = d.transaction('handles', mode), req = fn(tx.objectStore('handles'));
      tx.oncomplete = () => res(req?.result);
      tx.onerror = () => rej(tx.error);
    });
  } finally { d.close(); }
}
const getHandle = () => handleOp('readonly', (s) => s.get('backup')).catch(() => null);
const putHandle = (h) => handleOp('readwrite', (s) => s.put(h, 'backup'));
const dropHandle = () => handleOp('readwrite', (s) => s.delete('backup')).catch(() => {});

// Something worth backing up: anything that isn't example data
const ownItems = () => ['beans', 'recipes', 'waters', 'tastings'].reduce((n, c) => n + db[c].filter((x) => !x.example).length, 0);

export const markBackedUp = () => setState({ last: new Date().toISOString() });

export function daysSince(iso) { return iso ? Math.floor((Date.now() - Date.parse(iso)) / DAY) : null; }
export function ago(iso) {
  const n = daysSince(iso);
  if (n == null) return '';
  if (n < 1) { const t = new Date(iso); return `today at ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`; }
  return n === 1 ? 'yesterday' : `${n} days ago`;
}

// Share a file where the phone allows it, otherwise download it. True if it went somewhere.
export async function saveFile(name, text, type, title, done) {
  const blob = new Blob([text], { type });
  const f = new File([blob], name, { type });
  if (navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f], title }); return true; } catch (err) { if (err?.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast(done);
  return true;
}

export async function exportBackup() {
  const ok = await saveFile(`considra-backup-${new Date().toISOString().slice(0, 10)}.json`, exportJSON(), 'application/json', 'Considra backup', 'Backup downloaded');
  if (ok) markBackedUp();
  return ok;
}

// Ask once where the automatic backup goes, then write the first one straight away
export async function chooseFile() {
  let h;
  try {
    h = await window.showSaveFilePicker({ suggestedName: 'considra-backup.json', types: [{ description: 'Considra backup', accept: { 'application/json': ['.json'] } }] });
  } catch (err) { if (err?.name === 'AbortError') return 'cancelled'; throw err; }
  await putHandle(h);
  setState({ file: h.name });
  return writeNow({ interactive: true });
}

export async function forgetFile() { await dropHandle(); setState({ file: null }); }

export async function hasFile() { return canWriteFile && !!(await getHandle()); }

// Write the backup over the chosen file, then read it back to check it.
// Returns 'ok', 'permission' (the browser wants a tap first), 'nofile' or 'failed'.
export async function writeNow({ interactive = false } = {}) {
  const h = await getHandle();
  if (!h) return 'nofile';
  try {
    let p = await h.queryPermission?.({ mode: 'readwrite' }) ?? 'granted';
    if (p !== 'granted' && interactive) p = await h.requestPermission({ mode: 'readwrite' });
    if (p !== 'granted') return 'permission';
    const text = exportJSON();
    const w = await h.createWritable({ keepExistingData: false });
    await w.write(text);
    await w.close();
    const back = await (await h.getFile()).text();
    if (back !== text) return 'failed';
    setState({ last: new Date().toISOString(), file: h.name });
    return 'ok';
  } catch (err) {
    return err?.name === 'NotAllowedError' ? 'permission' : 'failed';
  }
}

// On opening the app: back up if it's due, or remind once a day
let busy = false;
export async function check() {
  const s = state();
  if (busy || !s.every || !ownItems()) return;
  if (!s.last && !s.start) { setState({ start: new Date().toISOString() }); return; }
  const since = Date.now() - Date.parse(s.last || s.start);
  if (since < s.every * DAY) return;
  busy = true;
  try {
    if (await hasFile()) {
      const r = await writeNow();
      if (r === 'ok') { toast('Backup saved'); return; }
      if (r === 'failed') { remind('The automatic backup could not be written. Try again in Settings.', 'Settings', () => { location.hash = '#/settings'; }); return; }
      if (r === 'permission') { remind('Time for a backup', 'Back up', async () => toast((await writeNow({ interactive: true })) === 'ok' ? 'Backup saved' : 'The backup could not be written')); return; }
    }
    const when = s.last ? `Your last backup was ${ago(s.last)}` : 'You have no backup yet';
    remind(when, 'Back up', exportBackup);
  } finally { busy = false; }
}
function remind(msg, label, run) {
  const s = state();
  if (s.nagged && Date.now() - Date.parse(s.nagged) < DAY) return;
  setState({ nagged: new Date().toISOString() });
  toast(msg, { label, run, ms: 15000 });
}
