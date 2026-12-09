// The studio: a small building seen from above in a bright tile world, like a 16-bit RPG town (after the look of
// Park et al.'s Smallville, drawn from scratch). Room coordinates: the back wall is y 0..72, the floor is y 72..312,
// x runs 0..544. Grass, trees and a path continue outside.
import { P, mk, R, E, L, PG, outline, mix } from './art.js';

export const RW = 544, WALL = 72, RH = 312; // room width, wall height, floor bottom
export const X0 = -300, Y0 = -150, BW = 1144, BH = 700; // what the painted backdrop covers
const WIN = { x: 206, y: 5, w: 132, h: 57 };
export const BOARD = { x: 352, y: 10, w: 74, h: 42 };
const FILM = { x: 444, y: 7, w: 82, h: 46 };
export const DOOR = { x: 14, y: 16, w: 32, h: 56 };
export const SHELF = { x: 212, y: 68, w: 128, h: 24 };
export const ARCADE = { x: 176, y: 42, w: 26, h: 56 };
export const SCREENS = { x: 128, y: 5, w: 42, h: 58 };
// Where everyone works. seat: where they stand. front: where a visitor stands.
export const DESKS = {
  designer: { seat: [118, 108], front: [118, 138] },
  engineer: { seat: [66, 212], front: [66, 243] },
  marketer: { seat: [186, 246], front: [186, 276] },
  investor: { seat: [360, 246], front: [360, 276] },
  expert: { seat: [478, 212], front: [478, 243] },
  storyteller: { seat: [486, 103], front: [486, 136] },
};
export const SPOTS = {
  door: { at: [30, 86], box: [12, 12, 36, 62] },
  coffee: { at: [34, 163], box: [4, 112, 52, 40] },
  window: { at: [272, 104], box: [206, 4, 132, 54] },
  whiteboard: { at: [390, 90], box: [350, 8, 78, 50] },
  shelf: { at: [276, 102], box: [210, 66, 132, 28] },
  arcade: { at: [189, 106], box: [174, 40, 30, 60] },
  screens: { at: [160, 88], box: [126, 4, 46, 60] },
};
export const GATHER = { // a loose half circle at the whiteboard: x, y, direction faced
  designer: [350, 92, 2], storyteller: [423, 92, 3], expert: [328, 119, 2], investor: [425, 127, 3], engineer: [360, 127, 1], marketer: [392, 127, 1],
};
// Feet may not enter these. [x0, y0, x1, y1]
export const BLOCK = [
  [-20, 0, 564, 79], [210, 70, 342, 95], [172, 70, 206, 100], [0, 130, 58, 154], [47, 70, 63, 86], [88, 112, 150, 130], [150, 106, 170, 126],
  [14, 216, 116, 234], [0, 180, 24, 200], [114, 206, 142, 230], [136, 250, 226, 266], [222, 244, 240, 262], [322, 250, 398, 266], [396, 238, 424, 262],
  [442, 216, 514, 234], [508, 168, 548, 200], [508, 236, 548, 266], [504, 270, 540, 296], [462, 104, 510, 119], [506, 92, 530, 114], [430, 72, 438, 120], [474, 140, 500, 156],
  [234, 290, 310, 309], [0, 288, 22, 312], [522, 296, 544, 312], [98, 296, 116, 310], [486, 290, 500, 302],
];

const WOODS = ['#e2b47e', '#dcab74', '#e8bd8a', '#d7a56e', '#ebc08e'];
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = (a) => a[Math.floor(rnd() * a.length)];

// ---------- backdrop ----------
export function paintBase() {
  const g = mk(BW, BH); g.translate(-X0, -Y0); seed = 7;
  grounds(g); walls(g); floor(g); wallThings(g); stage(g); rugs(g);
  // contact shade where the wall meets the floor
  g.fillStyle = 'rgba(38,18,40,.30)'; g.fillRect(0, WALL, RW, 3); g.fillStyle = 'rgba(38,18,40,.18)'; g.fillRect(0, WALL + 3, RW, 4); g.fillStyle = 'rgba(38,18,40,.10)'; g.fillRect(0, WALL + 7, RW, 5);
  g.fillStyle = 'rgba(38,18,40,.18)'; g.fillRect(0, WALL, 3, RH - WALL); g.fillStyle = 'rgba(38,18,40,.10)'; g.fillRect(3, WALL, 4, RH - WALL);
  return g;
}

const GRASS = ['#7cc46b', '#77bf66', '#81c970'];
function grounds(g) {
  for (let y = Y0; y < Y0 + BH; y += 16) for (let x = X0; x < X0 + BW; x += 16) { // grass in 16 px tiles
    const k = (((x * 7 + y * 13) >> 4) ^ ((x * 3) >> 5)) & 7; R(g, x, y, 16, 16, GRASS[0]); if (k === 2) R(g, x + 2, y + 9, 5, 3, GRASS[1]); if (k === 4) R(g, x + 8, y + 2, 6, 3, GRASS[2]);
    if (k < 3) { R(g, x + 3 + k * 3, y + 5, 1, 2, '#5ea552'); R(g, x + 4 + k * 3, y + 4, 1, 3, '#5ea552'); R(g, x + 5 + k * 3, y + 5, 1, 2, '#5ea552'); }
    else if (k === 5) { R(g, x + 9, y + 10, 2, 1, '#9ad77d'); R(g, x + 3, y + 3, 1, 1, '#9ad77d'); }
    else if (k === 6 && ((x + y) >> 4) % 5 === 0) { const c = [P.white, P.yellowL, P.pink][((x >> 4) & 3) % 3]; for (const [dx, dy] of [[4, 6], [10, 3], [7, 11]]) { R(g, x + dx, y + dy, 2, 2, c); R(g, x + dx, y + dy + 2, 1, 1, '#4f9a49'); } }
  }
  // the path from the door, and one along the front
  const stones = (x0, y0, w, h) => { R(g, x0 - 1, y0 - 1, w + 2, h + 2, '#b9a786'); for (let y = y0; y < y0 + h; y += 8) for (let x = x0 + ((y >> 3) & 1) * 4; x < x0 + w; x += 8) { R(g, x, y, Math.min(7, x0 + w - x), 7, '#e3d6b8'); R(g, x, y, Math.min(7, x0 + w - x), 1, '#f2e8d0'); R(g, x, y + 6, Math.min(7, x0 + w - x), 1, '#cbb995'); } };
  stones(14, Y0, 32, -Y0 - 10); stones(X0, 372, BW, 24); stones(250, 336, 40, 40);
  const fence = (x0, x1, y) => { for (let x = x0; x < x1; x += 8) { R(g, x, y - 9, 3, 11, '#8a5a3a'); R(g, x, y - 9, 3, 1, '#c08b61'); } R(g, x0, y - 6, x1 - x0, 2, '#b07a50'); R(g, x0, y - 2, x1 - x0, 2, '#b07a50'); R(g, x0, y - 6, x1 - x0, 1, '#d8a674'); };
  fence(-280, -10, 352); fence(556, 830, 352); fence(60, 540, -60);
  const tree = (x, y, r) => {
    g.fillStyle = 'rgba(30,60,30,.25)'; E(g, x + 3, y + 4, r, r * 0.45, 'rgba(30,60,30,.25)'); R(g, x - 3, y - 10, 6, 12, '#7a4a2c'); R(g, x - 3, y - 10, 2, 12, '#9a6038');
    E(g, x, y - r - 6, r + 1, r * 0.9 + 1, P.ink2); E(g, x, y - r - 6, r, r * 0.9, '#3f8a4a'); E(g, x - 2, y - r - 8, r - 2, r * 0.75, '#58a95a'); E(g, x - r * 0.35, y - r - 12, r * 0.45, r * 0.35, '#86cf72');
    for (let i = 0; i < 4; i++) R(g, x - r + 4 + i * (r / 2), y - r - 4 + ((i * 5) % 7), 2, 2, '#2f6f3c');
  };
  for (const [x, y, r] of [[-250, -90, 18], [-200, 40, 15], [-260, 170, 20], [-150, 300, 14], [-80, -120, 13], [-240, 470, 18], [-120, 520, 15],
    [600, -100, 16], [700, -40, 20], [640, 110, 15], [780, 200, 19], [620, 300, 13], [760, 460, 18], [660, 520, 14], [150, -110, 14], [330, -120, 16], [470, -95, 13],
    [40, 480, 16], [180, 520, 13], [380, 470, 18], [520, 530, 14]]) tree(x, y, r);
  // a pond with lilies, bottom right
  E(g, 470, 452, 46, 20, '#5a9fcf'); E(g, 470, 450, 44, 18, '#78bbe3'); E(g, 458, 446, 10, 4, '#a8daf2'); E(g, 488, 456, 5, 3, '#5fae5c'); E(g, 446, 455, 4, 2, '#5fae5c'); R(g, 489, 455, 2, 1, P.pink);
}

function walls(g) {
  // outer edge, side walls, front lip
  R(g, -11, -11, RW + 22, RH + 31, P.ink); R(g, -10, -10, RW + 20, RH + 20, '#c9b49a'); R(g, -10, -10, RW + 20, 1, '#e8d6bc'); R(g, -10, -10, 1, RH + 20, '#ddc8ac');
  for (let x = 6; x < RW + 10; x += 26) { R(g, x, -9, 1, 8, '#a8917a'); R(g, x + 9, RH + 1, 1, 8, '#a8917a'); } for (let y = 10; y < RH + 10; y += 22) { R(g, -9, y, 8, 1, '#a8917a'); R(g, RW + 1, y, 8, 1, '#a8917a'); }
  R(g, -2, -2, RW + 4, RH + 4, P.ink2);
  R(g, -10, RH + 10, RW + 20, 14, '#7f4d45'); for (let x = -10; x < RW + 10; x += 12) for (let r = 0; r < 3; r++) { R(g, x + (r & 1) * 6, RH + 11 + r * 4, 1, 4, '#633a3c'); R(g, -10, RH + 14 + r * 4, RW + 20, 1, '#693f3f'); }
  R(g, -10, RH + 9, RW + 20, 1, '#d2b59a'); R(g, -11, RH + 24, RW + 22, 1, P.ink); g.fillStyle = 'rgba(30,18,40,.35)'; g.fillRect(-8, RH + 25, RW + 22, 8);
  for (const [x, n] of [[-8, 9], [150, 5], [446, 7], [540, 8]]) for (let i = 0; i < n; i++) { const a = x + i * 4 + (i & 1), b = -7 + ((i * 5) % 7); E(g, a, b, 4, 3, i & 1 ? P.leafD : P.leaf); R(g, a - 1, b - 2, 2, 1, P.leafL); }
  for (const [x, n] of [[-7, 10], [RW + 6, 12]]) for (let i = 0; i < n; i++) { const b = -8 + i * 5, a = x + ((i * 3) % 5) - 2; E(g, a, b, 4, 3, i & 1 ? P.leafD : P.leaf); R(g, a - 1, b - 2, 2, 1, P.leafL); }
  // plaster with panelling under it
  R(g, 0, 0, RW, WALL, '#f3e6cb');
  for (let x = 0; x < RW; x += 8) { R(g, x, 0, 3, 53, '#ead9b8'); if ((x >> 3) % 2) for (let y = 6; y < 50; y += 12) R(g, x + 1, y, 1, 1, '#d9a98a'); }
  R(g, 0, 0, RW, 2, '#cdb48f'); g.fillStyle = 'rgba(80,50,30,.10)'; g.fillRect(0, 2, RW, 4);
  R(g, 0, 53, RW, 19, P.wood); R(g, 0, 52, RW, 2, P.woodH); R(g, 0, 54, RW, 1, P.woodD);
  for (let x = 0; x < RW; x += 17) { R(g, x, 55, 1, 14, P.woodD); R(g, x + 1, 55, 1, 14, P.woodL); }
  R(g, 0, 69, RW, 3, P.woodD);
  for (const x of [58, 196, 345, 434]) { R(g, x, 0, 5, WALL, P.wood); R(g, x, 0, 1, WALL, P.woodH); R(g, x + 4, 0, 1, WALL, P.woodD); } // posts
}

function floor(g) {
  for (let y = WALL, r = 0; y < RH; y += 8, r++) {
    let x = -Math.floor(rnd() * 50);
    while (x < RW) {
      const w = 44 + Math.floor(rnd() * 46), a = Math.max(0, x), b = Math.min(RW, x + w), c = pick(WOODS);
      if (b > a) { R(g, a, y, b - a, 8, c); R(g, a, y, b - a, 1, mix(c, P.white, 0.3)); R(g, a, y + 7, b - a, 1, '#b98a5c'); R(g, b - 1, y, 1, 8, '#b98a5c'); if (rnd() < 0.7) R(g, a + 5, y + 2 + Math.floor(rnd() * 4), Math.min(b - a - 8, 8 + Math.floor(rnd() * 24)), 1, mix(c, '#b98a5c', 0.4)); }
      x += w;
    }
  }
  g.fillStyle = 'rgba(120,80,40,.10)'; for (let x = 16; x < RW; x += 16) g.fillRect(x, WALL, 1, RH - WALL); for (let y = WALL + 16; y < RH; y += 16) g.fillRect(0, y, RW, 1);
}

function wallThings(g) {
  // window opening, steel frame, lintel
  const w = WIN; R(g, w.x - 4, w.y - 4, w.w + 8, w.h + 8, P.ink2); R(g, w.x - 3, w.y - 3, w.w + 6, 2, P.woodH); R(g, w.x - 3, w.y + w.h + 1, w.w + 6, 3, P.woodH); R(g, w.x, w.y, w.w, w.h, '#9fdaf3'); R(g, w.x, w.y + 30, w.w, w.h - 30, '#c4ebf8'); for (const [cx, cy] of [[30, 12], [96, 20]]) { E(g, w.x + cx, w.y + cy, 12, 4, P.white); E(g, w.x + cx + 6, w.y + cy - 2, 7, 4, P.white); } for (let x = 0; x < w.w; x += 9) E(g, w.x + x + 4, w.y + w.h - 4 + ((x * 3) % 4), 7, 7, (x / 9) & 1 ? '#58a95a' : '#3f8a4a');
  for (const x of [22, 44, 87, 109]) R(g, w.x + x, w.y, 1, w.h, P.ink2); R(g, w.x + 65, w.y, 2, w.h, P.ink2); R(g, w.x, w.y + 18, w.w, 1, P.ink2); R(g, w.x, w.y + 38, w.w, 1, P.ink2);
  g.fillStyle = 'rgba(255,255,255,.28)'; for (const x of [8, 52, 96]) { PGa(g, [w.x + x + 14, w.y, w.x + x + 22, w.y, w.x + x + 4, w.y + w.h, w.x + x - 4, w.y + w.h]); }
  // whiteboard
  const b = BOARD; R(g, b.x - 2, b.y - 2, b.w + 4, b.h + 5, P.ink2); R(g, b.x - 1, b.y - 1, b.w + 2, b.h + 2, P.metalL); R(g, b.x, b.y, b.w, b.h, '#f3f2ea'); R(g, b.x, b.y, b.w, 1, '#d6dad8'); R(g, b.x + 8, b.y + b.h + 1, 50, 3, P.metal); R(g, b.x + 12, b.y + b.h, 6, 1, P.coral); R(g, b.x + 20, b.y + b.h, 6, 1, P.teal); R(g, b.x + 28, b.y + b.h, 6, 1, P.navyL); R(g, b.x + 44, b.y + b.h - 1, 8, 2, P.woodD);
  // two screens on the wall
  for (const [x, y, fw, fh] of [[128, 5, 42, 27], [128, 36, 42, 27]]) { R(g, x - 1, y - 1, fw + 2, fh + 2, P.ink); R(g, x, y, fw, fh, P.ink2); R(g, x + 2, y + 2, fw - 4, fh - 4, P.screen); L(g, x + 6, y + fh - 4, x + 18, y + 3, '#1f3e4a', 3, 1); }
  // stage curtains and screen
  const f = FILM; R(g, f.x - 8, 2, f.w + 16, 3, P.yellowD); R(g, f.x - 8, 2, f.w + 16, 1, P.gold); R(g, f.x - 1, f.y - 1, f.w + 2, f.h + 3, P.ink2); R(g, f.x, f.y, f.w, f.h, '#cfc9c4'); R(g, f.x + 2, f.y + 2, f.w - 4, f.h - 4, '#dfd9d0');
  for (const [x, s] of [[f.x - 10, 1], [f.x + f.w - 2, -1]]) for (let i = 0; i < 12; i++) R(g, x + i, 5, 1, 64 - ((i * 7) % 3), [P.wine, P.wineL, P.wine, P.wineD][(i + (s < 0 ? 2 : 0)) & 3]);
  // door frame; the leaf itself is drawn by the loop
  const d = DOOR; R(g, d.x - 3, d.y - 4, d.w + 6, d.h + 4, P.woodD); R(g, d.x - 2, d.y - 3, d.w + 4, 2, P.woodH); R(g, d.x - 2, d.y - 3, 1, d.h + 3, P.woodL); R(g, d.x, d.y, d.w, d.h, '#3a2a36');
  // light switch, clock
  R(g, 51, 34, 4, 6, P.cream); R(g, 52, 36, 2, 2, P.tan);
}
function PGa(g, pts) { // keeps the current (see-through) fill
  g.beginPath(); for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.save(); g.clip(); g.fillRect(WIN.x, WIN.y, WIN.w, WIN.h); g.restore();
}

function stage(g) {
  R(g, 432, 74, 106, 46, '#8a5540'); for (let x = 432; x < 538; x += 13) { R(g, x, 74, 1, 46, '#6c4036'); R(g, x + 1, 74, 1, 46, '#9d6549'); }
  R(g, 432, 74, 106, 1, '#6c4036'); R(g, 432, 118, 106, 2, P.woodH); R(g, 432, 120, 106, 6, P.woodD); R(g, 431, 74, 1, 52, P.ink2);
  for (let x = 438; x < 538; x += 14) { R(g, x, 122, 3, 2, P.gold); } g.fillStyle = 'rgba(38,18,40,.28)'; g.fillRect(432, 126, 108, 4);
}

function rugs(g) {
  const rug = (x, y, w, h, a, b, c) => { g.fillStyle = 'rgba(38,18,40,.2)'; g.fillRect(x, y + h, w, 2); R(g, x, y, w, h, a); R(g, x + 2, y + 2, w - 4, h - 4, b); R(g, x + 4, y + 4, w - 8, h - 8, a); for (let i = x + 8; i < x + w - 8; i += 10) { R(g, i, y + 6, 4, 1, c); R(g, i, y + h - 7, 4, 1, c); } for (let i = y; i < y + h; i += 2) { R(g, x - 2, i, 2, 1, c); R(g, x + w, i, 2, 1, c); } };
  rug(76, 90, 90, 52, '#b9574c', '#d9785f', '#f0b08a');
  rug(138, 228, 100, 46, '#c68a3a', '#e2ac50', '#f7dd94');
  rug(318, 228, 92, 46, '#37406b', '#4b5787', '#c9a45a');
  rug(436, 192, 92, 54, '#5b6f52', '#78906a', '#c5cf9c');
  for (let i = 0; i < 4; i++) R(g, 10 + i, 190 + i, 1, 1, P.ink2);
  R(g, 14, 190, 112, 52, '#39505c'); R(g, 16, 192, 108, 48, '#43606b'); for (let x = 18; x < 122; x += 8) for (let y = 194; y < 238; y += 8) R(g, x, y, 1, 1, '#5b7c84');
  // the round rug everyone ends up on
  g.fillStyle = 'rgba(38,18,40,.2)'; E(g, 272, 187, 66, 36, 'rgba(38,18,40,.22)');
  E(g, 272, 184, 66, 36, '#9c3f4a'); E(g, 272, 184, 62, 33, '#e0b277'); E(g, 272, 184, 59, 31, '#b64f4f'); E(g, 272, 184, 46, 24, '#eac48a'); E(g, 272, 184, 43, 22, '#3f6a70'); E(g, 272, 184, 26, 13, '#eac48a'); E(g, 272, 184, 23, 11, '#b64f4f'); E(g, 272, 184, 9, 4, '#eac48a');
  for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.283; R(g, Math.round(272 + Math.cos(a) * 52) - 1, Math.round(184 + Math.sin(a) * 27.5) - 1, 2, 2, '#eac48a'); }
  for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283; R(g, Math.round(272 + Math.cos(a) * 34) - 1, Math.round(184 + Math.sin(a) * 17) - 1, 2, 1, '#8fb3a6'); }
}

// ---------- furniture ----------
const ITEMS = [];
function item(x, base, w, h, draw, opt = {}) { ITEMS.push({ x, base, w, h, draw, opt }); }
export function furniture() {
  return ITEMS.map((it) => {
    const g = mk(it.w + 2, it.h + 2, true); g.translate(1, 1); it.draw(g); g.setTransform(1, 0, 0, 1, 0, 0); outline(g, 0, 0, it.w + 2, it.h + 2);
    return { c: g.canvas, x: it.x - 1, y: it.base - it.h - 1, w: it.w + 2, h: it.h + 2, base: it.base + (it.opt.bias || 0), shadow: it.opt.shadow !== 0 ? (it.opt.shadow || it.w) : 0 };
  });
}
const desk = (g, w, top, depth, front, a, b, c) => { R(g, 0, top, w, depth, a); R(g, 0, top, w, 1, mix(a, P.white, 0.25)); R(g, 0, top + depth, w, 1, mix(a, P.white, 0.35)); R(g, 0, top + depth + 1, w, front, b); R(g, 0, top + depth + front, w, 1, c); R(g, w - 3, top + depth + 1, 3, front, c); };
const books = (g, x, y, w, cols) => { let i = x; while (i < x + w - 1) { const bw = 2 + (((i * 7 + y) % 3) > 1 ? 1 : 0), bh = 7 + ((i * 5 + y) % 4), c = cols[(i * 3 + y) % cols.length]; R(g, i, y - bh, Math.min(bw, x + w - i), bh, c); R(g, i, y - bh + 2, Math.min(bw, x + w - i), 1, mix(c, P.white, 0.4)); i += bw; } };
const leafy = (g, x, y, r, n, a, b, c) => { for (let i = 0; i < n; i++) { const t = (i / n) * 6.283 + 0.4, lx = Math.round(x + Math.cos(t) * r), ly = Math.round(y + Math.sin(t) * r * 0.8); L(g, x, y + 4, lx, ly, a); E(g, lx, ly, 5, 4, i & 1 ? b : a); R(g, lx - 2, ly - 1, 3, 1, c); } };
const pot = (g, x, y, w, h, c) => { PG(g, [x, y - h, x + w, y - h, x + w - 2, y, x + 2, y], c); R(g, x - 1, y - h, w + 2, 2, mix(c, P.white, 0.25)); R(g, x + w - 4, y - h + 2, 2, h - 2, mix(c, P.ink, 0.25)); };
const BK = [P.coral, P.teal, P.cream, P.wine, P.navyL, P.yellow, P.sage, P.woodL];

// Ines: a tilted drafting table, paint, rolls of paper
item(88, 130, 62, 36, (g) => {
  for (const x of [5, 54]) { R(g, x, 18, 3, 18, P.woodD); } R(g, 5, 28, 50, 2, P.wood);
  PG(g, [4, 4, 58, 4, 62, 26, 0, 26], P.woodH); PG(g, [6, 5, 56, 5, 59, 24, 3, 24], P.paper); R(g, 0, 25, 62, 3, P.woodL); R(g, 0, 27, 62, 1, P.woodD);
  R(g, 10, 8, 16, 11, '#f5c9ae'); R(g, 11, 14, 14, 5, P.coral); E(g, 20, 12, 3, 3, P.yellow); R(g, 30, 8, 18, 1, P.tan); R(g, 30, 11, 14, 1, P.tan); R(g, 30, 14, 20, 1, P.tan); R(g, 31, 18, 5, 4, P.teal); R(g, 38, 18, 5, 4, P.navyL); R(g, 45, 18, 5, 4, P.yellow);
  L(g, 8, 22, 22, 22, P.ink2); R(g, 50, 23, 8, 2, P.coral); R(g, 24, 24, 5, 2, P.teal);
  R(g, 57, 0, 2, 8, P.metalD); L(g, 50, 1, 57, 0, P.metalD); PG(g, [44, 1, 51, 1, 53, 6, 42, 6], P.coralD); R(g, 43, 6, 9, 1, P.glow);
});
item(152, 126, 18, 30, (g) => {
  for (const [x, y, c] of [[3, 2, P.paper], [7, 0, P.cream], [11, 3, '#bcd8d4'], [13, 6, P.coralL]]) { R(g, x, y, 3, 20, c); R(g, x + 2, y, 1, 20, mix(c, P.ink, 0.2)); R(g, x, y, 3, 1, mix(c, P.ink, 0.35)); }
  R(g, 1, 14, 16, 16, P.woodL); for (let x = 1; x < 17; x += 3) R(g, x, 14, 1, 16, P.wood); R(g, 0, 14, 18, 2, P.woodH); R(g, 0, 24, 18, 1, P.woodD);
});
item(70, 134, 14, 16, (g) => { R(g, 1, 5, 12, 11, P.metalL); R(g, 1, 5, 12, 2, P.white); R(g, 9, 7, 4, 9, P.metal); R(g, 2, 7, 4, 5, P.coral); R(g, 3, 0, 2, 6, P.woodH); R(g, 3, 0, 2, 2, P.teal); R(g, 8, 1, 2, 5, P.woodL); R(g, 8, 1, 2, 2, P.yellow); }, { shadow: 14 });
// Coffee
item(4, 152, 52, 46, (g) => {
  desk(g, 52, 22, 9, 14, '#d8d2c4', P.tealD, '#174b52'); for (const x of [2, 18, 34]) { R(g, x, 33, 14, 10, '#24727a'); R(g, x + 11, 37, 1, 2, P.gold); }
  R(g, 4, 4, 22, 22, P.metalL); R(g, 4, 4, 22, 3, P.white); R(g, 22, 7, 4, 19, P.metal); R(g, 6, 10, 15, 4, P.coral); R(g, 7, 11, 2, 2, P.paper); R(g, 11, 11, 2, 2, P.paper); R(g, 7, 15, 13, 8, P.ink2); R(g, 10, 15, 2, 3, P.metal); R(g, 15, 15, 2, 3, P.metal); R(g, 9, 19, 4, 4, P.cream); R(g, 5, 2, 4, 2, P.cream); R(g, 11, 2, 4, 2, P.cream); R(g, 17, 2, 4, 2, P.yellow);
  R(g, 30, 14, 7, 11, '#6f4636'); R(g, 30, 14, 7, 2, P.gold); R(g, 39, 18, 5, 6, P.paper); R(g, 44, 20, 1, 2, P.paper); R(g, 40, 18, 3, 1, P.woodD); E(g, 46, 9, 4, 5, P.leaf); E(g, 48, 7, 3, 3, P.leafL); R(g, 44, 14, 6, 6, P.coral);
});
item(48, 86, 14, 52, (g) => { // coats by the door
  R(g, 6, 2, 2, 48, P.woodD); R(g, 2, 50, 10, 2, P.woodD); R(g, 2, 4, 10, 1, P.woodD); PG(g, [0, 6, 6, 6, 7, 28, 0, 28], '#4d6fa8'); R(g, 4, 8, 2, 20, '#38538a'); PG(g, [8, 5, 13, 5, 14, 24, 7, 24], P.coral); R(g, 11, 8, 2, 16, P.coralD); R(g, 3, 1, 8, 3, P.yellowD);
}, { shadow: 10 });
// Kit: a wall of machines with a gap just wide enough to look through
item(16, 234, 100, 50, (g) => {
  desk(g, 100, 20, 13, 14, '#5d5568', '#423a52', '#2f2940'); R(g, 4, 36, 20, 9, '#372f48'); R(g, 12, 40, 4, 1, P.metal); R(g, 76, 36, 20, 9, '#372f48'); R(g, 84, 40, 4, 1, P.metal); for (let i = 30; i < 70; i += 5) L(g, i, 36, i + 3, 44, '#241f33');
  const mon = (x, f) => { PG(g, f ? [x, 3, x + 26, 0, x + 26, 22, x, 23] : [x, 0, x + 26, 3, x + 26, 23, x, 22], P.ink2); PG(g, f ? [x + 2, 5, x + 22, 2, x + 22, 20, x + 2, 21] : [x + 4, 2, x + 24, 5, x + 24, 21, x + 4, 20], '#3b3550'); R(g, f ? x + 24 : x, f ? 1 : 1, 2, 21, P.screenL); R(g, x + 10, 22, 6, 4, P.ink2); R(g, x + 6, 26, 14, 2, P.ink); };
  mon(3, false); mon(71, true); R(g, 12, 9, 6, 5, '#ee7a35'); R(g, 13, 10, 2, 2, P.gold); R(g, 84, 8, 4, 4, P.tealL); R(g, 90, 12, 5, 3, P.pink);
  R(g, 40, 24, 22, 7, P.ink2); R(g, 41, 25, 20, 5, '#6c6480'); for (let i = 42; i < 60; i += 2) { R(g, i, 26, 1, 1, P.metalL); R(g, i, 28, 1, 1, P.metalL); } R(g, 34, 25, 4, 5, '#ee7a35'); R(g, 65, 25, 3, 5, P.cream); R(g, 63, 27, 2, 1, P.cream);
  L(g, 20, 48, 40, 46, '#ee7a35');
});
item(2, 200, 22, 54, (g) => {
  R(g, 0, 0, 22, 54, '#2a2540'); R(g, 0, 0, 22, 2, '#565070'); R(g, 2, 4, 18, 46, '#191529'); for (let y = 5; y < 48; y += 6) { R(g, 3, y, 16, 4, '#37304f'); R(g, 3, y, 16, 1, '#4c446a'); for (let x = 9; x < 17; x += 2) R(g, x, y + 2, 1, 1, '#191529'); } R(g, 2, 51, 4, 3, P.ink); R(g, 16, 51, 4, 3, P.ink);
});
item(118, 230, 24, 38, (g) => { // a small robot arm on a crate
  R(g, 2, 24, 20, 14, P.woodL); R(g, 2, 24, 20, 3, P.woodH); R(g, 2, 31, 20, 1, P.wood); L(g, 4, 37, 20, 27, P.wood); R(g, 7, 18, 10, 6, P.metalD); R(g, 7, 18, 10, 1, P.metalL); L(g, 11, 17, 5, 7, '#ee7a35', 4); L(g, 6, 6, 16, 3, '#ee7a35', 3); E(g, 7, 8, 3, 3, P.metal); E(g, 13, 18, 3, 3, P.metal); R(g, 18, 4, 2, 5, P.metalD); R(g, 16, 8, 2, 4, P.metalL); R(g, 20, 8, 2, 4, P.metalL);
});
// Dot: ring light, megaphone, parcels
item(148, 266, 78, 34, (g) => {
  desk(g, 78, 6, 13, 14, '#f3e6cc', '#e8684e', '#b5433e'); R(g, 6, 22, 66, 9, '#f07f5f');
  for (let i = 0; i < 5; i++) E(g, 14 + i * 12, 27, 3, 3, i & 1 ? P.yellow : P.paper);
  R(g, 28, 9, 20, 2, P.metalL); R(g, 30, 4, 16, 6, P.metal); R(g, 37, 6, 2, 2, P.white); PG(g, [54, 6, 64, 1, 64, 13, 54, 10], P.pink); R(g, 63, 0, 2, 14, P.white); R(g, 50, 6, 4, 4, P.pinkD); R(g, 56, 10, 3, 5, P.pinkD); R(g, 8, 4, 8, 8, P.teal); R(g, 9, 5, 6, 2, P.tealL); R(g, 18, 8, 5, 4, P.yellow); R(g, 68, 8, 5, 7, P.cream); R(g, 69, 9, 3, 1, P.coral); R(g, 69, 11, 3, 1, P.tan);
});
item(224, 262, 18, 58, (g) => {
  E(g, 9, 9, 9, 9, P.white); E(g, 9, 9, 8, 8, P.glow); g.globalCompositeOperation = 'destination-out'; E(g, 9, 9, 5, 5, '#000'); g.globalCompositeOperation = 'source-over'; R(g, 8, 18, 2, 34, P.metalD); L(g, 8, 48, 2, 57, P.metalD); L(g, 9, 48, 15, 57, P.metalD); R(g, 8, 48, 2, 8, P.metalD); R(g, 7, 10, 4, 8, P.ink2);
}, { shadow: 14 });
item(134, 246, 22, 24, (g) => { R(g, 0, 10, 20, 14, '#c9935c'); R(g, 0, 10, 20, 4, '#dfae75'); R(g, 9, 10, 3, 14, '#e9cf9b'); R(g, 3, 0, 15, 11, '#b98050'); R(g, 3, 0, 15, 3, '#d39d66'); R(g, 9, 0, 2, 11, P.coral); R(g, 13, 17, 4, 3, P.paper); });
// Omar: walnut, brass, a green lamp and a safe
item(320, 266, 80, 36, (g) => {
  desk(g, 80, 8, 13, 14, '#8d5638', '#5f3527', '#47251f'); R(g, 14, 10, 50, 9, '#3f6a56'); R(g, 14, 10, 50, 1, P.gold); for (const x of [4, 58]) { R(g, x, 24, 18, 9, '#70412e'); R(g, x + 8, 28, 3, 1, P.gold); } R(g, 26, 24, 28, 9, '#4d2a21');
  R(g, 8, 4, 10, 4, P.wine); R(g, 7, 8, 12, 3, P.navyL); R(g, 8, 11, 11, 3, P.cream); R(g, 7, 12, 12, 2, P.sageD);
  R(g, 64, 4, 2, 9, P.gold); R(g, 61, 13, 8, 2, P.yellowD); PG(g, [58, 0, 72, 0, 74, 5, 56, 5], '#3f9a68'); R(g, 59, 1, 8, 1, '#8fd6a0'); R(g, 58, 5, 14, 1, P.glow);
  R(g, 46, 12, 10, 5, P.paper); L(g, 47, 16, 50, 14, P.coral); L(g, 50, 14, 54, 12, P.coral); R(g, 27, 12, 8, 5, P.cream); R(g, 28, 13, 5, 1, P.tan); R(g, 28, 15, 4, 1, P.tan);
});
item(398, 262, 26, 46, (g) => {
  R(g, 1, 18, 24, 26, '#56607a'); R(g, 1, 18, 24, 4, '#7d89a2'); R(g, 4, 24, 18, 17, '#454e68'); E(g, 13, 32, 5, 5, P.metalL); E(g, 13, 32, 3, 3, P.metalD); R(g, 12, 28, 2, 8, P.metalL); R(g, 2, 44, 4, 2, P.ink); R(g, 20, 44, 4, 2, P.ink);
  R(g, 6, 14, 14, 4, P.woodD); E(g, 13, 8, 6, 8, '#b9d8d4'); R(g, 10, 8, 6, 6, P.yellowD); R(g, 11, 6, 4, 2, P.gold); R(g, 9, 3, 2, 4, '#eef6ee'); L(g, 5, 14, 1, 24, P.paper); R(g, 0, 24, 2, 8, P.paper);
});
// Wren: books, a lamp, something under glass
item(440, 234, 72, 40, (g) => {
  desk(g, 72, 12, 13, 14, '#a5693f', '#79462f', '#5a3227'); R(g, 4, 28, 28, 9, '#6a3c2b'); R(g, 38, 28, 28, 9, '#6a3c2b'); R(g, 16, 32, 4, 1, P.gold); R(g, 50, 32, 4, 1, P.gold);
  R(g, 4, 9, 14, 3, P.teal); R(g, 5, 6, 13, 3, P.wine); R(g, 4, 3, 12, 3, P.yellowD); R(g, 6, 0, 10, 3, P.navyL); R(g, 4, 12, 15, 3, P.cream); R(g, 4, 14, 15, 2, P.sageD);
  R(g, 26, 15, 18, 7, P.paper); R(g, 35, 15, 1, 7, P.sand); R(g, 28, 17, 5, 1, P.tan); R(g, 28, 19, 4, 1, P.tan); R(g, 37, 17, 5, 1, P.tan); R(g, 48, 15, 2, 5, P.ink2);
  R(g, 59, 4, 2, 13, P.yellowD); R(g, 56, 16, 8, 2, P.yellowD); PG(g, [56, 0, 64, 0, 67, 6, 53, 6], '#f0b45a'); R(g, 54, 6, 12, 1, P.glow); R(g, 50, 10, 4, 9, '#a8d2c4'); R(g, 51, 12, 2, 4, P.leaf);
});
for (const [x, b, k] of [[512, 200, 0], [512, 266, 1]]) item(x, b, 30, k ? 46 : 74, (g) => {
  const h = k ? 46 : 74; R(g, 0, 0, 30, h, P.wood); R(g, 0, 0, 30, k ? 7 : 4, P.woodH); R(g, 0, 0, 30, 1, '#d8a674'); R(g, 2, k ? 9 : 5, 26, h - 8, P.woodD); for (let y = k ? 20 : 17; y < h; y += 14) { books(g, 3, y, 24, BK); R(g, 2, y, 26, 2, P.woodL); } R(g, 0, h - 3, 30, 3, P.woodD); R(g, 28, 3, 2, h - 3, P.woodD);
});
item(516, 224, 22, 18, (g) => { E(g, 10, 8, 8, 8, P.blue); E(g, 8, 6, 4, 3, P.leafL); E(g, 13, 11, 3, 2, P.leafL); R(g, 5, 2, 4, 1, '#b7dcec'); L(g, 18, 2, 19, 12, P.gold); R(g, 9, 15, 3, 2, P.gold); R(g, 6, 16, 9, 2, P.yellowD); }, { bias: 48, shadow: 0 });
item(502, 296, 38, 40, (g) => { // reading chair
  R(g, 4, 2, 30, 24, P.sageD); R(g, 6, 0, 26, 4, P.sage); R(g, 7, 4, 24, 18, P.sage); for (const x of [13, 19, 25]) R(g, x, 9, 1, 1, P.sageD); R(g, 7, 20, 24, 10, P.sageL); R(g, 7, 28, 24, 2, P.sage); R(g, 0, 14, 8, 22, P.sage); R(g, 0, 14, 8, 3, P.sageL); R(g, 30, 14, 8, 22, P.sageD); R(g, 30, 14, 8, 3, P.sage); R(g, 8, 30, 22, 6, P.sageD); R(g, 2, 36, 3, 4, P.woodD); R(g, 33, 36, 3, 4, P.woodD); R(g, 20, 14, 10, 9, P.coral); R(g, 20, 14, 10, 1, P.coralL);
});
// Milo: typewriter centre stage, a director's chair, the projector on the floor below
item(462, 118, 48, 26, (g) => {
  R(g, 0, 8, 48, 8, '#7b4a3c'); R(g, 0, 8, 48, 1, '#a66a50'); R(g, 0, 16, 48, 2, '#54302c'); for (const x of [3, 42]) R(g, x, 18, 3, 8, '#54302c'); R(g, 8, 18, 32, 1, '#3c2226');
  R(g, 15, 5, 18, 8, '#3c8f86'); R(g, 15, 5, 18, 2, P.tealL); R(g, 13, 4, 22, 2, P.ink2); R(g, 18, 0, 12, 5, P.paper); R(g, 20, 2, 7, 1, P.tan); for (let i = 17; i < 32; i += 2) { R(g, i, 9, 1, 1, P.paper); R(g, i, 11, 1, 1, P.paper); }
  R(g, 3, 6, 8, 5, P.paper); R(g, 4, 5, 8, 5, P.cream); R(g, 38, 3, 7, 5, P.ink2); PG(g, [37, 2, 44, 0, 45, 2, 38, 4], P.paper); R(g, 39, 1, 2, 2, P.ink2);
}, { shadow: 44 });
item(510, 114, 20, 30, (g) => { R(g, 2, 2, 16, 8, P.wine); R(g, 2, 2, 16, 2, P.wineL); R(g, 1, 0, 2, 20, P.woodH); R(g, 17, 0, 2, 20, P.woodH); R(g, 2, 15, 16, 4, P.wine); R(g, 2, 18, 16, 1, P.wineD); L(g, 2, 19, 16, 29, P.woodL, 2); L(g, 16, 19, 2, 29, P.woodH, 2); });
item(476, 156, 22, 34, (g) => {
  L(g, 10, 16, 3, 33, P.ink2, 2); L(g, 11, 16, 18, 33, P.ink2, 2); R(g, 10, 16, 2, 16, P.ink2); R(g, 3, 7, 16, 11, '#59617a'); R(g, 3, 7, 16, 2, P.metalL); R(g, 15, 9, 4, 9, '#444b63'); E(g, 6, 4, 4, 4, P.ink2); E(g, 6, 4, 2, 2, P.metal); E(g, 16, 4, 4, 4, P.ink2); E(g, 16, 4, 2, 2, P.metal); R(g, 6, 12, 3, 2, P.coral);
}, { shadow: 18 });
// Under the window: a low shelf of books in the light
item(212, 92, 128, 24, (g) => {
  R(g, 0, 0, 128, 8, '#b98252'); R(g, 0, 0, 128, 1, '#d8a674'); R(g, 0, 8, 128, 2, '#d8a674'); R(g, 0, 10, 128, 12, '#8a5840'); for (const x of [2, 34, 66, 98]) { R(g, x, 11, 28, 10, '#6f4636'); R(g, x, 11, 28, 1, '#57332c'); }
  books(g, 4, 21, 18, BK); books(g, 70, 21, 12, BK); R(g, 40, 14, 14, 7, P.tan); R(g, 40, 14, 14, 2, P.sand); R(g, 102, 13, 8, 8, P.coral); R(g, 112, 15, 9, 6, P.cream); R(g, 86, 16, 6, 5, P.teal); R(g, 4, 22, 4, 2, P.woodD); R(g, 120, 22, 4, 2, P.woodD);
});
// The cabinet
item(176, 98, 26, 56, (g) => {
  PG(g, [1, 0, 25, 0, 25, 56, 0, 56, 0, 30, 3, 14], '#8c2f56'); R(g, 22, 1, 4, 55, '#5f2146'); R(g, 2, 1, 20, 8, P.yellow); R(g, 2, 1, 20, 1, P.yellowL); for (const x of [5, 10, 15]) R(g, x, 4, 3, 2, P.wine); R(g, 3, 11, 19, 16, P.ink); R(g, 4, 12, 17, 14, '#241f3a'); R(g, 0, 29, 24, 6, '#3a3050'); R(g, 0, 29, 24, 1, '#5d5078'); R(g, 5, 27, 1, 4, P.metalL); R(g, 4, 25, 3, 3, P.coral); for (const x of [11, 15, 19]) R(g, x, 31, 2, 2, [P.tealL, P.yellow, P.pink][(x - 11) / 4]); R(g, 5, 40, 13, 10, '#6f2650'); R(g, 8, 43, 2, 4, P.gold); R(g, 13, 43, 2, 4, P.gold); PG(g, [1, 36, 4, 36, 2, 52, 0, 52], P.tealL);
});
// Sofa seen from behind, so the front edge of the room has something soft on it
item(234, 309, 76, 28, (g) => { R(g, 2, 3, 72, 22, '#cf7a45'); R(g, 4, 0, 68, 5, '#eb9a5c'); R(g, 4, 5, 68, 1, '#f5b37c'); for (const x of [26, 49]) R(g, x, 1, 1, 24, '#a65a38'); R(g, 0, 6, 7, 19, '#b9673c'); R(g, 0, 5, 7, 3, '#eb9a5c'); R(g, 69, 6, 7, 19, '#a65a38'); R(g, 69, 5, 7, 3, '#d98550'); R(g, 2, 22, 72, 3, '#a65a38'); R(g, 4, 25, 3, 3, P.woodD); R(g, 69, 25, 3, 3, P.woodD); R(g, 12, 0, 12, 10, P.tealL); R(g, 12, 0, 12, 1, '#9fe0c4'); for (let i = 13; i < 24; i += 3) R(g, i, 2, 1, 8, P.teal); });
item(484, 300, 18, 66, (g) => { R(g, 8, 10, 2, 53, P.yellowD); R(g, 3, 62, 12, 4, P.ink2); PG(g, [4, 0, 14, 0, 18, 13, 0, 13], '#f3cf8c'); R(g, 5, 1, 3, 11, P.glow); R(g, 0, 12, 18, 1, P.gold); }, { shadow: 14 });
// Plants
item(92, 309, 34, 56, (g) => { for (const x of [13, 15, 17]) L(g, x, 42, x + ((x - 15) >> 1), 20, P.leafD, 2); pot(g, 8, 56, 14, 14, P.coral); leafy(g, 15, 22, 13, 9, P.leafD, P.leaf, P.leafL); E(g, 15, 16, 5, 4, P.leafL); }, { shadow: 16 });
item(-2, 308, 36, 66, (g) => { pot(g, 8, 66, 18, 18, '#4d6f74'); for (let i = 0; i < 9; i++) { const a = -2.9 + i * 0.33; const x = Math.round(17 + Math.cos(a) * 15), y = Math.round(34 + Math.sin(a) * 30); L(g, 17, 48, x, y, i & 1 ? P.leafD : P.leaf, 3, 2); L(g, 17, 47, x, y, P.leafL); } }, { shadow: 20 });
item(516, 310, 30, 34, (g) => { pot(g, 8, 34, 14, 13, P.yellowD); for (const [x, y] of [[6, 14], [22, 12], [14, 7], [10, 18], [20, 19]]) { E(g, x, y, 6, 5, P.leafD); E(g, x - 1, y - 1, 4, 3, P.leaf); R(g, x - 2, y - 2, 2, 1, P.leafL); } }, { shadow: 16 });
