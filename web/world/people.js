// The seven people, drawn in code. Each gets one atlas: columns are frames, rows are directions.
import { P, mk, R, E, L, PG, M, outline, mix } from './art.js';

export const CW = 36, CH = 48, FX = 18, FY = 44; // cell size, and where the feet touch the floor
export const D = 0, U = 1, RT = 2, LT = 3; // atlas rows

const F = (n) => n;
export const FRAME = {
  idle: F(0), breath: F(1), blink: F(2), talk: F(3), walk: F(4) /* 4..7 */, work: F(8) /* 8..9 */,
  carry: F(10) /* 10..13 */, habit: F(14) /* 14..17 */, proud: F(18), sorry: F(19), think: F(20),
};
const FRAMES = 21;

// leg, torso: heights in pixels. wide: half width of the torso.
export const CAST = {
  designer: {
    skin: '#b8754f', skinD: '#935639', hair: '#6b2a2c', hairD: '#481c27', hairL: '#97443a',
    top: P.cream, topD: P.sand, leg: '#3d4a6b', legD: '#2b3352', shoe: '#efe4d0', leg_: 8, torso: 11, wide: 6, key: P.coral,
  },
  investor: {
    skin: '#7c4a35', skinD: '#5d3429', hair: '#c9c4bd', hairD: '#98949a', hairL: '#efeae0',
    top: P.navy, topD: P.navyD, leg: '#2a2740', legD: '#1f1b30', shoe: '#6d3a2c', leg_: 9, torso: 13, wide: 7, key: P.navyL,
  },
  engineer: {
    skin: '#e9b98e', skinD: '#c78f6b', hair: '#2a2438', hairD: '#191524', hairL: '#4a4263',
    top: P.teal, topD: P.tealD, leg: '#453c52', legD: '#322b3e', shoe: '#f4efe4', leg_: 6, torso: 11, wide: 7, key: P.teal,
  },
  marketer: {
    skin: '#efc49a', skinD: '#cf9873', hair: '#23203a', hairD: '#16132a', hairL: '#4b4778',
    top: P.yellow, topD: P.yellowD, leg: '#3a3357', legD: '#2b2544', shoe: '#d8433f', leg_: 8, torso: 10, wide: 6, key: P.yellow,
  },
  storyteller: {
    skin: '#f0c7a5', skinD: '#d0987b', hair: '#c8612c', hairD: '#94401f', hairL: '#ec8f48',
    top: P.paper, topD: '#d9ccb4', leg: '#4a4038', legD: '#362d2b', shoe: '#7c4a32', leg_: 11, torso: 11, wide: 5, key: P.wine,
  },
  expert: {
    skin: '#d9a17a', skinD: '#b57c5d', hair: '#cfd0d6', hairD: '#9698a8', hairL: '#f2f2f0',
    top: P.sage, topD: P.sageD, leg: '#5b3a58', legD: '#442a45', shoe: '#59382f', leg_: 8, torso: 11, wide: 6, key: P.sage,
  },
  player: {
    skin: '#d69a6e', skinD: '#b17550', hair: '#4b2f2a', hairD: '#33201f', hairL: '#74503d',
    top: P.white, topD: '#d4cfcb', leg: '#4d6fa8', legD: '#38538a', shoe: '#dd5540', leg_: 8, torso: 11, wide: 6, key: '#4d6fa8',
  },
};

// ---------- hair and headwear. h = {x,y} is the top left of a 12x12 head ----------
const HAIR = {
  designer: {
    back(g, x, y, c) { // a cloud of curls, wider than the shoulders
      E(g, x + 6, y + 4, 10, 9, c.hairD); E(g, x - 2, y + 8, 4, 5, c.hairD); E(g, x + 14, y + 8, 4, 5, c.hairD);
      E(g, x + 6, y + 3, 9, 8, c.hair); E(g, x - 2, y + 7, 3, 4, c.hair); E(g, x + 14, y + 7, 3, 4, c.hair);
    },
    front(g, x, y, c, d) {
      if (d === U) {
        E(g, x + 6, y + 5, 10, 9, c.hairD); E(g, x + 5, y + 3, 9, 8, c.hair);
      } else if (d === RT) { E(g, x + 2, y + 5, 6, 8, c.hair); R(g, x + 1, y - 1, 10, 4, c.hair); R(g, x + 9, y + 3, 2, 1, c.hair); }
      else { R(g, x, y - 1, 12, 3, c.hair); R(g, x - 1, y + 1, 3, 5, c.hair); R(g, x + 10, y + 1, 3, 5, c.hair); R(g, x + 3, y + 2, 2, 1, c.hair); R(g, x + 7, y + 2, 2, 1, c.hair); }
      for (const [a, b] of [[1, -3], [5, -4], [-2, 1], [3, -1], [9, -2], [-4, 6], [12, 1]]) R(g, x + a, y + b, 2, 1, c.hairL);
      for (const [a, b] of [[7, 0], [13, 5], [-1, 4], [11, -3]]) R(g, x + a, y + b, 2, 1, c.hairD);
      if (d === RT) { L(g, x - 1, y - 2, x - 6, y - 5, P.yellow, 2); R(g, x - 7, y - 6, 2, 2, P.pink); }
      else { const s = d === U ? -1 : 1, b = d === U ? x - 1 : x + 12; L(g, b, y - 2, b + s * 4, y - 6, P.yellow, 2); R(g, b + s * 5, y - 8, 2, 2, P.pink); }
    },
  },
  investor: {
    back() {},
    front(g, x, y, c, d) {
      if (d === U) { R(g, x + 1, y + 6, 10, 3, c.hairD); R(g, x, y + 5, 2, 4, c.hair); R(g, x + 10, y + 5, 2, 4, c.hair); R(g, x + 3, y + 1, 4, 1, mix(c.skin, P.white, 0.3)); return; }
      if (d === RT) {
        R(g, x + 1, y + 4, 2, 5, c.hair); R(g, x + 4, y + 8, 8, 3, c.hair); R(g, x + 5, y + 11, 6, 2, c.hair); R(g, x + 6, y + 13, 3, 1, c.hairD); R(g, x + 9, y + 9, 3, 1, c.hairD);
        R(g, x + 8, y + 5, 4, 1, P.gold); R(g, x + 3, y + 5, 5, 1, P.yellowD); R(g, x + 2, y + 1, 4, 1, mix(c.skin, P.white, 0.3)); return;
      }
      R(g, x, y + 5, 1, 4, c.hair); R(g, x + 11, y + 5, 1, 4, c.hair);
      R(g, x, y + 8, 12, 2, c.hair); R(g, x + 1, y + 10, 10, 2, c.hair); R(g, x + 3, y + 12, 6, 2, c.hair); R(g, x + 4, y + 13, 4, 1, c.hairD);
      R(g, x + 4, y + 9, 4, 1, c.hairD); R(g, x + 2, y + 1, 4, 1, mix(c.skin, P.white, 0.3));
      R(g, x + 1, y + 4, 4, 1, P.gold); R(g, x + 7, y + 4, 4, 1, P.gold); R(g, x + 5, y + 5, 2, 1, P.gold);
    },
  },
  engineer: {
    back(g, x, y, c) { E(g, x + 6, y + 14, 8, 4, c.topD); },
    front(g, x, y, c, d) {
      const spikes = [[-1, 0], [1, -3], [4, -4], [7, -4], [9, -3], [12, -1]];
      R(g, x, y - 2, 12, 4, c.hair); for (const [a, b] of spikes) R(g, x + a, y + b, 2, 3, c.hair);
      if (d === U) { R(g, x - 1, y, 14, 9, c.hair); R(g, x + 1, y + 9, 3, 2, c.hair); R(g, x + 6, y + 9, 4, 2, c.hair); }
      else if (d === RT) { R(g, x - 1, y, 8, 6, c.hair); R(g, x - 1, y + 6, 4, 4, c.hair); R(g, x + 7, y + 1, 4, 2, c.hair); R(g, x + 10, y + 3, 1, 1, c.hair); }
      else { R(g, x - 1, y, 2, 6, c.hair); R(g, x + 11, y, 2, 6, c.hair); R(g, x + 2, y + 2, 2, 2, c.hair); R(g, x + 5, y + 2, 3, 1, c.hair); R(g, x + 8, y + 2, 2, 2, c.hair); }
      R(g, x + 2, y - 2, 3, 1, c.hairL); R(g, x + 6, y - 1, 3, 1, c.hairL);
      const o = '#ee7a35', od = '#b4502c'; // headphones
      if (d === RT) { R(g, x + 4, y - 4, 3, 9, o); R(g, x + 3, y + 4, 5, 6, o); R(g, x + 4, y + 5, 3, 4, od); }
      else { R(g, x + 1, y - 5, 10, 2, o); R(g, x - 1, y - 4, 2, 5, o); R(g, x + 11, y - 4, 2, 5, o); R(g, x - 3, y + 3, 3, 7, o); R(g, x + 12, y + 3, 3, 7, o); R(g, x - 3, y + 8, 3, 2, od); R(g, x + 12, y + 8, 3, 2, od); }
    },
  },
  marketer: {
    back(g, x, y, c, d) { if (d !== RT) PG(g, [x, y, x + 12, y, x + 16, y + 13, x - 4, y + 13], c.hairD); },
    front(g, x, y, c, d) {
      E(g, x + 6, y + 2, 7, 5, c.hair);
      if (d === U) { PG(g, [x - 1, y + 1, x + 13, y + 1, x + 16, y + 13, x - 4, y + 13], c.hair); R(g, x, y + 1, 11, 1, c.hairL); R(g, x - 3, y + 12, 18, 1, c.hairD); }
      else if (d === RT) { PG(g, [x - 1, y + 1, x + 6, y + 1, x + 7, y + 13, x - 4, y + 13], c.hair); R(g, x + 5, y + 1, 7, 2, c.hair); R(g, x + 1, y, 6, 1, c.hairL); }
      else { R(g, x, y + 1, 12, 3, c.hair); PG(g, [x - 1, y + 1, x + 2, y + 1, x + 1, y + 12, x - 4, y + 12], c.hair); PG(g, [x + 10, y + 1, x + 13, y + 1, x + 16, y + 12, x + 11, y + 12], c.hair); R(g, x + 1, y, 7, 1, c.hairL); R(g, x + 2, y + 3, 8, 1, c.hairD); }
    },
  },
  storyteller: {
    back() {},
    front(g, x, y, c, d) {
      E(g, x + 5, y + 1, 7, 5, c.hair); R(g, x - 1, y + 1, 4, 3, c.hair);
      if (d === U) { R(g, x - 1, y, 14, 8, c.hair); R(g, x + 1, y + 8, 10, 2, c.hairD); R(g, x + 1, y - 2, 6, 1, c.hairL); return; }
      if (d === RT) { R(g, x - 1, y, 6, 8, c.hair); R(g, x + 5, y - 2, 8, 4, c.hair); R(g, x + 10, y + 2, 4, 2, c.hair); R(g, x + 2, y - 3, 6, 1, c.hairL); R(g, x + 9, y + 8, 4, 1, c.hairD); return; }
      R(g, x - 1, y + 1, 2, 6, c.hair); R(g, x + 11, y + 1, 2, 4, c.hair);
      PG(g, [x + 1, y, x + 13, y - 4, x + 15, y + 1, x + 11, y + 3], c.hair); R(g, x + 3, y - 2, 6, 1, c.hairL); R(g, x + 10, y, 4, 1, c.hairL);
      R(g, x + 4, y + 8, 4, 1, c.hair); R(g, x + 3, y + 9, 1, 1, c.hair); R(g, x + 8, y + 9, 1, 1, c.hair);
    },
  },
  expert: {
    back() {},
    front(g, x, y, c, d) {
      E(g, x + 6, y + 2, 7, 5, c.hair);
      const braid = (bx, by, n) => { for (let i = 0; i < n; i++) { R(g, bx + (i & 1), by + i * 3, 4, 3, i & 1 ? c.hairD : c.hair); R(g, bx + (i & 1), by + i * 3, 2, 1, c.hairL); } R(g, bx + 1, by + n * 3, 3, 1, P.coral); R(g, bx + 1, by + n * 3 + 1, 3, 2, c.hair); };
      if (d === U) { R(g, x - 1, y + 1, 14, 8, c.hair); R(g, x + 5, y - 2, 1, 8, c.hairD); braid(x + 4, y + 8, 5); return; }
      if (d === RT) { R(g, x - 1, y + 1, 7, 8, c.hair); R(g, x + 6, y, 5, 2, c.hair); R(g, x + 1, y - 1, 5, 1, c.hairL); braid(x - 2, y + 8, 4); R(g, x + 8, y + 4, 4, 1, P.ink2); R(g, x + 8, y + 5, 1, 2, P.ink2); R(g, x + 11, y + 5, 1, 2, P.ink2); R(g, x + 8, y + 7, 4, 1, P.ink2); R(g, x + 4, y + 5, 4, 1, P.ink2); return; }
      R(g, x - 1, y + 1, 2, 8, c.hair); R(g, x + 11, y + 1, 2, 8, c.hair); R(g, x + 1, y, 4, 2, c.hair); R(g, x + 7, y, 4, 2, c.hair); R(g, x + 1, y + 2, 2, 2, c.hair); R(g, x + 9, y + 2, 2, 2, c.hair);
      R(g, x + 6, y - 2, 1, 3, c.hairD); R(g, x + 1, y - 1, 4, 1, c.hairL);
      braid(x + 10, y + 9, 4);
      for (const a of [1, 7]) { R(g, x + a, y + 4, 4, 1, P.ink2); R(g, x + a, y + 7, 4, 1, P.ink2); R(g, x + a - 1, y + 5, 1, 2, P.ink2); R(g, x + a + 4, y + 5, 1, 2, P.ink2); }
    },
  },
  player: {
    back() {},
    front(g, x, y, c, d) {
      E(g, x + 6, y + 1, 7, 5, c.hair); R(g, x + 4, y - 5, 3, 2, c.hair); R(g, x + 6, y - 6, 2, 2, c.hair);
      if (d === U) { R(g, x - 1, y + 1, 14, 7, c.hair); R(g, x + 1, y + 8, 10, 1, c.hairD); R(g, x + 2, y - 2, 5, 1, c.hairL); return; }
      if (d === RT) { R(g, x - 1, y + 1, 6, 7, c.hair); R(g, x + 4, y, 8, 2, c.hair); R(g, x + 9, y + 2, 2, 1, c.hair); R(g, x + 2, y - 2, 5, 1, c.hairL); return; }
      R(g, x - 1, y + 1, 2, 5, c.hair); R(g, x + 11, y + 1, 2, 5, c.hair); R(g, x + 1, y, 7, 3, c.hair); R(g, x + 8, y, 3, 2, c.hair); R(g, x + 2, y - 2, 5, 1, c.hairL);
    },
  },
};

// ---------- clothes over the plain body ----------
// b = {x0,x1 torso edges, top, hip, floor, sway}
const WEAR = {
  designer(g, d, b, c) { // striped top under a coral smock, paint on it
    for (let y = b.top + 1; y < b.hip; y += 2) R(g, b.x0, y, b.x1 - b.x0, 1, '#c9735c');
    const s = b.hip + 4;
    if (d === U) { R(g, b.x0 + 2, b.top, 2, 6, P.coral); R(g, b.x1 - 4, b.top, 2, 6, P.coral); }
    PG(g, [b.x0 + (d === RT ? 1 : 2), b.top + 3, b.x1 - (d === RT ? 0 : 2), b.top + 3, b.x1 + 1, s, b.x0 - 1 + (d === RT ? 1 : 0), s], P.coral);
    R(g, b.x1 - 2, b.top + 5, 2, s - b.top - 5, P.coralD);
    if (d === D) { R(g, b.x0 + 3, b.top, 1, 3, P.coralD); R(g, b.x1 - 4, b.top, 1, 3, P.coralD); R(g, b.x0 + 3, b.hip - 1, 6, 3, P.coralD); R(g, b.x0 + 3, b.hip - 2, 1, 2, P.yellow); R(g, b.x0 + 5, b.hip - 3, 1, 3, P.tealL); R(g, b.x0 + 1, b.hip + 2, 2, 1, P.cream); }
  },
  investor(g, d, b, c) { // long double breasted coat to the knee
    const s = b.hip + 6;
    PG(g, [b.x0, b.hip - 3, b.x1, b.hip - 3, b.x1 + 1, s, b.x0 - 1, s], c.top); R(g, b.x1 - 3, b.top + 2, 3, s - b.top - 2, c.topD);
    if (d === D) {
      PG(g, [FX - 3, b.top, FX + 3, b.top, FX, b.top + 7], P.white); R(g, FX - 1, b.top + 1, 2, 5, P.yellowD);
      L(g, FX - 4, b.top, FX - 1, b.top + 7, P.navyL); L(g, FX + 3, b.top, FX, b.top + 7, c.topD);
      R(g, FX, b.top + 8, 1, s - b.top - 8, c.topD); for (const y of [8, 11]) { R(g, FX - 3, b.top + y, 1, 1, P.gold); R(g, FX + 2, b.top + y, 1, 1, P.gold); }
      R(g, b.x0 + 2, b.top + 4, 3, 1, P.coral);
    } else if (d === U) { R(g, FX, b.hip - 1, 1, s - b.hip + 1, c.topD); R(g, b.x0 + 2, b.hip - 3, b.x1 - b.x0 - 4, 1, c.topD); R(g, b.x0 + 1, b.top, b.x1 - b.x0 - 2, 2, P.navyL); }
    else { R(g, b.x1 - 1, b.top, 1, 4, P.white); R(g, b.x0, b.top, 2, 3, P.navyL); }
  },
  engineer(g, d, b, c) { // hoodie one size too big
    R(g, b.x0 - 1, b.top + 3, b.x1 - b.x0 + 2, b.hip - b.top - 1, c.top); R(g, b.x1 - 2, b.top + 3, 3, b.hip - b.top - 1, c.topD); R(g, b.x0 - 1, b.hip + 1, b.x1 - b.x0 + 2, 2, c.topD);
    if (d === D) { R(g, b.x0 + 3, b.hip - 4, 8, 4, c.topD); R(g, b.x0 + 4, b.hip - 4, 6, 1, P.tealL); R(g, FX - 3, b.top + 1, 1, 4, P.paper); R(g, FX + 2, b.top + 1, 1, 5, P.paper); R(g, b.x0 + 2, b.top, 10, 1, c.topD); }
    if (d === U) { E(g, FX, b.top + 3, 6, 4, c.topD); E(g, FX, b.top + 2, 5, 3, P.tealL); E(g, FX, b.top + 1, 4, 2, c.topD); }
    if (d === RT) E(g, b.x0 + 1, b.top + 2, 4, 3, c.topD);
  },
  marketer(g, d, b, c) { // a triangle of yellow
    const s = b.hip + 5, a = d === RT ? 2 : 4;
    PG(g, [b.x0 + 1, b.top, b.x1 - 1, b.top, b.x1 + a, s, b.x0 - a, s], c.top); PG(g, [b.x1 - 2, b.top + 2, b.x1 - 1, b.top + 2, b.x1 + a, s, b.x1 - 1, s], c.topD);
    R(g, b.x0 - a, s - 1, b.x1 - b.x0 + 2 * a, 1, c.topD);
    if (d === D) { R(g, FX, b.top + 3, 1, s - b.top - 4, c.topD); R(g, FX - 3, b.top, 6, 2, P.paper); R(g, FX - 2, b.top + 6, 1, 1, P.ink2); R(g, FX - 2, b.top + 10, 1, 1, P.ink2); R(g, b.x0, b.top + 9, 3, 1, c.topD); }
    if (d !== U) R(g, b.x0 + 1, b.top + 3, 1, 5, P.yellowL);
  },
  storyteller(g, d, b, c) { // braces and one very long scarf
    if (d !== RT) { R(g, b.x0 + 2, b.top, 1, b.hip - b.top, P.woodD); R(g, b.x1 - 3, b.top, 1, b.hip - b.top, P.woodD); } else R(g, FX, b.top, 1, b.hip - b.top, P.woodD);
    R(g, b.x0, b.hip - 1, b.x1 - b.x0, 1, c.legD);
    const sw = b.sway || 0;
    R(g, b.x0 - (d === RT ? 1 : 0), b.top - 2, b.x1 - b.x0 + (d === RT ? 2 : 0), 4, P.wine); R(g, b.x0, b.top - 2, b.x1 - b.x0, 1, P.wineL); R(g, b.x0 + 1, b.top + 1, b.x1 - b.x0 - 2, 1, P.wineD);
    if (d === D) { L(g, b.x0 + 1, b.top + 1, b.x0 - 1 + sw, b.hip + 4, P.wine, 4, 1); R(g, b.x0 - 1 + sw, b.hip + 4, 4, 2, P.gold); R(g, b.x0 + sw, b.hip, 4, 1, P.wineL); }
    if (d === U) { L(g, b.x1 - 4, b.top + 1, b.x1 - 3 - sw, b.hip + 5, P.wine, 4, 1); R(g, b.x1 - 3 - sw, b.hip + 5, 4, 2, P.gold); R(g, b.x1 - 4, b.hip, 4, 1, P.wineL); }
    if (d === RT) { L(g, b.x0 - 1, b.top, b.x0 - 5 - Math.abs(sw) * 2, b.hip + 1 - Math.abs(sw), P.wine, 4, 2); R(g, b.x0 - 7 - Math.abs(sw) * 2, b.hip + 1 - Math.abs(sw), 4, 3, P.gold); }
  },
  expert(g, d, b, c) { // long skirt, long cardigan
    const s = b.floor - 3;
    PG(g, [b.x0 + 1, b.hip - 1, b.x1 - 1, b.hip - 1, b.x1 + 2, s, b.x0 - 2, s], c.leg); R(g, b.x1 - 1, b.hip + 2, 2, s - b.hip - 2, c.legD); R(g, b.x0 - 2, s - 1, b.x1 - b.x0 + 4, 1, '#7d5577');
    const k = b.hip + 3;
    if (d === D) { PG(g, [b.x0, b.top, FX - 2, b.top, FX - 3, k, b.x0 - 1, k], c.top); PG(g, [FX + 2, b.top, b.x1, b.top, b.x1 + 1, k, FX + 3, k], c.topD); R(g, FX - 2, b.top, 4, b.hip - b.top, P.cream); R(g, b.x0, b.hip, 3, 2, P.sageL); }
    else { PG(g, [b.x0, b.top, b.x1, b.top, b.x1 + 1, k, b.x0 - 1, k], c.top); R(g, b.x1 - 2, b.top + 2, 2, k - b.top - 2, c.topD); R(g, b.x0 - 1, k - 1, b.x1 - b.x0 + 2, 1, P.sageL); }
  },
  player(g, d, b, c) { // dungarees and a shoulder bag
    const t = b.top + (d === U ? 5 : 4);
    R(g, b.x0 + (d === RT ? 0 : 2), t, b.x1 - b.x0 - (d === RT ? 0 : 4), b.hip - t, c.leg); R(g, b.x0, b.hip - 3, b.x1 - b.x0, 3, c.leg); R(g, b.x1 - 2, b.hip - 3, 2, 3, c.legD);
    if (d !== RT) { R(g, b.x0 + 2, b.top, 2, 5, c.leg); R(g, b.x1 - 4, b.top, 2, 5, c.leg); }
    if (d === D) { R(g, b.x0 + 2, t, 1, 1, P.gold); R(g, b.x1 - 3, t, 1, 1, P.gold); R(g, FX - 2, t + 2, 4, 2, c.legD); }
    if (d === RT) { R(g, FX - 2, b.top, 2, 5, c.leg); R(g, b.x0 - 2, b.hip - 3, 5, 6, '#c8743a'); R(g, b.x0 - 2, b.hip - 3, 5, 2, '#e09350'); }
    else { const s = d === D ? 1 : -1, x = d === D ? b.x1 - 1 : b.x0 - 3; L(g, FX - 5 * s, b.top, FX + 5 * s, b.hip - 3, '#8f4c2c'); R(g, x, b.hip - 3, 5, 6, '#c8743a'); R(g, x, b.hip - 3, 5, 2, '#e09350'); }
  },
};

// ---------- things in hands ----------
const PROP = {
  book(g, x, y, o = 0) { R(g, x - 5, y - 2, 10, 5, '#8a3f3a'); R(g, x - 4, y - 3, 4, 5, P.paper); R(g, x, y - 3, 4, 5, P.cream); if (o) R(g, x - 1 + o, y - 5, 2, 5, P.white); else { R(g, x - 3, y - 1, 2, 1, P.tan); R(g, x + 1, y - 1, 2, 1, P.tan); } },
  bookBack(g, x, y) { R(g, x - 5, y - 3, 10, 6, '#8a3f3a'); R(g, x - 1, y - 3, 2, 6, '#5f2b2f'); R(g, x - 4, y - 1, 2, 1, P.gold); },
  pad(g, x, y, n = 0) { R(g, x - 4, y - 4, 8, 7, P.ink2); R(g, x - 3, y - 3, 6, 5, P.paper); R(g, x - 2, y - 2, 2 + n, 1, P.coral); R(g, x - 2, y, 3, 1, P.teal); },
  phone(g, x, y) { R(g, x, y, 2, 5, '#e35d86'); R(g, x, y, 1, 4, '#ffb0c6'); },
  ledger(g, x, y) { R(g, x - 2, y - 3, 4, 8, P.wine); R(g, x - 2, y - 3, 1, 8, P.wineD); R(g, x + 1, y - 2, 1, 6, P.cream); },
  scroll(g, x, y) { R(g, x - 2, y - 4, 3, 9, P.paper); R(g, x, y - 4, 1, 9, P.sand); R(g, x - 2, y, 3, 1, P.wine); },
  mug(g, x, y) { R(g, x - 2, y - 2, 4, 4, P.cream); R(g, x + 2, y - 1, 1, 2, P.cream); R(g, x - 2, y - 2, 4, 1, P.woodD); },
  pen(g, x, y, k) { const a = [[0, -3, 0, 3], [-2, -2, 2, 2], [-3, 0, 3, 0], [-2, 2, 2, -2]][k & 3]; L(g, x + a[0], y - 2 + a[1], x + a[2], y - 2 + a[3], P.gold); },
};

// One frame. Hands are offsets from the shoulder, so any gesture is two numbers.
function pose(g, id, c, d, p) {
  const bob = p.bob || 0, legs = c.leg_, floor = FY, hip = floor - legs + (p.squat || 0), top = hip - c.torso + bob;
  const w = d === RT ? Math.max(4, c.wide - 1) : c.wide, x0 = FX - w, x1 = FX + w, hx = FX - 6 + (d === RT ? 1 : 0) + (p.hx || 0), hy = top - 11 + (p.hy || 0);
  const side = d === RT, sh = top + 2, bare = id === 'engineer';
  const arm = (sx, hand, col, colD, far) => {
    const ex = sx + hand[0], ey = sh + hand[1];
    L(g, sx, sh, ex, ey, far ? colD : col, 3); if (!far) L(g, sx + 2, sh + 1, ex + 2, ey + 1, colD, 1);
    R(g, ex, ey + 2, 3, 2, c.skin); if (hand[1] > 0) R(g, ex, ey + 2, 3, 1, c.skinD);
    return [ex + 1, ey + 3];
  };
  const sleeve = id === 'player' ? [c.top, c.topD] : [c.top, c.topD];
  const leg = (x, lift, fwd, dark) => {
    const bot = floor - lift, col = bare ? (dark ? c.skinD : c.skin) : dark ? c.legD : c.leg, x2 = x + fwd;
    if (side && fwd) { L(g, x, hip, x2, bot - 3, col, 4, 1); } else R(g, x, hip, 4, Math.max(1, bot - hip - 2), col);
    if (bare) { if (side && fwd) L(g, x, hip, x + Math.sign(fwd), hip + 2, dark ? c.legD : c.leg, 4, 1); else R(g, x, hip, 4, 3, dark ? c.legD : c.leg); R(g, x2, bot - 3, 4, 1, '#ee7a35'); }
    R(g, side ? x2 : x, bot - 2, side ? 5 : 4, 2, dark ? mix(c.shoe, P.ink, 0.3) : c.shoe); R(g, side ? x2 : x, bot - 1, side ? 5 : 4, 1, mix(c.shoe, P.ink, 0.4));
  };
  const face = () => {
    const x = hx, y = hy, s = c.skin;
    if (d !== U) {
      R(g, x + 2, y, 8, 12, s); R(g, x + 1, y + 1, 10, 10, s); R(g, x, y + 2, 12, 7, s); R(g, x + 3, y + 11, 6, 1, c.skinD); R(g, x + 9, y + 9, 2, 1, c.skinD);
      R(g, x + 10, y + 3, 2, 6, side ? s : c.skinD);
      const eye = (ex) => { if (p.shut) R(g, ex, y + 7, 2, 1, c.skinD); else { R(g, ex, y + 5, 2, 3, P.ink); R(g, ex + 1, y + 5, 1, 1, '#5a4a68'); if (p.down) { R(g, ex, y + 5, 2, 1, s); } } };
      if (side) { R(g, x + 12, y + 6, 1, 2, s); eye(x + 8); R(g, x + 7, y + 8, 2, 1, mix(s, P.coral, 0.4)); if (p.mouth) R(g, x + 10, y + 9, 2, 2, '#7a2733'); else R(g, x + 10, y + 9, 2, 1, c.skinD); R(g, x + 4, y + 6, 2, 3, c.skinD); }
      else { eye(x + 2); eye(x + 8); R(g, x + 1, y + 8, 2, 1, mix(s, P.coral, 0.4)); R(g, x + 9, y + 8, 2, 1, mix(s, P.coral, 0.4)); if (p.mouth) R(g, x + 5, y + 9, 2, 2, '#7a2733'); else if (p.smile) { R(g, x + 4, y + 9, 4, 1, '#7a2733'); R(g, x + 4, y + 8, 1, 1, '#7a2733'); R(g, x + 7, y + 8, 1, 1, '#7a2733'); } else R(g, x + 5, y + 9, 2, 1, id === 'marketer' ? '#c93c4a' : c.skinD); }
    } else { R(g, x + 1, y, 10, 11, c.skin); R(g, x, y + 2, 12, 7, c.skin); R(g, x + 3, y + 11, 6, 1, c.skinD); }
  };
  const propOver = (h) => p.prop && PROP[p.prop](g, h[0] + (p.px || 0), h[1] + (p.py || 0), p.pk || 0);
  const b = { x0, x1, top, hip, floor, sway: p.sway || 0 }, hl = p.hl || [-1, 6], hr = p.hr || [1, 6];

  HAIR[id].back(g, hx, hy, c, d);
  if (side) {
    const st = p.stride || 0; // front foot forward by st
    if (p.hl && p.hl[1] < 3) arm(FX - 1, p.hl, ...sleeve, true); else arm(FX - 1, p.far || [0, 6], ...sleeve, true);
    leg(FX - 3, p.ll || 0, -st, true); leg(FX - 2, p.lr || 0, st, false);
    R(g, x0, top + 1, x1 - x0, hip - top, c.top); R(g, x0 + 1, top, x1 - x0 - 2, 1, c.top);
    WEAR[id](g, d, b, c); face(); HAIR[id].front(g, hx, hy, c, d);
    propOver(arm(FX - 2, hr, ...sleeve, false));
  } else {
    if (id === 'player' && d === U) { /* bag drawn by WEAR */ }
    leg(FX - 5, p.ll || 0, 0, false); leg(FX + 1, p.lr || 0, 0, true);
    const behind = d === U && (p.prop || p.carry);
    const al = () => arm(x0 - 2, hl, ...sleeve, false), ar = () => arm(x1 - 1, hr, ...sleeve, false);
    if (behind) { propOver(ar()); al(); }
    R(g, x0, top + 1, x1 - x0, hip - top, c.top); R(g, x0 + 1, top, x1 - x0 - 2, 1, c.top); R(g, x1 - 2, top + 1, 2, hip - top, c.topD);
    WEAR[id](g, d, b, c);
    if (!behind) { const a = !p.late && al(), r = !p.late && ar(); face(); HAIR[id].front(g, hx, hy, c, d); if (p.late) { al(); propOver(ar()); } else propOver(p.left ? a : r); }
    else { face(); HAIR[id].front(g, hx, hy, c, d); }
  }
}

// What each person does with their hands when nothing is asked of them.
const HABIT = {
  designer: (i) => ({ late: 1, hl: [4, 4], hr: [[-3, 3], [-4, 4], [-2, 4], [-3, 2]][i], down: 1, prop: 'pad', px: -4, py: 1, pk: i }),
  investor: (i) => (i < 2 ? { hl: [1, 4], hr: [-2, 5], bob: i } : { late: 1, hl: [5, 3], hr: [-5, 3], down: 1, prop: 'ledger', px: -1 }),
  engineer: (i) => ({ hr: [1, 2], prop: 'pen', pk: i, px: 1 }),
  marketer: (i) => ({ late: 1, hr: [0, -4], prop: 'phone', px: 1, py: -5, hl: [[-3, 3], [-4, 1], [-3, 3], [-2, 5]][i], mouth: i === 1 || i === 2 }),
  storyteller: (i) => [{ hl: [-5, -4], hr: [5, -4], mouth: 1, sway: 1 }, { hl: [-5, 1], hr: [5, 1], bob: 1 }, { late: 1, hl: [2, 4], hr: [4, -6], mouth: 1, hy: -1, sway: -1 }, { late: 1, hl: [6, 3], hr: [2, 5], squat: 0, hy: 2, down: 1 }][i],
  expert: (i) => ({ late: 1, hl: [4, 3], hr: [-4, 3], down: 1, prop: 'book', px: -2, py: 0, pk: i === 2 ? 1 : 0 }),
  player: (i) => ({ hr: [0, 3], prop: 'mug', bob: i & 1 }),
};
const HABIT_SIDE = {
  designer: (i) => ({ hl: [4, 3], hr: [4, [3, 4, 3, 2][i]], down: 1, prop: 'pad', px: 3, pk: i }),
  investor: (i) => ({ hr: [-3, 5], far: [-3, 5], bob: i & 1 }),
  engineer: (i) => ({ hr: [4, 2], prop: 'pen', pk: i, px: 2 }),
  marketer: (i) => ({ hr: [2, -4], prop: 'phone', px: 1, py: -5, far: [[3, 4], [5, 2], [4, 3], [2, 5]][i], mouth: i & 1 }),
  storyteller: (i) => [{ hr: [6, -4], hl: [5, -2], mouth: 1 }, { hr: [5, 2] }, { hr: [5, -6], mouth: 1, hy: -1 }, { hr: [3, 5], hy: 1, down: 1 }][i],
  expert: (i) => ({ hl: [4, 2], hr: [4, 3], down: 1, prop: 'book', px: 4, pk: i === 2 ? 1 : 0 }),
  player: (i) => ({ hr: [3, 3], prop: 'mug', px: 1, bob: i & 1 }),
};
const REST = { // what they hold while simply standing or walking
  investor: { prop: 'ledger', left: 0, px: 0, py: 0 }, marketer: { hr: [0, -4], late: 1, prop: 'phone', px: 1, py: -5 }, storyteller: { prop: 'scroll' }, expert: { late: 1, hl: [3, 5], hr: [-3, 4], prop: 'bookBack', px: -2 }, designer: { prop: 'pad', px: 1, py: 0 },
};
const REST_SIDE = { investor: { prop: 'ledger' }, marketer: { hr: [2, -4], prop: 'phone', px: 1, py: -5 }, storyteller: { prop: 'scroll' }, expert: { hr: [3, 4], prop: 'bookBack', px: 1 }, designer: { prop: 'pad', px: 1 } };

function poses(id) {
  const out = [];
  const rest = (d) => (d === RT ? REST_SIDE[id] : REST[id]) || {};
  const set = (i, fn) => { out[i] = fn; };
  set(FRAME.idle, (d) => ({ ...rest(d) }));
  set(FRAME.breath, (d) => ({ ...rest(d), bob: 1 }));
  set(FRAME.blink, (d) => ({ ...rest(d), shut: 1 }));
  set(FRAME.talk, (d) => ({ ...rest(d), mouth: 1, hl: d === RT ? undefined : [-4, 3], far: [4, 3] }));
  for (let i = 0; i < 4; i++) {
    const s = [1, 0, -1, 0][i], up = i & 1 ? -1 : 0;
    const w = (d, extra) => (d === RT
      ? { stride: s * 4, ll: s < 0 ? 0 : s > 0 ? 1 : i === 1 ? 3 : 0, lr: s < 0 ? 1 : i === 3 ? 3 : 0, bob: up, hr: [-s * 3, 5], far: [s * 3, 5], sway: s || 1, ...extra }
      : { ll: s > 0 ? 3 : 0, lr: s < 0 ? 3 : 0, bob: s ? 0 : -1, hl: [-1, 6 - s * 2], hr: [1, 6 + s * 2], sway: s, ...extra });
    set(FRAME.walk + i, (d) => w(d, { ...rest(d), ...(id === 'investor' || id === 'storyteller' || id === 'designer' ? { hr: d === RT ? [-s * 2, 5] : [1, 6 + s] } : {}) }));
    set(FRAME.carry + i, (d) => w(d, { carry: 1, late: d === D, hl: d === RT ? [4, 1] : [3, 1], hr: d === RT ? [5, 1] : [-3, 1], far: [5, 1] }));
    set(FRAME.habit + i, (d) => (d === RT ? HABIT_SIDE : HABIT)[id](i));
  }
  for (let i = 0; i < 2; i++) set(FRAME.work + i, (d) => (d === RT ? { hr: [5, 3 + i], far: [5, 4 - i], down: 1 } : { late: 1, down: 1, hy: 1, hl: [3, 5 + i], hr: [-3, 6 - i] }));
  set(FRAME.proud, (d) => ({ smile: 1, bob: -1, hy: -1, hl: [-4, -5], hr: [4, -5], mouth: 0, sway: 1 }));
  set(FRAME.sorry, (d) => ({ shut: 1, hy: 2, hl: [2, 6], hr: [-2, 6], late: d === D }));
  set(FRAME.think, (d) => ({ late: d === D, hr: d === RT ? [4, -1] : [-4, -1], hl: [3, 4], hy: 0 }));
  return out;
}

export function atlas(id) {
  const c = CAST[id] || CAST.player, key = CAST[id] ? id : 'player', g = mk(CW * FRAMES, CH * 4), list = poses(key), t = mk(CW, CH, true);
  for (let d = 0; d < 3; d++) for (let i = 0; i < FRAMES; i++) {
    t.clearRect(0, 0, CW, CH); pose(t, key, c, d, list[i](d)); outline(t, 0, 0, CW, CH);
    g.drawImage(t.canvas, i * CW, d * CH);
    if (d === RT) { g.save(); g.translate((i + 1) * CW, LT * CH); g.scale(-1, 1); g.drawImage(t.canvas, 0, 0); g.restore(); }
  }
  return g.canvas;
}
