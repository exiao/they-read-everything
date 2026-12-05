// A small drawing of a made thing, for the room and the handover. Same title, same picture.
const INK = '#2b2135', PAPER = '#fffaf0';
const SETS = [['#e8684e', '#f5c33f'], ['#2c9488', '#ffd275'], ['#47588f', '#f78f6c'], ['#a02f47', '#f2e2c2'], ['#4c8a56', '#ffd275'], ['#5f9bd0', '#f5c33f']];

export function thumb({ format, title = '' }) {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 24; c.className = 'thumb';
  const g = c.getContext('2d');
  let seed = 7;
  for (const ch of title) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = (n) => ((seed = (seed * 1103515245 + 12345) >>> 0) >>> 8) % n;
  const [a, b] = SETS[rnd(SETS.length)];
  const r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  r(0, 0, 32, 24, INK);
  ({
    words() { r(7, 1, 18, 22, PAPER); r(9, 3, 8 + rnd(5), 2, a); for (let y = 8; y < 21; y += 2) r(9, y, y % 8 ? 10 + rnd(5) : 6, 1, '#b4946e'); },
    labels() { r(1, 1, 30, 22, PAPER); for (let i = 0; i < 4; i++) { const x = 3 + i * 7; r(x, 3, 5, 2, i % 2 ? a : b); for (let k = 0, n = 2 + rnd(4); k < n; k++) r(x, 7 + k * 3, 5, 2, '#d8bd92'); } },
    page() { r(1, 1, 30, 22, PAPER); r(1, 1, 30, 9, a); r(4, 4, 11, 2, PAPER); r(4, 12, 10, 1, '#b4946e'); r(4, 14, 8, 1, '#b4946e'); r(4, 17, 6, 3, b); r(18, 12, 10, 9, b); r(20, 14, 6, 5, a); },
    motion() { r(1, 1, 30, 22, '#1f2544'); for (let i = 0; i < 6; i++) { const x = 3 + i * 4, y = 17 - Math.round(Math.sin((i / 5) * Math.PI) * 12); g.globalAlpha = 0.25 + i * 0.15; r(x, y, 5, 5, i === 5 ? b : a); } g.globalAlpha = 1; },
    world() { r(1, 1, 30, 22, '#9fd0e0'); for (let i = 0; i < 12; i++) { const h = 8; r(4 + i, 10 + Math.floor(i / 2), 1, h, a); r(27 - i, 10 + Math.floor(i / 2), 1, h, INK); } for (let y = 0; y < 6; y++) r(16 - (y + 1) * 2, 4 + y, (y + 1) * 4, 1, b); for (let y = 0; y < 6; y++) r(4 + y * 2, 10 + y, 24 - y * 4, 1, b); r(8, 15, 2, 3, PAPER); },
    film() { r(0, 0, 32, 24, INK); for (let x = 1; x < 32; x += 4) { r(x, 1, 2, 2, PAPER); r(x, 21, 2, 2, PAPER); } r(1, 5, 30, 14, a); r(3 + rnd(8), 9, 7, 7, b); r(1, 16, 30, 3, INK); r(14, 10, 2, 5, PAPER); r(16, 11, 2, 3, PAPER); r(18, 12, 1, 1, PAPER); },
    game() { r(1, 1, 30, 22, '#17303c'); for (let i = 0; i < 5; i++) r(3 + i * 6, 4 + (rnd(2) ? 0 : 3), 4, 2, i % 2 ? a : b); r(12 + rnd(4), 18, 8, 2, PAPER); r(15, 12, 2, 2, '#7fe0d0'); },
  }[format] || (() => r(1, 1, 30, 22, a)))();
  return c;
}
