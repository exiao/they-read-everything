// The studio, alive. createWorld(canvas, {people, reducedMotion}) → World.
// As in Smallville (Park et al., Generative Agents): everyone has a name over their head and an emoji for what they are doing now.
import { P, mk, R, E, L, bubble, tail, text, textWidth, clean } from './art.js';
import { atlas, CAST, FRAME, CW, CH, FX, FY, D, U, RT, LT } from './people.js';
import * as room from './room.js';
import { route, blocked, nearestFree } from './nav.js';

const { RW, RH, X0, Y0, DESKS, SPOTS, BOARD, DOOR } = room;
const IN = [30, 80]; // just inside the door
const PLAYER_HOME = [296, 214];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function createWorld(canvas, { people = [], reducedMotion = false } = {}) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const probe = new URLSearchParams(location.search).get('probe') === '1';
  const listeners = new Map();
  const emit = (name, e) => { for (const f of listeners.get(name) || []) f(e); };
  let dead = false, now = 0, raf = 0, last = 0;

  // ---------- time inside the world (stops when the tab is hidden) ----------
  const timers = [];
  const wait = (ms) => new Promise((res) => (dead ? res() : timers.push({ at: now + ms / 1000, res })));

  // ---------- pictures ----------
  const base = room.paintBase().canvas;
  const shadow = (() => { const g = mk(22, 8); E(g, 11, 4, 11, 4, 'rgba(36,16,40,.30)'); E(g, 11, 4, 8, 3, 'rgba(36,16,40,.22)'); return g.canvas; })();
  const ring = (() => { const g = mk(30, 14); E(g, 15, 7, 15, 7, '#fff3cf'); g.globalCompositeOperation = 'destination-out'; E(g, 15, 7, 13, 5.4, '#000'); return g.canvas; })();
  const board = mk(BOARD.w, BOARD.h); // what the team scribbles
  const boardInk = []; { const c = [P.navyL, P.coral, P.teal]; for (let i = 0; i < 3; i++) { boardInk.push(['r', 4 + i * 24, 4, 16, 10, c[i]]); if (i) boardInk.push(['l', 21 + (i - 1) * 24, 9, 27 + (i - 1) * 24, 9, P.ink2]); } for (let i = 0; i < 4; i++) boardInk.push(['l', 6, 20 + i * 4, 18 + ((i * 11) % 14), 20 + i * 4, i & 1 ? P.metalD : P.ink2]); boardInk.push(['l', 40, 36, 40, 20, P.ink2], ['l', 40, 36, 68, 36, P.ink2], ['l', 42, 34, 49, 30, P.coral], ['l', 49, 30, 55, 31, P.coral], ['l', 55, 31, 66, 21, P.coral], ['r', 60, 17, 11, 8, P.coral]); }
  let inked = 0, inkT = 0;

  // ---------- people ----------
  const actors = [], byId = {};
  for (const p of [...people, { id: 'player', name: '', role: '' }]) {
    const d = DESKS[p.id], a = {
      id: p.id, name: clean(p.name), x: IN[0], y: IN[1], dir: D, path: null, pi: 0, speed: p.id === 'player' ? 84 : 50, done: null, walkT: 0, moving: false,
      present: false, alpha: 0, mood: 'idle', tok: 0, owned: false, holdUntil: 0, gest: -1, gestN: 0, gestFps: 0, gestUntil: 0, phase: actors.length * 1.37, bub: null, bubUntil: 0, bubAt: 0,
      carry: null, desk: d, atDesk: false, sheet: atlas(p.id), hop: 0, kind: 1, base: 0, tag: null, doing: null, hidden: false, near: null, runs: 0, endDir: -1,
    };
    if (a.name) { const w = textWidth(a.name), g = mk(w + 8, 11); R(g, 1, 0, w + 6, 11, P.ink); R(g, 0, 1, w + 8, 9, P.ink); text(g, 4, 2, a.name, P.paper); a.tag = g.canvas; }
    actors.push(a); byId[p.id] = a;
  }
  const player = byId.player, team = actors.filter((a) => a !== player);
  const talkers = [...actors]; // sorted by who spoke last

  // things sorted by the line where they touch the floor
  const draws = room.furniture().map((f) => ({ ...f, kind: 0 }));
  draws.push(...actors);
  let order = draws;

  // ---------- walking ----------
  const face = (a, x, y) => { const dx = x - a.x, dy = y - a.y; a.dir = Math.abs(dx) > Math.abs(dy) * 0.8 ? (dx > 0 ? RT : LT) : dy > 0 ? D : U; };
  function stop(a) { a.path = null; a.moving = false; const f = a.done; a.done = null; if (f) f(false); }
  function go(a, x, y, { dir = -1, speed } = {}) {
    stop(a); a.atDesk = false; a.gest = -1;
    if (reducedMotion) { const [nx, ny] = nearestFree(x, y); a.x = nx; a.y = ny; if (dir >= 0) a.dir = dir; return wait(160).then(() => true); }
    const path = route(a.x, a.y, x, y); if (!path.length) return Promise.resolve(false);
    a.path = path; a.pi = 0; a.runs = speed || a.speed; a.endDir = dir;
    return new Promise((res) => { a.done = res; });
  }
  const take = (a) => { a.owned = true; a.holdUntil = Infinity; a.gest = -1; return ++a.tok; };
  const free = (a, s = 0) => { a.holdUntil = now + s; };
  const gesture = (a, frame, n, fps, s) => { a.gest = frame; a.gestN = n; a.gestFps = fps; a.gestUntil = now + s; };
  async function toDesk(a, speed) {
    if (!a.desk) return true;
    const ok = await go(a, a.desk.seat[0], a.desk.seat[1], { dir: D, speed });
    if (ok) { a.atDesk = true; a.carry = null; }
    return ok;
  }
  // A clear spot next to someone, on the side nearest to whoever is coming.
  function beside(t, a) {
    if (t.atDesk && a !== t) return [t.desk.front[0], t.desk.front[1], U];
    const s = a.x < t.x ? -1 : 1; const tries = [[26 * s, 0], [-26 * s, 0], [24 * s, 12], [-24 * s, 12], [0, 26], [0, -22]];
    for (const [dx, dy] of tries) { const x = t.x + dx, y = t.y + dy; if (!blocked(x, y) && !actors.some((o) => o !== a && o !== t && o.present && Math.hypot(o.x - x, (o.y - y) * 1.6) < 15)) return [x, y, dx ? (dx > 0 ? LT : RT) : dy > 0 ? U : D]; }
    return [t.x + 26 * s, t.y, s > 0 ? LT : RT];
  }

  // ---------- coming in ----------
  let doorN = 0, door = 0, nextIn = 0;
  async function enter(a) {
    if (a.present) return;
    a.present = true; a.alpha = 0; a.x = IN[0]; a.y = IN[1] - 4; a.dir = D;
    const slot = Math.max(now, nextIn); nextIn = slot + 0.55; a.hidden = true;
    if (slot > now) await wait((slot - now) * 1000);
    doorN++; await wait(reducedMotion ? 0 : 260); a.hidden = false; a.alpha = 0.01; wait(900).then(() => doorN--);
  }
  async function bringPlayer() {
    if (player.present) return; await enter(player);
    go(player, ...PLAYER_HOME); await wait(reducedMotion ? 0 : 1300);
  }
  async function arrive(id) {
    const a = byId[id]; if (!a || dead) return;
    if (a === player) { await bringPlayer(); return; }
    if (a.present) { await toDesk(a); return; }
    const t = take(a); await bringPlayer(); look(a); await enter(a); if (a.tok !== t) return;
    await toDesk(a, 72); if (a.tok === t) free(a, 2 + a.phase);
  }
  function settle() { // everyone already at work: for a player who has been here before
    player.present = true; player.alpha = 1; player.hidden = false; [player.x, player.y] = PLAYER_HOME; stop(player);
    for (const a of team) { stop(a); a.tok++; a.owned = false; a.present = true; a.hidden = false; a.alpha = 1; if (a.desk) { [a.x, a.y] = a.desk.seat; a.atDesk = true; } a.dir = D; }
    attention = null; cam.jump = true;
  }

  // ---------- the camera ----------
  const cam = { x: 272, y: 121, s: 0, ax: 0.5, ay: 0.5, jump: true };
  let vw = 0, vh = 0, dpr = 1, unit = 4, bs = 4, focusOn = null, inset = null, below = 0, attention = null, attUntil = 0, ox = 0, oy = 0;
  const look = (t, s = 6) => { attention = t; attUntil = now + s; };
  function resize() {
    dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight; vw = Math.round(w * dpr); vh = Math.round(h * dpr);
    if (canvas.width !== vw) canvas.width = vw; if (canvas.height !== vh) canvas.height = vh;
    ctx.imageSmoothingEnabled = false; unit = Math.max(1, Math.ceil(1.5 * dpr), Math.round((vh - below * dpr) / (vh > vw ? 422 : 352))); bs = Math.max(1, Math.round(2 * dpr)); cam.jump = true;
  }
  const portrait = () => vh > vw;
  // The bottom of the screen in CSS pixels that something else covers; the room fits itself above it.
  function view({ bottom = 0 } = {}) { if (Math.abs(bottom - below) < 2) return; below = bottom; resize(); }
  function aim(dt) {
    let tx = 272, ty, ts = unit, ax = 0.5, ay = 0.5;
    const wide = vw / unit, tall = vh / unit;
    if (focusOn) {
      const a = byId[focusOn], s = !a && SPOTS[focusOn]; ts = Math.round(unit * (portrait() ? 1.5 : 1.4));
      const near = a && player.present && a !== player && Math.hypot(a.x - player.x, a.y - player.y) < 60;
      tx = a ? (near ? (a.x * 1.3 + player.x * 0.7) / 2 : a.x) : s ? s.at[0] : 272; ty = a ? (near ? (a.y + player.y) / 2 : a.y) - 20 : s ? s.box[1] + s.box[3] / 2 : 180;
      const i = inset || (portrait() ? { bottom: 0.54 } : { right: 0.4 }), k = (v, full) => (!v ? 0 : v <= 1 ? v : (v * dpr) / full);
      ax = (k(i.left, vw) + 1 - k(i.right, vw)) / 2; ay = (k(i.top, vh) + 1 - k(i.bottom, vh)) / 2;
    } else {
      const t = attention && now < attUntil ? attention : player.present ? player : null, seen = tall - (below * dpr) / unit;
      if (wide < RW + 20) tx = clamp(t ? t.x : 272, wide / 2 - 14, RW + 14 - wide / 2);
      // With the board up, the wall (and the board on it) stays in view until the player walks below what is left.
      ty = seen > 330 ? (portrait() ? Math.max(RH + 20 - seen / 2, 121) : 148) : clamp(below ? seen / 2 - 16 + Math.max(0, (t ? t.y : 0) - seen + 40) : (t ? t.y : 170) - 14, seen / 2 - 16, RH + 14 - seen / 2);
      ay = (1 - (below * dpr) / vh) / 2;
    }
    const k = cam.jump || reducedMotion ? 1 : 1 - Math.exp(-dt * (focusOn ? 4.5 : attention ? 3.2 : 5)); cam.jump = false;
    cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.s = cam.s ? cam.s + (ts - cam.s) * k : ts; cam.ax += (ax - cam.ax) * k; cam.ay += (ay - cam.ay) * k;
    if (Math.abs(cam.s - ts) < 0.03) cam.s = ts;
    ox = Math.round(vw * cam.ax - cam.x * cam.s); oy = Math.round(vh * cam.ay - cam.y * cam.s);
  }

  // ---------- what someone carries, and the board on the wall ----------
  const isUrl = (t) => typeof t === 'string' && /^(data:|blob:|https?:|\/|\.)/.test(t);
  function picture(thumb, then) { // → an image now, or later through then()
    if (!thumb) return null; if (typeof thumb !== 'string') return thumb.canvas || thumb; if (!isUrl(thumb)) return null;
    const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => !dead && then(im); im.src = thumb; return null;
  }
  function shrink(src, w, h) { // any picture, at the room's resolution
    const sw = src?.naturalWidth || src?.videoWidth || src?.width, sh = src?.naturalHeight || src?.videoHeight || src?.height; if (!sw || !sh) { const g = mk(w, h); R(g, 0, 0, w, h, P.paper); return g.canvas; }
    const k = Math.max(w / sw, h / sh), cw = w / k, ch = h / k; let g = mk(w * 4, h * 4); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(src, (sw - cw) / 2, 0, cw, ch, 0, 0, w * 4, h * 4);
    const o = mk(w, h); o.imageSmoothingEnabled = true; o.imageSmoothingQuality = 'high'; o.drawImage(g.canvas, 0, 0, w, h); return o.canvas;
  }
  // One small note per mission, in its owner's colour. Working ones blink, delivered ones shine, and are ticked once seen.
  let notes = [];
  const NOTE = { w: 12, h: 15, gap: 2 };
  function setBoard(cards = []) {
    notes = cards.slice(0, 8).map((c, i) => ({ ...c, x: 3 + (i % 5) * (NOTE.w + NOTE.gap), y: 4 + Math.floor(i / 5) * (NOTE.h + 4) }));
    board.clearRect(0, 0, BOARD.w, BOARD.h);
    for (const n of notes) {
      const key = CAST[n.who]?.key || P.gold;
      R(board, n.x + 1, n.y + 1, NOTE.w, NOTE.h, 'rgba(43,33,53,.25)'); R(board, n.x, n.y, NOTE.w, NOTE.h, n.state === 'seen' ? '#e8e1cf' : P.paper);
      R(board, n.x, n.y, NOTE.w, 3, key); R(board, n.x + NOTE.w / 2 - 1, n.y - 1, 2, 2, P.ink2);
      for (let y = n.y + 6; y < n.y + NOTE.h - 2; y += 3) R(board, n.x + 2, y, NOTE.w - 4 - ((y * 3) % 4), 1, '#b4946e');
      if (n.state === 'seen') { L(board, n.x + 3, n.y + 9, n.x + 5, n.y + 11, P.teal); L(board, n.x + 5, n.y + 11, n.x + 9, n.y + 6, P.teal); }
    }
  }

  // ---------- what the game asks for ----------
  const stillAt = (a, t) => a.tok === t && !dead;
  async function ready(id) { const a = byId[id]; if (!a) return null; if (!a.present) { await bringPlayer(); if (a !== player) await enter(a); } return a; }
  async function gather() {
    gathered = true; look({ x: 389, y: 110 }, 1e9); inked = 0; if (!notes.length) board.clearRect(0, 0, BOARD.w, BOARD.h); await bringPlayer();
    await Promise.all(team.map(async (a, i) => {
      const t = take(a), g = room.GATHER[a.id] || [360 + i * 12, 118, U]; await wait(i * 140); if (!a.present) await enter(a); if (!stillAt(a, t)) return;
      a.mood = a.mood === 'working' ? 'idle' : a.mood; await go(a, g[0], g[1], { dir: g[2], speed: 72 });
    }));
  }
  let gathered = false;
  function disperse() { gathered = false; attention = null; team.forEach(async (a, i) => { if (!a.present) return; const t = take(a); await wait(i * 220); if (!stillAt(a, t)) return; await toDesk(a); if (stillAt(a, t)) free(a, 3 + a.phase); }); }
  async function approach(id, { carry, quick } = {}) {
    const a = await ready(id); if (!a || a === player) return; const t = take(a); for (const b of actors) if (b.mood !== 'working') b.bub = null; // whoever was talking lets them through
    if (carry !== undefined) lift(a, carry);
    if (portrait() && !focusOn) look(a, 5);
    for (let i = 0; i < 6 && stillAt(a, t); i++) {
      const px = player.x, py = player.y, [x, y, d] = beside(player, a);
      if (Math.hypot(a.x - x, a.y - y) > 3) await go(a, x, y, { dir: d, speed: quick ? 118 : 72 });
      if (!stillAt(a, t)) return; if (Math.hypot(player.x - px, player.y - py) < 10 && !player.moving) break; if (player.moving) await wait(120);
    }
    if (!stillAt(a, t)) return; face(a, player.x, player.y); if (!player.moving) face(player, a.x, a.y); attention = null; free(a, focusOn === id ? Infinity : 25);
  }
  function lift(a, thumb) { // put a thing in someone's hands
    const set = (src) => { const pic = shrink(src, 16, 12), g = mk(20, 16); R(g, 0, 0, 20, 16, P.ink); R(g, 1, 1, 18, 14, P.white); g.drawImage(pic, 2, 2); a.carry = g.canvas; };
    if (!thumb) { a.carry = null; return; } set(picture(thumb, (im) => a.carry && set(im)));
  }
  function setMood(id, mood, doing = null) {
    const a = byId[id]; if (!a) return; a.mood = mood; a.doing = doing; a.gest = -1;
    if (mood === 'working') { const t = take(a); (async () => { if (!a.present) { await bringPlayer(); await enter(a); } if (stillAt(a, t) && !a.atDesk) await toDesk(a, 62); })(); }
    else if (mood === 'proud') { a.hop = now; gesture(a, FRAME.proud, 1, 1, 1.5); } else if (mood === 'sorry') gesture(a, FRAME.sorry, 1, 1, 2.6); else if (mood === 'thinking') gesture(a, FRAME.think, 1, 1, 1e9);
    if (mood !== 'working' && a.owned && a.holdUntil === Infinity && focusOn !== id && !gathered) free(a, 6);
  }
  function say(id, str, { ms } = {}) { const a = byId[id]; if (!a) return; if (!str) { a.bub = null; return; } a.bub = bubble(str); a.bubAt = now; a.bubUntil = now + (ms || 1400 + Math.min(60, String(str).length) * 60) / 1000; }
  async function movePlayerTo(id) {
    await bringPlayer(); const a = byId[id]; let x, y, d = -1;
    if (a && a !== player) { if (!a.present) return; if (a.mood === 'working' && a.desk) [x, y, d] = [a.desk.front[0], a.desk.front[1], U]; else { a.holdUntil = Math.max(a.holdUntil, now + 12); if (!a.owned) take(a); free(a, 12); if (!a.atDesk) stop(a); [x, y, d] = beside(a, player); } }
    else if (SPOTS[id]) { [x, y] = SPOTS[id].at; d = SPOTS[id].box[1] > 100 ? D : U; if (id === 'coffee') d = U; }
    else return;
    attention = null; if (Math.hypot(player.x - x, player.y - y) > 3) await go(player, x, y, { dir: d, speed: 126 }); if (a) { face(player, a.x, a.y); if (a.mood !== 'working') face(a, player.x, player.y); }
  }
  function focus(id, opt = {}) {
    if (id && id === focusOn) { inset = opt.inset || null; return; } // the panel grew: only where the room may show changes
    const was = focusOn; focusOn = id || null; inset = opt.inset || null; attention = null; if (was && was !== id && byId[was] && byId[was].mood !== 'working' && byId[was] !== player) free(byId[was], 3);
    const a = byId[id]; if (a && a !== player) { if (a.mood !== 'working') { if (!a.owned) take(a); a.holdUntil = Infinity; a.gest = -1; if (!a.atDesk) { if (!a.done) stop(a); } else a.dir = D; } if (player.present && Math.hypot(a.x - player.x, a.y - player.y) < 60) { face(player, a.x, a.y); if (a.mood !== 'working') face(a, player.x, player.y); } held.clear(); }
  }

  // ---------- life between jobs ----------
  const pick = (l) => l[Math.floor(Math.random() * l.length)];
  const away = () => team.filter((a) => a.present && !a.atDesk && !a.owned).length;
  async function live(a) {
    await wait(1500 + a.phase * 900);
    while (!dead) {
      await wait(500 + Math.random() * 900);
      if (a.owned && now > a.holdUntil) a.owned = false;
      if (a.mood === 'working' && a.present && !a.owned && !a.atDesk) await toDesk(a);
      if (!a.present || a.owned || a.mood === 'working' || focusOn === a.id) { if (gathered && a.owned && !a.moving && Math.random() < 0.5) gesture(a, pick([FRAME.talk, FRAME.think, FRAME.habit]), 1, 1, 0.8 + Math.random()); continue; }
      const t = a.tok, ok = () => a.tok === t && !dead && !a.owned, desk = async () => { if (ok() && !a.atDesk) await toDesk(a); };
      if (a.mood === 'alert') { await desk(); if (ok()) { a.dir = D; await wait(1200); } continue; }
      const r = Math.random(); if (!a.atDesk && away() > 3) { await desk(); continue; }
      if (reducedMotion || r < 0.5 || away() > 1) { await desk(); if (!ok()) continue; const s = 3 + Math.random() * 5; gesture(a, FRAME.habit, 4, a.id === 'engineer' ? 9 : a.id === 'storyteller' ? 1.1 : 2.6, s); await wait(s * 1000); continue; }
      if (r < 0.72) { await own(a, ok); continue; }
      if (r < 0.8) { if (await go(a, 34, 163, { dir: U }) && ok()) { gesture(a, FRAME.think, 1, 1, 2.6); await wait(2800); } }
      else if (r < 0.88) { if (await go(a, pick([236, 258, 288, 310]), 104, { dir: U }) && ok()) await wait(3200 + Math.random() * 3000); }
      else if (r < 0.92) { if (await go(a, pick([372, 404]), 92, { dir: U }) && ok()) { gesture(a, FRAME.habit, 2, 3, 3); await wait(3200); } }
      else { const b = pick(team.filter((q) => q !== a && q.present && q.atDesk && !q.owned && q.mood !== 'working')); if (b && (await go(a, b.desk.front[0], b.desk.front[1], { dir: U })) && ok()) for (let i = 0; i < 4 && ok(); i++) { const q = i & 1 ? b : a; if (q.owned && q !== a) break; gesture(q, FRAME.talk, 2, 5, 1); await wait(1300); } }
      await wait(400); await desk();
    }
  }
  async function own(a, ok) { // the one thing only this person does
    const walk = async (pts, pause) => { for (const [x, y, d] of pts) { if (!ok()) return; await go(a, x, y, { dir: d, speed: 34 }); if (ok()) await wait(pause); } };
    if (a.id === 'investor') await walk([[334, 244, RT], [392, 244, LT], [334, 244, RT], [392, 244, LT]], 500);
    else if (a.id === 'marketer') await walk([[160, 280, RT], [214, 284, LT], [170, 278, D], [206, 282, RT]], 700);
    else if (a.id === 'storyteller') { await go(a, 452, 124, { dir: D }); if (ok()) { gesture(a, FRAME.habit, 4, 0.9, 7); await wait(7000); } }
    else if (a.id === 'expert') { await go(a, 500, 211, { dir: U }); if (ok()) { await wait(2400); a.dir = LT; gesture(a, FRAME.habit, 4, 2, 4); await wait(4000); } }
    else if (a.id === 'engineer') { await go(a, 34, 205, { dir: LT }); if (ok()) { gesture(a, FRAME.work, 2, 5, 3); await wait(3000); } }
    else if (a.id === 'designer') { await go(a, 86, 148, { dir: RT }); if (ok()) { gesture(a, FRAME.habit, 4, 3, 4); await wait(4200); } }
    if (ok()) await toDesk(a);
  }

  // ---------- hands on the game ----------
  const held = new Set(); const KEYS = { ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r' };
  const busyEl = (t) => t && t.closest && t.closest('input,textarea,select,button,a,[contenteditable],dialog,[role=dialog]');
  let near = null, hover = null, drag = null;
  const onKey = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || focusOn || !player.present || busyEl(e.target)) return;
    const k = KEYS[e.code]; if (k) { held.add(k); if (player.path) stop(player); attention = null; e.preventDefault(); return; }
    if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) { const n = near || nearest(40); if (n) { e.preventDefault(); emit('tap', { kind: n.kind, id: n.id }); } }
  };
  const onKeyUp = (e) => { const k = KEYS[e.code]; if (k) held.delete(k); }, onBlur = () => held.clear();
  const toWorld = (e) => { const r = canvas.getBoundingClientRect(); return [((e.clientX - r.left) * (vw / r.width) - ox) / cam.s, ((e.clientY - r.top) * (vh / r.height) - oy) / cam.s]; };
  function hit(x, y) {
    let best = null; for (const a of team) if (a.present && a.alpha > 0.5 && x > a.x - 13 && x < a.x + 13 && y > a.y - 40 && y < a.y + 4 && (!best || a.y > best.y)) best = a;
    if (best) return { kind: 'person', id: best.id };
    for (const id in SPOTS) { const b = SPOTS[id].box; if (x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3]) return { kind: 'spot', id }; }
    for (const a of team) if (a.desk && a.present && Math.abs(x - a.desk.seat[0]) < 34 && y > a.desk.seat[1] - 8 && y < a.desk.seat[1] + 22) return { kind: 'person', id: a.id };
    return { kind: 'floor', id: null };
  }
  function nearest(r) {
    let b = null, bd = r; for (let i = 0; i < team.length; i++) { const a = team[i]; if (!a.present) continue; const d = Math.hypot(a.x - player.x, (a.y - player.y) * 0.9) - (a.atDesk ? 4 : 0); if (d < bd) { bd = d; b = a.near || (a.near = { kind: 'person', id: a.id, a }); } }
    if (b) return b; for (const n of NEAR) if (Math.hypot(SPOTS[n.id].at[0] - player.x, SPOTS[n.id].at[1] - player.y) < n.r) return n; return null;
  }
  const NEAR = [{ kind: 'spot', id: 'whiteboard', r: 26 }];
  const stroll = (x, y) => { if (player.present && !focusOn) { attention = null; go(player, x, Math.max(y, 82)); } };
  const onDown = (e) => { if (e.button) return; const [x, y] = toWorld(e), h = hit(x, y); drag = { h, x: e.clientX, y: e.clientY, moved: false, at: now }; if (h.kind === 'floor') stroll(x, y); canvas.setPointerCapture?.(e.pointerId); };
  const onMove = (e) => {
    const [x, y] = toWorld(e); if (!drag) { const h = e.pointerType === 'mouse' ? hit(x, y) : null; hover = h && h.kind === 'person' ? byId[h.id] : null; canvas.style.cursor = h && h.kind !== 'floor' ? 'pointer' : 'default'; return; }
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 12) drag.moved = true; if (drag.h.kind === 'floor' && drag.moved && now - drag.at > 0.14) { drag.at = now; stroll(x, y); }
  };
  const onUp = () => { const d = drag; drag = null; if (!d || (d.moved && d.h.kind !== 'floor')) return; if (d.h.kind === 'spot') stroll(...SPOTS[d.h.id].at); if (!(d.moved && d.h.kind === 'floor')) emit('tap', { kind: d.h.kind, id: d.h.id }); };
  const onCancel = () => { drag = null; };
  canvas.style.touchAction = 'none'; canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onCancel);
  addEventListener('keydown', onKey); addEventListener('keyup', onKeyUp); addEventListener('blur', onBlur);
  const ro = new ResizeObserver(resize); ro.observe(canvas); resize();

  // ---------- one step ----------
  function stepPlayer(dt) {
    if (!held.size || focusOn || !player.present) return; let dx = (held.has('r') ? 1 : 0) - (held.has('l') ? 1 : 0), dy = (held.has('d') ? 1 : 0) - (held.has('u') ? 1 : 0); if (!dx && !dy) { player.moving = false; return; }
    if (dx && dy) { dx *= 0.7071; dy *= 0.7071; } const v = player.speed * dt, nx = player.x + dx * v, ny = player.y + dy * v; let m = false;
    if (dx && !blocked(nx, player.y)) { player.x = nx; m = true; } if (dy && !blocked(player.x, ny)) { player.y = ny; m = true; }
    player.dir = Math.abs(dx) >= Math.abs(dy) && dx ? (dx > 0 ? RT : LT) : dy > 0 ? D : U; player.moving = m; if (m) player.walkT += dt * 8;
  }
  function step(dt) {
    for (let i = timers.length - 1; i >= 0; i--) if (timers[i].at <= now) { const t = timers[i]; timers[i] = timers[timers.length - 1]; timers.pop(); t.res(); }
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i]; if (a.present && !a.hidden && a.alpha < 1) a.alpha = Math.min(1, a.alpha + dt * 4);
      if (a.path) {
        a.moving = true; let left = a.runs * dt; a.walkT += dt * a.runs * 0.115;
        while (left > 0 && a.path) {
          const tx = a.path[a.pi], ty = a.path[a.pi + 1], dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy);
          if (d > 1) { const h = Math.abs(dx), v = Math.abs(dy); if (h > v * 1.15) a.dir = dx > 0 ? RT : LT; else if (v > h * 1.15) a.dir = dy > 0 ? D : U; }
          if (d <= left) { a.x = tx; a.y = ty; left -= d; a.pi += 2; if (a.pi >= a.path.length) { a.path = null; a.moving = false; if (a.endDir >= 0) a.dir = a.endDir; const f = a.done; a.done = null; if (f) f(true); break; } }
          else { a.x += (dx / d) * left; a.y += (dy / d) * left; left = 0; }
        }
      } else if (a !== player) a.moving = false;
      if (a.gest >= 0 && now > a.gestUntil) a.gest = -1; if (a.bub && now > a.bubUntil) a.bub = null; a.base = a.y;
    }
    stepPlayer(dt); if (!held.size && !player.path) player.moving = false;
    near = player.present && !focusOn ? nearest(34) : null;
    door += ((doorN > 0 ? 1 : 0) - door) * Math.min(1, dt * 10); if (door < 0.01) door = 0;
    if (gathered && !notes.length && now - inkT > 1.1 && !team[0]?.moving) { inkT = now; if (inked >= boardInk.length) { inked = 0; board.clearRect(0, 0, BOARD.w, BOARD.h); } const k = boardInk[inked++]; if (k[0] === 'l') L(board, k[1], k[2], k[3], k[4], k[5]); else { R(board, k[1], k[2], k[3], k[4], k[5]); R(board, k[1] + 1, k[2] + 1, k[3] - 2, k[4] - 2, '#f3f2ea'); R(board, k[1] + 3, k[2] + 3, k[3] - 7, 1, k[5]); } }
    for (let i = 1; i < order.length; i++) { const o = order[i]; let j = i - 1; while (j >= 0 && order[j].base > o.base) { order[j + 1] = order[j]; j--; } order[j + 1] = o; }
  }

  // ---------- one picture ----------
  const put = (c, x, y, w, h) => { const s = cam.s, X = Math.round(ox + x * s), Y = Math.round(oy + y * s); if (X > vw || Y > vh || X + w * s < 0 || Y + h * s < 0) return; ctx.drawImage(c, X, Y, Math.round(w * s), Math.round(h * s)); };
  const fill = (x, y, w, h, c) => { const s = cam.s; ctx.fillStyle = c; ctx.fillRect(Math.round(ox + x * s), Math.round(oy + y * s), Math.ceil(w * s), Math.ceil(h * s)); };
  // Only the part of a big layer that is on screen. dx,dy: where its corner sits in the room.
  function layer(c, dx, dy) {
    const s = cam.s, x0 = clamp(Math.floor(-ox / s - dx), 0, c.width), y0 = clamp(Math.floor(-oy / s - dy), 0, c.height), x1 = clamp(Math.ceil((vw - ox) / s - dx), 0, c.width), y1 = clamp(Math.ceil((vh - oy) / s - dy), 0, c.height);
    if (x1 <= x0 || y1 <= y0) return; const X = Math.round(ox + (dx + x0) * s), Y = Math.round(oy + (dy + y0) * s); ctx.drawImage(c, x0, y0, x1 - x0, y1 - y0, X, Y, Math.round(ox + (dx + x1) * s) - X, Math.round(oy + (dy + y1) * s) - Y);
  }
  function frameOf(a) {
    if (a.moving) return (a.carry ? FRAME.carry : FRAME.walk) + (Math.floor(a.walkT) & 3);
    if (a.carry) return FRAME.carry + 1; if (a.mood === 'working' && a.atDesk) return FRAME.work + (Math.floor(now * 7 + a.phase) % 5 < 3 ? Math.floor(now * 7 + a.phase) & 1 : 0);
    if (a.bub && now < a.bubUntil - 0.5) return Math.floor(now * 7) & 1 ? FRAME.talk : FRAME.idle;
    if (a.gest >= 0) return a.gest + (a.gestN > 1 ? Math.floor((now + a.phase) * a.gestFps) % a.gestN : 0);
    if (reducedMotion) return FRAME.idle; const k = (now + a.phase * 2) % 4.3; return k < 0.13 ? FRAME.blink : Math.floor((now + a.phase) * 1.1) & 1 ? FRAME.breath : FRAME.idle;
  }
  const hop = (a) => { const t = now - a.hop; return a.mood === 'proud' && t < 1.2 && !reducedMotion ? Math.abs(Math.sin(t * 7.8)) * 5 * (1 - t / 1.2) : 0; };
  function drawActor(a) {
    if (!a.present || a.alpha <= 0) return; const s = cam.s, f = frameOf(a), X = Math.round(ox + (a.x - FX) * s), Y = Math.round(oy + (a.y - FY - hop(a)) * s); if (X > vw || X + CW * s < 0) return;
    ctx.globalAlpha = a.alpha; put(shadow, a.x - 11, a.y - 5, 22, 8);
    if (a.carry && a.dir === U) put(a.carry, a.x - 10, a.y - 27, 20, 16);
    ctx.drawImage(a.sheet, f * CW, a.dir * CH, CW, CH, X, Y, Math.round(CW * s), Math.round(CH * s));
    if (a.carry && a.dir !== U) put(a.carry, a.x - 10 + (a.dir === RT ? 8 : a.dir === LT ? -8 : 0), a.y - 18, 20, 16); ctx.globalAlpha = 1;
  }
  function drawDoor() {
    const d = DOOR, w = Math.round(d.w - 24 * door); if (door) { fill(d.x, d.y, d.w, d.h, '#f2b866'); fill(d.x + 10, d.y + 6, d.w - 10, d.h - 6, '#ffd98c'); }
    fill(d.x, d.y, w, d.h, '#4b7f7a'); fill(d.x, d.y, 1, d.h, '#73a89c'); fill(d.x + w - 1, d.y, 1, d.h, '#2f5a5a'); const q = w / 32; fill(d.x + 5 * q, d.y + 6, 22 * q, 18, P.ink2); fill(d.x + 6 * q, d.y + 7, 20 * q, 16, door ? '#ffd98c' : '#8a7a68'); fill(d.x + 15 * q, d.y + 7, 2 * q, 16, P.ink2); fill(d.x + 5 * q, d.y + 31, 22 * q, 16, '#3f6d69'); fill(d.x + 5 * q, d.y + 31, 22 * q, 1, '#2f5a5a'); fill(d.x + 27 * q, d.y + 28, 2, 4, P.gold);
  }
  const inkC = [P.coral, P.gold, P.tealL, P.paper];
  // What each of them is doing right now, as in Smallville: their trade at the desk, the job's own emoji while working.
  const HABIT = { designer: '✏️', investor: '📈', engineer: '⌨️', marketer: '📱', storyteller: '🎬', expert: '📚' };
  const MOOD = { alert: '📌', done: '📦', proud: '✨', thinking: '💭', sorry: '😓' };
  const emojiOf = (a) => (a.mood === 'working' ? a.doing || '💻' : MOOD[a.mood] || (a.moving ? '🚶' : gathered ? '💬' : a.atDesk ? HABIT[a.id] : '☕'));

  function paint() {
    const g = ctx, calm = reducedMotion ? 0 : 1;
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = '#7cc46b'; g.fillRect(0, 0, vw, vh);
    layer(base, X0, Y0);
    // on the wall
    put(board.canvas, BOARD.x, BOARD.y, BOARD.w, BOARD.h); drawDoor();
    for (const n of notes) { const x = BOARD.x + n.x, y = BOARD.y + n.y; if (n.state === 'working' && (Math.floor(now * 2.5) & 1 || !calm)) fill(x + NOTE.w - 4, y + NOTE.h - 4, 2, 2, P.coral); else if (n.state === 'ready') fill(x + NOTE.w - 4, y + NOTE.h - 4 - (calm ? Math.abs(Math.sin(now * 4)) * 2 : 0), 3, 3, P.gold); }
    // ring under the player, and whoever they could talk to
    if (player.present && !focusOn) { g.globalAlpha = 0.34 * player.alpha; put(ring, player.x - 15, player.y - 8, 30, 14); g.globalAlpha = 1; }
    if (near && near.a) { g.globalAlpha = 0.75; put(ring, near.a.x - 15, near.a.y - 8, 30, 14); g.globalAlpha = 1; }
    for (let i = 0; i < order.length; i++) { const o = order[i]; if (o.kind === 1) drawActor(o); else put(o.c, o.x, o.y, o.w, o.h); }
    for (let i = 0; i < team.length && calm; i++) { // work in progress: bits of it fly up off the desk
      const a = team[i]; if (a.mood !== 'working' || !a.atDesk) continue;
      for (let j = 0; j < 7; j++) { const k = (now * 0.75 + j / 7 + a.phase) % 1, sd = ((j * 37 + Math.floor(now * 0.75 + j / 7 + a.phase) * 13) % 10) + (j & 1 ? 21 : -1); g.globalAlpha = 1 - k * k; const z = j % 3 === 0 ? 2 : 1; fill(Math.round(a.x - 15 + sd), Math.round(a.y - 9 - k * 30), z, z, j & 1 ? CAST[a.id]?.key || P.gold : inkC[(j + i) & 3]); }
    }
    g.globalAlpha = 1;
    overhead(g, calm);
  }
  const boxes = new Float32Array(64);
  function overhead(g, calm) {
    const s = cam.s, e = Math.round(11 * bs), lift = hop;
    g.font = `${e}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < team.length; i++) {
      const a = team[i]; if (!a.present || a.alpha < 1 || !a.tag) continue; const top = a.y - 50 - lift(a) - (a.id === 'investor' || a.id === 'storyteller' ? 2 : 0);
      g.globalAlpha = a === hover || a === near?.a || focusOn === a.id ? 1 : 0.88; put(a.tag, a.x - a.tag.width / 2, top, a.tag.width, a.tag.height); g.globalAlpha = 1;
      if (a.bub) continue; // speaking: the bubble says it
      const X = Math.round(ox + a.x * s), Y = Math.round(oy + top * s) - e + (a.mood === 'alert' ? -Math.abs(Math.sin(now * 4)) * 2 * bs * calm : 0), r = Math.round(e * 0.78);
      g.fillStyle = P.ink2; g.beginPath(); g.roundRect(X - r - bs, Y - r - bs, (r + bs) * 2, (r + bs) * 2, r); g.fill();
      g.fillStyle = P.white; g.beginPath(); g.roundRect(X - r, Y - r, r * 2, r * 2, r - bs); g.fill();
      g.fillText(emojiOf(a), X, Y + Math.round(e * 0.06));
    }
    if (near && !near.a) { const b = SPOTS[near.id].box, x = b[0] + b[2] / 2, y = b[1] - 6 - Math.abs(Math.sin(now * 4)) * 2 * calm; for (let i = 0; i < 4; i++) fill(x - 4 + i, Math.max(1, y) + i, 8 - i * 2, 1, P.gold); }
    let n = 0; const m = Math.round(8 * dpr); // speech, at its own fixed size, kept on screen
    talkers.sort((p, q) => q.bubAt - p.bubAt); // the newest is always readable; an older one that would lie under it waits
    for (let i = 0; i < talkers.length; i++) {
      const a = talkers[i], b = a.bub; if (!b || !a.present) continue; const hx = ox + a.x * s, hy = oy + (a.y - 52) * s; if (hx < -40 * s || hx > vw + 40 * s) continue;
      const w = b.w * bs, h = b.h * bs, pop = calm ? Math.max(0, 1 - (now - a.bubAt) * 8) : 0, hold = clamp((a.bubUntil - now) * 6, 0, 1), Y = Math.max(m, Math.round(hy - h - 5 * bs + pop * 4 * bs));
      let X = clamp(Math.round(hx - w / 2), m, Math.max(m, vw - w - m)); if (Y < 72 * dpr) X = Math.min(X, Math.max(m, vw - w - 72 * dpr)); // the logbook's corner stays clear
      let under = false; for (let j = 0; j < n; j++) { const k = j * 4; if (X < boxes[k] + boxes[k + 2] && X + w > boxes[k] && Y < boxes[k + 1] + boxes[k + 3] && Y + h + 5 * bs > boxes[k + 1]) under = true; } if (under) continue;
      const k = n++ * 4; boxes[k] = X; boxes[k + 1] = Y; boxes[k + 2] = w; boxes[k + 3] = h;
      g.globalAlpha = hold * (1 - pop * 0.7); g.drawImage(b.c, X, Y, b.c.width * bs, b.c.height * bs); const tx = clamp(Math.round(hx - 4 * bs), X + 4 * bs, X + w - 13 * bs); g.drawImage(tail(), tx, Y + h - 2 * bs, 9 * bs, 6 * bs); g.globalAlpha = 1;
    }
  }

  // ---------- run ----------
  function tick(ms) {
    if (dead) return; raf = requestAnimationFrame(tick); const dt = Math.min(0.05, last ? (ms - last) / 1000 : 0.016); last = ms; now += dt;
    if (!vw || !vh) return; step(dt); aim(dt); paint();
  }
  raf = requestAnimationFrame(tick); for (const a of team) live(a);

  const world = {
    on(name, f) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(f); return () => listeners.get(name).delete(f); },
    arrive, gather, disperse, approach, setMood, say, setBoard, movePlayerTo, focus, settle, view,
    destroy() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('keydown', onKey); removeEventListener('keyup', onKeyUp); removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onCancel);
      for (const a of actors) stop(a); for (const t of timers.splice(0)) t.res(); listeners.clear();
    },
    debug() {
      if (!probe) return null; const css = (x, y) => ({ x: Math.round((ox + x * cam.s) / dpr), y: Math.round((oy + y * cam.s) / dpr) }), o = { scale: cam.s, unit, focus: focusOn, people: {}, spots: {}, board: notes.map((n) => n.id) };
      for (const a of actors) o.people[a.id] = { x: Math.round(a.x), y: Math.round(a.y), present: a.present, mood: a.mood, emoji: a === player ? null : emojiOf(a), moving: a.moving, atDesk: a.atDesk, carrying: !!a.carry, saying: !!a.bub, tap: css(a.x, a.y - 22) };
      for (const id in SPOTS) { const b = SPOTS[id].box; o.spots[id] = { tap: css(b[0] + b[2] / 2, b[1] + b[3] / 2) }; }
      return o;
    },
  };
  return world;
}
