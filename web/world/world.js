// The studio, alive. createWorld(canvas, {people, reducedMotion}) → World.
// As in Smallville (Park et al., Generative Agents): everyone has a name over their head and an emoji for what they are doing now.
import { P, mk, R, E, L, bubble, tail, text, textWidth, clean } from './art.js';
import { atlas, CAST, FRAME, CW, CH, FX, FY, D, U, RT, LT } from './people.js';
import * as room from './room.js';
import { route, blocked, nearestFree } from './nav.js';

const { RW, RH, X0, Y0, DESKS, SPOTS, BOARD, DOOR, SHELF, ARCADE, SCREENS } = room;
const IN = [30, 80]; // just inside the door
const PLAYER_HOME = [296, 214];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function createWorld(canvas, { people = [], reducedMotion = false } = {}) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const probe = new URLSearchParams(location.search).get('probe') === '1';
  const listeners = new Map();
  const emit = (name, e) => { for (const f of listeners.get(name) || []) f(e); };
  let dead = false, now = 0, visualNow = 0, raf = 0, last = 0;

  // ---------- time inside the world (stops when the tab is hidden) ----------
  const timers = [];
  const wait = (ms) => new Promise((res) => (dead ? res() : timers.push({ at: now + ms / 1000, res })));

  // ---------- pictures ----------
  const base = room.paintBase().canvas;
  const shadow = (() => { const g = mk(22, 8); E(g, 11, 4, 11, 4, 'rgba(36,16,40,.30)'); E(g, 11, 4, 8, 3, 'rgba(36,16,40,.22)'); return g.canvas; })();
  const ring = (() => { const g = mk(30, 14); E(g, 15, 7, 15, 7, '#fff3cf'); g.globalCompositeOperation = 'destination-out'; E(g, 15, 7, 13, 5.4, '#000'); return g.canvas; })();
  const goldRing = (() => {
    const g = mk(34, 16);
    E(g, 17, 8, 17, 8, 'rgba(26,20,35,.48)'); E(g, 17, 8, 16, 7, P.gold); E(g, 17, 8, 14.6, 6.1, P.glow);
    g.globalCompositeOperation = 'destination-out'; E(g, 17, 8, 12.6, 4.9, '#000');
    return g.canvas;
  })();
  const goldPulseRings = [14, 16.5, 19, 21.5, 24].map((rx) => {
    const ry = Math.max(5, Math.round(rx * 0.44)), w = Math.ceil(rx * 2) + 2, h = ry * 2 + 2, cx = w / 2, cy = h / 2, g = mk(w, h);
    E(g, cx, cy, rx, ry, P.gold); g.globalCompositeOperation = 'destination-out'; E(g, cx, cy, Math.max(2, rx - 1.5), Math.max(1.5, ry - 1.2), '#000');
    return g.canvas;
  });
  const guideChevron = (() => {
    const g = mk(11, 8);
    R(g, 1, 0, 9, 1, P.ink); R(g, 0, 1, 11, 2, P.ink); R(g, 1, 1, 9, 1, P.glow); R(g, 1, 2, 9, 1, P.gold);
    for (let i = 0; i < 4; i++) {
      R(g, 1 + i, 3 + i, 9 - i * 2, 1, P.ink);
      if (i < 3) R(g, 2 + i, 3 + i, 7 - i * 2, 1, i === 2 ? P.amber : P.gold);
    }
    R(g, 5, 7, 1, 1, P.ink);
    return g.canvas;
  })();
  const edgePillCache = new Map();
  const getEdgePill = (label, dir) => {
    const s = clean(label), key = `${dir}:${s}`;
    let c = edgePillCache.get(key);
    if (c) return c;
    const tw = textWidth(s), horiz = dir === 'l' || dir === 'r', w = tw + (horiz ? 18 : 19), h = 15, g = mk(w, h);
    R(g, 2, 0, w - 4, h, P.ink); R(g, 0, 2, w, h - 4, P.ink); R(g, 1, 1, w - 2, h - 2, P.ink);
    R(g, 2, 1, w - 4, h - 2, P.gold); R(g, 1, 2, w - 2, h - 4, P.gold);
    R(g, 2, 2, w - 4, h - 4, P.ink2); R(g, 3, 2, w - 6, 1, '#3d2f4b');
    if (dir === 'l') {
      for (let i = 0; i < 4; i++) R(g, 4 + i, 7 - i, 1, 1 + i * 2, i === 0 ? P.glow : P.gold);
      R(g, 6, 5, 1, 1, P.glow);
      text(g, 11, 4, s, P.paper);
    } else if (dir === 'r') {
      text(g, 6, 4, s, P.paper);
      const ax = w - 8;
      for (let i = 0; i < 4; i++) R(g, ax + i, 4 + i, 1, 7 - i * 2, i === 3 ? P.glow : P.gold);
      R(g, ax + 1, 5, 1, 1, P.glow);
    } else if (dir === 'u') {
      for (let i = 0; i < 4; i++) R(g, 7 - i, 5 + i, 1 + i * 2, 1, i === 0 ? P.glow : P.gold);
      text(g, 13, 4, s, P.paper);
    } else {
      for (let i = 0; i < 4; i++) R(g, 4 + i, 5 + i, 7 - i * 2, 1, i === 0 ? P.glow : P.gold);
      text(g, 13, 4, s, P.paper);
    }
    c = g.canvas; edgePillCache.set(key, c);
    return c;
  };
  const tapRings = [3.5, 5.5, 7.5, 9.5, 11.5].map((rx, idx) => {
    const ry = Math.max(2, Math.round(rx * 0.52)), w = Math.ceil(rx * 2) + 2, h = ry * 2 + 2, cx = w / 2, cy = h / 2, g = mk(w, h);
    E(g, cx, cy, rx, ry, idx < 2 ? P.gold : '#fff3cf'); g.globalCompositeOperation = 'destination-out'; E(g, cx, cy, Math.max(1.5, rx - 1.4), Math.max(0.8, ry - 1.1), '#000'); g.globalCompositeOperation = 'source-over';
    if (idx < 2) R(g, Math.round(cx - 1), Math.round(cy - 0.5), 2, 1, P.white);
    return g.canvas;
  });
  const makeSpotTag = (label) => {
    const s = clean(label), w = textWidth(s), g = mk(w + 10, 13);
    R(g, 1, 0, w + 8, 13, P.ink); R(g, 0, 1, w + 10, 11, P.ink); R(g, 1, 1, w + 8, 11, P.gold); R(g, 2, 2, w + 6, 9, P.ink2);
    text(g, 5, 3, s, P.gold); return g.canvas;
  };
  const SPOT_LABELS = {
    shelf: 'Rules', coffee: 'Coffee', whiteboard: 'Board', screens: 'Studio', door: 'Door', window: 'Window',
  };
  const spotTags = Object.fromEntries(Object.entries(SPOT_LABELS).map(([k, v]) => [k, makeSpotTag(v)]));
  const board = mk(BOARD.w, BOARD.h); // what the team scribbles
  const boardInk = []; { const c = [P.navyL, P.coral, P.teal]; for (let i = 0; i < 3; i++) { boardInk.push(['r', 4 + i * 24, 4, 16, 10, c[i]]); if (i) boardInk.push(['l', 21 + (i - 1) * 24, 9, 27 + (i - 1) * 24, 9, P.ink2]); } for (let i = 0; i < 4; i++) boardInk.push(['l', 6, 20 + i * 4, 18 + ((i * 11) % 14), 20 + i * 4, i & 1 ? P.metalD : P.ink2]); boardInk.push(['l', 40, 36, 40, 20, P.ink2], ['l', 40, 36, 68, 36, P.ink2], ['l', 42, 34, 49, 30, P.coral], ['l', 49, 30, 55, 31, P.coral], ['l', 55, 31, 66, 21, P.coral], ['r', 60, 17, 11, 8, P.coral]); }
  let inked = 0, inkT = 0;
  let ruleCount = 0, guideTarget = null;
  let trauma = 0, hitstopLeft = 0, leadX = 0, leadY = 0;
  const stats = { working: 0, done: 0, rules: 0 }, rulePulses = [], ripples = [], particles = [];

  // ---------- people ----------
  const actors = [], byId = {};
  for (const p of [...people, { id: 'player', name: '', role: '', emoji: '' }]) {
    const d = DESKS[p.id], a = {
      id: p.id, name: clean(p.name), emoji: p.emoji || '', x: IN[0], y: IN[1], vx: 0, vy: 0, dir: D, path: null, pi: 0, speed: p.id === 'player' ? 84 : 50, done: null, walkT: 0, moving: false,
      present: false, alpha: 0, mood: 'idle', tok: 0, owned: false, holdUntil: 0, gest: -1, gestN: 0, gestFps: 0, gestUntil: 0, phase: actors.length * 1.37, bub: null, bubUntil: 0, bubAt: 0,
      carry: null, desk: d, atDesk: false, sheet: atlas(p.id), hop: 0, popAt: -10, popStyle: '', dustAt: -10, kind: 1, base: 0, tag: null, doing: null, hidden: false, near: null, runs: 0, endDir: -1, intro: false,
    };
    if (a.name) {
      const padL = a.emoji ? 12 : 4;
      const w = textWidth(a.name), tw = w + padL + 4, g = mk(tw, 11);
      R(g, 1, 0, tw - 2, 11, P.ink); R(g, 0, 1, tw, 9, P.ink); text(g, padL, 2, a.name, P.paper);
      a.tag = g.canvas;
    }
    actors.push(a); byId[p.id] = a;
  }
  const player = byId.player, team = actors.filter((a) => a !== player);
  const talkers = [...actors]; // sorted by who spoke last

  // things sorted by the line where they touch the floor
  const draws = room.furniture().map((f) => ({
    ...f, kind: 0,
    part: f.x === SHELF.x - 1 && f.y === SHELF.y - 1 ? 'shelf' : f.x === ARCADE.x - 1 && f.y === ARCADE.y - 1 ? 'arcade' : null,
  }));
  draws.push(...actors);
  let order = draws;

  // ---------- walking ----------
  const face = (a, x, y) => { const dx = x - a.x, dy = y - a.y; a.dir = Math.abs(dx) > Math.abs(dy) * 0.8 ? (dx > 0 ? RT : LT) : dy > 0 ? D : U; };
  function stop(a) { a.path = null; a.moving = false; a.vx = 0; a.vy = 0; const f = a.done; a.done = null; if (f) f(false); }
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
  let playerIn = null;
  function bringPlayer() {
    if (playerIn) return playerIn;
    if (player.present) return Promise.resolve();
    playerIn = (async () => {
      await enter(player);
      if (dead) return;
      go(player, ...PLAYER_HOME);
      await wait(reducedMotion ? 0 : 1300);
    })();
    return playerIn;
  }
  async function arrive(id) {
    const a = byId[id]; if (!a || dead) return;
    if (a === player) { await bringPlayer(); return; }
    if (a.present) { await toDesk(a); return; }
    const t = take(a); await bringPlayer(); look(a); await enter(a); if (a.tok !== t) return;
    await toDesk(a, 72); if (a.tok === t) free(a, 2 + a.phase);
  }
  function settle() { // everyone already at work: for a player who has been here before
    playerIn = null;
    player.present = true; player.alpha = 1; player.hidden = false; [player.x, player.y] = PLAYER_HOME; stop(player);
    for (const a of team) { stop(a); a.tok++; a.owned = false; a.intro = false; a.present = true; a.hidden = false; a.alpha = 1; if (a.desk) { [a.x, a.y] = a.desk.seat; a.atDesk = true; } a.dir = D; }
    attention = null; leadX = 0; leadY = 0; trauma = 0; hitstopLeft = 0; cam.jump = true;
  }
  const INTRO_POS = {
    investor: [272, 158, D],
    designer: [214, 146, D],
    engineer: [156, 184, RT],
    marketer: [206, 214, RT],
    storyteller: [330, 146, D],
    expert: [380, 184, LT],
  };
  function stageIntro(mode = 'welcome') {
    playerIn = null;
    stop(player);
    player.present = true; player.hidden = false; player.alpha = 1;
    player.x = 272; player.y = 206; player.dir = U;
    const omar = byId.investor;
    if (omar) {
      take(omar);
      stop(omar);
      omar.present = true; omar.hidden = false; omar.alpha = 1; omar.atDesk = false; omar.intro = true;
      [omar.x, omar.y, omar.dir] = INTRO_POS.investor;
      omar.mood = 'proud';
      look(omar, 1e9);
    }
    if (mode === 'squad') {
      for (const a of team) {
        if (a.id === 'investor') continue;
        const pos = INTRO_POS[a.id];
        if (!pos) continue;
        take(a);
        stop(a);
        const wasPresent = a.present;
        a.present = true; a.hidden = false; a.alpha = wasPresent ? 1 : 0.01; a.atDesk = false; a.intro = true;
        [a.x, a.y, a.dir] = pos;
        if (!wasPresent) pop(a.id, 'launch');
      }
    }
  }
  function endIntro({ keepWho = null } = {}) {
    attention = null;
    for (const a of team) {
      if (!a.intro) continue;
      a.intro = false;
      if (a.id === keepWho) continue;
      const t = take(a);
      toDesk(a, 78).then(() => { if (stillAt(a, t)) free(a, 3 + a.phase); });
    }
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
  function aim(dt, frozen = false) {
    let tx = 272, ty, ts = unit, ax = 0.5, ay = 0.5;
    const wide = vw / unit, tall = vh / unit;
    const t = !focusOn ? (attention && now < attUntil ? attention : player.present ? player : null) : null;
    const useLead = !reducedMotion && !focusOn && player.present && t === player;
    if (!frozen) {
      if (cam.jump || reducedMotion || !useLead) {
        if (cam.jump || reducedMotion) { leadX = 0; leadY = 0; }
        else { const lk = 1 - Math.exp(-dt * 4); leadX += (0 - leadX) * lk; leadY += (0 - leadY) * lk; }
      } else {
        let tlx = 0, tly = 0;
        if (player.path && player.pi < player.path.length) {
          const pdx = player.path[player.pi] - player.x, pdy = player.path[player.pi + 1] - player.y, pd = Math.hypot(pdx, pdy);
          if (pd > 0.5) { tlx = (pdx / pd) * 14; tly = (pdy / pd) * 14; }
        } else if (Math.hypot(player.vx, player.vy) > 4) {
          tlx = clamp((player.vx / player.speed) * 14, -14, 14);
          tly = clamp((player.vy / player.speed) * 14, -14, 14);
        }
        const lk = 1 - Math.exp(-dt * (tlx || tly ? 4.5 : 3.2));
        leadX += (tlx - leadX) * lk; leadY += (tly - leadY) * lk;
        if (!tlx && Math.abs(leadX) < 0.05) leadX = 0;
        if (!tly && Math.abs(leadY) < 0.05) leadY = 0;
      }
      if (trauma > 0) trauma = Math.max(0, trauma - dt * 2.6);
    }
    if (focusOn) {
      const a = byId[focusOn], s = !a && SPOTS[focusOn]; ts = Math.round(unit * (portrait() ? 1.5 : 1.4));
      const near = a && player.present && a !== player && Math.hypot(a.x - player.x, a.y - player.y) < 60;
      tx = a ? (near ? (a.x * 1.3 + player.x * 0.7) / 2 : a.x) : s ? s.at[0] : 272; ty = a ? (near ? (a.y + player.y) / 2 : a.y) - 20 : s ? s.box[1] + s.box[3] / 2 : 180;
      const i = inset || (portrait() ? { bottom: 0.54 } : { right: 0.4 }), k = (v, full) => (!v ? 0 : v <= 1 ? v : (v * dpr) / full);
      ax = (k(i.left, vw) + 1 - k(i.right, vw)) / 2; ay = (k(i.top, vh) + 1 - k(i.bottom, vh)) / 2;
    } else {
      const seen = tall - (below * dpr) / unit;
      if (wide < RW + 20) tx = clamp((t ? t.x : 272) + (useLead ? leadX : 0), wide / 2 - 14, RW + 14 - wide / 2);
      else if (useLead) tx = 272 + leadX * 0.65;
      // With the board up, the wall (and the board on it) stays in view until the player walks below what is left.
      ty = seen > 330
        ? (portrait() ? Math.max(RH + 20 - seen / 2, 121) : 148) + (useLead ? leadY * 0.45 : 0)
        : clamp(below ? seen / 2 - 16 + Math.max(0, (t ? t.y + (useLead ? leadY : 0) : 0) - seen + 40) : (t ? t.y + (useLead ? leadY : 0) : 170) - 14, seen / 2 - 16, RH + 14 - seen / 2);
      ay = (1 - (below * dpr) / vh) / 2;
    }
    if (!frozen) {
      const k = cam.jump || reducedMotion ? 1 : 1 - Math.exp(-dt * (focusOn ? 4.5 : attention ? 3.2 : 5)); cam.jump = false;
      cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.s = cam.s ? cam.s + (ts - cam.s) * k : ts; cam.ax += (ax - cam.ax) * k; cam.ay += (ay - cam.ay) * k;
      if (Math.abs(cam.s - ts) < 0.03) cam.s = ts;
    }
    let shx = 0, shy = 0;
    if (trauma > 0 && !reducedMotion) {
      const mag = trauma * trauma * 3.5 * cam.s;
      shx = (Math.sin(visualNow * 97.3) * 0.65 + Math.cos(visualNow * 173.1) * 0.35) * mag;
      shy = (Math.cos(visualNow * 113.7) * 0.65 + Math.sin(visualNow * 191.9) * 0.35) * mag;
    }
    ox = Math.round(vw * cam.ax - cam.x * cam.s + shx); oy = Math.round(vh * cam.ay - cam.y * cam.s + shy);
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
  function setRules(count) {
    ruleCount = Math.max(0, Math.floor(Number(count) || 0));
    stats.rules = ruleCount;
  }
  function pulseRule(fromWho) {
    const src = (fromWho && byId[fromWho]?.present ? byId[fromWho] : null) || (player.present ? player : null);
    const sx = src ? src.x : 272, sy = src ? src.y - 26 : 184;
    const slot = clamp(ruleCount > 0 ? Math.min(6, ruleCount) - 1 : 0, 0, 5);
    rulePulses.push({ sx, sy, tx: SHELF.x + 14 + slot * 20, ty: SHELF.y - 1, at: now, dur: reducedMotion ? 0 : 0.9, burst: 0.45, landed: false });
    if (rulePulses.length > 6) rulePulses.shift();
  }
  function setArcade() {}
  function setStats(s) {
    if (!s) return;
    if (s.working !== undefined) stats.working = Math.max(0, Math.floor(Number(s.working) || 0));
    if (s.done !== undefined) stats.done = Math.max(0, Math.floor(Number(s.done) || 0));
    if (s.rules !== undefined) stats.rules = Math.max(0, Math.floor(Number(s.rules) || 0));
  }
  function setGuideTarget(id) {
    guideTarget = id || null;
  }
  function shake(amount = 0.25) {
    if (reducedMotion) return;
    trauma = Math.min(1, Math.max(trauma, Number(amount) || 0));
  }
  function hitstop(ms = 45) {
    if (reducedMotion) return;
    hitstopLeft = Math.max(hitstopLeft, Math.min(0.08, (Number(ms) || 0) / 1000));
  }
  function pop(id, style = 'launch') {
    const a = byId[id];
    if (!a) return;
    a.popAt = now;
    a.popStyle = style || 'launch';
  }
  function pushParticle(pt) {
    if (pt.dust) {
      let dustN = 0;
      for (let i = 0; i < particles.length; i++) if (particles[i].dust) dustN++;
      if (dustN >= 24 || particles.length >= 60) return;
    } else {
      while (particles.length >= 60) {
        const di = particles.findIndex((p) => p.dust);
        particles.splice(di >= 0 ? di : 0, 1);
      }
    }
    particles.push(pt);
  }
  function burst(targetOrX, yOrColor, color) {
    if (reducedMotion) return;
    let x, y, col;
    if (typeof targetOrX === 'string') {
      const a = byId[targetOrX], sp = !a && SPOTS[targetOrX];
      if (a) { x = a.x; y = a.y - 16; }
      else if (sp) { x = sp.box[0] + sp.box[2] / 2; y = sp.box[1] + sp.box[3] / 2; }
      else return;
      col = yOrColor || P.gold;
    } else {
      x = Number(targetOrX); y = Number(yOrColor); col = color || P.gold;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    }
    const accent = col === P.gold ? P.tealL : P.gold;
    const count = 12;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const spd = 22 + Math.random() * 34;
      const c = i % 4 === 0 ? P.white : i % 5 === 0 ? accent : i % 3 === 0 ? P.glow : col;
      pushParticle({
        x: x + (Math.random() - 0.5) * 3, y: y + (Math.random() - 0.5) * 3,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 14,
        grav: 85, drag: 2.2, age: 0, life: 0.36 + Math.random() * 0.22,
        sz: i % 3 === 0 ? 2 : 1, c, alpha: 1, dust: false,
      });
    }
  }
  function emitDust(a) {
    if (reducedMotion) return;
    const bx = a.dir === RT ? -3 : a.dir === LT ? 3 : 0;
    const by = a.dir === D ? -2 : a.dir === U ? 1 : 0;
    const n = a === player ? 2 : 1;
    for (let i = 0; i < n; i++) {
      pushParticle({
        x: a.x + bx + (Math.random() - 0.5) * 4, y: a.y - 1 + by + (Math.random() - 0.5) * 1.5,
        vx: bx * (2.5 + Math.random() * 2) + (Math.random() - 0.5) * 8,
        vy: -7 - Math.random() * 8,
        grav: 0, drag: 3.5, age: 0, life: 0.26 + Math.random() * 0.14,
        sz: i === 0 ? 2 : 1, c: i === 0 ? P.cream : P.sand, alpha: 0.52, dust: true,
      });
    }
  }

  // ---------- what the game asks for ----------
  const stillAt = (a, t) => a.tok === t && !dead;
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
    const a = byId[id]; if (!a || a === player || dead) return;
    const t = take(a);
    if (!a.present) {
      await bringPlayer();
      if (!stillAt(a, t)) return;
      await enter(a);
      if (!stillAt(a, t)) return;
    }
    for (const b of actors) if (b.mood !== 'working') b.bub = null; // whoever was talking lets them through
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
    if (mood === 'working') { a.carry = null; const t = take(a); (async () => { if (!a.present) { await bringPlayer(); if (!stillAt(a, t)) return; await enter(a); } if (stillAt(a, t) && !a.atDesk) await toDesk(a, 62); })(); }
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
    const was = focusOn; focusOn = id || null; inset = opt.inset || null; attention = null; if (focusOn) hoverSpot = null; if (was && was !== id && byId[was] && byId[was].mood !== 'working' && byId[was] !== player) free(byId[was], 3);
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
  let near = null, hover = null, hoverSpot = null, drag = null;
  const onKey = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || focusOn || !player.present || busyEl(e.target)) return;
    const k = KEYS[e.code]; if (k) { held.add(k); if (player.path) stop(player); attention = null; e.preventDefault(); return; }
    if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) { const n = near || nearest(40); if (n) { e.preventDefault(); emit('tap', { kind: n.kind, id: n.id }); } }
  };
  const onKeyUp = (e) => { const k = KEYS[e.code]; if (k) held.delete(k); }, onBlur = () => held.clear();
  const toWorld = (e) => { const r = canvas.getBoundingClientRect(); return [((e.clientX - r.left) * (vw / r.width) - ox) / cam.s, ((e.clientY - r.top) * (vh / r.height) - oy) / cam.s]; };
  function hit(x, y) {
    let best = null; for (const a of team) if (a.present && a.alpha > 0.5 && x > a.x - 16 && x < a.x + 16 && y > a.y - 44 && y < a.y + 8 && (!best || a.y > best.y)) best = a;
    if (best) return { kind: 'person', id: best.id };
    for (const id in SPOTS) { if (id === 'arcade') continue; const b = SPOTS[id].box; if (x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3]) return { kind: 'spot', id }; }
    const pad = 5;
    let bestSpot = null, bestSpotD = Infinity;
    for (const id in SPOTS) {
      if (id === 'arcade') continue;
      const b = SPOTS[id].box;
      if (x < b[0] - pad || x > b[0] + b[2] + pad || y < b[1] - pad || y > b[1] + b[3] + pad) continue;
      const dx = x < b[0] ? b[0] - x : x > b[0] + b[2] ? x - (b[0] + b[2]) : 0;
      const dy = y < b[1] ? b[1] - y : y > b[1] + b[3] ? y - (b[1] + b[3]) : 0;
      const d = Math.hypot(dx, dy) - (id === guideTarget ? 0.5 : 0);
      if (d < bestSpotD) { bestSpotD = d; bestSpot = id; }
    }
    if (bestSpot) return { kind: 'spot', id: bestSpot };
    for (const a of team) if (a.desk && a.present && Math.abs(x - a.desk.seat[0]) < 34 && y > a.desk.seat[1] - 8 && y < a.desk.seat[1] + 22) return { kind: 'person', id: a.id };
    if (guideTarget) {
      const ga = byId[guideTarget];
      if (ga && ga !== player && ga.present && ga.alpha > 0.5) {
        const cy = clamp(y, ga.y - 32, ga.y - 4);
        if (Math.hypot(x - ga.x, y - cy) <= 24) return { kind: 'person', id: ga.id };
      } else if (SPOTS[guideTarget]) {
        const sp = SPOTS[guideTarget], b = sp.box;
        const dx = x < b[0] ? b[0] - x : x > b[0] + b[2] ? x - (b[0] + b[2]) : 0;
        const dy = y < b[1] ? b[1] - y : y > b[1] + b[3] ? y - (b[1] + b[3]) : 0;
        if (Math.hypot(dx, dy) <= 24 || Math.hypot(x - sp.at[0], y - sp.at[1]) <= 24) return { kind: 'spot', id: guideTarget };
      }
    }
    return { kind: 'floor', id: null };
  }
  function nearest(r) {
    let b = null, bd = r; for (let i = 0; i < team.length; i++) { const a = team[i]; if (!a.present) continue; const d = Math.hypot(a.x - player.x, (a.y - player.y) * 0.9) - (a.atDesk ? 4 : 0); if (d < bd) { bd = d; b = a.near || (a.near = { kind: 'person', id: a.id, a }); } }
    if (b) return b;
    let sb = null, sbd = 1e9;
    for (const n of NEAR) { const d = Math.hypot(SPOTS[n.id].at[0] - player.x, SPOTS[n.id].at[1] - player.y); if (d < n.r && d < sbd) { sbd = d; sb = n; } }
    return sb;
  }
  const NEAR = [
    { kind: 'spot', id: 'whiteboard', r: 30 },
    { kind: 'spot', id: 'shelf', r: 32 },
    { kind: 'spot', id: 'coffee', r: 30 },
    { kind: 'spot', id: 'screens', r: 30 },
  ];
  const stroll = (x, y, ripple = false, dir = -1) => {
    if (!player.present || focusOn) return;
    attention = null; const gy = Math.max(y, 82);
    if (ripple) { const [rx, ry] = nearestFree(x, gy); ripples.push({ x: rx, y: ry, at: now }); if (ripples.length > 3) ripples.shift(); }
    go(player, x, gy, dir >= 0 ? { dir } : undefined);
  };
  const onDown = (e) => { if (e.button) return; const [x, y] = toWorld(e), h = hit(x, y); drag = { h, x: e.clientX, y: e.clientY, moved: false, at: now }; if (h.kind === 'floor') stroll(x, y, true); canvas.setPointerCapture?.(e.pointerId); };
  const onMove = (e) => {
    const [x, y] = toWorld(e); if (!drag) { const h = e.pointerType === 'mouse' ? hit(x, y) : null; hover = h && h.kind === 'person' ? byId[h.id] : null; hoverSpot = h && h.kind === 'spot' ? h.id : null; canvas.style.cursor = h && h.kind !== 'floor' ? 'pointer' : 'default'; return; }
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 12) drag.moved = true; if (drag.h.kind === 'floor' && drag.moved && now - drag.at > 0.14) { drag.at = now; stroll(x, y, true); }
  };
  const onUp = () => { const d = drag; drag = null; if (!d || (d.moved && d.h.kind !== 'floor')) return; if (d.h.kind === 'spot') { const s = SPOTS[d.h.id]; stroll(s.at[0], s.at[1], false, s.box[1] > 100 && d.h.id !== 'coffee' ? D : U); } if (!(d.moved && d.h.kind === 'floor')) emit('tap', { kind: d.h.kind, id: d.h.id }); };
  const onCancel = () => { drag = null; };
  const onLeave = () => { hover = null; hoverSpot = null; };
  canvas.style.touchAction = 'none'; canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onCancel); canvas.addEventListener('pointerleave', onLeave);
  addEventListener('keydown', onKey); addEventListener('keyup', onKeyUp); addEventListener('blur', onBlur);
  const ro = new ResizeObserver(resize); ro.observe(canvas); resize();

  // ---------- one step ----------
  function tryMoveX(dx) {
    const nx = player.x + dx;
    if (!blocked(nx, player.y)) { player.x = nx; return true; }
    const pref = player.vy < -1 ? [-1, 1] : [1, -1];
    for (let o = 1; o <= 5; o++) {
      for (const sg of pref) {
        const ty = player.y + sg * o;
        if (!blocked(nx, ty) && !blocked(player.x, ty)) {
          const nudge = sg * Math.min(o, Math.max(0.75, Math.abs(dx) * 1.15));
          if (!blocked(player.x, player.y + nudge)) {
            player.y += nudge;
            if (!blocked(nx, player.y)) player.x = nx;
            return true;
          }
        }
      }
    }
    player.vx = 0;
    return false;
  }
  function tryMoveY(dy) {
    const ny = player.y + dy;
    if (!blocked(player.x, ny)) { player.y = ny; return true; }
    const pref = player.vx < -1 ? [-1, 1] : [1, -1];
    for (let o = 1; o <= 5; o++) {
      for (const sg of pref) {
        const tx = player.x + sg * o;
        if (!blocked(tx, ny) && !blocked(tx, player.y)) {
          const nudge = sg * Math.min(o, Math.max(0.75, Math.abs(dy) * 1.15));
          if (!blocked(player.x + nudge, player.y)) {
            player.x += nudge;
            if (!blocked(player.x, ny)) player.y = ny;
            return true;
          }
        }
      }
    }
    player.vy = 0;
    return false;
  }
  function stepPlayer(dt) {
    if (focusOn || !player.present) { player.vx = 0; player.vy = 0; return; }
    if (player.path) { player.vx = 0; player.vy = 0; return; }
    let ix = (held.has('r') ? 1 : 0) - (held.has('l') ? 1 : 0), iy = (held.has('d') ? 1 : 0) - (held.has('u') ? 1 : 0);
    if (ix && iy) { ix *= 0.7071; iy *= 0.7071; }
    if (ix || iy) {
      const tvx = ix * player.speed, tvy = iy * player.speed;
      const k = reducedMotion ? 1 : 1 - Math.exp(-dt * 14);
      player.vx += (tvx - player.vx) * k; player.vy += (tvy - player.vy) * k;
      player.dir = Math.abs(ix) >= Math.abs(iy) && ix ? (ix > 0 ? RT : LT) : iy > 0 ? D : U;
    } else if (player.vx || player.vy) {
      if (reducedMotion) { player.vx = 0; player.vy = 0; }
      else {
        const f = Math.exp(-dt * 16);
        player.vx *= f; player.vy *= f;
        if (Math.hypot(player.vx, player.vy) < 3) { player.vx = 0; player.vy = 0; }
      }
    }
    const spd = Math.hypot(player.vx, player.vy);
    if (spd < 0.5) { player.moving = false; return; }
    let m = false;
    if (Math.abs(player.vx) > 0.2 && tryMoveX(player.vx * dt)) m = true;
    if (Math.abs(player.vy) > 0.2 && tryMoveY(player.vy * dt)) m = true;
    player.moving = m && spd > 10;
    if (player.moving) player.walkT += dt * (spd / player.speed) * 8;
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
    stepPlayer(dt); player.base = player.y;
    if (!reducedMotion) {
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i];
        if (!a.present || a.hidden || !a.moving) continue;
        if ((a === player || a.runs >= 70) && now - a.dustAt >= 0.22) { a.dustAt = now; emitDust(a); }
      }
    }
    near = player.present && !focusOn ? nearest(34) : null;
    door += ((doorN > 0 ? 1 : 0) - door) * Math.min(1, dt * 10); if (door < 0.01) door = 0;
    if (gathered && !notes.length && now - inkT > 1.1 && !team[0]?.moving) { inkT = now; if (inked >= boardInk.length) { inked = 0; board.clearRect(0, 0, BOARD.w, BOARD.h); } const k = boardInk[inked++]; if (k[0] === 'l') L(board, k[1], k[2], k[3], k[4], k[5]); else { R(board, k[1], k[2], k[3], k[4], k[5]); R(board, k[1] + 1, k[2] + 1, k[3] - 2, k[4] - 2, '#f3f2ea'); R(board, k[1] + 3, k[2] + 3, k[3] - 7, 1, k[5]); } }
    for (let i = ripples.length - 1; i >= 0; i--) if (now - ripples[i].at > 0.6) ripples.splice(i, 1);
    for (let i = rulePulses.length - 1; i >= 0; i--) {
      const p = rulePulses[i], el = now - p.at;
      if (!p.landed && el >= p.dur) {
        p.landed = true;
        if (!reducedMotion) { burst(p.tx, p.ty, P.gold); shake(0.28); hitstop(35); }
      }
      if (el > p.dur + p.burst) rulePulses.splice(i, 1);
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i]; pt.age += dt;
      if (pt.age >= pt.life) { particles.splice(i, 1); continue; }
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += pt.grav * dt;
      if (pt.drag) { const f = Math.exp(-dt * pt.drag); pt.vx *= f; pt.vy *= f; }
    }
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
  function popState(a) {
    let sx = 1, sy = 1, dy = 0;
    if (reducedMotion) return { sx, sy, dy };
    const t = now - a.popAt;
    if (t >= 0 && t < 0.42) {
      const p = t / 0.42, fade = Math.min(1, (1 - p) * 4.5);
      if (a.popStyle === 'deliver') {
        const u = Math.pow(p, 0.88), w = Math.sin(u * Math.PI * 2.8) * Math.exp(-p * 3.2) * fade;
        sy = 1 + clamp(w * 0.18, -0.12, 0.14);
        sx = 1 - clamp(w * 0.16, -0.13, 0.12);
        if (p < 0.62) dy = Math.sin((p / 0.62) * Math.PI) * 5;
      } else if (a.popStyle === 'keep') {
        const u = Math.pow(p, 0.85), w = -Math.sin(u * Math.PI * 2.4) * Math.exp(-p * 3.6) * fade;
        sy = 1 + clamp(w * 0.19, -0.11, 0.13);
        sx = 1 - clamp(w * 0.17, -0.12, 0.11);
        if (p > 0.14 && p < 0.72) dy = Math.sin(((p - 0.14) / 0.58) * Math.PI) * 3.2;
      } else { // 'launch'
        const u = Math.pow(p, 0.82), w = -Math.sin(u * Math.PI * 2.8) * Math.exp(-p * 3.8) * fade;
        sy = 1 + clamp(w * 0.22, -0.13, 0.14);
        sx = 1 - clamp(w * 0.2, -0.13, 0.13);
        if (p > 0.18 && p < 0.76) dy = Math.sin(((p - 0.18) / 0.58) * Math.PI) * 3.8;
      }
    }
    const pt = now - a.hop;
    if (a.mood === 'proud' && pt >= 0 && pt < 1.2) {
      const hFrac = Math.abs(Math.sin(pt * 7.8)), dec = 1 - pt / 1.2;
      dy += hFrac * 5 * dec;
      const st = (hFrac * 2 - 1) * 0.07 * dec;
      sy *= 1 + st; sx *= 1 - st;
    }
    return { sx: clamp(sx, 0.86, 1.14), sy: clamp(sy, 0.86, 1.14), dy };
  }
  const hop = (a) => popState(a).dy;
  function drawActor(a) {
    if (!a.present || a.alpha <= 0) return;
    const s = cam.s, f = frameOf(a), { sx, sy, dy } = popState(a);
    const dw = Math.round(CW * s * sx), dh = Math.round(CH * s * sy);
    const X = Math.round(ox + a.x * s - FX * s * sx), Y = Math.round(oy + (a.y - dy) * s - FY * s * sy);
    if (X > vw || X + dw < 0) return;
    ctx.globalAlpha = a.alpha; put(shadow, a.x - 11, a.y - 5, 22, 8);
    if (a.carry && a.dir === U) put(a.carry, a.x - 10, a.y - 27 - dy, 20, 16);
    ctx.drawImage(a.sheet, f * CW, a.dir * CH, CW, CH, X, Y, dw, dh);
    if (a.carry && a.dir !== U) put(a.carry, a.x - 10 + (a.dir === RT ? 8 : a.dir === LT ? -8 : 0), a.y - 18 - dy, 20, 16);
    ctx.globalAlpha = 1;
  }
  function drawDoor() {
    const d = DOOR, w = Math.round(d.w - 24 * door); if (door) { fill(d.x, d.y, d.w, d.h, '#f2b866'); fill(d.x + 10, d.y + 6, d.w - 10, d.h - 6, '#ffd98c'); }
    fill(d.x, d.y, w, d.h, '#4b7f7a'); fill(d.x, d.y, 1, d.h, '#73a89c'); fill(d.x + w - 1, d.y, 1, d.h, '#2f5a5a'); const q = w / 32; fill(d.x + 5 * q, d.y + 6, 22 * q, 18, P.ink2); fill(d.x + 6 * q, d.y + 7, 20 * q, 16, door ? '#ffd98c' : '#8a7a68'); fill(d.x + 15 * q, d.y + 7, 2 * q, 16, P.ink2); fill(d.x + 5 * q, d.y + 31, 22 * q, 16, '#3f6d69'); fill(d.x + 5 * q, d.y + 31, 22 * q, 1, '#2f5a5a'); fill(d.x + 27 * q, d.y + 28, 2, 4, P.gold);
  }
  function drawScreens(calm) {
    const tx = SCREENS.x + 2, ty = SCREENS.y + 2, bx = SCREENS.x + 2, by = SCREENS.y + 33;
    // Top wall monitor: active agents (coral/gold) + delivered work (teal)
    fill(tx + 3, ty + 3, 2, 3, stats.working > 0 ? P.coral : '#2b5260');
    for (let i = 0; i < 6; i++) {
      const px = tx + 7 + i * 5, on = i < Math.min(6, stats.working);
      fill(px, ty + 3, 3, 3, on ? P.coral : '#214450');
      if (on && (!calm || (Math.floor(now * 3.2 + i) & 1) === 0)) fill(px, ty + 3, 2, 2, P.gold);
    }
    fill(tx + 3, ty + 8, 32, 2, '#10232c');
    if (stats.working > 0) {
      const bw = Math.min(32, stats.working * 5 + 2);
      fill(tx + 3, ty + 8, bw, 2, P.coral);
      if (calm) fill(tx + 3 + (Math.floor(now * 16) % Math.max(1, bw - 2)), ty + 8, Math.min(3, bw), 2, P.gold);
    }
    fill(tx + 3, ty + 13, 2, 3, stats.done > 0 ? P.tealL : '#2b5260');
    for (let i = 0; i < 9; i++) {
      const px = tx + 7 + i * 3, on = i < Math.min(9, stats.done);
      fill(px, ty + 13, 2, 3, on ? P.teal : '#214450');
      if (on) fill(px, ty + 13, 2, 1, P.tealL);
    }
    fill(tx + 3, ty + 18, 32, 2, '#10232c');
    if (stats.done > 0) {
      const dw = Math.min(32, stats.done * 4);
      fill(tx + 3, ty + 18, dw, 2, P.teal);
      fill(tx + 3 + Math.max(0, dw - 2), ty + 18, Math.min(2, dw), 2, P.tealL);
    }
    fill(SCREENS.x + 36, SCREENS.y + 25, 2, 1, stats.working > 0 ? P.coralL : P.tealL);

    // Bottom wall monitor: saved rules (gold) + live studio waveform bars
    fill(bx + 3, by + 3, 2, 3, stats.rules > 0 ? P.gold : '#2b5260');
    for (let i = 0; i < 6; i++) {
      const px = bx + 7 + i * 5, on = i < Math.min(6, stats.rules);
      fill(px, by + 3, 3, 3, on ? P.gold : '#214450');
      if (on && (!calm || Math.sin(now * 2.5 - i * 0.8) > 0.25)) fill(px, by + 3, 2, 1, P.glow);
    }
    fill(bx + 3, by + 20, 32, 1, '#264c5a');
    const levels = [
      Math.min(8, 2 + stats.working * 2), Math.min(8, 2 + stats.working),
      Math.min(8, 2 + stats.done), Math.min(8, 2 + Math.ceil(stats.done * 0.8)),
      Math.min(8, 2 + stats.rules), Math.min(8, 2 + Math.ceil(stats.rules * 0.8)),
    ];
    const cols = [
      stats.working > 0 ? P.coral : '#2b5d6c', stats.working > 0 ? P.coralL : '#2b5d6c',
      stats.done > 0 ? P.teal : '#2b5d6c', stats.done > 0 ? P.tealL : '#2b5d6c',
      stats.rules > 0 ? P.yellow : '#2b5d6c', stats.rules > 0 ? P.gold : '#2b5d6c',
    ];
    for (let i = 0; i < 6; i++) {
      const drift = calm ? Math.round(Math.sin(now * (stats.working > 0 ? 3.5 : 1.4) + i * 1.15)) : 0;
      const bh = clamp(levels[i] + drift, 1, 9);
      fill(bx + 4 + i * 5, by + 20 - bh, 3, bh, cols[i]);
      if (bh >= 3) fill(bx + 4 + i * 5, by + 20 - bh, 3, 1, P.glow);
    }
    fill(SCREENS.x + 36, SCREENS.y + 56, 2, 1, stats.rules > 0 ? P.gold : P.teal);
  }
  function drawShelf(calm) {
    const n = Math.min(6, ruleCount);
    if (n <= 0) return;
    ctx.globalAlpha = 0.14; fill(SHELF.x + 4, SHELF.y + 1, SHELF.w - 8, 5, P.gold); ctx.globalAlpha = 1;
    const sy = SHELF.y + 3;
    for (let i = 0; i < n; i++) {
      const cx = SHELF.x + 14 + i * 20;
      const wave = calm ? Math.sin(now * 2.4 - i * 0.9) : 0;
      ctx.globalAlpha = 0.14 + (wave * 0.5 + 0.5) * 0.14; fill(cx - 5, sy - 9, 11, 10, P.glow); ctx.globalAlpha = 1;
      fill(cx - 4, sy + 1, 9, 2, 'rgba(38,18,40,.28)');
      fill(cx - 4, sy - 8, 9, 9, P.ink2);
      fill(cx - 3, sy - 7, 7, 7, P.gold); fill(cx - 3, sy - 1, 7, 1, P.yellowD);
      fill(cx - 2, sy - 6, 5, 5, P.teal); fill(cx - 2, sy - 2, 5, 1, P.tealD);
      fill(cx, sy - 5, 1, 3, P.glow); fill(cx - 1, sy - 4, 3, 1, P.gold); fill(cx, sy - 4, 1, 1, P.white);
      if (calm && wave > 0.72) { fill(cx + 3, sy - 8, 1, 3, P.white); fill(cx + 2, sy - 7, 3, 1, P.glow); }
    }
  }
  function drawArcade(calm) {
    const sx = ARCADE.x + 4, sy = ARCADE.y + 12, sw = 17, sh = 14;
    // calm ambient background studio decor
    fill(sx, sy, sw, sh, '#1d2b44'); fill(sx + 1, sy + 9, sw - 2, 1, '#2b5566'); fill(sx + 3, sy + 5, 4, 1, '#396d7c');
    ctx.globalAlpha = 0.45 + (calm ? Math.sin(now * 2) * 0.25 : 0); fill(sx + 12, sy + 5, 2, 2, P.tealL);
    ctx.globalAlpha = 0.14; fill(sx + 1, sy + 1, 3, 1, P.white); fill(sx + 1, sy + 2, 1, 2, P.white); ctx.globalAlpha = 1;
  }
  function drawRulePulses(calm) {
    for (let i = 0; i < rulePulses.length; i++) {
      const p = rulePulses[i], el = now - p.at;
      if (el < 0 || el > p.dur + p.burst) continue;
      if (p.dur > 0 && el < p.dur) {
        const t = el / p.dur;
        const pos = (k) => { const u = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; return [p.sx + (p.tx - p.sx) * u, p.sy + (p.ty - p.sy) * u - Math.sin(k * Math.PI) * 34]; };
        for (let j = 4; j >= 1; j--) {
          const tk = t - j * 0.045; if (tk < 0) continue;
          const [tx, ty] = pos(tk), sz = j <= 2 ? 2 : 1;
          ctx.globalAlpha = (1 - j / 5) * 0.65; fill(Math.round(tx - sz / 2), Math.round(ty - sz / 2), sz, sz, j & 1 ? P.gold : P.tealL);
        }
        const [x, y] = pos(t), rx = Math.round(x), ry = Math.round(y);
        ctx.globalAlpha = 0.35; fill(rx - 3, ry - 3, 7, 7, P.glow); ctx.globalAlpha = 1;
        fill(rx, ry - 2, 1, 5, P.gold); fill(rx - 2, ry, 5, 1, P.gold); fill(rx - 1, ry - 1, 3, 3, P.glow); fill(rx, ry, 1, 1, P.white);
      } else {
        const bt = clamp((el - p.dur) / p.burst, 0, 1), fade = 1 - bt;
        ctx.globalAlpha = fade * 0.65; fill(Math.round(p.tx - 4), Math.round(p.ty - 4), 9, 9, P.glow);
        for (let j = 0; j < 8; j++) {
          const ang = (j / 8) * Math.PI * 2 + 0.35, rad = (calm ? bt : 0.45) * (j & 1 ? 13 : 9);
          const px = Math.round(p.tx + Math.cos(ang) * rad), py = Math.round(p.ty + Math.sin(ang) * rad - (calm ? bt * 4 : 0)), sz = j % 3 === 0 ? 2 : 1;
          ctx.globalAlpha = fade; fill(px, py, sz, sz, j & 1 ? P.gold : j % 4 === 0 ? P.white : P.tealL);
        }
        ctx.globalAlpha = 1;
      }
    }
  }
  function drawSpotTag(id, calm) {
    const sp = SPOTS[id]; if (!sp) return;
    const b = sp.box, cx = b[0] + b[2] / 2, bob = calm ? Math.abs(Math.sin(now * 4)) * 2 : 0, ay = Math.max(20, b[1] - 2) - bob;
    const tag = spotTags[id];
    if (tag) put(tag, cx - tag.width / 2, ay - 5 - tag.height, tag.width, tag.height);
    const ax = Math.round(cx), y0 = Math.round(ay - 4);
    fill(ax - 4, y0 - 1, 9, 1, P.ink);
    for (let i = 0; i < 4; i++) { fill(ax - 4 + i, y0 + i, 9 - i * 2, 1, P.ink); if (i < 3) fill(ax - 3 + i, y0 + i, 7 - i * 2, 1, P.gold); }
    fill(ax, y0 + 3, 1, 1, P.gold); fill(ax, y0 + 4, 1, 1, P.ink);
  }
  const inkC = [P.coral, P.gold, P.tealL, P.paper];
  // What each of them is doing right now, as in Smallville: their trade at the desk, the job's own emoji while working.
  const HABIT = { designer: '✏️', investor: '📊', engineer: '⌨️', marketer: '📝', storyteller: '🎞️', expert: '📚' };
  const MOOD = { alert: '📌', done: '📦', proud: '✨', thinking: '💭', sorry: '😓' };
  const emojiOf = (a) => (a.intro ? (a.id === 'investor' ? '👋' : '✨') : a.mood === 'working' ? a.doing || '💻' : MOOD[a.mood] || (a.moving ? '🚶' : gathered ? '💬' : a.atDesk ? HABIT[a.id] : '☕'));
  function resolveGuide() {
    if (!guideTarget) return null;
    const a = byId[guideTarget];
    if (a) {
      if (!a.present || a.alpha <= 0.1) return null;
      return { kind: 'person', id: a.id, a, x: a.x, y: a.y, cx: a.x, cy: a.y - 22, label: a.name || a.id };
    }
    const sp = SPOTS[guideTarget];
    if (sp) {
      const b = sp.box;
      return { kind: 'spot', id: guideTarget, sp, x: sp.at[0], y: sp.at[1], cx: b[0] + b[2] / 2, cy: b[1] + b[3] / 2, label: SPOT_LABELS[guideTarget] || guideTarget };
    }
    return null;
  }
  function drawParticles(dustOnly) {
    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
      if (pt.dust !== dustOnly) continue;
      const t = pt.age / pt.life;
      ctx.globalAlpha = clamp((1 - t * t) * pt.alpha, 0, 1);
      const sz = pt.dust && t > 0.55 ? 1 : pt.sz;
      fill(Math.round(pt.x - sz * 0.5), Math.round(pt.y - sz * 0.5), sz, sz, pt.c);
    }
    ctx.globalAlpha = 1;
  }

  function paint() {
    const g = ctx, calm = reducedMotion ? 0 : 1;
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = '#7cc46b'; g.fillRect(0, 0, vw, vh);
    layer(base, X0, Y0);
    // on the wall
    put(board.canvas, BOARD.x, BOARD.y, BOARD.w, BOARD.h); drawScreens(calm); drawDoor();
    for (const n of notes) { const x = BOARD.x + n.x, y = BOARD.y + n.y; if (n.state === 'working' && (Math.floor(now * 2.5) & 1 || !calm)) fill(x + NOTE.w - 4, y + NOTE.h - 4, 2, 2, P.coral); else if (n.state === 'ready') fill(x + NOTE.w - 4, y + NOTE.h - 4 - (calm ? Math.abs(Math.sin(now * 4)) * 2 : 0), 3, 3, P.gold); }
    // floor tap ripples
    for (let i = 0; i < ripples.length; i++) {
      const r = ripples[i], p = (now - r.at) / 0.6; if (p < 0 || p >= 1) continue;
      const f = tapRings[calm ? Math.min(tapRings.length - 1, Math.floor(p * tapRings.length)) : 1];
      g.globalAlpha = (1 - p) * 0.9; put(f, r.x - f.width / 2, r.y - f.height / 2, f.width, f.height);
    }
    g.globalAlpha = 1;
    // ring under the player, whoever they could talk to, and the guided waypoint beacon
    if (player.present && !focusOn) { g.globalAlpha = 0.34 * player.alpha; put(ring, player.x - 15, player.y - 8, 30, 14); g.globalAlpha = 1; }
    const guide = !focusOn ? resolveGuide() : null;
    if (guide) {
      const ga = guide.kind === 'person' ? guide.a.alpha : 1;
      if (calm) {
        const gp = (now * 0.9) % 1;
        const gr = goldPulseRings[Math.min(goldPulseRings.length - 1, Math.floor(gp * goldPulseRings.length))];
        g.globalAlpha = (1 - gp) * 0.52 * ga;
        put(gr, guide.x - gr.width / 2, guide.y - gr.height / 2 - 1, gr.width, gr.height);
      }
      g.globalAlpha = (0.78 + (calm ? Math.sin(now * 4) * 0.16 : 0)) * ga;
      put(goldRing, guide.x - goldRing.width / 2, guide.y - goldRing.height / 2 - 1, goldRing.width, goldRing.height);
      g.globalAlpha = 1;
    }
    if (near && near.a) { g.globalAlpha = 0.75; put(ring, near.a.x - 15, near.a.y - 8, 30, 14); g.globalAlpha = 1; }
    drawParticles(true);
    for (let i = 0; i < order.length; i++) {
      const o = order[i];
      if (o.kind === 1) drawActor(o);
      else { put(o.c, o.x, o.y, o.w, o.h); if (o.part === 'shelf') drawShelf(calm); else if (o.part === 'arcade') drawArcade(calm); }
    }
    for (let i = 0; i < team.length && calm; i++) { // work in progress: bits of it fly up off the desk
      const a = team[i]; if (a.mood !== 'working' || !a.atDesk) continue;
      for (let j = 0; j < 7; j++) { const k = (now * 0.75 + j / 7 + a.phase) % 1, sd = ((j * 37 + Math.floor(now * 0.75 + j / 7 + a.phase) * 13) % 10) + (j & 1 ? 21 : -1); g.globalAlpha = 1 - k * k; const z = j % 3 === 0 ? 2 : 1; fill(Math.round(a.x - 15 + sd), Math.round(a.y - 9 - k * 30), z, z, j & 1 ? CAST[a.id]?.key || P.gold : inkC[(j + i) & 3]); }
    }
    drawParticles(false);
    drawRulePulses(calm);
    g.globalAlpha = 1;
    overhead(g, calm, guide);
  }
  const boxes = new Float32Array(64);
  function overhead(g, calm, guide = null) {
    const s = cam.s, e = Math.round(11 * bs), lift = hop;
    const emojiFont = (sz) => `${sz}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    const tagEmojiSz = Math.max(9, Math.round(7.4 * s));
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < team.length; i++) {
      const a = team[i]; if (!a.present || a.alpha < 1 || !a.tag) continue; const top = a.y - 50 - lift(a) - (a.id === 'investor' || a.id === 'storyteller' ? 2 : 0);
      const tagX = a.x - a.tag.width / 2;
      g.globalAlpha = a === hover || a === near?.a || focusOn === a.id ? 1 : 0.88; put(a.tag, tagX, top, a.tag.width, a.tag.height);
      if (a.emoji) {
        g.font = emojiFont(tagEmojiSz);
        g.fillText(a.emoji, Math.round(ox + (tagX + 6.5) * s), Math.round(oy + (top + 5.7) * s));
      }
      g.globalAlpha = 1;
      if (a.bub) continue; // speaking: the bubble says it
      g.font = emojiFont(e);
      const X = Math.round(ox + a.x * s), Y = Math.round(oy + top * s) - e + (a.mood === 'alert' ? -Math.abs(Math.sin(now * 4)) * 2 * bs * calm : 0), r = Math.round(e * 0.78);
      g.fillStyle = P.ink2; g.beginPath(); g.roundRect(X - r - bs, Y - r - bs, (r + bs) * 2, (r + bs) * 2, r); g.fill();
      g.fillStyle = P.white; g.beginPath(); g.roundRect(X - r, Y - r, r * 2, r * 2, r - bs); g.fill();
      g.fillText(emojiOf(a), X, Y + Math.round(e * 0.06));
    }
    const nearSpot = near && !near.a ? near.id : null;
    if (!focusOn) {
      if (nearSpot) drawSpotTag(nearSpot, calm);
      if (hoverSpot && hoverSpot !== nearSpot) drawSpotTag(hoverSpot, calm);
      if (guide) {
        const gx = ox + guide.cx * s, gy = oy + guide.cy * s;
        const botEdge = vh - Math.round(below * dpr), edgeMargin = Math.round(14 * dpr);
        const offScreen = gx < edgeMargin || gx > vw - edgeMargin || gy < edgeMargin || gy > botEdge - edgeMargin;
        if (offScreen) {
          const dir = gx < edgeMargin ? 'l' : gx > vw - edgeMargin ? 'r' : gy < edgeMargin ? 'u' : 'd';
          const pill = getEdgePill(guide.label, dir), pw = pill.width * bs, ph = pill.height * bs;
          const padX = Math.round(10 * dpr), minY = Math.round(62 * dpr), maxY = Math.max(minY, botEdge - ph - Math.round(14 * dpr));
          const nudge = calm ? Math.round(Math.max(0, Math.sin(now * 5)) * 2.5 * dpr) : 0;
          let px, py;
          if (dir === 'l') { px = padX + nudge; py = clamp(Math.round(gy - ph / 2), minY, maxY); }
          else if (dir === 'r') { px = Math.max(padX, vw - padX - pw - nudge); py = clamp(Math.round(gy - ph / 2), minY, maxY); }
          else if (dir === 'u') { px = clamp(Math.round(gx - pw / 2), padX, Math.max(padX, vw - padX - pw)); py = minY + nudge; }
          else { px = clamp(Math.round(gx - pw / 2), padX, Math.max(padX, vw - padX - pw)); py = Math.max(minY, maxY - nudge); }
          g.globalAlpha = 0.96; g.drawImage(pill, px, py, pw, ph); g.globalAlpha = 1;
        } else {
          const cs = Math.max(bs, Math.round(s * 0.85)), cw = guideChevron.width * cs, ch = guideChevron.height * cs;
          const bobPx = calm ? Math.round(Math.abs(Math.sin(now * 4.5)) * 3 * bs) : 0;
          if (guide.kind === 'person') {
            const a = guide.a;
            if (!a.bub) {
              const top = a.y - 50 - lift(a) - (a.id === 'investor' || a.id === 'storyteller' ? 2 : 0);
              const emY = Math.round(oy + top * s) - e + (a.mood === 'alert' ? -Math.abs(Math.sin(now * 4)) * 2 * bs * calm : 0);
              const r = Math.round(e * 0.78), cx = Math.round(ox + a.x * s);
              const baseTop = a.alpha >= 1 && a.tag ? emY - r - bs : Math.round(oy + (a.y - 46) * s);
              const cy = Math.max(Math.round(8 * dpr), baseTop - ch - Math.round(3 * bs) - bobPx);
              g.globalAlpha = a.alpha; g.drawImage(guideChevron, Math.round(cx - cw / 2), cy, cw, ch); g.globalAlpha = 1;
            }
          } else {
            const b = guide.sp.box, cx = Math.round(ox + guide.cx * s);
            let cy;
            if (hoverSpot === guide.id || nearSpot === guide.id) {
              const tag = spotTags[guide.id];
              const tagBob = calm ? Math.abs(Math.sin(now * 4)) * 2 : 0, ay = Math.max(20, b[1] - 2) - tagBob;
              cy = Math.round(oy + (ay - 5 - (tag ? tag.height : 13)) * s) - ch - Math.round(3 * bs) - bobPx;
            } else {
              cy = Math.round(oy + Math.max(16, b[1] - 3) * s) - ch - Math.round(2 * bs) - bobPx;
            }
            g.drawImage(guideChevron, Math.round(cx - cw / 2), Math.max(Math.round(8 * dpr), cy), cw, ch);
          }
        }
      }
    }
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
    if (dead) return; raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, last ? (ms - last) / 1000 : 0.016); last = ms;
    visualNow += dt;
    if (!vw || !vh) return;
    if (hitstopLeft > 0) {
      hitstopLeft = Math.max(0, hitstopLeft - dt);
      aim(dt, true); paint();
      return;
    }
    now += dt;
    step(dt); aim(dt, false); paint();
  }
  if (vw && vh) { aim(0, false); paint(); } // paint the cozy studio synchronously on frame 1 (zero dark flash)
  raf = requestAnimationFrame(tick); for (const a of team) live(a);

  const world = {
    on(name, f) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(f); return () => listeners.get(name).delete(f); },
    arrive, gather, disperse, approach, setMood, say, setBoard, setRules, pulseRule, setArcade, setStats, setGuideTarget, shake, hitstop, pop, burst, movePlayerTo, focus, settle, stageIntro, endIntro, view,
    destroy() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('keydown', onKey); removeEventListener('keyup', onKeyUp); removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onCancel); canvas.removeEventListener('pointerleave', onLeave);
      for (const a of actors) stop(a); for (const t of timers.splice(0)) t.res(); particles.length = 0; trauma = 0; hitstopLeft = 0; listeners.clear();
    },
    debug() {
      if (!probe) return null; const css = (x, y) => ({ x: Math.round((ox + x * cam.s) / dpr), y: Math.round((oy + y * cam.s) / dpr) }), o = { scale: cam.s, unit, focus: focusOn, guideTarget, people: {}, spots: {}, board: notes.map((n) => n.id), rules: ruleCount, arcade: 'idle', stats: { ...stats } };
      for (const a of actors) o.people[a.id] = { x: Math.round(a.x), y: Math.round(a.y), present: a.present, mood: a.mood, emoji: a === player ? null : emojiOf(a), moving: a.moving, atDesk: a.atDesk, carrying: !!a.carry, saying: !!a.bub, tap: css(a.x, a.y - 22) };
      for (const id in SPOTS) { const b = SPOTS[id].box; o.spots[id] = { tap: css(b[0] + b[2] / 2, b[1] + b[3] / 2) }; }
      return o;
    },
  };
  return world;
}
