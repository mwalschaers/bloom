// Settings: backups, install help, your own descriptors.
import { db, importJSON, remove, upsert, isMemoryOnly, requestPersistence, setSetting } from './store.js';
import { esc, topbar, toast, hooks, scale, select } from './ui.js';
import { CAT, CATEGORIES, groupOf } from './lexicon.js';
import { famIcon } from './glyphs.js';
import { researchRecords, researchSummary, toJSON, toCSV } from './research.js';
import { emblem } from './emblem.js';
import { LANGS, tr } from './i18n.js';
import { canWriteFile, EVERY, state as backupState, setEvery, ago, chooseFile, forgetFile, hasFile, writeNow, exportBackup, saveFile } from './backup.js';

export const VERSION = '1.25.0';

export function view(el) {
  const counts = [['coffees', db.beans.length], ['recipes', db.recipes.length], ['waters', db.waters.length], ['tastings', db.tastings.length], ...(db.roasts?.length ? [['roasts', db.roasts.length]] : [])];
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  el.innerHTML = `${topbar('Settings', { back: '#/taste' })}
  <div class="pad">
    ${isMemoryOnly() ? '<p class="warn">This browser is not letting the app save. Your changes will be lost when you close it. Install the app, or export a backup now.</p>' : ''}
    <h2>Language</h2>
    <div class="field" translate="no">${select('lang', db.settings.lang || '', LANGS.map(([v, l]) => [v, v ? l : tr('Same as the phone')]), { label: tr('Language') })}</div>
    <p class="hint">Names and notes you type stay as you wrote them. Cities’ tap-water notes are in English only.</p>

    <h2>Your data</h2>
    <p>Everything is stored on this phone only: ${counts.map(([k, n]) => `${n} ${k}`).join(', ')}. Keep a backup, and take it with you when you change phones.</p>
    <div class="actions-row"><button type="button" class="btn primary" data-act="export">Export backup</button><button type="button" class="btn" data-act="import">Import backup</button></div>
    <input type="file" accept="application/json,.json" data-file hidden>
    <h3 class="sub-h">Automatic backup</h3>
    <div class="struct"><div class="struct-head"><span>Back up every</span></div>${scale('backup.every', backupState().every, EVERY.map(([v]) => v), { labels: EVERY.map(([, l]) => l), required: true, label: 'Back up every' })}</div>
    <div data-live="backup"></div>
    <p class="hint" data-live="persist"></p>
    <a class="guide" href="#/privacy"><svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/><path d="M12 14.5v2"/></svg><span class="row-main"><span class="row-title">Privacy</span><span class="row-sub">What the app sends where. In short: nothing you enter.</span></span><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></a>

    ${standalone ? '' : `<h2>Install on your phone</h2>
    <p>In Chrome, open the menu (the three dots at the top right) and tap <b>Install app</b> or <b>Add to home screen</b>. Considra then gets its own icon, opens full screen and works offline. On an iPhone, use Safari’s Share button, then <b>Add to Home Screen</b>.</p>`}

    <h2>Home roasting</h2>
    <label class="switch"><input type="checkbox" data-act="roasting" ${db.settings.roasting ? 'checked' : ''}>Show the Roasts tab</label>
    <p class="hint">For people who roast their own coffee: a log of each batch with its weights, times and temperatures, a roast timer, and a coffee for every batch, so its tastings show what each roast gave.</p>
    ${db.settings.roasting ? `<label class="field"><span class="field-label">Roaster name on your roasts’ coffees</span><input type="text" data-live="roaster-name" value="${esc(db.settings.roasterName || '')}" placeholder="Home roast"></label><p class="hint">Used for the coffees of roasts you save from now on.</p>` : ''}

    <h2>Research data</h2>
    <p>A first look at an anonymised format for an open coffee dataset. Nothing is sent anywhere: the file stays with you.</p>
    <p class="hint" data-live="research"></p>
    <details class="tool" data-live="research-details"><summary>What the file contains</summary>
      <p><b>Included:</b> the month of each tasting; the coffee's roaster, origin, variety, process, roast level, days off roast, and rest days not counting time in the freezer; the recipe (method, dose, ratio, temperature, grinder and grind, pours, TDS and extraction); the water as a calculated mineral composition; flavour notes with intensity and when you noticed them, structure, extraction and strength feel, and scores.</p>
      <p><b>Left out:</b> comments and notes, coffee, recipe and water names, your own descriptors (only their flavour family), exact dates and times, example data, and anything about this phone. Tastings carry a random contributor ID and record IDs that reveal nothing.</p>
      <pre data-live="research-sample" hidden style="margin:8px 0 4px;padding:10px 12px;max-height:320px;overflow:auto;background:var(--surface);border:1px solid var(--line);border-radius:8px;font:12px/1.45 ui-monospace,Menlo,Consolas,monospace;white-space:pre"></pre>
    </details>
    <div class="actions-row"><button type="button" class="btn" data-act="research-json">Export research file</button><button type="button" class="btn" data-act="research-csv">Export as table (CSV)</button></div>

    <h2>Example data</h2>
    ${window.bloomHasExamples?.() ? '<p>Example coffees, recipes, waters and tastings are loaded. Remove them when you have your own.</p><div class="actions-row"><button type="button" class="btn" data-act="remove-examples">Remove example data</button></div>' : '<p class="hint">Load a few example coffees, recipes and tastings to see how the charts work. You can remove them in one tap.</p><div class="actions-row"><button type="button" class="btn" data-act="load-examples">Load example data</button></div>'}

    <h2>Your descriptors</h2>
    ${db.customNotes.length ? '<p class="hint">Choose where each one belongs. Its group places it in the flavour picker and on the radar.</p>' : ''}
    ${db.customNotes.length ? `<ul class="rows compact">${db.customNotes.map((n) => `<li><div class="row"><div class="row-main"><span class="row-title">${famIcon(n.cat, 'fi sm')} ${esc(n.label)}</span><span class="row-sub">${esc([CAT[n.cat]?.label, groupOf(n)].filter(Boolean).join(', '))}</span></div><select class="note-group" data-note-group="${esc(n.id)}" aria-label="Family and group for ${esc(n.label)}">${CATEGORIES.map((c) => `<optgroup label="${esc(c.label)}"><option value="${c.id}|" ${n.cat === c.id && !groupOf(n) ? 'selected' : ''}>${esc(c.label)} in general</option>${c.groups.map((g) => `<option value="${c.id}|${esc(g.label)}" ${n.cat === c.id && groupOf(n) === g.label ? 'selected' : ''}>${esc(g.label)}</option>`).join('')}</optgroup>`).join('')}</select><button type="button" class="icon-btn" data-act="del-note" data-id="${esc(n.id)}" aria-label="Delete ${esc(n.label)}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></li>`).join('')}</ul>` : '<p class="hint">Descriptors you add while tasting show up here.</p>'}

    <h2>About</h2>
    ${emblem()}
    <p class="hint">Considra ${VERSION}. The name hides Sidra, a coffee variety from Ecuador, inside the habit of considering each cup; <i>Coffea atypica</i> is a species that exists only in this app. Called Bloom until 1.4, Coffea until 1.7 and SL8 in 1.8. Flavour families follow the SCA and World Coffee Research Coffee Taster’s Flavor Wheel, with extra descriptors added. Scores use the SCA Coffee Value Assessment affective scale. Water presets are the Barista Hustle recipes.</p>
    <p class="hint">Copyright 2026 Mattia Walschaers. The code is open source under the <a href="https://github.com/mwalschaers/bloom/blob/main/LICENSE" target="_blank" rel="noopener">Apache License 2.0</a>, which gives no right to use the name Considra.</p>
  </div>`;
  const renderBackup = async () => {
    const box = el.querySelector('[data-live=backup]'); if (!box) return;
    const s = backupState(), last = s.last ? `Last backup: ${ago(s.last)}.` : 'No backup yet.';
    if (!s.every) { box.innerHTML = `<p class="hint">Automatic backup and reminders are off. ${last}</p>`; return; }
    if (!canWriteFile) { box.innerHTML = `<p class="hint">This browser can’t write to a file by itself, so Considra reminds you when your last backup is older than this. ${last}</p>`; return; }
    if (await hasFile()) {
      box.innerHTML = `<p class="hint">When you open the app and the last backup is older than this, Considra writes a fresh one over <b>${esc(s.file || 'your backup file')}</b>. ${last}</p>
      <div class="actions-row"><button type="button" class="btn" data-act="backup-now">Back up now</button><button type="button" class="btn" data-act="backup-choose">Choose another file</button><button type="button" class="link small" data-act="backup-stop">Stop writing to this file</button></div>`;
    } else {
      box.innerHTML = `<p class="hint">Choose a file once, for example in a Google Drive folder. When you open the app and the last backup is older than this, Considra writes a fresh one over it. ${last}</p>
      <div class="actions-row"><button type="button" class="btn" data-act="backup-choose">Choose backup file</button></div>`;
    }
  };
  renderBackup();
  const rs = researchSummary();
  el.querySelector('[data-live=research]').textContent = rs.shareable ? `${rs.shareable} tasting${rs.shareable > 1 ? 's' : ''} can go in the file${rs.examples ? `; ${rs.examples} example tasting${rs.examples > 1 ? 's are' : ' is'} left out` : ''}${rs.cafe ? `; ${rs.cafe} café cup${rs.cafe > 1 ? 's are' : ' is'} left out` : ''}${rs.other ? `; ${rs.other} without notes or scores ${rs.other > 1 ? 'are' : 'is'} skipped` : ''}.` : 'No tastings to include yet. Tastings with flavour notes or scores go in the file; example data and café cups never do.';
  el.querySelector('[data-live=research-details]').addEventListener('toggle', async (e) => {
    const pre = el.querySelector('[data-live=research-sample]');
    if (!e.target.open || pre.textContent) return;
    const recs = await researchRecords();
    pre.hidden = false;
    pre.textContent = recs.length ? `Your latest record, of ${recs.length}:\n${JSON.stringify(recs.at(-1), null, 2)}` : 'No records yet.';
  });
  requestPersistence().then((ok) => { const p = el.querySelector('[data-live=persist]'); if (p) p.textContent = ok ? 'The browser has agreed to keep this data even when the phone is short of space.' : 'Tip: installing the app makes it much less likely that the browser clears its data.'; });
  const file = el.querySelector('[data-file]');
  el.addEventListener('change', (e) => {
    if (e.target.dataset.bind === 'lang') { setSetting('lang', e.target.value); location.reload(); return; }
    const nid = e.target.dataset.noteGroup;
    if (nid) {
      const n = db.customNotes.find((x) => x.id === nid); if (!n) return;
      const [cat, group] = e.target.value.split('|');
      upsert('customNotes', { ...n, cat, group });
      toast(`${n.label}: ${[CAT[cat]?.label, group].filter(Boolean).join(', ')}`);
      hooks.rerender(); return;
    }
    if (e.target.dataset.act !== 'roasting') return;
    setSetting('roasting', e.target.checked);
    toast(e.target.checked ? 'The Roasts tab is on' : 'The Roasts tab is off; your roasts stay saved');
    hooks.rerender();
  });
  el.addEventListener('input', (e) => { if (e.target.dataset.live === 'roaster-name') setSetting('roasterName', e.target.value.trim()); });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    const day = new Date().toISOString().slice(0, 10);
    if (a === 'export') { await exportBackup(); renderBackup(); }
    if (a === 'seg' && b.dataset.bind === 'backup.every') {
      setEvery(+b.dataset.val);
      b.parentElement.querySelectorAll('.seg').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
      renderBackup();
    }
    if (a === 'backup-choose') {
      let r;
      try { r = await chooseFile(); } catch { r = 'failed'; }
      if (r !== 'cancelled') toast(r === 'ok' ? 'Backup saved. Considra will keep this file up to date.' : 'The backup could not be written to that file. Try another place.');
      renderBackup();
    }
    if (a === 'backup-now') { const r = await writeNow({ interactive: true }); toast(r === 'ok' ? 'Backup saved' : 'The backup could not be written. Choose the file again.'); renderBackup(); }
    if (a === 'backup-stop') { await forgetFile(); toast('Automatic backup stopped; reminders continue'); renderBackup(); }
    if (a === 'research-json' || a === 'research-csv') {
      const recs = await researchRecords();
      if (!recs.length) return toast('No tastings to include yet');
      if (a === 'research-json') saveFile(`considra-research-${day}.json`, toJSON(recs), 'application/json', 'Considra research data', 'Research file downloaded');
      else saveFile(`considra-research-${day}.csv`, toCSV(recs), 'text/csv', 'Considra research data', 'Table downloaded');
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

// Privacy: what stays on the phone, what leaves it, and who answers questions.
// Keep this true: update it before any change that sends data anywhere (research sharing, analytics).
const PRIVACY_UPDATED = '18 December 2026';
const CONTACT = 'considra@walschaers.com';

export function privacy(el) {
  const ext = (label, href) => `<a href="${href}" target="_blank" rel="noopener">${esc(label)}</a>`;
  el.innerHTML = `${topbar('Privacy', { back: '#/settings' })}
  <div class="pad">
    <p>Considra has no accounts, no cookies, no analytics and no ads. Everything you enter stays on your phone, unless you send it somewhere yourself.</p>

    <h2>What stays on your phone</h2>
    <p>Your coffees, recipes, waters, tastings and settings are kept in this browser’s storage on your phone. Considra never sends them anywhere, and nobody else, the developer included, can see them. They stay until you delete them, clear this site’s data in your browser, or uninstall the app.</p>
    <p>Because nothing reaches anyone else, nobody can recover your data for you. Keep a backup: Settings can keep one up to date for you.</p>
    <p>The app also keeps a copy of its own files on your phone so it works offline. Both kinds of storage are needed for the app to work, and neither tracks you.</p>

    <h2>What leaves your phone</h2>
    <ul class="steps">
      <li><b>Loading the app.</b> The app’s files, its typeface included, come from GitHub Pages, run by GitHub, part of Microsoft. When you open the app online, it loads or checks for updates, and GitHub receives your IP address, as any web server would, and logs it for security. See ${ext('GitHub’s privacy statement', 'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement')}.</li>
      <li><b>Links.</b> Source links, such as those on the Safe water page, open other websites, which have their own privacy rules.</li>
      <li><b>Backups and other files.</b> Backups, research files and images you share are made on your phone and go only where you send them. The automatic backup writes to a file you choose; if that file is in a cloud folder such as Google Drive, that service keeps a copy under its own privacy rules.</li>
      <li><b>Share links.</b> When you share a recipe, its settings travel inside the link itself, after the # sign, which browsers never send to the website; the QR code holds the same link. Only the people you send the link to can read it, and opening it saves nothing until they choose to. Coffees, tastings and anything about you stay out of it. A water made from a city’s tap water travels as its minerals, without the city; its name goes as you typed it.</li>
      <li><b>Scanning a bag.</b> “Fill from the bag” reads the photo of a label on your phone, with the open-source Tesseract text reader. “Scan the label” opens your phone’s camera app and reads the photo it hands back. Considra neither stores nor sends the photo, nor text you paste there. The first scan downloads the reader, about 7 MB, from the same site as the app, which then keeps it for offline use; reading Chinese labels takes about 1.7 MB more, fetched the first time you choose Chinese.</li>
    </ul>

    <h2>Research data</h2>
    <p>Settings can turn your tastings into an anonymised research file: months instead of dates, no names, notes or comments, and a random ID that says nothing about you or your phone. Making the file sends nothing; sharing it is your choice.</p>
    <p>If Considra ever collects research data, it will only be with your consent, asked for in the app. This page will first say what is collected, why, for how long, and how to withdraw.</p>

    <h2>Who is responsible</h2>
    <p>Considra is a free personal project by Mattia Walschaers. For any question about privacy, write to <a href="mailto:${CONTACT}">${CONTACT}</a>. If you write, your message and address are used only to answer you.</p>
    <p>You can also complain to the data protection authority where you live. In France, that is the ${ext('CNIL', 'https://www.cnil.fr/en')}.</p>
    <p class="hint">Last updated ${PRIVACY_UPDATED}.</p>
  </div>`;
}
