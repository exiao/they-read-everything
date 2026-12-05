// The studio, alive. createWorld(canvas, {people, reducedMotion}) → World.
import { P, mk, R, E, L, M, outline, pool, bubble, tail, text, textWidth, clean } from './art.js';
import { atlas, CAST, FRAME, CW, CH, FX, FY, D, U, RT, LT } from './people.js';
import * as room from './room.js';
import { route, blocked, nearestFree } from './nav.js';

const { RW, RH, X0, Y0, BW, BH, DESKS, SPOTS, SLOTS, WIN, BOARD, FILM, DOOR } = room;
const IN = [30, 80]; // just inside the door
const PLAYER_HOME = [296, 214];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const ICON = {
  alert: ['...##...', '...##...', '...##...', '...##...', '........', '...##...'], done: ['......##', '.....##.', '##..##..', '.####...', '..##....', '........'],
  proud: ['...##...', '...##...', '########', '.######.', '.##..##.', '........'], sorry: ['...#....', '..###...', '.#####..', '.#####..', '..###...', '........'],
};
const ICON_C = { alert: P.coral, done: P.teal, proud: P.amber, sorry: P.blue };
function badge(kind) {
  const g = mk(14, 16); R(g, 1, 0, 12, 12, P.ink); R(g, 0, 1, 14, 10, P.ink); R(g, 1, 1, 12, 10, P.paper); R(g, 5, 12, 4, 1, P.ink); R(g, 6, 13, 2, 1, P.ink); R(g, 6, 11, 2, 2, P.paper);
  if (ICON[kind]) M(g, 3, 3, ICON[kind], { '#': ICON_C[kind] });
  return g.canvas;
}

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
  const base = room.paintBase().canvas, sky = mk(BW, 64 - Y0), cityDay = room.paintCity(false), cityNight = room.paintCity(true);
  const clouds = [0, 1, 2].map(room.cloud), light = mk(BW, BH), haze = room.beam();
  const halo = pool(32, 32, '#ffb35c', 8, 2), haloCool = pool(32, 32, '#57d6c8', 8, 2), spark = pool(8, 8, '#ffe7a8', 4, 1.4);
  const badges = {}; for (const k of ['alert', 'working', 'done', 'proud', 'thinking', 'sorry']) badges[k] = badge(k);
  const shadow = (() => { const g = mk(22, 8); E(g, 11, 4, 11, 4, 'rgba(36,16,40,.30)'); E(g, 11, 4, 8, 3, 'rgba(36,16,40,.22)'); return g.canvas; })();
  const ring = (() => { const g = mk(30, 14); E(g, 15, 7, 15, 7, '#fff3cf'); g.globalCompositeOperation = 'destination-out'; E(g, 15, 7, 13, 5.4, '#000'); return g.canvas; })();
  const string = (() => { const g = mk(RW, 14); for (let i = 1; i < room.BULBS.length; i++) L(g, room.BULBS[i - 1][0], room.BULBS[i - 1][1], room.BULBS[i][0], room.BULBS[i][1], P.ink2); for (const [x, y] of room.BULBS) { R(g, x - 1, y + 1, 3, 1, P.ink2); R(g, x - 1, y + 2, 3, 3, P.gold); R(g, x, y + 2, 1, 2, P.glow); } return g.canvas; })();
  const stringGlow = (() => { const g = mk(RW + 60, 70), b = pool(26, 24, '#7a3f1c', 10, 2.2); g.globalCompositeOperation = 'lighter'; for (const [x, y] of room.BULBS) g.drawImage(b, x + 4, y + 4); return g.canvas; })();
  const cat = [0, 1, 2].map((k) => { // asleep, breathing in, one ear up
    const g = mk(26, 16, true), up = k === 1 ? 3 : 4, m = { a: '#e9a25a', b: '#bd6b35', l: '#f7c98a', e: P.ink, p: P.pink, w: P.paper };
    E(g, 16, up + 6, 8.5, 6, m.a); R(g, 3, 13, 19, 2, m.a); for (const x of [13, 16, 19]) { R(g, x, up, 1, 4, m.b); R(g, x + 1, up + 1, 1, 2, m.b); } E(g, 16, up + 2, 4, 1, m.l);
    M(g, 1, 4, k === 2 ? ['.b.....b..', 'bpb...bpb.', 'baabbbaab.', 'aaaabaaaa.', 'aeaaaaaea.', 'aeaaaaaea.', 'aawwpwwaa.', '.awwwwwa..'] : ['..........', 'bb.....bb.', 'bpabbbapb.', 'aaaabaaaa.', 'aaaaaaaaa.', 'aeeaaaeea.', 'aawwpwwaa.', '.awwwwwa..'], m);
    L(g, 23, 10, 22, 13, m.b, 2); L(g, 21, 13, 11, 13, m.b, 1, 2); R(g, 9, 13, 3, 2, m.w); outline(g, 0, 0, 26, 16, 0.6); return g.canvas;
  });
  const board = mk(BOARD.w, BOARD.h); // what the team scribbles
  const boardInk = []; { const c = [P.navyL, P.coral, P.teal]; for (let i = 0; i < 3; i++) { boardInk.push(['r', 4 + i * 24, 4, 16, 10, c[i]]); if (i) boardInk.push(['l', 21 + (i - 1) * 24, 9, 27 + (i - 1) * 24, 9, P.ink2]); } for (let i = 0; i < 4; i++) boardInk.push(['l', 6, 20 + i * 4, 18 + ((i * 11) % 14), 20 + i * 4, i & 1 ? P.metalD : P.ink2]); boardInk.push(['l', 40, 36, 40, 20, P.ink2], ['l', 40, 36, 68, 36, P.ink2], ['l', 42, 34, 49, 30, P.coral], ['l', 49, 30, 55, 31, P.coral], ['l', 55, 31, 66, 21, P.coral], ['r', 60, 17, 11, 8, P.coral]); }
  let inked = 0, inkT = 0;

  // ---------- people ----------
  const actors = [], byId = {};
  for (const p of [...people, { id: 'player', name: '', role: '' }]) {
    const d = DESKS[p.id], a = {
      id: p.id, name: clean(p.name), x: IN[0], y: IN[1], dir: D, path: null, pi: 0, speed: p.id === 'player' ? 84 : 50, done: null, walkT: 0, moving: false,
      present: false, alpha: 0, mood: 'idle', tok: 0, owned: false, holdUntil: 0, gest: -1, gestN: 0, gestFps: 0, gestUntil: 0, phase: actors.length * 1.37, bub: null, bubUntil: 0, bubAt: 0,
      carry: null, desk: d, atDesk: false, sheet: atlas(p.id), hop: 0, kind: 1, base: 0, tag: null, lamp: null, hidden: false, near: null, runs: 0, endDir: -1,
    };
    if (a.name) { const w = textWidth(a.name), g = mk(w + 8, 11); R(g, 1, 0, w + 6, 11, P.ink); R(g, 0, 1, w + 8, 9, P.ink); text(g, 4, 2, a.name, P.paper); a.tag = g.canvas; }
    a.lamp = room.LIGHTS.find((l) => l.who === p.id) || null;
    actors.push(a); byId[p.id] = a;
  }
  const player = byId.player, team = actors.filter((a) => a !== player);
  const kitty = { id: 'cat', x: 243, y: 212, present: true, bub: null, bubUntil: 0, bubAt: 0, find: false }, talkers = [...actors, kitty]; // it sleeps on the rug and can say something
  const lamps = room.LIGHTS; for (const l of lamps) { l.on = 0; l.goal = 0; }

  // things sorted by the line where they touch the floor
  const draws = room.furniture().map((f) => ({ ...f, kind: 0 }));
  draws.push(...actors, { kind: 4, base: 181, x: 232, y: 168 });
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
    if (ok) { a.atDesk = true; a.carry = null; if (a.lamp) a.lamp.goal = 1; }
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
  let doorN = 0, door = 0, lightsOn = false, nextIn = 0, sign = null;
  const setLights = (on) => { lightsOn = on; for (const l of lamps) if (!l.who) l.goal = on ? 1 : 0; else l.goal = on && byId[l.who]?.present ? 1 : 0; };
  async function enter(a) {
    if (a.present) return;
    a.present = true; a.alpha = 0; a.x = IN[0]; a.y = IN[1] - 4; a.dir = D;
    const slot = Math.max(now, nextIn); nextIn = slot + 0.55; a.hidden = true;
    if (slot > now) await wait((slot - now) * 1000);
    doorN++; await wait(reducedMotion ? 0 : 260); a.hidden = false; a.alpha = 0.01; wait(900).then(() => doorN--);
  }
  async function bringPlayer() {
    if (player.present) return; await enter(player); setLights(true);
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
    setLights(true); player.present = true; player.alpha = 1; player.hidden = false; [player.x, player.y] = PLAYER_HOME; stop(player);
    for (const a of team) { stop(a); a.tok++; a.owned = false; a.present = true; a.hidden = false; a.alpha = 1; if (a.desk) { [a.x, a.y] = a.desk.seat; a.atDesk = true; } a.dir = D; if (a.lamp) a.lamp.goal = 1; }
    for (const l of lamps) l.on = l.goal; attention = null; cam.jump = true; dirty = true;
  }

  // ---------- the camera ----------
  const cam = { x: 272, y: 121, s: 0, ax: 0.5, ay: 0.5, jump: true };
  let vw = 0, vh = 0, dpr = 1, unit = 4, bs = 4, focusOn = null, inset = null, attention = null, attUntil = 0, ox = 0, oy = 0;
  const look = (t, s = 6) => { attention = t; attUntil = now + s; };
  function resize() {
    dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight; vw = Math.round(w * dpr); vh = Math.round(h * dpr);
    if (canvas.width !== vw) canvas.width = vw; if (canvas.height !== vh) canvas.height = vh;
    ctx.imageSmoothingEnabled = false; unit = Math.max(1, Math.ceil(1.5 * dpr), Math.round(vh / (vh > vw ? 422 : 352))); bs = Math.max(1, Math.round(2 * dpr)); cam.jump = true;
  }
  const portrait = () => vh > vw;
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
      const t = attention && now < attUntil ? attention : player.present ? player : null;
      if (wide < RW + 20) tx = clamp(t ? t.x : 272, wide / 2 - 14, RW + 14 - wide / 2);
      ty = tall > 330 ? (portrait() ? Math.max(RH + 20 - tall / 2, 121) : 148) : clamp((t ? t.y : 170) - 14, tall / 2 - 16, RH + 14 - tall / 2);
    }
    const k = cam.jump || reducedMotion ? 1 : 1 - Math.exp(-dt * (focusOn ? 4.5 : attention ? 3.2 : 5)); cam.jump = false;
    cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.s = cam.s ? cam.s + (ts - cam.s) * k : ts; cam.ax += (ax - cam.ax) * k; cam.ay += (ay - cam.ay) * k;
    if (Math.abs(cam.s - ts) < 0.03) cam.s = ts;
    ox = Math.round(vw * cam.ax - cam.x * cam.s); oy = Math.round(vh * cam.ay - cam.y * cam.s);
  }

  // ---------- light ----------
  let day = 0, dayGoal = 0, daySet = false, tone = room.daylight(0), dirty = true, lastLight = -1, skyAt = -1;
  function relight() {
    if (dirty && now - lastLight > 0.05) {
      tone = room.daylight(day); if (Math.abs(day - skyAt) > 0.004 || skyAt < 0) { room.paintSky(sky, day, tone); skyAt = day; }
      room.lightMap(light, day, tone, lamps);
      for (const s of shown) if (s.glow) { light.globalAlpha = 0.9; R(light, s.x, s.y, s.w, s.h, '#ffffff'); } light.globalAlpha = 1;
      lastLight = now; dirty = false;
    }
  }

  // ---------- made things ----------
  const pics = new Map(); // work id → { key, img }
  let shown = [], firstWork = true, keptIds = new Set(), things = [];
  const isUrl = (t) => typeof t === 'string' && /^(data:|blob:|https?:|\/|\.)/.test(t);
  function picture(thumb, then) { // → an image now, or later through then()
    if (!thumb) return null; if (typeof thumb !== 'string') return thumb.canvas || thumb; if (!isUrl(thumb)) return null;
    const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => !dead && then(im); im.src = thumb; return null;
  }
  function shrink(src, w, h, format) { // any picture, at the room's resolution
    if (!src) return room.stand(format, w, h); const sw = src.naturalWidth || src.videoWidth || src.width, sh = src.naturalHeight || src.videoHeight || src.height; if (!sw || !sh) return room.stand(format, w, h);
    const k = Math.max(w / sw, h / sh), cw = w / k, ch = h / k; let g = mk(w * 4, h * 4); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(src, (sw - cw) / 2, 0, cw, ch, 0, 0, w * 4, h * 4);
    const o = mk(w, h); o.imageSmoothingEnabled = true; o.imageSmoothingQuality = 'high'; o.drawImage(g.canvas, 0, 0, w, h); return o.canvas;
  }
  function setWork(list = []) {
    const ready = list.filter((w) => !w.state || w.state === 'ready'), kept = ready.filter((w) => w.kept), slots = { words: [], labels: [], page: [], world: [], film: [], game: [] };
    const place = { words: 'words', labels: 'labels', page: 'page', motion: 'page', world: 'world', film: 'film', game: 'game' };
    for (const w of kept) (slots[place[w.format]] || slots.page).push(w);
    const extra = slots.game.splice(0, Math.max(0, slots.game.length - 1)); slots.world = [...extra, ...slots.world];
    const next = [], before = keptIds; keptIds = new Set(kept.map((w) => w.id));
    const add = (w, x, y, pw, ph, opt) => {
      const s = { id: w.id, x, y, w: pw, h: ph, c: null, born: !firstWork && !before.has(w.id) ? now : -9, ...opt };
      const draw = (src) => { const pic = shrink(src, opt.pw || pw, opt.ph || ph, w.format); s.c = opt.dome ? room.dome(pic, P.leaf) : opt.frame ? frame(pic) : pic; dirty = true; };
      const old = pics.get(w.id); if (old && old.key === w.thumb && old.img) draw(old.img);
      else { const rec = { key: w.thumb, img: null }; pics.set(w.id, rec); rec.img = picture(w.thumb, (im) => { rec.img = im; draw(im); }); draw(rec.img); }
      next.push(s);
    };
    const frame = (pic) => { const g = mk(pic.width + 4, pic.height + 4); R(g, 0, 0, pic.width + 4, pic.height + 4, P.ink); R(g, 0, 0, pic.width + 3, pic.height + 3, P.woodH); R(g, 1, 1, pic.width + 2, pic.height + 2, P.woodD); g.drawImage(pic, 2, 2); return g.canvas; };
    for (const k of ['words', 'labels']) slots[k].slice(-SLOTS[k].length).forEach((w, i) => { const [x, y, a, b] = SLOTS[k][i]; add(w, x, y, a, b, { frame: true, pw: a - 4, ph: b - 4 }); });
    slots.page.slice(-2).forEach((w, i) => { const [x, y, a, b] = SLOTS.page[i]; add(w, x + 2, y + 2, a - 4, b - 4, { glow: true }); });
    slots.film.slice(-1).forEach((w) => add(w, FILM.x + 2, FILM.y + 2, FILM.w - 4, FILM.h - 4, { glow: true, film: true }));
    slots.game.slice(-1).forEach((w) => add(w, 180, 54, 17, 14, { glow: true, obj: true, base: 98.5 }));
    slots.world.slice(-4).forEach((w, i) => add(w, SLOTS.world[i][0], room.SHELF_Y - 29, 24, 30, { dome: true, obj: true, base: 92.5, pw: 18, ph: 17 }));
    // finished but not judged yet: it waits on the maker's desk
    const wait_ = {}; for (const w of ready) if (!w.kept && DESKS[w.who]) wait_[w.who] = w;
    for (const who in wait_) { const w = wait_[who], d = DESKS[who]; add(w, d.seat[0] + (who === 'storyteller' ? 14 : 16), d.seat[1] - 14, 20, 16, { frame: true, pw: 16, ph: 12, obj: true, base: d.seat[1] + 24, waiting: true }); }
    shown = next; things = next.filter((s) => s.obj).map((s) => ({ kind: 2, base: s.base, s })); order = [...draws, ...things]; firstWork = false; dirty = true;
  }

  // ---------- what the game asks for ----------
  const stillAt = (a, t) => a.tok === t && !dead;
  async function ready(id) { const a = byId[id]; if (!a) return null; if (!a.present) { await bringPlayer(); if (a !== player) await enter(a); } return a; }
  async function gather() {
    gathered = true; look({ x: 389, y: 110 }, 1e9); inked = 0; board.clearRect(0, 0, BOARD.w, BOARD.h); await bringPlayer();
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
  function hold(id, thumb) { const a = byId[id]; if (!a) return; if (thumb) lift(a, thumb); else a.carry = null; }
  function lift(a, thumb) { // put a thing in someone's hands
    const f = typeof thumb === 'string' && !isUrl(thumb) ? thumb : thumb?.format || 'page'; if (thumb && thumb.thumb !== undefined) thumb = thumb.thumb;
    const set = (src) => { const pic = shrink(src, 16, 12, f), g = mk(20, 16); R(g, 0, 0, 20, 16, P.ink); R(g, 1, 1, 18, 14, P.white); g.drawImage(pic, 2, 2); a.carry = g.canvas; }; set(picture(thumb, (im) => a.carry && set(im)));
  }
  async function handOff(fromId, toId, thumb) {
    const a = await ready(fromId), b = await ready(toId); if (!a || !b || a === b) return; const t = take(a), tb = b === player ? -1 : take(b);
    lift(a, thumb); if (portrait()) look(a, 12); if (b !== player && !b.atDesk) stop(b);
    let x, y, d; for (let i = 0; i < 3; i++) { [x, y, d] = beside(b, a); if (await go(a, x, y, { dir: d, speed: a === player ? 130 : 84 }) || a !== player) break; } if (!stillAt(a, t)) { a.carry = null; return; }
    face(a, b.x, b.y); face(b, a.x, a.y); await wait(260); b.carry = a.carry; a.carry = null; burst(b.x, b.y - 22); gesture(a, FRAME.proud, 1, 1, 0.7); await wait(700); attention = null;
    if (b !== player) { if (b.tok === tb) { if (b.atDesk) wait(1600).then(() => { b.carry = null; b.dir = D; }); else toDesk(b); free(b, 4); } } else wait(1200).then(() => { player.carry = null; });
    if (stillAt(a, t)) { if (a.mood === 'working') a.mood = 'idle'; free(a, 0.6); }
  }
  function setMood(id, mood) {
    const a = byId[id]; if (!a) return; a.mood = mood; a.gest = -1;
    if (mood === 'working') { if (a.lamp) a.lamp.goal = 1; const t = take(a); (async () => { if (!a.present) { await bringPlayer(); await enter(a); } if (stillAt(a, t) && !a.atDesk) await toDesk(a, 62); })(); }
    else if (mood === 'proud') { a.hop = now; gesture(a, FRAME.proud, 1, 1, 1.5); } else if (mood === 'sorry') gesture(a, FRAME.sorry, 1, 1, 2.6); else if (mood === 'thinking') gesture(a, FRAME.think, 1, 1, 1e9);
    if (mood !== 'working' && a.owned && a.holdUntil === Infinity && focusOn !== id && !gathered) free(a, 6);
  }
  function say(id, str, { ms } = {}) { const a = byId[id] || (id === 'cat' ? kitty : null); if (!a) return; if (!str) { a.bub = null; return; } a.bub = bubble(str); a.bubAt = now; a.bubUntil = now + (ms || 1400 + Math.min(60, String(str).length) * 60) / 1000; }
  let chatN = 0;
  async function chat(ida, idb, lines = []) {
    const a = await ready(ida), b = await ready(idb); if (!a || !b || a === b) return; const n = ++chatN, ta = a === player ? 0 : take(a), tb = b === player ? 0 : take(b), on = () => !dead && n === chatN && (a === player || a.tok === ta) && (b === player || b.tok === tb);
    if (Math.hypot(a.x - b.x, a.y - b.y) > 46 && !gathered) { const [x, y, d] = beside(b, a); await go(a, x, y, { dir: d }); }
    if (on()) { face(a, b.x, b.y); if (!b.atDesk) face(b, a.x, a.y); }
    for (let i = 0; i < lines.length && on(); i++) { const l = lines[i], who = l.who || (i & 1 ? idb : ida), s = l.text ?? l, ms = 1500 + Math.min(60, s.length) * 55; say(who, s, { ms }); await wait(ms + 250); }
    if (a !== player && a.tok === ta) free(a, 1); if (b !== player && b.tok === tb) free(b, 1.5);
  }
  async function movePlayerTo(id) {
    await bringPlayer(); const a = byId[id]; let x, y, d = -1;
    if (a && a !== player) { if (!a.present) return; if (a.mood === 'working' && a.desk) [x, y, d] = [a.desk.front[0], a.desk.front[1], U]; else { a.holdUntil = Math.max(a.holdUntil, now + 12); if (!a.owned) take(a); free(a, 12); if (!a.atDesk) stop(a); [x, y, d] = beside(a, player); } }
    else if (SPOTS[id]) { [x, y] = SPOTS[id].at; d = SPOTS[id].box[1] > 100 ? D : U; if (id === 'coffee') d = U; if (id === 'cat') { d = LT; catUp = now; burst(246, 168); } }
    else { const s = shown.find((q) => q.id === id); if (!s) return; if (s.waiting) { const who = team.find((q) => q.desk && Math.hypot(q.desk.seat[0] - s.x, q.desk.seat[1] - s.y) < 40); [x, y] = who ? who.desk.front : [s.x, s.y + 40]; } else { x = s.x + s.w / 2; y = s.y > 40 || s.obj ? 104 : 88; } d = U; }
    attention = null; if (Math.hypot(player.x - x, player.y - y) > 3) await go(player, x, y, { dir: d, speed: 126 }); if (a) { face(player, a.x, a.y); if (a.mood !== 'working') face(a, player.x, player.y); }
  }
  function focus(id, opt = {}) {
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
    const thing = shown.find((s) => x >= s.x - 3 && x <= s.x + s.w + 3 && y >= s.y - 3 && y <= s.y + s.h + 3); // whichever of the two stands in front
    if (best && !(thing?.obj && thing.base > best.y)) return { kind: 'person', id: best.id }; if (thing) return { kind: 'work', id: thing.id };
    for (const id in SPOTS) { const b = SPOTS[id].box; if (x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3]) return { kind: 'spot', id }; }
    for (const a of team) if (a.desk && a.present && Math.abs(x - a.desk.seat[0]) < 34 && y > a.desk.seat[1] - 8 && y < a.desk.seat[1] + 22) return { kind: 'person', id: a.id };
    return { kind: 'floor', id: null };
  }
  function nearest(r) {
    let b = null, bd = r; for (let i = 0; i < team.length; i++) { const a = team[i]; if (!a.present) continue; const d = Math.hypot(a.x - player.x, (a.y - player.y) * 0.9) - (a.atDesk ? 4 : 0); if (d < bd) { bd = d; b = a.near || (a.near = { kind: 'person', id: a.id, a }); } }
    if (b) return b; for (let i = 0; i < shown.length; i++) { const s = shown[i], d = Math.hypot(s.x + s.w / 2 - player.x, s.y + s.h - player.y + 20); if (d < bd) { bd = d; b = s.near || (s.near = { kind: 'work', id: s.id, s }); } }
    if (b) return b; if (Math.hypot(SPOTS.door.at[0] - player.x, SPOTS.door.at[1] - player.y) < 20) return DOORNEAR; if (Math.hypot(SPOTS.cat.at[0] - player.x, SPOTS.cat.at[1] - player.y) < 26) return CATNEAR; return null;
  }
  const DOORNEAR = { kind: 'spot', id: 'door' }, CATNEAR = { kind: 'spot', id: 'cat' };
  let catUp = -9; const stroll = (x, y) => { if (player.present && !focusOn) { attention = null; go(player, x, Math.max(y, 82)); } };
  const onDown = (e) => { if (e.button) return; const [x, y] = toWorld(e), h = hit(x, y); drag = { h, x: e.clientX, y: e.clientY, moved: false, at: now }; if (h.kind === 'floor') stroll(x, y); canvas.setPointerCapture?.(e.pointerId); };
  const onMove = (e) => {
    const [x, y] = toWorld(e); if (!drag) { const h = e.pointerType === 'mouse' ? hit(x, y) : null; hover = h && h.kind === 'person' ? byId[h.id] : null; canvas.style.cursor = h && h.kind !== 'floor' ? 'pointer' : 'default'; return; }
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 12) drag.moved = true; if (drag.h.kind === 'floor' && drag.moved && now - drag.at > 0.14) { drag.at = now; stroll(x, y); }
  };
  const onUp = () => { const d = drag; drag = null; if (!d || (d.moved && d.h.kind !== 'floor')) return; if (d.h.id === 'cat') { catUp = now; burst(246, 168); say('cat', pick(['Mrrp.', 'Prrr.', 'Mrow?']), { ms: 1600 }); stroll(...SPOTS.cat.at); } else if (d.h.kind === 'spot') stroll(...SPOTS[d.h.id].at); if (!(d.moved && d.h.kind === 'floor')) emit('tap', { kind: d.h.kind, id: d.h.id }); };
  const onCancel = () => { drag = null; };
  canvas.style.touchAction = 'none'; canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onCancel);
  addEventListener('keydown', onKey); addEventListener('keyup', onKeyUp); addEventListener('blur', onBlur);
  const ro = new ResizeObserver(resize); ro.observe(canvas); resize();

  // ---------- one step ----------
  const bursts = Array.from({ length: 6 }, () => ({ x: 0, y: 0, at: -9 })); let bi = 0;
  const burst = (x, y) => { const b = bursts[bi++ % bursts.length]; b.x = x; b.y = y; b.at = now; };
  function stepPlayer(dt) {
    if (!held.size || focusOn || !player.present) return; let dx = (held.has('r') ? 1 : 0) - (held.has('l') ? 1 : 0), dy = (held.has('d') ? 1 : 0) - (held.has('u') ? 1 : 0); if (!dx && !dy) { player.moving = false; return; }
    if (dx && dy) { dx *= 0.7071; dy *= 0.7071; } const v = player.speed * dt, nx = player.x + dx * v, ny = player.y + dy * v; let m = false;
    if (dx && !blocked(nx, player.y)) { player.x = nx; m = true; } if (dy && !blocked(player.x, ny)) { player.y = ny; m = true; }
    player.dir = Math.abs(dx) >= Math.abs(dy) && dx ? (dx > 0 ? RT : LT) : dy > 0 ? D : U; player.moving = m; if (m) player.walkT += dt * 8;
  }
  function step(dt) {
    for (let i = timers.length - 1; i >= 0; i--) if (timers[i].at <= now) { const t = timers[i]; timers[i] = timers[timers.length - 1]; timers.pop(); t.res(); }
    if (kitty.bub && now > kitty.bubUntil) kitty.bub = null;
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
    if (day !== dayGoal) { const s = 0.07 * dt; day = Math.abs(dayGoal - day) <= s ? dayGoal : day + Math.sign(dayGoal - day) * s; dirty = true; }
    for (let i = 0; i < lamps.length; i++) { const l = lamps[i]; if (l.on !== l.goal) { l.on += (l.goal - l.on) * Math.min(1, dt * 5); if (Math.abs(l.on - l.goal) < 0.01) l.on = l.goal; dirty = true; } }
    if (gathered && now - inkT > 1.1 && !team[0]?.moving) { inkT = now; if (inked >= boardInk.length) { inked = 0; board.clearRect(0, 0, BOARD.w, BOARD.h); } const k = boardInk[inked++]; if (k[0] === 'l') L(board, k[1], k[2], k[3], k[4], k[5]); else { R(board, k[1], k[2], k[3], k[4], k[5]); R(board, k[1] + 1, k[2] + 1, k[3] - 2, k[4] - 2, '#f3f2ea'); R(board, k[1] + 3, k[2] + 3, k[3] - 7, 1, k[5]); } }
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
  const LED = [P.tealL, P.coral, P.gold];
  function drawDoor() {
    const d = DOOR, w = Math.round(d.w - 24 * door); if (door) { fill(d.x, d.y, d.w, d.h, '#f2b866'); fill(d.x + 10, d.y + 6, d.w - 10, d.h - 6, '#ffd98c'); }
    fill(d.x, d.y, w, d.h, '#4b7f7a'); fill(d.x, d.y, 1, d.h, '#73a89c'); fill(d.x + w - 1, d.y, 1, d.h, '#2f5a5a'); const q = w / 32; fill(d.x + 5 * q, d.y + 6, 22 * q, 18, P.ink2); fill(d.x + 6 * q, d.y + 7, 20 * q, 16, door ? '#ffd98c' : '#8a7a68'); fill(d.x + 15 * q, d.y + 7, 2 * q, 16, P.ink2); fill(d.x + 5 * q, d.y + 31, 22 * q, 16, '#3f6d69'); fill(d.x + 5 * q, d.y + 31, 22 * q, 1, '#2f5a5a'); fill(d.x + 27 * q, d.y + 28, 2, 4, P.gold);
    if (sign && door < 0.3) put(sign, d.x + 4, d.y + 24, sign.width, sign.height);
  }
  function drawThing(t) {
    const s = t.s, age = now - s.born, up = s.waiting && !reducedMotion ? Math.round(Math.sin(now * 2.4) * 1.4) : 0, drop = age < 0.4 ? (1 - age / 0.4) * 10 : 0; put(s.c, s.x, s.y + up - drop, s.c.width, s.c.height);
  }
  function tagOf(a) { if (a.tag && !a.bub) put(a.tag, a.x - a.tag.width / 2, a.y - (badges[a.mood] ? 68 : 53), a.tag.width, a.tag.height); }
  const inkC = [P.coral, P.gold, P.tealL, P.paper];

  function paint() {
    const s = cam.s, g = ctx, calm = reducedMotion ? 0 : 1, dark = tone.night, px = (cam.x - 272) * 0.12;
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = tone.top; g.fillRect(0, 0, vw, vh);
    if (oy + (Y0 + BH) * s < vh) fill(-2000, Y0 + BH - 2, 6000, 2000, '#5c576c');
    layer(sky.canvas, X0, Y0);
    g.globalAlpha = 0.85 - dark * 0.65; for (let i = 0; i < 5; i++) { const c = clouds[i % 3], x = ((i * 260 + now * (2.2 + i * 0.5) * calm) % (BW + 140)) - 140 + X0; put(c, x + px * 0.6, -118 + ((i * 37) % 90) + (i & 1 ? 20 : 0), 70, 20); } g.globalAlpha = 1;
    layer(cityDay, X0 - 80 + px, -86); if (dark > 0) { g.globalAlpha = dark; layer(cityNight, X0 - 80 + px, -86); g.globalAlpha = 1; }
    layer(base, X0, Y0);
    // on the wall
    put(board.canvas, BOARD.x, BOARD.y, BOARD.w, BOARD.h); drawDoor();
    for (let i = 0; i < shown.length; i++) { const w = shown[i]; if (w.obj) continue; const age = now - w.born; put(w.c, w.x, w.y - (age < 0.35 ? (1 - age / 0.35) * 8 : 0), w.c.width, w.c.height); if (w.glow && calm) { g.globalAlpha = 0.1; fill(w.x, w.y + ((now * 9) % w.h), w.w, 1, '#ffffff'); g.globalAlpha = 1; } }
    // ring under the player, and whoever they could talk to
    if (player.present && !focusOn) { g.globalAlpha = 0.34 * player.alpha; put(ring, player.x - 15, player.y - 8, 30, 14); g.globalAlpha = 1; }
    if (near && near.a) { g.globalAlpha = 0.75; put(ring, near.a.x - 15, near.a.y - 8, 30, 14); g.globalAlpha = 1; }
    for (let i = 0; i < order.length; i++) {
      const o = order[i]; if (o.kind === 1) drawActor(o); else if (o.kind === 0) put(o.c, o.x, o.y, o.w, o.h); else if (o.kind === 2) drawThing(o); else put(cat[now - catUp < 2.4 || kitty.find ? 2 : Math.floor(now * 0.8 * calm) & 1], o.x, o.y, 26, 16);
    }
    for (let i = 0; i < 12; i++) { const on = calm ? Math.sin(now * (2 + (i % 5)) + i * 2.1) > 0 : i & 1; if (on && lightsOn) fill(5 + (i % 2) * 4, 153 + Math.floor(i / 2) * 6, 1, 1, LED[i % 3]); }
    // light over everything
    g.globalCompositeOperation = 'multiply'; layer(light.canvas, X0, Y0);
    g.globalCompositeOperation = 'lighter';
    const sun = day < 0.8 ? 1 - Math.abs(day - 0.4) * 0.9 : 0.15; g.globalAlpha = sun; put(haze, 152, 62, 240, 170);
    for (let i = 0; i < room.HALO.length; i++) { const h = room.HALO[i], l = h[3] ? byId[h[3]]?.lamp : lamps[0], k = (l ? l.on : 0) * (0.25 + dark * 0.6); if (k > 0.02) { g.globalAlpha = k; put(h[3] === 'engineer' ? haloCool : halo, h[0] - h[2], h[1] - h[2], h[2] * 2, h[2] * 2); } }
    const bulbs = lamps[0].on; if (bulbs > 0.02) { g.globalAlpha = bulbs * (0.15 + dark * 0.75); layer(stringGlow, -30, -27); } if (door) { g.globalAlpha = door * 0.45; put(halo, -30, -20, 120, 130); }
    for (let i = 0; i < team.length; i++) { const a = team[i]; if (a.mood === 'working' && a.atDesk) { g.globalAlpha = 0.35 + 0.12 * Math.sin(now * 9 + i) * calm; put(a.id === 'engineer' ? haloCool : halo, a.x - 30, a.y - 36, 60, 60); } }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 0.6 + 0.4 * bulbs; layer(string, 0, -4); g.globalAlpha = 1;
    air(g, calm, sun);
    overhead(g, calm);
  }
  function air(g, calm, sun) {
    if (calm) for (let i = 0; i < 16; i++) { const k = (now * 0.035 + i * 0.137) % 1, x = 204 + ((i * 53) % 136) + Math.sin(now * 0.5 + i) * 6 + k * 14, y = 84 + ((i * 29) % 96) - k * 16; g.globalAlpha = sun * 0.7 * Math.sin(k * Math.PI); fill(Math.round(x), Math.round(y), 1, 1, P.glow); }
    if (calm && lightsOn) for (let i = 0; i < 4; i++) { const k = (now * 0.4 + i * 0.25) % 1; g.globalAlpha = 0.4 * (1 - k); fill(14 + Math.round(Math.sin(k * 6 + i) * 2), Math.round(110 - k * 14), 2, 2, P.white); }
    for (let i = 0; i < team.length; i++) { // work in progress: bits of it fly up off the desk
      const a = team[i]; if (a.mood !== 'working' || !a.atDesk) continue; if (calm) for (let j = 0; j < 7; j++) { const k = (now * 0.75 + j / 7 + a.phase) % 1, sd = ((j * 37 + Math.floor(now * 0.75 + j / 7 + a.phase) * 13) % 10) + (j & 1 ? 21 : -1); g.globalAlpha = 1 - k * k; const z = j % 3 === 0 ? 2 : 1; fill(Math.round(a.x - 15 + sd), Math.round(a.y - 9 - k * 30), z, z, j & 1 ? CAST[a.id]?.key || P.gold : inkC[(j + i) & 3]); }
    }
    for (let i = 0; i < bursts.length; i++) { const b = bursts[i], t = now - b.at; if (t > 0.8) continue; for (let j = 0; j < 12; j++) { const r = 6 + t * 34, an = j * 0.5236; g.globalAlpha = 1 - t / 0.8; fill(Math.round(b.x + Math.cos(an) * r), Math.round(b.y + Math.sin(an) * r * 0.8 + t * t * 14), 2, 2, inkC[j & 3]); } }
    for (let i = 0; i < shown.length; i++) { const w = shown[i], t = now - w.born; if (t < 1.4) for (let j = 0; j < 10; j++) { const an = j * 0.628, r = t * 22; g.globalAlpha = Math.max(0, 1 - t / 1.4); fill(w.x + w.w / 2 + Math.cos(an) * (w.w / 2 + r), w.y + w.h / 2 + Math.sin(an) * (w.h / 2 + r), j & 1 ? 2 : 1, j & 1 ? 2 : 1, inkC[j & 3]); } else if (w.waiting) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.5 + 0.25 * Math.sin(now * 3) * calm; put(spark, w.x - 6, w.y - 8, 32, 32); g.globalCompositeOperation = 'source-over'; } }
    g.globalAlpha = 1;
  }
  const boxes = new Float32Array(64);
  function overhead(g, calm) {
    const s = cam.s; if (near && near.a) tagOf(near.a); if (hover && hover.present && hover !== near?.a && !focusOn) tagOf(hover);
    for (let i = 0; i < team.length; i++) {
      const a = team[i]; if (!a.present || a.bub || a.alpha < 1) continue; const b = badges[a.mood]; if (!b || a.mood === 'working' && a.moving) continue; const y = a.y - 55 - (a.id === 'investor' || a.id === 'storyteller' ? 2 : 0) + (a.mood === 'alert' ? -Math.abs(Math.sin(now * 4)) * 3 * calm : 0);
      put(b, a.x - 7, y, 14, 16); if (a.mood === 'working' || a.mood === 'thinking') for (let j = 0; j < 3; j++) { const on = Math.floor(now * 3.2 * calm) % 4 > j || !calm; fill(a.x - 4 + j * 3, y + 5, 2, 2, on ? (a.mood === 'working' ? P.coral : P.navyL) : P.sand); }
    }
    if (kitty.find && !kitty.bub && badges.alert) put(badges.alert, 236, 149 - Math.abs(Math.sin(now * 4)) * 3 * calm, 14, 16);
    if (near && !near.a) { const x = near.s ? near.s.x + near.s.w / 2 : DOOR.x + 16, y = (near.s ? near.s.y : DOOR.y) - 8 - Math.abs(Math.sin(now * 4)) * 2 * calm; for (let i = 0; i < 4; i++) fill(x - 4 + i, y + i, 8 - i * 2, 1, P.gold); }
    let n = 0; const m = Math.round(8 * dpr); // speech, at its own fixed size, kept on screen
    talkers.sort((p, q) => q.bubAt - p.bubAt); // the newest is always readable; an older one that would lie under it waits
    for (let i = 0; i < talkers.length; i++) {
      const a = talkers[i], b = a.bub; if (!b || !a.present) continue; const hx = ox + a.x * s, hy = oy + (a.y - 43) * s; if (hx < -40 * s || hx > vw + 40 * s) continue;
      const w = b.w * bs, h = b.h * bs, pop = calm ? Math.max(0, 1 - (now - a.bubAt) * 8) : 0, hold = clamp((a.bubUntil - now) * 6, 0, 1), X = clamp(Math.round(hx - w / 2), m, Math.max(m, vw - w - m)), Y = Math.max(m, Math.round(hy - h - 5 * bs + pop * 4 * bs));
      let under = false; for (let j = 0; j < n; j++) { const k = j * 4; if (X < boxes[k] + boxes[k + 2] && X + w > boxes[k] && Y < boxes[k + 1] + boxes[k + 3] && Y + h + 5 * bs > boxes[k + 1]) under = true; } if (under) continue;
      const k = n++ * 4; boxes[k] = X; boxes[k + 1] = Y; boxes[k + 2] = w; boxes[k + 3] = h;
      g.globalAlpha = hold * (1 - pop * 0.7); g.drawImage(b.c, X, Y, b.c.width * bs, b.c.height * bs); const tx = clamp(Math.round(hx - 4 * bs), X + 4 * bs, X + w - 13 * bs); g.drawImage(tail(), tx, Y + h - 2 * bs, 9 * bs, 6 * bs); g.globalAlpha = 1;
    }
  }

  /** The whole room as one picture, for keeping. */
  function still(w = 1200, h = 720) {
    const bubs = new Map(talkers.map((t) => [t, t.bub])); talkers.forEach((t) => { t.bub = null; }); const keep = { vw, vh, ox, oy, s: cam.s, x: cam.x };
    canvas.width = vw = w; canvas.height = vh = h; ctx.imageSmoothingEnabled = false; cam.s = 2; cam.x = 272; ox = Math.round(w / 2 - 272 * 2); oy = Math.round(h - (RH + 8) * 2); paint();
    const out = document.createElement('canvas'); out.width = w; out.height = h; out.getContext('2d').drawImage(canvas, 0, 0);
    ({ vw, vh, ox, oy } = keep); cam.s = keep.s; cam.x = keep.x; canvas.width = vw; canvas.height = vh; resize(); bubs.forEach((b, t) => { t.bub = b; }); paint(); return out;
  }

  // ---------- run ----------
  function tick(ms) {
    if (dead) return; raf = requestAnimationFrame(tick); const dt = Math.min(0.05, last ? (ms - last) / 1000 : 0.016); last = ms; now += dt;
    if (!vw || !vh) return; step(dt); relight(); aim(dt); paint();
  }
  raf = requestAnimationFrame(tick); for (const a of team) live(a);

  const world = {
    on(name, f) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(f); return () => listeners.get(name).delete(f); },
    arrive, gather, disperse, approach, handOff, hold, still,
    cat(on) { kitty.find = !!on; }, catPicture: () => cat[2], setMood, say, chat, setWork, movePlayerTo, focus, settle, setLights,
    setDaylight(v) { v = clamp(+v || 0, 0, 1); dayGoal = v; if (!daySet || reducedMotion) { day = v; daySet = true; } dirty = true; },
    setDoorSign(on) { if (!on) { sign = null; return; } const g = mk(24, 16); L(g, 4, 4, 12, 0, P.ink2); L(g, 12, 0, 20, 4, P.ink2); R(g, 0, 4, 24, 12, P.ink); R(g, 1, 5, 22, 10, P.gold); R(g, 4, 7, 15, 2, P.woodD); R(g, 4, 11, 10, 1, P.woodD); L(g, 16, 11, 20, 11, P.coral); R(g, 18, 10, 1, 3, P.coral); sign = g.canvas; },
    destroy() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('keydown', onKey); removeEventListener('keyup', onKeyUp); removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onCancel);
      for (const a of actors) stop(a); for (const t of timers.splice(0)) t.res(); listeners.clear();
    },
    debug() {
      if (!probe) return null; const css = (x, y) => ({ x: Math.round((ox + x * cam.s) / dpr), y: Math.round((oy + y * cam.s) / dpr) }), o = { scale: cam.s, unit, day, lights: lightsOn, focus: focusOn, people: {}, spots: {}, work: {} };
      for (const a of actors) o.people[a.id] = { x: Math.round(a.x), y: Math.round(a.y), present: a.present, mood: a.mood, moving: a.moving, atDesk: a.atDesk, carrying: !!a.carry, saying: !!a.bub, tap: css(a.x, a.y - 22) };
      for (const id in SPOTS) { const b = SPOTS[id].box; o.spots[id] = { tap: css(b[0] + b[2] / 2, b[1] + b[3] / 2) }; } for (const w of shown) o.work[w.id] = { waiting: !!w.waiting, tap: css(w.x + w.w / 2, w.y + w.h / 2) };
      return o;
    },
  };
  return world;
}
