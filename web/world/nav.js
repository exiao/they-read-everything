// Walking round furniture: A* on a 4 px grid, then straight lines wherever the way is clear.
import { RW, RH, WALL, BLOCK } from './room.js';
const S = 4, W = RW / S, H = (RH - WALL) / S, N = W * H;
const solid = new Uint8Array(N), cost = new Float32Array(N), from = new Int32Array(N), seen = new Uint32Array(N), done = new Uint32Array(N);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const x = i * S + 2, y = WALL + j * S + 2;
  if (x < 10 || x > RW - 10 || y > RH - 3) solid[j * W + i] = 1;
  for (const [a, b, c, d] of BLOCK) if (x > a - 5 && x < c + 5 && y > b - 1 && y < d + 2) { solid[j * W + i] = 1; break; }
}
let run = 0;
const cell = (x, y) => Math.max(0, Math.min(H - 1, Math.floor((y - WALL) / S))) * W + Math.max(0, Math.min(W - 1, Math.floor(x / S)));
export const blocked = (x, y) => x < 8 || x > RW - 8 || y < WALL + 4 || y > RH - 2 || solid[cell(x, y)] === 1;

export function nearestFree(x, y) {
  const c = cell(x, y); if (!solid[c]) return [x, y];
  const ci = c % W, cj = (c / W) | 0;
  for (let r = 1; r < W; r++) {
    let best = -1, bd = 1e9;
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (i < 0 || j < 0 || i >= W || j >= H || (Math.abs(i - ci) !== r && Math.abs(j - cj) !== r) || solid[j * W + i]) continue;
      const d = (i - ci) ** 2 + (j - cj) ** 2; if (d < bd) { bd = d; best = j * W + i; }
    }
    if (best >= 0) return [(best % W) * S + 2, WALL + ((best / W) | 0) * S + 2];
  }
  return [x, y];
}
function clear(x0, y0, x1, y1) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2);
  for (let i = 1; i < n; i++) if (solid[cell(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n)]) return false;
  return true;
}
const heap = [];
const less = (a, b) => a.f < b.f;
function push(n) { let i = heap.push(n) - 1; while (i) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } }
function pop() { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && less(heap[k + 1], heap[k])) k++; if (!less(heap[k], heap[i])) break; [heap[i], heap[k]] = [heap[k], heap[i]]; i = k; } } return t; }

// Returns [x,y,x,y,...] ending exactly at the goal (or the nearest place feet can go).
export function route(x0, y0, gx, gy) {
  const [x1, y1] = nearestFree(gx, gy), [sx, sy] = nearestFree(x0, y0), a = cell(sx, sy), b = cell(x1, y1);
  if (a === b || (!blocked(x0, y0) && clear(x0, y0, x1, y1))) return [x1, y1];
  run++; heap.length = 0; const bi = b % W, bj = (b / W) | 0;
  seen[a] = run; cost[a] = 0; from[a] = -1; push({ c: a, f: 0 });
  while (heap.length) {
    const { c } = pop(); if (c === b) break; if (done[c] === run) continue; done[c] = run;
    const i = c % W, j = (c / W) | 0;
    for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) {
      const ni = i + di, nj = j + dj; if ((!di && !dj) || ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const n = nj * W + ni; if (solid[n] || (di && dj && (solid[j * W + ni] || solid[nj * W + i]))) continue;
      const k = cost[c] + (di && dj ? 1.414 : 1); if (seen[n] === run && cost[n] <= k) continue;
      seen[n] = run; cost[n] = k; from[n] = c; push({ c: n, f: k + Math.hypot(ni - bi, nj - bj) });
    }
  }
  if (seen[b] !== run) return [];
  const pts = [[x1, y1]]; for (let c = from[b]; c >= 0; c = from[c]) pts.push([(c % W) * S + 2, WALL + ((c / W) | 0) * S + 2]);
  pts.reverse(); if (blocked(x0, y0)) pts[0] = [sx, sy]; else pts[0] = [x0, y0];
  const out = blocked(x0, y0) ? [sx, sy] : []; let i = 0;
  while (i < pts.length - 1) { let k = pts.length - 1; while (k > i + 1 && !clear(pts[i][0], pts[i][1], pts[k][0], pts[k][1])) k--; out.push(pts[k][0], pts[k][1]); i = k; }
  return out;
}
