// Gets a photo of a coffee bag's label ready for the text reader (bagscan.js), on the phone.
// Three steps, chosen by testing on real bags:
// 1. scale so the long side is 2000 px (smaller photos are enlarged: the reader likes big letters);
// 2. straighten it, so the lines of text run level (a bag held in the hand is often tilted);
// 3. keep each pixel's darkest colour channel, which makes light text on a coloured band
//    (white on green, say) stand out as much as dark text on white.

const LONG_SIDE = 2000;

// the photo as a canvas, long side `long` (LONG_SIDE unless asked otherwise); natural: its own long side
export async function photoCanvas(file, long = LONG_SIDE) {
  let src;
  try {
    src = await createImageBitmap(file);
  } catch {
    // some browsers decode a few formats only through <img>
    const url = URL.createObjectURL(file);
    try {
      src = new Image();
      src.src = url;
      await src.decode();
    } finally { URL.revokeObjectURL(url); }
  }
  const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight;
  if (!w0 || !h0) throw new Error('empty image');
  const s = long / Math.max(w0, h0);
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * s); c.height = Math.round(h0 * s);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, c.width, c.height);
  src.close?.();
  c.natural = Math.max(w0, h0);
  return c;
}

// The tilt of the text in degrees (negative when the lines rise to the right), from a small copy:
// mark the pixels that differ from their neighbourhood (text, light or dark), then find the angle at
// which their rows line up best (the sharpest horizontal profile).
export function textAngle(canvas) {
  const s = Math.min(1, 800 / Math.max(canvas.width, canvas.height));
  const w = Math.max(1, Math.round(canvas.width * s)), h = Math.max(1, Math.round(canvas.height * s));
  const sm = document.createElement('canvas');
  sm.width = w; sm.height = h;
  const sctx = sm.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(canvas, 0, 0, w, h);
  const px = sctx.getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2];
  // mean over a 31 × 31 box, from a summed-area table
  const W = w + 1, sat = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += g[y * w + x]; sat[(y + 1) * W + x + 1] = sat[y * W + x + 1] + row; }
  }
  const r = 15, xs = [], ys = [];
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const mean = (sat[y1 * W + x1] - sat[y0 * W + x1] - sat[y1 * W + x0] + sat[y0 * W + x0]) / ((y1 - y0) * (x1 - x0));
      if (Math.abs(g[y * w + x] - mean) > 25) { xs.push(x); ys.push(y); }
    }
  }
  if (xs.length < 500) return 0;
  const step = Math.max(1, Math.floor(xs.length / 60000));
  const bins = new Float64Array(h + 2 * w + 2);
  let best = 0, bestScore = -1;
  for (let a = -15; a <= 15.001; a += 0.5) {
    const t = a * Math.PI / 180, c = Math.cos(t), sn = Math.sin(t);
    bins.fill(0);
    for (let i = 0; i < xs.length; i += step) bins[Math.round(ys[i] * c - xs[i] * sn) + w + 1] += 1;
    let score = 0;
    for (let k = 0; k < bins.length; k++) score += bins[k] * bins[k];
    if (score > bestScore) { bestScore = score; best = a; }
  }
  return best;
}

// the canvas turned by -angle degrees (so tilted text runs level), the corners filled with the edge colour
export function straighten(canvas, angle) {
  if (Math.abs(angle) < 1) return canvas;
  const t = -angle * Math.PI / 180, c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t));
  const w = canvas.width, h = canvas.height;
  const out = document.createElement('canvas');
  out.width = Math.round(w * c + h * s); out.height = Math.round(w * s + h * c);
  const ctx = out.getContext('2d', { willReadFrequently: true });
  const edge = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, 1).data;
  let R = 0, G = 0, B = 0;
  for (let i = 0; i < edge.length; i += 4) { R += edge[i]; G += edge[i + 1]; B += edge[i + 2]; }
  const n = edge.length / 4;
  ctx.fillStyle = `rgb(${Math.round(R / n)},${Math.round(G / n)},${Math.round(B / n)})`;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate(t);
  ctx.drawImage(canvas, -w / 2, -h / 2);
  return out;
}

// each pixel becomes the darkest of its red, green and blue (in place)
export function darkestChannel(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const m = Math.min(d[i], d[i + 1], d[i + 2]); d[i] = d[i + 1] = d[i + 2] = m; }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// all three steps; natural: the photo's own long side
export async function prepare(file) {
  const c = await photoCanvas(file);
  const angle = textAngle(c);
  return { canvas: darkestChannel(straighten(c, angle)), angle, natural: c.natural };
}

// A second reading at another size catches what the first missed: small print in a bigger copy (up to
// 3200 px, never more than the photo has), or, for a small photo, big letters in a smaller one.
export function secondSize(natural) { return natural >= 2600 ? Math.min(natural, 3200) : 1400; }
export async function prepareAt(file, long, angle) {
  return darkestChannel(straighten(await photoCanvas(file, long), angle));
}
