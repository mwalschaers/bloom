// Settings: backups, install help, your own descriptors.
import { db, exportJSON, importJSON, remove, isMemoryOnly, requestPersistence } from './store.js';
import { esc, topbar, toast, hooks } from './ui.js';
import { CAT } from './lexicon.js';
import { famIcon } from './glyphs.js';

export const VERSION = '1.5.1';

export function view(el) {
  const counts = [['coffees', db.beans.length], ['recipes', db.recipes.length], ['waters', db.waters.length], ['tastings', db.tastings.length]];
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  el.innerHTML = `${topbar('Settings', { back: '#/taste' })}
  <div class="pad">
    ${isMemoryOnly() ? '<p class="warn">This browser is not letting the app save. Your changes will be lost when you close it. Install the app, or export a backup now.</p>' : ''}
    <h2>Your data</h2>
    <p>Everything is stored on this phone only: ${counts.map(([k, n]) => `${n} ${k}`).join(', ')}. Export a backup now and then, and before you change phones.</p>
    <div class="actions-row"><button type="button" class="btn primary" data-act="export">Export backup</button><button type="button" class="btn" data-act="import">Import backup</button></div>
    <input type="file" accept="application/json,.json" data-file hidden>
    <p class="hint" data-live="persist"></p>

    ${standalone ? '' : `<h2>Install on your phone</h2>
    <p>In Chrome, open the menu (the three dots at the top right) and tap <b>Install app</b> or <b>Add to home screen</b>. Coffea then gets its own icon, opens full screen and works offline. On an iPhone, use Safari’s Share button, then <b>Add to Home Screen</b>.</p>`}

    <h2>Example data</h2>
    ${window.bloomHasExamples?.() ? '<p>Example coffees, recipes, waters and tastings are loaded. Remove them when you have your own.</p><div class="actions-row"><button type="button" class="btn" data-act="remove-examples">Remove example data</button></div>' : '<p class="hint">Load a few example coffees, recipes and tastings to see how the charts work. You can remove them in one tap.</p><div class="actions-row"><button type="button" class="btn" data-act="load-examples">Load example data</button></div>'}

    <h2>Your descriptors</h2>
    ${db.customNotes.length ? `<ul class="rows compact">${db.customNotes.map((n) => `<li><div class="row"><div class="row-main"><span class="row-title">${famIcon(n.cat, 'fi sm')} ${esc(n.label)}</span><span class="row-sub">${esc(CAT[n.cat]?.label || '')}</span></div><button type="button" class="icon-btn" data-act="del-note" data-id="${esc(n.id)}" aria-label="Delete ${esc(n.label)}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></li>`).join('')}</ul>` : '<p class="hint">Descriptors you add while tasting show up here.</p>'}

    <h2>About</h2>
    <p class="hint">Coffea ${VERSION} (called Bloom until 1.4). Flavour families follow the SCA and World Coffee Research Coffee Taster’s Flavor Wheel, with extra descriptors added. Scores use the SCA Coffee Value Assessment affective scale. Water presets are the Barista Hustle recipes.</p>
  </div>`;
  requestPersistence().then((ok) => { const p = el.querySelector('[data-live=persist]'); if (p) p.textContent = ok ? 'The browser has agreed to keep this data even when the phone is short of space.' : 'Tip: installing the app makes it much less likely that the browser clears its data.'; });
  const file = el.querySelector('[data-file]');
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'export') {
      const name = `coffea-backup-${new Date().toISOString().slice(0, 10)}.json`;
      const blob = new Blob([exportJSON()], { type: 'application/json' });
      const f = new File([blob], name, { type: 'application/json' });
      if (navigator.canShare?.({ files: [f] })) {
        try { await navigator.share({ files: [f], title: 'Coffea backup' }); return; } catch (err) { if (err?.name === 'AbortError') return; }
      }
      const url = URL.createObjectURL(blob);
      const link = Object.assign(document.createElement('a'), { href: url, download: name });
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast('Backup downloaded');
    }
    if (a === 'import') file.click();
    if (a === 'del-note') { remove('customNotes', b.dataset.id); hooks.rerender(); }
  });
  file.addEventListener('change', async () => {
    const f = file.files[0]; if (!f) return;
    try {
      const text = await f.text();
      const replace = db.tastings.length + db.recipes.length + db.beans.length > 0
        ? !confirm('Merge the backup with what is already here?\n\nOK merges. Cancel replaces everything on this phone with the backup.')
        : true;
      if (replace && db.tastings.length && !confirm('Replace all data on this phone with the backup? This cannot be undone.')) return;
      const n = importJSON(text, replace ? 'replace' : 'merge');
      toast(`Imported ${n} items`); hooks.rerender();
    } catch (err) {
      toast(err.message || 'That file could not be read');
    } finally { file.value = ''; }
  });
}
