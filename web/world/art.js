// Drawing tools for the studio: one palette, a handful of pixel primitives, a pixel font.
// Everything is drawn once into small canvases at boot; the loop only copies them.

export const P = {
  ink: '#1a1423', ink2: '#2b2135', plum: '#453049', plumL: '#654a63',
  wall: '#3b5960', wallD: '#2c444d', wallL: '#4d6f74', wallH: '#6a8c8b',
  wood: '#6f4636', woodD: '#4d2e2b', woodL: '#93603f', woodH: '#b98252',
  floor: '#a9744d', floorD: '#8d5b3f', floorL: '#b98459', floorH: '#c9966a',
  cream: '#f2e2c2', paper: '#fbf3e0', sand: '#d8bd92', tan: '#b4946e',
  amber: '#f0a03c', gold: '#ffd275', glow: '#fff0c0',
  coral: '#e8684e', coralD: '#b5433e', coralL: '#f78f6c',
  navy: '#2c3660', navyD: '#1f2544', navyL: '#47588f',
  teal: '#2c9488', tealD: '#1e6468', tealL: '#5cc0a6',
  yellow: '#f5c33f', yellowD: '#c98b2b', yellowL: '#ffe07a',
  wine: '#a02f47', wineD: '#6d2039', wineL: '#cc5160',
  sage: '#7d9967', sageD: '#566f52', sageL: '#a5bb82',
  pink: '#f08c9c', pinkD: '#c25f7d',
  leaf: '#4c8a56', leafD: '#2d5c47', leafL: '#86b565',
  metal: '#8b93a6', metalD: '#5a6078', metalL: '#c0c8d2',
  white: '#fffaf0', screen: '#17303c', screenL: '#7fe0d0',
  blue: '#5f9bd0', sky: '#9fd0e0',
};

export function mk(w, h, read) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', read ? { willReadFrequently: true } : undefined);
  g.imageSmoothingEnabled = false;
  return g;
}

const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
export function mix(a, b, t) {
  const x = hex(a), y = hex(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

export function R(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }

// Filled ellipse, whole pixels only.
export function E(g, cx, cy, rx, ry, c) {
  g.fillStyle = c;
  for (let y = Math.floor(cy - ry); y < cy + ry; y++) {
    const d = (y + 0.5 - cy) / ry;
    if (d * d >= 1) continue;
    const hw = rx * Math.sqrt(1 - d * d);
    const a = Math.round(cx - hw), b = Math.round(cx + hw);
    if (b > a) g.fillRect(a, y, b - a, 1);
  }
}

export function L(g, x0, y0, x1, y1, c, w = 1, h = w) {
  g.fillStyle = c;
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let e = dx + dy;
  for (;;) {
    g.fillRect(x0, y0, w, h);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * e;
    if (e2 >= dy) { e += dy; x0 += sx; }
    if (e2 <= dx) { e += dx; y0 += sy; }
  }
}

// Filled polygon, whole pixels only. pts = [x,y,x,y,...]
export function PG(g, pts, c) {
  g.fillStyle = c;
  let lo = 1e9, hi = -1e9;
  for (let i = 1; i < pts.length; i += 2) { lo = Math.min(lo, pts[i]); hi = Math.max(hi, pts[i]); }
  for (let y = Math.floor(lo); y < hi; y++) {
    const yc = y + 0.5, xs = [];
    for (let i = 0; i < pts.length; i += 2) {
      const j = (i + 2) % pts.length, y0 = pts[i + 1], y1 = pts[j + 1];
      if ((y0 <= yc) !== (y1 <= yc)) xs.push(pts[i] + ((yc - y0) / (y1 - y0)) * (pts[j] - pts[i]));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const a = Math.round(xs[i]), b = Math.round(xs[i + 1]);
      if (b > a) g.fillRect(a, y, b - a, 1);
    }
  }
}

// A sprite written as text: one character per pixel, '.' is empty.
export function M(g, x, y, rows, map) {
  for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) {
    const c = map[rows[j][i]];
    if (c) { g.fillStyle = c; g.fillRect(x + i, y + j, 1, 1); }
  }
}

// Dark edge around a finished sprite, tinted by the colour it touches.
export function outline(g, x0, y0, w, h, amount = 0.72) {
  const im = g.getImageData(x0, y0, w, h), d = im.data, src = new Uint8ClampedArray(d);
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h || src[(y * w + x) * 4 + 3] < 200 ? -1 : (y * w + x) * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (src[i + 3] >= 200) continue;
    let n = at(x, y + 1); if (n < 0) n = at(x - 1, y); if (n < 0) n = at(x + 1, y); if (n < 0) n = at(x, y - 1);
    if (n < 0) continue;
    d[i] = src[n] * (1 - amount) + 26 * amount;
    d[i + 1] = src[n + 1] * (1 - amount) + 18 * amount;
    d[i + 2] = src[n + 2] * (1 - amount) + 35 * amount;
    d[i + 3] = 255;
  }
  g.putImageData(im, x0, y0);
}

// Soft pool of light in visible steps, so it sits with the pixel art.
export function pool(rx, ry, color, steps = 9, curve = 1.6) {
  const g = mk(rx * 2, ry * 2), [r, gg, b] = hex(color), im = g.createImageData(rx * 2, ry * 2), d = im.data;
  for (let y = 0; y < ry * 2; y++) for (let x = 0; x < rx * 2; x++) {
    const u = (x + 0.5 - rx) / rx, v = (y + 0.5 - ry) / ry, q = Math.sqrt(u * u + v * v);
    if (q >= 1) continue;
    const t = (1 - q) * steps, f = Math.floor(t), dith = t - f > 0.82 && ((x + y) & 1) ? 1 : 0;
    const a = Math.pow(Math.min(1, (f + dith) / steps), curve), i = (y * rx * 2 + x) * 4;
    d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = a * 255;
  }
  g.putImageData(im, 0, 0);
  return g.canvas;
}

// ---------- type ----------
const G = {
  A: '.##.|#..#|#..#|####|#..#|#..#|#..#', B: '###.|#..#|#..#|###.|#..#|#..#|###.', C: '.##.|#..#|#...|#...|#...|#..#|.##.',
  D: '###.|#..#|#..#|#..#|#..#|#..#|###.', E: '####|#...|#...|###.|#...|#...|####', F: '####|#...|#...|###.|#...|#...|#...',
  G: '.##.|#..#|#...|#.##|#..#|#..#|.###', H: '#..#|#..#|#..#|####|#..#|#..#|#..#', I: '###|.#.|.#.|.#.|.#.|.#.|###',
  J: '..##|...#|...#|...#|...#|#..#|.##.', K: '#..#|#..#|#.#.|##..|#.#.|#..#|#..#', L: '#...|#...|#...|#...|#...|#...|####',
  M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#', N: '#..#|##.#|##.#|#.##|#.##|#..#|#..#', O: '.##.|#..#|#..#|#..#|#..#|#..#|.##.',
  P: '###.|#..#|#..#|###.|#...|#...|#...', Q: '.##.|#..#|#..#|#..#|#..#|#.#.|.#.#', R: '###.|#..#|#..#|###.|#.#.|#..#|#..#',
  S: '.###|#...|#...|.##.|...#|...#|###.', T: '#####|..#..|..#..|..#..|..#..|..#..|..#..', U: '#..#|#..#|#..#|#..#|#..#|#..#|.##.',
  V: '#...#|#...#|#...#|.#.#.|.#.#.|..#..|..#..', W: '#...#|#...#|#...#|#.#.#|#.#.#|##.##|#...#', X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#',
  Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..', Z: '####|...#|..#.|..#.|.#..|#...|####',
  a: '....|....|.##.|...#|.###|#..#|.###', b: '#...|#...|###.|#..#|#..#|#..#|###.', c: '...|...|.##|#..|#..|#..|.##',
  d: '...#|...#|.###|#..#|#..#|#..#|.###', e: '....|....|.##.|#..#|####|#...|.###', f: '.##|#..|###|#..|#..|#..|#..',
  g: '....|....|.###|#..#|#..#|#..#|.###|...#|.##.', h: '#...|#...|###.|#..#|#..#|#..#|#..#', i: '#|.|#|#|#|#|#', j: '.#|..|.#|.#|.#|.#|.#|.#|#.',
  k: '#...|#...|#..#|#.#.|##..|#.#.|#..#', l: '#.|#.|#.|#.|#.|#.|.#', m: '.....|.....|####.|#.#.#|#.#.#|#.#.#|#.#.#', n: '....|....|###.|#..#|#..#|#..#|#..#',
  o: '....|....|.##.|#..#|#..#|#..#|.##.', p: '....|....|###.|#..#|#..#|#..#|###.|#...|#...', q: '....|....|.###|#..#|#..#|#..#|.###|...#|...#',
  r: '...|...|#.#|##.|#..|#..|#..', s: '...|...|.##|#..|.#.|..#|##.', t: '.#.|.#.|###|.#.|.#.|.#.|..#', u: '....|....|#..#|#..#|#..#|#..#|.###',
  v: '.....|.....|#...#|#...#|.#.#.|.#.#.|..#..', w: '.....|.....|#.#.#|#.#.#|#.#.#|#.#.#|.#.#.', x: '...|...|#.#|#.#|.#.|#.#|#.#',
  y: '....|....|#..#|#..#|#..#|#..#|.###|...#|.##.', z: '....|....|####|...#|.##.|#...|####',
  0: '.##.|#..#|#..#|#..#|#..#|#..#|.##.', 1: '.#.|##.|.#.|.#.|.#.|.#.|###', 2: '.##.|#..#|...#|..#.|.#..|#...|####', 3: '###.|...#|...#|.##.|...#|...#|###.',
  4: '..#.|.##.|#.#.|#.#.|####|..#.|..#.', 5: '####|#...|###.|...#|...#|#..#|.##.', 6: '.##.|#...|###.|#..#|#..#|#..#|.##.', 7: '####|...#|..#.|..#.|.#..|.#..|.#..',
  8: '.##.|#..#|#..#|.##.|#..#|#..#|.##.', 9: '.##.|#..#|#..#|.###|...#|...#|.##.',
  '.': '.|.|.|.|.|.|#', ',': '..|..|..|..|..|.#|.#|#.', '!': '#|#|#|#|#|.|#', '?': '.##.|#..#|...#|..#.|.#..|....|.#..', "'": '#|#|.|.|.|.|.',
  '"': '#.#|#.#|...|...|...|...|...', ':': '.|.|#|.|.|.|#', ';': '..|..|.#|..|..|.#|.#|#.', '-': '...|...|...|...|###|...|...', '_': '....|....|....|....|....|....|####',
  '/': '...#|...#|..#.|..#.|.#..|.#..|#...', '(': '.#|#.|#.|#.|#.|#.|.#', ')': '#.|.#|.#|.#|.#|.#|#.', '+': '...|...|.#.|.#.|###|.#.|.#.', '=': '...|...|...|###|...|###|...',
  '%': '#..#|...#|..#.|..#.|.#..|#...|#..#', '#': '.....|.#.#.|#####|.#.#.|#####|.#.#.|.....', '$': '.###|#.#.|#.#.|.##.|.#.#|.#.#|###.', '&': '.#..|#.#.|#.#.|.#..|#.#.|#..#|.##.',
  '*': '...|#.#|.#.|#.#|...|...|...', '<': '...|..#|.#.|#..|.#.|..#|...', '>': '...|#..|.#.|..#|.#.|#..|...', '@': '.###.|#...#|#.###|#.#.#|#.###|#....|.###.', '[': '##|#.|#.|#.|#.|#.|##', ']': '##|.#|.#|.#|.#|.#|##',
  '…': '.....|.....|.....|.....|.....|.....|#.#.#',
};
const GL = {};
for (const k in G) GL[k] = G[k].split('|');
const SWAP = { '’': "'", '‘': "'", '“': '"', '”': '"', '—': '-', '–': '-', '−': '-', ' ': ' ', '`': "'", '→': '>' };
export function clean(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ')
    .replace(/[^\x20-\x7e…]/g, (c) => SWAP[c] ?? '').trim();
}
const cw = (ch) => (ch === ' ' ? 3 : (GL[ch] ? GL[ch][0].length : 3) + 1);
export function textWidth(s) { let w = 0; for (const ch of s) w += cw(ch); return Math.max(0, w - 1); }
export function text(g, x, y, s, c) {
  g.fillStyle = c;
  for (const ch of s) {
    const r = GL[ch];
    if (r) for (let j = 0; j < r.length; j++) for (let i = 0; i < r[j].length; i++) if (r[j][i] === '#') g.fillRect(x + i, y + j, 1, 1);
    x += cw(ch);
  }
}
export function wrap(s, max) {
  const out = []; let line = '';
  for (let w of s.split(' ')) {
    while (textWidth(w) > max) {
      let n = w.length; while (n > 1 && textWidth(w.slice(0, n)) > max) n--;
      if (line) { out.push(line); line = ''; }
      out.push(w.slice(0, n)); w = w.slice(n);
    }
    const t = line ? line + ' ' + w : w;
    if (textWidth(t) > max) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}

// Speech bubble at one art pixel per pixel; the loop scales it.
export function bubble(str, tint = P.ink2) {
  let s = clean(str);
  if (s.length > 60) s = s.slice(0, 59).replace(/\s+\S*$/, '') + '…';
  if (!s) s = '…';
  const full = textWidth(s), lines = wrap(s, full <= 104 ? 104 : Math.max(84, Math.min(118, Math.ceil(full / Math.ceil(full / 112)) + 14)));
  const w = Math.max(14, ...lines.map(textWidth)) + 12, h = lines.length * 10 + 9, g = mk(w, h + 4);
  R(g, 2, 0, w - 4, h, P.ink); R(g, 0, 2, w, h - 4, P.ink); R(g, 1, 1, w - 2, h - 2, P.ink);
  R(g, 2, 1, w - 4, h - 2, P.paper); R(g, 1, 2, w - 2, h - 4, P.paper);
  R(g, 2, h - 2, w - 4, 1, P.sand);
  lines.forEach((l, i) => text(g, 6, 5 + i * 10, l, tint));
  return { c: g.canvas, w, h };
}
export const tail = (() => {
  let c; return () => {
    if (c) return c;
    const g = mk(9, 6);
    M(g, 0, 0, ['#ppppppp#', '.#ppppp#.', '..#ppp#..', '...#p#...', '....#....'], { '#': P.ink, p: P.paper });
    return (c = g.canvas);
  };
})();
