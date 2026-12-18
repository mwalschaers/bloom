// "Fill from the bag": a sheet on the coffee form. You scan the label with the phone's camera app
// (or choose a photo, or paste the label's text); the picture is read on the phone by Tesseract, from
// vendor/tesseract. You check what was found and tick what goes into the form. The picture is never
// stored and nothing is sent anywhere. (A camera view inside the app, tried in 1.20.2, gave video
// frames that read far worse than the camera app's photos, so Scan opens the camera app.)
import { esc, toast, fmtDate } from './ui.js';
import { parseBag, mergeBag } from './bagtext.js';
import { prepare, prepareAt, secondSize } from './bagimage.js';

const FIELDS = [
  ['roaster', 'Roaster'], ['name', 'Coffee'], ['origin', 'Country'], ['region', 'Region'], ['producer', 'Producer or station'],
  ['variety', 'Variety'], ['process', 'Process'], ['altitude', 'Altitude'], ['roastLevel', 'Roast level'], ['roastDate', 'Roast date'], ['roasterNotes', 'Roaster’s tasting notes'],
];
const VENDOR = new URL('../vendor/tesseract/', import.meta.url).href;
// WebAssembly SIMD (Chrome 91, Safari 16.4 and later) makes reading about twice as fast
const SIMD = (() => { try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch { return false; } })();

// the languages the reader knows, by the label's language (Chinese: about 1.7 MB more, fetched when first chosen)
const LANGS = { latin: ['eng', 'fra'], zh: ['chi_sim', 'eng'] };
const LANG_KEY = 'considra.bagLang';
let worker = null; // a promise of the reader, shared by everyone who asks for it
let workerLang = null;
let progress = null; // who hears about the reader's progress at the moment
let ready = false; // the reader has loaded
async function reader(lang, onProgress) {
  progress = onProgress || progress;
  if (worker && workerLang !== lang) await stopReader();
  workerLang = lang;
  worker ||= (async () => {
    const { default: Tesseract } = await import('../vendor/tesseract/tesseract.esm.min.js');
    const w = await Tesseract.createWorker(LANGS[lang], 1, {
      workerPath: `${VENDOR}worker.min.js`, workerBlobURL: false,
      corePath: `${VENDOR}${SIMD ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js'}`,
      langPath: `${VENDOR}lang`, gzip: true, cacheMethod: 'none',
      logger: (m) => progress?.(m),
    });
    // one column of text of mixed sizes: the layout that reads coffee labels best
    await w.setParameters({ tessedit_pageseg_mode: '4' });
    ready = true;
    return w;
  })();
  worker.catch(() => { worker = null; });
  return worker;
}
async function stopReader() { const w = worker; worker = null; workerLang = null; ready = false; try { await (await w)?.terminate(); } catch { /* never started, or already gone */ } }

// The text of a reading. For Chinese the reader puts a space between characters more or less at random,
// so lines are rebuilt from the words' positions: a space only where the label has a real gap.
const HAN = /[\u3400-\u9fff\uf900-\ufaff]/;
function textOf(data, lang) {
  if (lang !== 'zh' || !data.blocks) return data.text || '';
  const out = [];
  for (const b of data.blocks) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
    const h = l.rowAttributes?.rowHeight || (l.bbox.y1 - l.bbox.y0) || 1;
    out.push((l.words || []).map((w, i) => {
      const prev = l.words[i - 1];
      const gap = prev ? w.bbox.x0 - prev.bbox.x1 : 0;
      return (!prev ? '' : HAN.test(prev.text.slice(-1)) && HAN.test(w.text[0]) && gap < 0.45 * h ? '' : ' ') + w.text;
    }).join(''));
  }
  return out.join('\n');
}

const show = (k, v, ranges) => {
  if (k === 'altitude') return `${v} m${ranges.altitude ? ` (middle of ${ranges.altitude[0]}–${ranges.altitude[1]} m)` : ''}`;
  if (k === 'roastDate') return fmtDate(v);
  return v;
};

/**
 * Opens the sheet. form: the coffee form's container (inputs with data-bind);
 * draft: the coffee being edited; roasters: your own roasters, matched first.
 */
export function openBagSheet({ form, draft, roasters = [] }) {
  document.querySelector('dialog.sheet')?.remove();
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet bag-sheet';
  dlg.setAttribute('aria-labelledby', 'bag-h');
  const canPaste = !!navigator.clipboard?.readText;
  dlg.innerHTML = `<h2 id="bag-h">Fill from the bag</h2>
    <p class="hint">Scan the label or paste its text, then tick what goes into the form. Everything is read on your phone; the photo isn’t kept.</p>
    <label class="field bag-lang"><span class="field-label">Language on the label</span><select data-live="bag-lang"><option value="latin">English, French or similar</option><option value="zh">Chinese (中文)</option></select></label>
    <div class="actions-row bag-acts"><button type="button" class="btn primary" data-act="scan">Scan the label</button><button type="button" class="btn" data-act="pick">Choose a photo</button>${canPaste ? '<button type="button" class="btn" data-act="paste">Paste text</button>' : ''}</div>
    <input type="file" accept="image/*" hidden data-live="bag-file">
    <input type="file" accept="image/*" capture="environment" hidden data-live="bag-shot">
    <p class="hint" data-live="bag-status" role="status" aria-live="polite">Hold the phone straight above the label, close enough that it fills the photo.</p>
    <label class="field"><span class="field-label">Text from the bag</span><textarea rows="6" data-live="bag-text" placeholder="Origin: Ethiopia&#10;Variety: Heirloom&#10;Process: Washed …" spellcheck="false"></textarea></label>
    <div data-live="bag-found"></div>
    <div class="actions-row"><button type="button" class="btn primary" data-act="apply" disabled>Fill in</button><button type="button" class="btn" data-act="close">Cancel</button></div>
    <p class="hint">Tip: Google Lens or your gallery’s text button can copy a label’s text, often more accurately than the scan. Paste it here.</p>`;
  document.body.append(dlg);
  const $ = (s) => dlg.querySelector(s);
  const text = $('[data-live=bag-text]'), status = $('[data-live=bag-status]'), found = $('[data-live=bag-found]'), apply = $('[data-act=apply]');
  let result = { fields: {}, guessed: [], ranges: {} };
  let extra = null; // what a second reading of the photo found; kept until the next photo or paste
  const langSel = $('[data-live=bag-lang]');
  try { if (LANGS[localStorage.getItem(LANG_KEY)]) langSel.value = localStorage.getItem(LANG_KEY); } catch { /* storage off */ }
  langSel.addEventListener('change', () => { try { localStorage.setItem(LANG_KEY, langSel.value); } catch { /* storage off */ } });
  let busy = false;

  const current = (k) => { const v = draft[k]; return v == null ? '' : String(v); };
  function render() {
    result = mergeBag(parseBag(text.value, { roasters }), extra);
    const rows = FIELDS.filter(([k]) => result.fields[k] != null && String(result.fields[k]) !== current(k));
    if (!text.value.trim()) found.innerHTML = '';
    else if (!rows.length) found.innerHTML = `<p class="hint">${Object.keys(result.fields).length ? 'The form already has all of this.' : 'Nothing recognised yet. Lines such as “Origin: Ethiopia” or “Process: Washed” help.'}</p>`;
    else {
      found.innerHTML = `<fieldset class="bag-found"><legend>Found on the bag</legend>${rows.map(([k, label]) => {
        const had = current(k);
        const note = had ? `replaces “${esc(show(k, had, {}))}”` : result.guessed.includes(k) ? 'a guess, check it' : '';
        return `<label class="bag-row"><input type="checkbox" data-k="${k}" ${had ? '' : 'checked'}><span class="bag-k">${label}</span><span class="bag-v">${esc(show(k, result.fields[k], result.ranges))}${note ? `<span class="bag-note">${note}</span>` : ''}</span></label>`;
      }).join('')}</fieldset>`;
    }
    count();
  }
  function count() {
    const n = dlg.querySelectorAll('.bag-row input:checked').length;
    apply.disabled = !n;
    apply.textContent = n ? `Fill in ${n} field${n === 1 ? '' : 's'}` : 'Fill in';
  }
  let t;
  text.addEventListener('input', () => { clearTimeout(t); t = setTimeout(render, 150); });
  found.addEventListener('change', count);

  async function scan(file) {
    if (!file || busy) return;
    busy = true;
    dlg.setAttribute('aria-busy', 'true');
    let stage = 'reader';
    try {
      status.textContent = 'Getting the text reader ready…';
      const lang = langSel.value;
      let pass = 0, passes = 2;
      const w = await reader(lang, (m) => {
        if (m.status === 'recognizing text') status.textContent = `Reading the label… ${Math.round(((pass - 1 + (m.progress || 0)) / passes) * 100)} %`;
        else if (!ready && /loading/.test(m.status)) status.textContent = `Getting the text reader ready (about ${lang === 'zh' ? '9' : '7'} MB, only the first time)…`;
      });
      stage = 'photo';
      const { canvas, angle, natural } = await prepare(file); // 2000 px, straightened, light-on-colour text made legible
      stage = 'read';
      status.textContent = 'Reading the label…';
      const out = { text: true, blocks: lang === 'zh' };
      pass = 1;
      const first = await w.recognize(canvas, {}, out);
      text.value = textOf(first.data, lang).replace(/\n{3,}/g, '\n\n').trim();
      extra = null;
      render();
      // a second reading at another size, unless the first found nearly everything (10 of the 11 fields)
      if (Object.keys(result.fields).length < 10) {
        pass = 2;
        const second = await w.recognize(await prepareAt(file, secondSize(natural), angle), {}, out);
        extra = parseBag(textOf(second.data, lang), { roasters });
        render();
      }
      const n = Object.keys(result.fields).length;
      status.textContent = n ? `Read. ${n} field${n === 1 ? '' : 's'} found: check them, and fix the text above if something is off.` : 'Read, but nothing recognisable came out. Try a sharper photo closer to the label, or paste the text.';
    } catch (err) {
      console.warn('scan failed', err);
      if (stage === 'reader') { stopReader(); status.textContent = 'The text reader didn’t load. It needs a connection the first time: try again online, or paste the text.'; }
      else if (stage === 'photo') status.textContent = 'This photo couldn’t be opened. Try another one, or paste the text.';
      else status.textContent = 'The photo couldn’t be read. Try again, or paste the text.';
    } finally {
      busy = false;
      dlg.removeAttribute('aria-busy');
    }
  }
  const file = $('[data-live=bag-file]'), shot = $('[data-live=bag-shot]');
  for (const f of [file, shot]) f.addEventListener('change', () => { scan(f.files?.[0]); f.value = ''; });

  dlg.addEventListener('click', async (e) => {
    if (e.target === dlg) { dlg.close(); return; }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'close') dlg.close();
    if (a === 'pick') file.click();
    if (a === 'scan') shot.click(); // straight to the phone's camera app, which hands the photo back
    if (a === 'paste') {
      try { const s = await navigator.clipboard.readText(); if (s) { text.value = s; extra = null; render(); } else toast('Nothing to paste: copy the label’s text first'); } catch { toast('Paste with a long press in the text box instead'); text.focus(); }
    }
    if (a === 'apply') {
      const ks = [...dlg.querySelectorAll('.bag-row input:checked')].map((i) => i.dataset.k);
      for (const k of ks) {
        const el = form.querySelector(`[data-bind="${k}"]`);
        if (!el) continue;
        el.value = String(result.fields[k]);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      dlg.close();
      toast(`${ks.length} field${ks.length === 1 ? '' : 's'} filled in. Check them before saving.`);
    }
  });
  dlg.addEventListener('close', () => { clearTimeout(t); stopReader(); dlg.remove(); });
  dlg.showModal();
}
