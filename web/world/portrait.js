// The same people up close, for the dialogue panel. drawPortrait(canvas, id, mood): 72x72 art pixels; the page scales them.
import { P, mk, R, E, L, PG, outline, mix } from './art.js';
import { CAST } from './people.js';

const N = 72;
// brow: [inner lift, outer lift], lid: rows of the eye covered, gaze: [dx, dy], mouth
const MOOD = {
  neutral: { brow: [0, 0], lid: 0, gaze: [0, 0], mouth: 'rest' }, talking: { brow: [1, 1], lid: 0, gaze: [0, 0], mouth: 'open' }, talking2: { brow: [1, 1], lid: 0, gaze: [0, 0], mouth: 'small' },
  serious: { brow: [-1, 0], lid: 1, gaze: [0, 0], mouth: 'flat' }, proud: { brow: [2, 1], lid: 0, gaze: [0, 0], mouth: 'smile' }, sorry: { brow: [2, -1], lid: 1, gaze: [-1, 1], mouth: 'down' },
  thinking: { brow: [1, 1], lid: 0, gaze: [2, -1], mouth: 'side' }, alert: { brow: [2, 2], lid: 0, gaze: [0, 0], mouth: 'small' }, blink: { brow: [0, 0], lid: 4, gaze: [0, 0], mouth: 'rest' },
};
const LIP = { marketer: '#d23c4c', designer: '#8f3f3c', expert: '#a85550' };

function head(g, c, { rx = 14, ry = 16, jaw = 9, y = 30 } = {}) {
  R(g, 30, y + 12, 12, 14, c.skinD); // neck, in shade
  E(g, 36, y, rx, ry, c.skin); PG(g, [36 - rx + 1, y + 3, 36 + rx - 1, y + 3, 36 + jaw, y + 14, 36 + 4, y + 18, 36 - 4, y + 18, 36 - jaw, y + 14], c.skin);
  PG(g, [36 + rx - 3, y - 8, 36 + rx, y - 2, 36 + rx - 1, y + 4, 36 + jaw, y + 14, 36 + 4, y + 18, 36 + 1, y + 18, 36 + jaw - 3, y + 12, 36 + rx - 4, y + 4], c.skinD);
  E(g, 36 - rx, y + 4, 3, 4, c.skin); E(g, 36 + rx, y + 4, 3, 4, c.skinD); R(g, 36 - rx - 1, y + 3, 1, 3, c.skinD);
}
function face(g, id, c, m, { y = 30, brow = c.hairD, iris = '#4a2c26', beard = false } = {}) {
  const blush = mix(c.skin, P.coral, 0.42), dark = P.ink, lash = id === 'marketer' || id === 'designer';
  R(g, 25, y + 7, 4, 2, blush); R(g, 43, y + 7, 4, 2, blush);
  for (const s of [-1, 1]) {
    const x = s < 0 ? 27 : 40; // eye box is 5 wide, 5 tall
    if (m.lid >= 4) { R(g, x, y + 4, 5, 1, dark); R(g, s < 0 ? x - 1 : x + 5, y + 3, 1, 1, dark); }
    else {
      R(g, x, y + 1, 5, 4, '#fffaf2'); R(g, x + 1 + m.gaze[0] * 0.5 | 0, y + 1 + Math.max(0, m.gaze[1]), 3, 4 - Math.max(0, m.gaze[1]), iris); R(g, (x + 2 + m.gaze[0] * 0.5) | 0, y + 2 + m.gaze[1], 2, 2, dark); R(g, (x + 1 + m.gaze[0] * 0.5) | 0, y + 1 + Math.max(0, m.gaze[1]), 1, 1, '#ffffff');
      R(g, x, y, 5, 1, dark); if (m.lid) { R(g, x, y + 1, 5, m.lid, c.skinD); R(g, x, y + m.lid, 5, 1, dark); } if (lash) R(g, s < 0 ? x - 1 : x + 5, y, 1, 2, dark); if (m.mouth === 'smile') R(g, x, y + 5, 5, 1, c.skinD);
    }
    const bi = y - 4 - m.brow[0], bo = y - 4 - m.brow[1]; if (s < 0) L(g, 26, bo, 31, bi, brow, 1, 2); else L(g, 40, bi, 45, bo, brow, 1, 2);
  }
  R(g, 36, y + 5, 1, 4, c.skinD); R(g, 34, y + 9, 4, 1, c.skinD); R(g, 35, y + 8, 1, 1, mix(c.skin, P.white, 0.3));
  const my = y + 12, lip = LIP[id] || mix(c.skinD, '#6b2030', 0.45), inn = '#5c1b2b';
  if (m.mouth === 'open') { R(g, 32, my, 9, 1, lip); R(g, 32, my + 1, 9, 3, inn); R(g, 33, my + 1, 7, 1, '#fffaf2'); R(g, 34, my + 3, 5, 1, '#d4606a'); R(g, 33, my + 4, 7, 1, lip); }
  else if (m.mouth === 'small') { R(g, 34, my, 5, 1, lip); R(g, 34, my + 1, 5, 2, inn); R(g, 35, my + 3, 3, 1, lip); }
  else if (m.mouth === 'smile') { R(g, 31, my - 1, 1, 1, lip); R(g, 41, my - 1, 1, 1, lip); R(g, 32, my, 9, 1, lip); R(g, 33, my + 1, 7, 1, '#fffaf2'); R(g, 34, my + 2, 5, 1, lip); }
  else if (m.mouth === 'flat') { R(g, 32, my + 1, 8, 1, lip); R(g, 34, my + 2, 4, 1, c.skinD); } else if (m.mouth === 'down') { R(g, 33, my + 1, 6, 1, lip); R(g, 32, my + 2, 1, 1, lip); R(g, 39, my + 2, 1, 1, lip); }
  else if (m.mouth === 'side') { R(g, 35, my + 1, 6, 1, lip); R(g, 41, my, 1, 1, lip); } else { R(g, 33, my + 1, 7, 1, lip); R(g, 40, my, 1, 1, lip); if (LIP[id]) R(g, 34, my + 2, 5, 1, mix(lip, P.white, 0.25)); else R(g, 34, my + 3, 4, 1, c.skinD); }
}
const shoulders = (g, w, y, c, d, slope = 8) => { PG(g, [36 - 8, y, 36 + 8, y, 36 + w - 4, y + slope, 36 + w, N, 36 - w, N, 36 - w + 4, y + slope], c); PG(g, [36 + 8, y, 36 + w - 4, y + slope, 36 + w, N, 36 + w - 8, N, 36 + w - 11, y + slope + 2], d); };
const curls = (g, pts, c, d, l) => { for (const [x, y, r] of pts) E(g, x + 1, y + 1, r, r, d); for (const [x, y, r] of pts) E(g, x, y, r - 0.5, r - 0.5, c); for (const [x, y, r] of pts) { R(g, x - 2, Math.round(y - r / 2), 3, 1, l); R(g, x - 3, Math.round(y - r / 2) + 1, 1, 2, l); } };

const WHO = {
  designer: {
    sky: ['#f2b59a', '#e99478', '#d9785f'], props(g) { R(g, 4, 8, 13, 16, P.paper); R(g, 6, 10, 9, 6, P.coral); R(g, 6, 18, 4, 4, P.teal); R(g, 11, 18, 4, 4, P.yellow); R(g, 58, 12, 10, 8, P.cream); R(g, 60, 14, 6, 1, P.tan); R(g, 60, 16, 4, 1, P.tan); },
    draw(g, c, m) {
      curls(g, [[16, 26, 9], [15, 38, 9], [19, 48, 8], [57, 26, 9], [58, 38, 9], [54, 48, 8], [22, 14, 10], [36, 9, 11], [50, 14, 10]], c.hairD, '#371522', c.hair);
      shoulders(g, 25, 49, P.cream, P.sand); for (let y = 53, e = 22; y < N; y += 4, e = y < 58 ? 15 : 14) { R(g, e, y, 28 - e, 1, '#c9735c'); R(g, 45, y, 27 - e, 1, '#c9735c'); }
      head(g, c); PG(g, [22, 61, 50, 61, 53, N, 19, N], P.coral); PG(g, [46, 61, 50, 61, 53, N, 47, N], P.coralD); R(g, 22, 60, 28, 2, P.coralL); L(g, 25, 51, 23, 61, P.coral, 4, 1); L(g, 45, 51, 46, 61, P.coralD, 4, 1); R(g, 29, 66, 4, 2, P.yellow); R(g, 38, 68, 3, 2, P.tealL);
      face(g, 'designer', c, m); curls(g, [[21, 21, 6], [27, 15, 6], [35, 13, 6], [43, 14, 6], [50, 20, 6], [20, 30, 4], [52, 30, 4]], c.hair, c.hairD, c.hairL);
      R(g, 20, 39, 1, 5, P.gold); R(g, 18, 40, 1, 4, P.gold); R(g, 19, 44, 1, 1, P.gold); R(g, 52, 39, 1, 5, P.yellowD); R(g, 54, 40, 1, 4, P.yellowD); R(g, 53, 44, 1, 1, P.yellowD);
      L(g, 50, 13, 62, 2, P.yellow, 3, 2); L(g, 51, 14, 62, 4, P.yellowD, 2, 1); R(g, 62, 0, 4, 3, P.pink);
    },
  },
  investor: {
    sky: ['#7d8cb4', '#5f6c9a', '#4a557f'], props(g) { R(g, 4, 10, 18, 14, P.paper); L(g, 6, 21, 10, 17, P.coral, 1, 2); L(g, 10, 17, 14, 19, P.coral, 1, 2); L(g, 14, 19, 19, 12, P.coral, 1, 2); PG(g, [54, 20, 68, 20, 70, 27, 52, 27], '#3f9a68'); R(g, 60, 27, 2, 14, P.gold); R(g, 54, 27, 15, 1, P.glow); },
    draw(g, c, m) {
      shoulders(g, 30, 49, c.top, c.topD, 7); PG(g, [29, 49, 43, 49, 36, 68], P.white); PG(g, [34, 52, 38, 52, 39, 64, 36, 69, 33, 64], P.yellowD); R(g, 34, 51, 4, 3, P.yellow);
      PG(g, [28, 48, 24, 54, 28, 57, 26, 60, 36, N, 36, 68, 30, 56], P.navyL); PG(g, [44, 48, 48, 54, 44, 57, 46, 60, 37, N, 36, 68, 42, 56], '#39467a'); for (const x of [27, 44]) R(g, x, 69, 2, 2, P.gold); PG(g, [14, 61, 22, 59, 22, 63, 14, 64], P.coral);
      head(g, c, { ry: 18, y: 29 }); E(g, 31, 17, 5, 2, mix(c.skin, P.white, 0.28)); E(g, 22, 33, 3, 5, c.hair); E(g, 50, 33, 3, 5, c.hairD);
      face(g, 'investor', c, { ...m, mouth: 'none' }, { y: 29, brow: c.hair, iris: '#33201c' });
      PG(g, [21, 34, 25, 38, 31, 38, 36, 37, 41, 38, 47, 38, 51, 34, 50, 46, 44, 54, 36, 57, 28, 54, 22, 46], c.hair); PG(g, [46, 39, 51, 34, 50, 46, 44, 54, 36, 57, 41, 50], c.hairD); for (const [x, y] of [[26, 44], [30, 50], [35, 53], [24, 40]]) R(g, x, y, 1, 3, c.hairL); for (const [x, y] of [[33, 50], [38, 48], [28, 47]]) R(g, x, y, 1, 3, c.hairD);
      R(g, 30, 38, 13, 2, c.hairL); const o = m.mouth === 'open' ? 4 : m.mouth === 'small' ? 2 : 1; if (m.mouth === 'smile') { R(g, 31, 41, 11, 1, '#4a1a24'); R(g, 33, 42, 7, 1, '#fffaf2'); R(g, 30, 40, 1, 1, '#4a1a24'); R(g, 42, 40, 1, 1, '#4a1a24'); } else { R(g, 32, 41, 9, o, '#4a1a24'); if (o > 2) R(g, 33, 41, 7, 1, '#fffaf2'); if (m.mouth === 'down') { R(g, 31, 42, 1, 1, '#4a1a24'); R(g, 41, 42, 1, 1, '#4a1a24'); } }
      const f = P.gold; for (const x of [25, 38]) { R(g, x, 27, 9, 1, f); R(g, x, 35, 9, 1, f); R(g, x - 1, 28, 1, 7, f); R(g, x + 9, 28, 1, 7, f); } R(g, 35, 30, 2, 1, f); R(g, 22, 30, 2, 1, f); R(g, 48, 30, 2, 1, f);
    },
  },
  engineer: {
    sky: ['#3d5f6c', '#31505e', '#274250'], props(g) { R(g, 2, 8, 16, 22, P.ink2); R(g, 4, 10, 12, 18, P.screen); for (let i = 0; i < 6; i++) R(g, 5, 11 + i * 3, 3 + ((i * 5) % 7), 1, i & 1 ? P.screenL : P.gold); R(g, 58, 14, 12, 18, '#2a2540'); for (let i = 0; i < 4; i++) { R(g, 60, 16 + i * 4, 8, 2, '#4c446a'); R(g, 60, 16 + i * 4, 1, 1, P.tealL); } },
    draw(g, c, m) {
      E(g, 36, 50, 22, 10, c.topD); shoulders(g, 29, 51, c.top, c.topD, 8); E(g, 36, 51, 17, 7, c.topD); E(g, 36, 52, 12, 5, P.tealD); R(g, 28, 55, 2, 13, P.paper); R(g, 43, 55, 2, 11, P.paper); R(g, 28, 68, 2, 2, '#ee7a35'); R(g, 43, 66, 2, 2, '#ee7a35'); R(g, 33, 64, 7, 5, P.tealL); R(g, 35, 66, 3, 1, P.tealD);
      E(g, 36, 25, 16, 16, c.hairD); head(g, c, { rx: 14, ry: 15, jaw: 10, y: 31 }); face(g, 'engineer', c, m, { y: 31, iris: '#2f5a50' }); for (const [x, y] of [[27, 38], [30, 39], [43, 38], [46, 39]]) R(g, x, y, 1, 1, c.skinD);
      PG(g, [20, 30, 19, 17, 14, 14, 22, 12, 20, 5, 28, 9, 31, 2, 37, 8, 44, 2, 45, 9, 54, 7, 51, 14, 57, 17, 52, 20, 52, 30, 49, 24, 46, 20, 44, 26, 39, 19, 35, 25, 31, 19, 27, 26, 24, 22], c.hair); L(g, 25, 12, 33, 9, c.hairL, 2, 1); L(g, 37, 12, 46, 11, c.hairL, 2, 1); R(g, 23, 16, 4, 1, c.hairL);
      const o = '#ee7a35', d = '#b4502c', h = '#ffa765'; PG(g, [17, 28, 17, 16, 24, 6, 36, 2, 48, 6, 55, 16, 55, 28, 51, 28, 51, 17, 46, 10, 36, 6, 26, 10, 21, 17, 21, 28], o); L(g, 24, 8, 35, 3, h, 2, 1); E(g, 18, 35, 6, 9, o); E(g, 54, 35, 6, 9, o); E(g, 17, 35, 4, 7, d); E(g, 55, 35, 4, 7, d); R(g, 15, 31, 1, 5, h); R(g, 21, 28, 2, 13, P.ink2); R(g, 49, 28, 2, 13, P.ink2);
    },
  },
  marketer: {
    sky: ['#f7d98a', '#f0c35c', '#dca640'], props(g) { E(g, 12, 18, 10, 10, P.white); E(g, 12, 18, 8.5, 8.5, P.glow); E(g, 12, 18, 6, 6, '#f2cb6e'); PG(g, [56, 14, 69, 7, 69, 25, 56, 19], P.pink); R(g, 68, 6, 2, 20, P.white); },
    draw(g, c, m) {
      PG(g, [18, 18, 54, 18, 61, 50, 46, 53, 26, 53, 11, 50], c.hairD); shoulders(g, 28, 50, c.top, c.topD, 9); PG(g, [27, 49, 45, 49, 36, 60], P.paper); PG(g, [27, 47, 17, 55, 25, 62, 36, 60], P.yellowL); PG(g, [45, 47, 55, 55, 47, 62, 36, 60], P.yellow); L(g, 25, 61, 35, 60, P.yellowD); L(g, 37, 60, 47, 61, P.yellowD); R(g, 36, 61, 1, 11, P.yellowD); R(g, 31, 66, 3, 3, P.ink2);
      head(g, c, { rx: 13, ry: 15, jaw: 8 }); face(g, 'marketer', c, m, { brow: c.hair, iris: '#4a3560' });
      E(g, 36, 17, 19, 13, c.hair); PG(g, [17, 16, 26, 16, 25, 30, 24, 48, 10, 50], c.hair); PG(g, [46, 16, 55, 16, 62, 50, 48, 48, 47, 30], c.hair); PG(g, [23, 18, 49, 18, 48, 25, 24, 25], c.hair); R(g, 24, 25, 24, 1, c.hairD); for (const x of [29, 35, 41]) R(g, x, 21, 1, 4, c.hairD); PG(g, [22, 11, 44, 8, 47, 10, 23, 14], c.hairL); L(g, 15, 30, 13, 44, c.hairL, 2, 1);
      R(g, 50, 26, 8, 18, '#e35d86'); R(g, 50, 26, 2, 18, '#ffb0c6'); R(g, 54, 29, 2, 2, P.ink2); PG(g, [52, 40, 62, 36, 64, 48, 56, 51], c.skin); for (const y of [38, 41, 44]) R(g, 50, y, 7, 2, c.skin); for (const y of [40, 43]) R(g, 51, y, 6, 1, c.skinD); R(g, 50, 38, 1, 2, '#d23c4c'); R(g, 50, 41, 1, 2, '#d23c4c'); R(g, 50, 44, 1, 2, '#d23c4c'); PG(g, [54, 50, 65, 46, 70, N, 56, N], c.top); PG(g, [62, 48, 65, 46, 70, N, 64, N], c.topD);
    },
  },
  storyteller: {
    sky: ['#8f4a55', '#7a3a4a', '#652d40'], props(g) { for (const a of [0, 58]) for (let i = 0; i < 14; i++) R(g, a + i, 0, 1, 72, [P.wine, P.wineL, P.wine, P.wineD][i & 3]); R(g, 0, 0, 72, 5, P.wineD); R(g, 0, 5, 72, 1, P.gold); },
    draw(g, c, m) {
      shoulders(g, 25, 50, c.top, c.topD, 8); L(g, 18, 56, 17, N, P.woodD, 3, 1); L(g, 52, 56, 53, N, P.woodD, 3, 1); E(g, 36, 22, 15, 14, c.hairD);
      head(g, c, { rx: 13, ry: 17, jaw: 8, y: 29 }); face(g, 'storyteller', c, m, { y: 29, iris: '#3e6b52' });
      PG(g, [35, 39, 37, 39, 43, 40, 47, 37, 45, 42, 39, 42, 36, 41, 33, 42, 27, 42, 25, 37, 29, 40], c.hair); R(g, 29, 41, 4, 1, c.hairL);
      PG(g, [22, 32, 21, 18, 18, 14, 25, 6, 36, 2, 50, 3, 60, 9, 56, 11, 61, 16, 54, 17, 55, 22, 49, 20, 40, 17, 31, 19, 25, 22, 25, 31], c.hair); PG(g, [28, 8, 38, 5, 51, 7, 40, 8, 32, 11], c.hairL); L(g, 34, 14, 50, 12, c.hairL, 3, 1); L(g, 27, 17, 34, 13, c.hairD, 2, 1); L(g, 44, 17, 54, 15, c.hairD, 2, 1);
      PG(g, [22, 49, 28, 46, 44, 46, 51, 49, 53, 56, 46, 61, 28, 61, 20, 56], P.wine); PG(g, [24, 50, 34, 53, 48, 51, 51, 53, 36, 57, 23, 54], P.wineL); PG(g, [46, 48, 51, 49, 53, 56, 46, 61, 42, 60, 48, 55], P.wineD); PG(g, [25, 58, 36, 60, 34, N, 21, N], P.wine); PG(g, [32, 60, 36, 60, 34, N, 30, N], P.wineD); for (let y = 63; y < N; y += 4) R(g, 23, y, 9, 1, P.wineL);
    },
  },
  expert: {
    sky: ['#9aa87c', '#7e8f66', '#647754'], props(g) { R(g, 0, 22, 72, 3, P.woodL); R(g, 0, 25, 72, 1, P.woodD); const c = [P.coral, P.teal, P.cream, P.wine, P.navyL, P.yellowD]; for (let i = 0, x = 1; x < 70; i++) { const w = 4 + ((i * 3) % 3), h = 13 + ((i * 7) % 7); R(g, x, 22 - h, w, h, c[(i * 5) % 6]); R(g, x, 22 - h + 3, w, 1, mix(c[(i * 5) % 6], P.white, 0.4)); x += w + 1; } },
    draw(g, c, m) {
      E(g, 36, 26, 18, 18, c.hairD); shoulders(g, 25, 50, c.top, c.topD, 8); PG(g, [28, 49, 44, 49, 42, N, 30, N], P.cream); for (let y = 54; y < N; y += 5) R(g, 31, y, 11, 1, P.sand); PG(g, [27, 48, 22, 54, 28, N, 31, N, 30, 54], P.sageL); PG(g, [45, 48, 50, 54, 44, N, 41, N, 42, 54], P.sage);
      head(g, c, { rx: 13, ry: 16, jaw: 8 }); face(g, 'expert', c, m, { brow: c.hairD, iris: '#4c6a7c' }); R(g, 25, 39, 2, 1, c.skinD); R(g, 45, 39, 2, 1, c.skinD); R(g, 29, 41, 1, 2, c.skinD); R(g, 43, 41, 1, 2, c.skinD);
      PG(g, [36, 12, 36, 15, 28, 20, 24, 28, 22, 40, 19, 38, 18, 22, 25, 11, 35, 8], c.hair); PG(g, [36, 12, 36, 15, 44, 20, 48, 28, 50, 40, 53, 38, 54, 22, 47, 11, 37, 8], c.hair); R(g, 36, 8, 1, 6, c.hairD); PG(g, [25, 14, 33, 10, 34, 12, 23, 22], c.hairL); L(g, 43, 13, 50, 22, c.hairL); L(g, 40, 14, 46, 21, c.hairD);
      for (const x of [24, 38]) { R(g, x + 1, 28, 9, 1, P.ink2); R(g, x + 1, 37, 9, 1, P.ink2); R(g, x - 1, 30, 1, 6, P.ink2); R(g, x + 11, 30, 1, 6, P.ink2); for (const [a, b] of [[0, 29], [10, 29], [0, 36], [10, 36]]) R(g, x + a, b, 1, 1, P.ink2); R(g, x + 8, 30, 1, 2, '#ffffff'); } R(g, 35, 31, 2, 1, P.ink2);
      for (let i = 0; i < 6; i++) { const x = 50 + (i & 1 ? 1 : -1) - (i >> 1), y = 38 + i * 5; E(g, x, y + 2, 5, 4, c.hairD); E(g, x - 1, y + 1, 4, 3, c.hair); R(g, x - 3, y, 3, 1, c.hairL); } R(g, 44, 67, 8, 3, P.coral);
    },
  },
  player: {
    sky: ['#a8d0dc', '#86b8cc', '#6a9fb8'], props(g) { E(g, 14, 16, 9, 4, P.white); E(g, 20, 14, 7, 4, P.white); E(g, 60, 24, 8, 3, P.white); },
    draw(g, c, m) {
      shoulders(g, 25, 50, c.top, c.topD, 8); E(g, 36, 51, 10, 4, c.topD); head(g, c); PG(g, [24, 60, 48, 60, 50, N, 22, N], c.leg); L(g, 23, 53, 25, 60, c.leg, 4, 1); L(g, 45, 53, 44, 60, c.legD, 4, 1); R(g, 25, 60, 3, 3, P.gold); R(g, 44, 60, 3, 3, P.gold); R(g, 31, 65, 10, 5, c.legD); L(g, 17, 54, 46, N, '#8f4c2c', 3, 1);
      face(g, 'player', c, m); PG(g, [22, 32, 20, 20, 24, 11, 33, 7, 32, 2, 40, 5, 49, 10, 53, 20, 51, 32, 49, 24, 45, 20, 34, 22, 26, 20, 24, 24], c.hair); PG(g, [26, 14, 36, 10, 44, 12, 34, 13, 27, 17], c.hairL);
    },
  },
};

const cache = new Map();
function bust(id, mood) {
  const key = id + mood; if (cache.has(key)) return cache.get(key);
  const w = WHO[id], g = mk(N, N), t = mk(N, N, true); w.draw(t, CAST[id], MOOD[mood]); outline(t, 0, 0, N, N, 0.75);
  R(g, 0, 0, N, N, w.sky[0]); R(g, 0, 26, N, N, w.sky[1]); R(g, 0, 48, N, N, w.sky[2]); for (let x = 0; x < N; x += 2) { R(g, x, 25, 1, 1, w.sky[1]); R(g, x, 47, 1, 1, w.sky[2]); } const p = mk(N, N, true); w.props(p); outline(p, 0, 0, N, N, 0.5); g.globalAlpha = 0.75; g.drawImage(p.canvas, 0, 0); g.globalAlpha = 1;
  g.drawImage(t.canvas, 0, 0); cache.set(key, g.canvas); return g.canvas;
}
// Moods: neutral, talking, talking2, serious, proud, sorry, thinking, alert, blink.
export function drawPortrait(canvas, id, mood = 'neutral') {
  if (canvas.width !== N) canvas.width = canvas.height = N;
  canvas.getContext('2d').drawImage(bust(WHO[id] ? id : 'player', MOOD[mood] ? mood : 'neutral'), 0, 0);
}
