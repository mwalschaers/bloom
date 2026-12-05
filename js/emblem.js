// The SL8 emblem: a coffee branch drawn like a botanical plate, with the motto "Coffea atypica".
// Shown on the welcome screen, at the foot of the start screen and in About. Inline styles, so no stylesheet change.

const r1 = (v) => Math.round(v * 10) / 10;

// Point and direction on a cubic Bézier, t in [0, 1]
function onCurve([p0, p1, p2, p3], t) {
  const u = 1 - t;
  const pt = (i) => u ** 3 * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t ** 3 * p3[i];
  const d = (i) => 3 * u * u * (p1[i] - p0[i]) + 6 * u * t * (p2[i] - p1[i]) + 3 * t * t * (p3[i] - p2[i]);
  return { x: pt(0), y: pt(1), deg: (Math.atan2(d(1), d(0)) * 180) / Math.PI };
}

// A coffee leaf: elliptic, pointed, with a midrib and a few side veins. Base at (x, y), pointing at `deg`.
function leaf(x, y, deg, L, W) {
  const veins = [0.2, 0.36, 0.52, 0.68].map((t) => `M${r1(L * t)} 0 Q${r1(L * (t + 0.08))} ${r1(-W * 0.35)} ${r1(L * (t + 0.16))} ${r1(-W * 0.62)}M${r1(L * t)} 0 Q${r1(L * (t + 0.08))} ${r1(W * 0.35)} ${r1(L * (t + 0.16))} ${r1(W * 0.62)}`).join('');
  return `<g transform="translate(${r1(x)} ${r1(y)}) rotate(${r1(deg)})">
    <path d="M0 0C${r1(L * 0.22)} ${r1(-W * 1.15)} ${r1(L * 0.68)} ${r1(-W * 1.05)} ${L} 0C${r1(L * 0.68)} ${r1(W * 1.05)} ${r1(L * 0.22)} ${r1(W * 1.15)} 0 0Z" fill="currentColor" fill-opacity=".06"/>
    <path d="M${r1(L * 0.03)} 0Q${r1(L * 0.5)} ${r1(-W * 0.1)} ${r1(L * 0.97)} 0" stroke-width=".9"/>
    <path d="${veins}" stroke-width=".7" opacity=".7"/></g>`;
}

// Cherries hang in a cluster at the node, under the stem
function cherries(x, y) {
  return [[-3, 9], [6, 11], [1, 17]].map(([dx, dy]) => {
    const cx = r1(x + dx), cy = r1(y + dy);
    return `<path d="M${r1(x)} ${r1(y + 1)}L${cx} ${r1(cy - 5)}" stroke-width=".8"/><circle cx="${cx}" cy="${cy}" r="5.2" fill="var(--cherry)" stroke="none"/><circle cx="${r1(cx - 1.7)}" cy="${r1(cy - 1.8)}" r="1.3" fill="var(--paper)" fill-opacity=".6" stroke="none"/>`;
  }).join('');
}

export function sprig(width = 180) {
  const stem = [[6, 92], [60, 92], [128, 72], [194, 34]];
  const nodes = [[0.28, 52, 16, true], [0.57, 45, 14, true], [0.82, 33, 10.5, false]];
  let leaves = '', fruit = '';
  for (const [t, L, W, hasFruit] of nodes) {
    const p = onCurve(stem, t);
    leaves += leaf(p.x, p.y, p.deg - 36, L, W) + leaf(p.x, p.y, p.deg + 32, L * 0.94, W * 0.95);
    if (hasFruit) fruit += cherries(p.x, p.y);
  }
  const tip = onCurve(stem, 1);
  leaves += leaf(tip.x, tip.y, tip.deg - 30, 15, 4.5) + leaf(tip.x, tip.y, tip.deg + 26, 13, 4);
  const [a, b, c, d] = stem;
  return `<svg viewBox="0 0 200 130" width="${width}" height="${r1((width * 130) / 200)}" aria-hidden="true" style="color:var(--ink);overflow:visible"
    fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
    <path d="M${a}C${b} ${c} ${d}" stroke-width="1.8"/>${leaves}${fruit}</svg>`;
}

const MOTTO = 'font-family:Georgia,\'Times New Roman\',serif;font-style:italic;color:var(--ink-2)';

// The full emblem: drawing, name and motto, centred
export function emblem() {
  return `<div class="emblem" style="text-align:center;margin:8px auto 22px">
    ${sprig(190)}
    <div style="font-family:var(--cond);font-weight:600;font-size:44px;line-height:1;letter-spacing:.04em;margin-top:4px">SL8</div>
    <div style="${MOTTO};font-size:18px;margin-top:4px">Coffea atypica</div></div>`;
}

// The small version, as a colophon at the foot of a page
export function colophon() {
  return `<div class="colophon" style="display:flex;align-items:center;justify-content:center;gap:10px;padding:28px 16px 8px;opacity:.8">
    ${sprig(64)}<div style="text-align:left"><div style="font-family:var(--cond);font-weight:600;font-size:20px;line-height:1">SL8</div>
    <div style="${MOTTO};font-size:14px">Coffea atypica</div></div></div>`;
}

// Start screen: the full emblem welcomes a new user; once there are recipes, a colophon closes the list
export function decorateHome(el) {
  const welcome = el.querySelector('.empty');
  if (welcome) welcome.insertAdjacentHTML('afterbegin', emblem());
  else el.insertAdjacentHTML('beforeend', colophon());
}
