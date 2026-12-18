// "Fill from the bag": a sheet on the coffee form. You scan the label with the camera inside the app
// (or choose a photo, or paste the label's text); the picture is read on the phone by Tesseract, from
// vendor/tesseract. You check what was found and tick what goes into the form. The picture is never
// stored and nothing is sent anywhere.
import { esc, toast, fmtDate } from './ui.js';
import { parseBag } from './bagtext.js';
import { prepare } from './bagimage.js';

const FIELDS = [
  ['roaster', 'Roaster'], ['name', 'Coffee'], ['origin', 'Country'], ['region', 'Region'], ['producer', 'Producer or station'],
  ['variety', 'Variety'], ['process', 'Process'], ['altitude', 'Altitude'], ['roastDate', 'Roast date'], ['roasterNotes', 'Roaster’s tasting notes'],
];
const VENDOR = new URL('../vendor/tesseract/', import.meta.url).href;
// WebAssembly SIMD (Chrome 91, Safari 16.4 and later) makes reading about twice as fast
const SIMD = (() => { try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch { return false; } })();

let worker = null; // a promise of the reader, shared by everyone who asks for it
let progress = null; // who hears about the reader's progress at the moment
let ready = false; // the reader has loaded
function reader(onProgress) {
  progress = onProgress || progress;
  worker ||= (async () => {
    const { default: Tesseract } = await import('../vendor/tesseract/tesseract.esm.min.js');
    const w = await Tesseract.createWorker(['eng', 'fra'], 1, {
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
async function stopReader() { const w = worker; worker = null; progress = null; ready = false; try { await (await w)?.terminate(); } catch { /* never started, or already gone */ } }

const ICON = {
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  light: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2.5 5.5 13.5H12l-1 8 7.5-11H12z"/></svg>',
};
const canFilm = () => !!navigator.mediaDevices?.getUserMedia && window.isSecureContext;

/**
 * The camera, full screen inside the app: live view, a frame to fill with the label, the shutter,
 * the phone's light where it has one, and "Choose a photo" for a picture already taken.
 * onPhoto(blob) gets the picture; onGallery() is called (inside the tap) to open the gallery;
 * onFail(message) when there is no camera to use.
 */
function openCamera({ onPhoto, onGallery, onFail }) {
  const cam = document.createElement('dialog');
  cam.className = 'camera';
  cam.setAttribute('aria-label', 'Camera');
  cam.innerHTML = `<video playsinline muted aria-hidden="true"></video>
    <div class="cam-frame" aria-hidden="true"></div>
    <div class="cam-top"><button type="button" class="cam-btn" data-cam="close" aria-label="Close the camera">${ICON.close}</button>
      <p class="cam-hint" role="status">Starting the camera…</p>
      <button type="button" class="cam-btn" data-cam="light" aria-label="Light" aria-pressed="false" hidden>${ICON.light}</button></div>
    <div class="cam-bottom"><button type="button" class="cam-text" data-cam="gallery">Choose a photo</button>
      <button type="button" class="cam-shutter" data-cam="shoot" aria-label="Take the photo" disabled></button><span></span></div>`;
  document.body.append(cam);
  const video = cam.querySelector('video'), hint = cam.querySelector('.cam-hint'), shoot = cam.querySelector('[data-cam=shoot]'), light = cam.querySelector('[data-cam=light]');
  let stream = null, closed = false;
  const stop = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; };
  const close = () => { if (!closed) { closed = true; stop(); cam.close(); } };
  const away = () => { if (document.hidden) close(); }; // the phone locked, or another app came up
  document.addEventListener('visibilitychange', away);
  cam.addEventListener('close', () => { closed = true; stop(); document.removeEventListener('visibilitychange', away); cam.remove(); });
  cam.showModal();
  shoot.focus();

  (async () => {
    try {
      // ask for a sharp picture: phones give the closest size they have
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
      if (closed) { stop(); return; }
      video.srcObject = stream;
      await video.play();
      const track = stream.getVideoTracks()[0];
      if (track?.getCapabilities?.().torch) light.hidden = false;
      track?.addEventListener('ended', () => { if (!closed) { close(); onFail('The camera stopped. Try again, or choose a photo.'); } });
      shoot.disabled = false;
      if (!cam.contains(document.activeElement) || document.activeElement.dataset.cam === 'close') shoot.focus();
      hint.textContent = 'Fill the frame with the label and hold still.';
    } catch (err) {
      console.warn('camera', err);
      close();
      onFail(err?.name === 'NotAllowedError' || err?.name === 'SecurityError'
        ? 'Considra may not use the camera. Allow it in the browser’s site settings, or choose a photo.'
        : 'No camera could be started. Choose a photo instead.');
    }
  })();

  cam.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-cam]')?.dataset.cam;
    if (a === 'close') close();
    if (a === 'gallery') { close(); onGallery(); }
    if (a === 'light') {
      const on = light.getAttribute('aria-pressed') !== 'true';
      try { await stream?.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); light.setAttribute('aria-pressed', String(on)); } catch { light.hidden = true; }
    }
    if (a === 'shoot' && stream && video.videoWidth) {
      shoot.disabled = true;
      // the frame on screen, at the camera's full size
      const c = document.createElement('canvas');
      c.width = video.videoWidth; c.height = video.videoHeight;
      c.getContext('2d').drawImage(video, 0, 0);
      cam.classList.add('shot'); // a short flash, so you see it was taken
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
      close();
      if (blob) onPhoto(blob); else onFail('The photo couldn’t be taken. Try again, or choose a photo.');
    }
  });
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
  let busy = false;

  const current = (k) => { const v = draft[k]; return v == null ? '' : String(v); };
  function render() {
    result = parseBag(text.value, { roasters });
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
      const w = await reader((m) => {
        if (m.status === 'recognizing text') status.textContent = `Reading the label… ${Math.round((m.progress || 0) * 100)} %`;
        else if (!ready && /loading/.test(m.status)) status.textContent = 'Getting the text reader ready (about 7 MB, only the first time)…';
      });
      stage = 'photo';
      const { canvas } = await prepare(file); // 2000 px, straightened, light-on-colour text made legible
      stage = 'read';
      status.textContent = 'Reading the label…';
      const { data } = await w.recognize(canvas);
      text.value = (data.text || '').replace(/\n{3,}/g, '\n\n').trim();
      render();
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
  // the reader (about 7 MB the first time) gets ready while you frame the label
  const warmUp = () => reader().catch(() => {});

  dlg.addEventListener('click', async (e) => {
    if (e.target === dlg) { dlg.close(); return; }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'close') dlg.close();
    if (a === 'pick') file.click();
    if (a === 'scan') {
      if (!canFilm()) { shot.click(); return; } // the phone's own camera app, where the browser can't film
      warmUp();
      openCamera({ onPhoto: scan, onGallery: () => file.click(), onFail: (msg) => { status.textContent = msg; $('[data-act=pick]').focus(); } });
    }
    if (a === 'paste') {
      try { const s = await navigator.clipboard.readText(); if (s) { text.value = s; render(); } else toast('Nothing to paste: copy the label’s text first'); } catch { toast('Paste with a long press in the text box instead'); text.focus(); }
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
