// Settings: backups, install help, your own descriptors.
import { db, exportJSON, importJSON, remove, isMemoryOnly, requestPersistence } from './store.js';
import { esc, topbar, toast, hooks } from './ui.js';
import { CAT } from './lexicon.js';
import { famIcon } from './glyphs.js';
import { researchRecords, researchSummary, toJSON, toCSV } from './research.js';
import { emblem } from './emblem.js';

export const VERSION = '1.13.0';

// Share a file where the phone allows it, otherwise download it
async function saveFile(name, text, type, title, done) {
  const blob = new Blob([text], { type });
  const f = new File([blob], name, { type });
  if (navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f], title }); return; } catch (err) { if (err?.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast(done);
}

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
    <a class="guide" href="#/privacy"><svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/><path d="M12 14.5v2"/></svg><span class="row-main"><span class="row-title">Privacy</span><span class="row-sub">What the app sends where. In short: nothing you enter.</span></span><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></a>

    ${standalone ? '' : `<h2>Install on your phone</h2>
    <p>In Chrome, open the menu (the three dots at the top right) and tap <b>Install app</b> or <b>Add to home screen</b>. Considra then gets its own icon, opens full screen and works offline. On an iPhone, use Safari’s Share button, then <b>Add to Home Screen</b>.</p>`}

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
    ${db.customNotes.length ? `<ul class="rows compact">${db.customNotes.map((n) => `<li><div class="row"><div class="row-main"><span class="row-title">${famIcon(n.cat, 'fi sm')} ${esc(n.label)}</span><span class="row-sub">${esc(CAT[n.cat]?.label || '')}</span></div><button type="button" class="icon-btn" data-act="del-note" data-id="${esc(n.id)}" aria-label="Delete ${esc(n.label)}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></li>`).join('')}</ul>` : '<p class="hint">Descriptors you add while tasting show up here.</p>'}

    <h2>About</h2>
    ${emblem()}
    <p class="hint">Considra ${VERSION}. The name hides Sidra, a coffee variety from Ecuador, inside the habit of considering each cup; <i>Coffea atypica</i> is a species that exists only in this app. Called Bloom until 1.4, Coffea until 1.7 and SL8 in 1.8. Flavour families follow the SCA and World Coffee Research Coffee Taster’s Flavor Wheel, with extra descriptors added. Scores use the SCA Coffee Value Assessment affective scale. Water presets are the Barista Hustle recipes.</p>
    <p class="hint">Copyright 2026 Mattia Walschaers. The code is open source under the <a href="https://github.com/mwalschaers/bloom/blob/main/LICENSE" target="_blank" rel="noopener">Apache License 2.0</a>, which gives no right to use the name Considra.</p>
  </div>`;
  const rs = researchSummary();
  el.querySelector('[data-live=research]').textContent = rs.shareable ? `${rs.shareable} tasting${rs.shareable > 1 ? 's' : ''} can go in the file${rs.examples ? `; ${rs.examples} example tasting${rs.examples > 1 ? 's are' : ' is'} left out` : ''}${rs.other ? `; ${rs.other} without notes or scores ${rs.other > 1 ? 'are' : 'is'} skipped` : ''}.` : 'No tastings to include yet. Tastings with flavour notes or scores go in the file; example data never does.';
  el.querySelector('[data-live=research-details]').addEventListener('toggle', async (e) => {
    const pre = el.querySelector('[data-live=research-sample]');
    if (!e.target.open || pre.textContent) return;
    const recs = await researchRecords();
    pre.hidden = false;
    pre.textContent = recs.length ? `Your latest record, of ${recs.length}:\n${JSON.stringify(recs.at(-1), null, 2)}` : 'No records yet.';
  });
  requestPersistence().then((ok) => { const p = el.querySelector('[data-live=persist]'); if (p) p.textContent = ok ? 'The browser has agreed to keep this data even when the phone is short of space.' : 'Tip: installing the app makes it much less likely that the browser clears its data.'; });
  const file = el.querySelector('[data-file]');
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    const day = new Date().toISOString().slice(0, 10);
    if (a === 'export') saveFile(`considra-backup-${day}.json`, exportJSON(), 'application/json', 'Considra backup', 'Backup downloaded');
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
// Keep this true: update it before any change that sends data anywhere (fonts, research sharing, analytics).
const PRIVACY_UPDATED = '6 December 2026';
const CONTACT = 'considra@walschaers.com';

export function privacy(el) {
  const ext = (label, href) => `<a href="${href}" target="_blank" rel="noopener">${esc(label)}</a>`;
  el.innerHTML = `${topbar('Privacy', { back: '#/settings' })}
  <div class="pad">
    <p>Considra has no accounts, no cookies, no analytics and no ads. Everything you enter stays on your phone.</p>

    <h2>What stays on your phone</h2>
    <p>Your coffees, recipes, waters, tastings and settings are kept in this browser’s storage on your phone. They are never sent anywhere, and nobody else, the developer included, can see them. They stay until you delete them, clear this site’s data in your browser, or uninstall the app.</p>
    <p>Because nothing reaches anyone else, nobody can recover your data for you. Export a backup now and then.</p>
    <p>The app also keeps a copy of its own files on your phone so it works offline. Both kinds of storage are needed for the app to work, and neither tracks you.</p>

    <h2>What leaves your phone</h2>
    <ul class="steps">
      <li><b>Loading the app.</b> The app’s files come from GitHub Pages, run by GitHub, part of Microsoft. When you open the app online, it loads or checks for updates, and GitHub receives your IP address, as any web server would, and logs it for security. See ${ext('GitHub’s privacy statement', 'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement')}.</li>
      <li><b>Fonts.</b> The app currently loads its typeface, Barlow, from Google Fonts the first time it opens. Google then receives your IP address and browser details, which it says it uses only to deliver the fonts and for security, without cookies (${ext('Google Fonts privacy FAQ', 'https://developers.google.com/fonts/faq/privacy')}). After that the fonts are kept on your phone. An update will soon serve the fonts from Considra’s own site instead, and this item will go.</li>
      <li><b>Links.</b> Source links, such as those on the Safe water page, open other websites, which have their own privacy rules.</li>
      <li><b>Files you export.</b> Backups, research files and images you share are made on your phone. They go only where you send them.</li>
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
