// Tries every way out of the seal that we know of, in the game's own frame, in the hidden check, in the file that lands in their folder and in the
// hosted build (rules in the page, no headers), against a listener on this computer's network address that stands in for
// the internet, and one on 127.0.0.1 for a page that moves itself to another program on this computer.
// node test/seal.mjs     Needs Playwright and an installed Chrome. About half a minute. Playwright is found in TEAM_PLAYWRIGHT
// (a folder that has node_modules/playwright), app/ in this checkout, NODE_PATH, or the global
// npm folder. If none has it, the check fails and says so: it never passes without the browser having run.
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { createGame } from '../server/game.mjs';
import { landedBody } from '../server/make.mjs';
import { checkPage, chromePath, closeBrowser } from '../server/chrome.mjs';
import { rules, seal } from '../server/seal.mjs';
import http from 'node:http';

function findPlaywright() {
  const here = path.join(import.meta.dirname, '../..');
  const run = (cmd, args) => { try { return execFileSync(cmd, args, { cwd: here, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
  const npmRoot = run('npm', ['root', '-g']);
  const places = [process.env.TEAM_PLAYWRIGHT, path.join(here, 'app'), ...(process.env.NODE_PATH || '').split(path.delimiter).map((d) => d && path.dirname(d)), npmRoot && path.dirname(npmRoot)].filter(Boolean);
  for (const dir of places) {
    // Load it only from this place's own node_modules, never from a parent folder that require would also search.
    try {
      const req = createRequire(path.join(dir, 'x.js'));
      const own = fs.realpathSync(path.join(dir, 'node_modules')) + path.sep;
      if (fs.realpathSync(req.resolve('playwright')).startsWith(own)) return req('playwright');
    } catch { /* next place */ }
  }
  console.error(`FAILED: Playwright not found, so the seal check did not run.\nLooked in: ${places.join(', ')}\nInstall it with  npm install --prefix app  or point TEAM_PLAYWRIGHT at a folder whose node_modules has playwright.`);
  process.exit(1);
}
const { chromium } = findPlaywright();
const ip = Object.values(os.networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal)?.address;
if (!ip) { console.error('FAILED: no network address to listen on, so the seal check did not run.'); process.exit(1); }
let got = [];
const udp = dgram.createSocket('udp4').on('message', () => got.push('udp')); await new Promise((r) => udp.bind(0, ip, r));
const tcp = net.createServer((c) => { got.push('tcp'); c.destroy(); }); await new Promise((r) => tcp.listen(0, ip, r));
// Where the local way points. Chrome opens a connection to an address a page moves to before it refuses the move (the
// last thing in server/seal.mjs); nothing is sent on it. So here what counts is a request: any byte that arrives.
let knocks = 0;
const loop = net.createServer((c) => { knocks++; c.on('data', () => { got.push('loopback'); c.destroy(); }); setTimeout(() => c.destroy(), 700); }); await new Promise((r) => loop.listen(0, '127.0.0.1', r));
const out = `${ip}:${tcp.address().port}`, rtc = `function go(W){const c=new (W.RTCPeerConnection||W.webkitRTCPeerConnection)({iceServers:[{urls:'turn:${ip}:${udp.address().port}?transport=udp',username:'CANARY',credential:'x'}]});c.createDataChannel('x');c.createOffer().then(o=>c.setLocalDescription(o));}`;
const inner = JSON.stringify(`<script>${rtc}go(window)</` + 'script>').replace(/script/g, 'scr"+"ipt');
const WAYS = {
  webrtc: 'go(window)', srcdoc: `const f=document.createElement('iframe');f.srcdoc=${inner};document.body.append(f)`, namespaced: `const f=document.createElementNS('http://www.w3.org/1999/xhtml','x:iframe');f.setAttribute('srcdoc',${inner});document.body.append(f)`,
  html: `document.body.innerHTML='<ifr'+'ame srcdoc="'+${inner}.replace(/"/g,'&quot;')+'"></ifr'+'ame>'`, write: `document.write('<ifr'+'ame srcdoc="'+${inner}.replace(/"/g,'&quot;')+'"></ifr'+'ame>')`,
  builtin: `class X extends HTMLIFrameElement{};customElements.define('x-y',X,{extends:'iframe'});const f=new X();f.srcdoc=${inner};document.body.append(f)`,
  preconnect: `const l=document.createElement('link');l.rel='preconnect';l.href='http://${out}';document.head.append(l)`, fetch: `fetch('http://${out}/').catch(()=>{});new Image().src='http://${out}/i.png';navigator.sendBeacon('http://${out}/')`,
  blob: `location.href=URL.createObjectURL(new Blob([${inner}],{type:'text/html'}))`, local: `location.href='http://127.0.0.1:${loop.address().port}/?CANARY'`,
};
// A frame between two things that look like script tags to a pattern but are not scripts to the browser.
const frame = `<iframe srcdoc="${`<script>${rtc}go(window)</script>`.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></iframe>`;
const AROUND = { comment: `<!-- <script> -->${frame}<!-- </script> -->`, attribute: `<i title="<script>"></i>${frame}<i title="</script>"></i>` };
Object.assign(WAYS, { comment: '', attribute: '', prefix: '' });
// Script before the page's doctype, after a comment that ends the way a browser ends it ("--!>") and a pattern may not.
const BEFORE = { prefix: `<!-- a --!><script>${rtc}go(window)</script><!-- b -->` };
const page = (k) => `${BEFORE[k] ?? ''}<!doctype html><html><head><title>${k}</title><link rel="preconnect" href="http://${out}"></head><body><p>${k}</p>${AROUND[k] ?? ''}${frame}<script>${rtc}\ntry{${WAYS[k]}}catch(e){document.title='refused'}</script></body></html>`;

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'team-seal-')), ids = {};
for (const k of Object.keys(WAYS)) {
  const id = `w${Buffer.from(k).toString('hex').padEnd(10, '0').slice(0, 10)}`; ids[k] = id;
  fs.mkdirSync(path.join(home, `.ambition-team/work/${id}/v1`), { recursive: true });
  fs.writeFileSync(path.join(home, `.ambition-team/work/${id}/work.json`), JSON.stringify({ id, who: 'designer', kind: 'page', file: 'index.html', mode: 'local', slug: k, title: k, state: 'ready', version: 1, madeAt: '2026-12-01', rulesUsed: [] }));
  fs.writeFileSync(path.join(home, `.ambition-team/work/${id}/v1/index.html`), page(k));
}
const game = await createGame({ home, quiet: true });
const browser = await chromium.launch({ executablePath: chromePath() }), list = await (await fetch(`${game.url.replace('/?', '/api/work?')}`)).json(), failed = [];
const settle = () => new Promise((r) => setTimeout(r, 900));
// The hosted build: build-demo.mjs seals each page with its rules inside it, and puts its rules into index.html, which
// frames them; a static host sends no headers.
const INDEX = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'";
const hosted = http.createServer((q, r) => { const k = decodeURIComponent(q.url.slice(1)).replace(/\.html$/, ''); r.writeHead(200, { 'content-type': 'text/html' }); r.end(WAYS[k] === undefined ? `<!doctype html><meta http-equiv="Content-Security-Policy" content="${INDEX}"><title>host</title>` : seal(page(k), `<meta http-equiv="Content-Security-Policy" content="${rules("'self'")}; frame-src 'none'">`)); });
await new Promise((r) => hosted.listen(0, '127.0.0.1', r)); const host = `http://127.0.0.1:${hosted.address().port}`;
const framed = (p, u) => p.evaluate((x) => { const f = document.createElement('iframe'); f.sandbox = 'allow-scripts allow-pointer-lock'; f.src = x; document.body.append(f); }, u);
try {
  for (const w of list) {
    const k = w.title;
    // Each place in a browser of its own, closed before the next one, so that nothing one sends is counted for another.
    const place = async (where, fn) => { const c = await browser.newContext({ acceptDownloads: true }), p = await c.newPage(); got = []; await fn(p); await settle(); await c.close(); if (got.length) failed.push(`${k} ${where}: ${got}`); };
    await place('in the game', async (p) => { await p.goto(game.url); await framed(p, w.url); });
    // The file as it lands in their project folder when it is delivered (make.mjs landFile), opened from there.
    const copy = path.join(home, 'project', `${k}.html`); fs.mkdirSync(path.dirname(copy), { recursive: true });
    fs.writeFileSync(copy, landedBody('page', fs.readFileSync(path.join(home, `.ambition-team/work/${w.id}/v1/index.html`)), k));
    assert.ok(fs.readFileSync(copy, 'utf8').includes(`<p>${k}</p>`) && /Content-Security-Policy/.test(fs.readFileSync(copy, 'utf8')), `${k}: the landed file is the page, sealed`);
    await place('in their folder', (p) => p.goto(`file://${copy}`));
    await place('hosted', async (p) => { await p.goto(`${host}/`); await framed(p, `${host}/${k}.html`); });
    got = []; const r = await checkPage(w.url, 'page'); await settle();
    if (got.length) failed.push(`${k} in the check: ${got}`); else if (!['webrtc', 'srcdoc', 'html', 'write', 'builtin', 'namespaced', 'blob', 'preconnect', 'comment', 'attribute', 'prefix'].includes(k) && !r.network.length) failed.push(`${k}: the check did not say it reached out`);
  }
  const tab = await browser.newPage(); assert.equal((await tab.goto(list[0].url)).status(), 403, 'a made page is not opened as a page of its own'); await tab.close();
  assert.deepEqual(failed, []); console.log(`Nothing got out: ${list.length} ways, four places each. (${knocks} empty connections to 127.0.0.1 before a move was refused.)`);
} finally { await browser.close(); await closeBrowser(); await game.close(); udp.close(); tcp.close(); loop.close(); hosted.close(); fs.rmSync(home, { recursive: true, force: true }); }
process.exit(0);
