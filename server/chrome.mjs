// Opens made things in a hidden Chrome to see whether they work, and turns films into mp4.
// Talks to the browser over a pipe, so it needs no Playwright, no port and no package. No Chrome: both steps are skipped.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { which, startProcess, killGroup, childEnv, tempDir, dropTemp } from './engines.mjs';

function findChrome() {
  if (process.env.TEAM_CHROME) return process.env.TEAM_CHROME;
  const cache = [path.join(os.homedir(), 'Library/Caches/ms-playwright'), path.join(os.homedir(), '.cache/ms-playwright')];
  const list = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    which('google-chrome'), which('google-chrome-stable'), which('chromium'), which('chromium-browser'), which('microsoft-edge')];
  for (const c of cache) { let dirs = []; try { dirs = fs.readdirSync(c).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse(); } catch { /* none */ } for (const d of dirs) list.push(path.join(c, d, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'), path.join(c, d, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'), path.join(c, d, 'chrome-linux/chrome')); }
  return list.find((p) => p && fs.existsSync(p)) ?? null;
}
export const chromePath = findChrome;
export const hasChrome = () => !!findChrome();

let browser = null, users = 0, idle;
/** Made things only open as a page of their own for somebody who sends this: the check below. Everybody else gets them in the sealed frame. */
export const CHECK = crypto.randomBytes(16).toString('hex');
async function launch() {
  const dir = tempDir('chrome-');
  const p = startProcess(findChrome(), ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update',
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--use-mock-keychain', '--password-store=basic', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', 'about:blank'],
  { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], env: childEnv() });
  const waiting = new Map(), listeners = new Map();
  let seq = 0, buf = [], dead = false;
  const b = {
    p, on: (sid, fn) => { listeners.set(sid, fn); }, off: (sid) => listeners.delete(sid),
    send: (method, params = {}, sessionId) => new Promise((resolve, reject) => {
      if (dead) return reject(new Error('The browser closed.'));
      const id = ++seq; waiting.set(id, { resolve, reject });
      p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
    }),
    close() { if (browser === b) browser = null; const gone = new Promise((r) => { if (p.exitCode !== null || p.signalCode) r(); else p.once('exit', r); }); killGroup(p, 500); return gone; },
  };
  p.stdio[3].on('error', () => {});
  p.stdio[4].on('data', (d) => {
    for (let at; (at = d.indexOf(0)) >= 0; d = d.subarray(at + 1)) {
      const m = JSON.parse(Buffer.concat([...buf, d.subarray(0, at)]).toString('utf8')); buf = [];
      if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w?.reject(new Error(m.error.message)); else w?.resolve(m.result); } else listeners.get(m.sessionId)?.(m.method, m.params);
    }
    buf.push(d);
  });
  p.once('exit', () => { dead = true; if (browser === b) browser = null; for (const w of waiting.values()) w.reject(new Error('The browser closed.')); setTimeout(() => dropTemp(dir), 300); });
  await b.send('Browser.getVersion');
  return b;
}

/** One fresh page: fn gets { send, evaluate, shot, problems }. */
async function withPage({ width, height, mobile = false }, fn) {
  clearTimeout(idle); users++;
  let b, contextId;
  try {
    b = await (browser ??= launch().catch((e) => { browser = null; throw e; }));
    ({ browserContextId: contextId } = await b.send('Target.createBrowserContext'));
    const { targetId } = await b.send('Target.createTarget', { url: 'about:blank', browserContextId: contextId, width, height });
    const { sessionId } = await b.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (m, p) => b.send(m, p, sessionId);
    const problems = new Set(), network = new Set(); let home = 'about:';
    let loaded; const load = new Promise((r) => { loaded = r; });
    b.on(sessionId, (m, p) => {
      if (m === 'Page.loadEventFired') loaded();
      if (m === 'Runtime.exceptionThrown') { const d = p.exceptionDetails; problems.add(`Error: ${(d.exception?.description ?? d.text).split('\n').slice(0, 2).join(' ').replace(/^(?:Uncaught )?(?:Error: )?/, '')} (line ${d.lineNumber + 1})`); }
      if (m === 'Runtime.consoleAPICalled' && p.type === 'error') problems.add(`console.error: ${p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300)}`);
      // What the page's own rules stopped before it left the page was still an attempt to reach out.
      const refused = m === 'Log.entryAdded' && /Content Security Policy/.test(p.entry.text) && /'(\w+:\/\/[^']+)'|load (\w+:\/\/\S+?)\.? Refused/.exec(p.entry.text);
      if (refused && !(refused[1] ?? refused[2]).startsWith(home)) network.add((refused[1] ?? refused[2]).slice(0, 100));
      if (m === 'Log.entryAdded' && p.entry.level === 'error' && !/favicon/.test(p.entry.url ?? '')) problems.add(`${p.entry.text.slice(0, 300)}${p.entry.url ? ` (${p.entry.url.split('/').pop()})` : ''}`);
      if (m === 'Fetch.requestPaused') {
        // Only the page's own folder. This also stops a page that moves itself to another program on this computer.
        // The browser asks for /favicon.ico by itself: refused, but not the page's doing.
        const ok = p.request.url.startsWith(home), w = { requestId: p.requestId }, icon = /^http/.test(home) && p.request.url === new URL('/favicon.ico', home).href;
        if (!ok && !icon) network.add(p.request.url.slice(0, 100));
        (ok ? send('Fetch.continueRequest', { ...w, headers: [...Object.entries(p.request.headers).map(([name, value]) => ({ name, value })), { name: 'x-check', value: CHECK }] }) : send('Fetch.failRequest', { ...w, errorReason: 'BlockedByClient' })).catch(() => {});
      }
    });
    await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Log.enable'), send('Fetch.enable', { patterns: [{ urlPattern: 'http*' }, { urlPattern: 'ws*' }] }), send('Page.addScriptToEvaluateOnNewDocument', { source: 'for (const k of Object.getOwnPropertyNames(window)) if (/RTC/.test(k)) Object.defineProperty(window, k, { value: undefined });' }), send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile }), mobile && send('Emulation.setTouchEmulationEnabled', { enabled: true })]);
    const evaluate = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text); return r.result.value; };
    const shot = async (quality = 70) => Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality })).data, 'base64');
    const open = async (url) => { home = new URL('.', url).href; const r = await send('Page.navigate', { url }); if (r.errorText) throw new Error(r.errorText); await Promise.race([load, new Promise((x) => setTimeout(x, 8000))]); };
    return await fn({ send, evaluate, shot, open, problems, network });
  } finally {
    users--;
    if (contextId) await b.send('Target.disposeBrowserContext', { browserContextId: contextId }).catch(() => {});
    if (!users) idle = setTimeout(closeBrowser, 45000).unref();
  }
}
export async function closeBrowser() { clearTimeout(idle); const b = await browser?.catch?.(() => null); browser = null; await b?.close(); }

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (p, ms, what) => Promise.race([p, wait(ms).then(() => { throw new Error(what); })]);

/** Opens a made page the way the game shows it and lists what is wrong with it. `shot` is a picture of it. */
export async function checkPage(url, format, again = true) {
  try { return await within(check(url, format), 40000, 'It froze the browser.'); } catch (e) {
    if (/closed/.test(e.message) && again) return checkPage(url, format, false); // another page took the browser down
    if (/froze/.test(e.message)) await closeBrowser();
    return { problems: [e.message], network: [], shot: null };
  }
}
async function check(url, format) {
  const wide = await withPage(format === 'film' ? { width: 1280, height: 720 } : { width: 1440, height: 750 }, async (pg) => {
    await pg.open(url);
    let picture;
    if (format === 'film') {
      const f = await pg.evaluate('({ fps: window.FPS, total: window.TOTAL_FRAMES, fn: typeof window.renderFrame })').catch(() => ({}));
      if (!(f.fps > 0) || !(f.total > 0) || f.fn !== 'function') { pg.problems.add('window.FPS, window.TOTAL_FRAMES and window.renderFrame(i) must all be set while the page loads.'); picture = await pg.shot(); } else {
        const shots = [];
        for (const at of [0.02, 0.35, 0.6, 0.97]) { const i = Math.floor(f.total * at); await pg.evaluate(`window.renderFrame(${i})`).catch((e) => pg.problems.add(`renderFrame(${i}): ${e.message}`)); shots.push(await pg.shot()); }
        if (shots.every((s) => s.equals(shots[0]))) pg.problems.add('Every frame of the film is the same picture.');
        picture = shots[1];
      }
    } else {
      await wait(1500);
      const before = await pg.shot();
      if (format === 'game') {
        for (const k of [['Enter', 13], [' ', 32], ['ArrowLeft', 37], ['ArrowRight', 39], ['ArrowUp', 38]]) { for (const type of ['keyDown', 'keyUp']) await pg.send('Input.dispatchKeyEvent', { type, key: k[0], code: k[0] === ' ' ? 'Space' : k[0], windowsVirtualKeyCode: k[1], text: k[0] === ' ' ? ' ' : k[0] === 'Enter' ? '\r' : undefined }); await wait(60); }
        for (const type of ['mousePressed', 'mouseReleased']) await pg.send('Input.dispatchMouseEvent', { type, x: 720, y: 400, button: 'left', clickCount: 1 });
      }
      await wait(format === 'motion' ? 2500 : 900);
      picture = await pg.shot();
      if (format === 'motion' && picture.equals(before)) pg.problems.add('Nothing moves: two pictures taken seconds apart are identical.');
      if (format === 'game' && picture.equals(before)) pg.problems.add('Nothing on screen changes when keys are pressed and the screen is clicked.');
    }
    // One flat colour compresses to almost nothing.
    if (picture.length < 7500) pg.problems.add('The page is empty or one flat colour after it has loaded.');
    return { problems: [...pg.problems], network: [...pg.network], shot: picture };
  });
  if (format === 'film') return wide;
  const phone = await withPage({ width: 390, height: 640, mobile: true }, async (pg) => {
    await pg.open(url); await wait(1200);
    const over = await pg.evaluate('document.documentElement.scrollWidth - innerWidth');
    if (format === 'page' && over > 8) pg.problems.add(`On a phone 390 px wide the page is ${over} px too wide and scrolls sideways.`);
    if ((await pg.shot()).length < 4000) pg.problems.add('On a phone screen (390x640) the page is empty.');
    return { problems: [...pg.problems], network: [...pg.network] };
  });
  return { problems: [...new Set([...wide.problems, ...phone.problems])], network: [...new Set([...wide.network, ...phone.network])], shot: wide.shot };
}

const PAGES = 4;
/** film.html -> film.mp4. Four pages draw frames at once, ffmpeg joins them. Returns false when ffmpeg is missing. */
export async function renderFilm(url, outFile, { onFrame = () => {}, signal } = {}) {
  const ffmpeg = which('ffmpeg');
  if (!ffmpeg || !hasChrome()) return false;
  const dir = tempDir('film-');
  try {
    let fps = 24, total = 0, next = 0, done = 0;
    const slow = (p) => within(p, 10000, 'One picture of the film never finished.').catch(async (e) => { if (/never/.test(e.message)) await closeBrowser(); throw e; });
    const stopped = () => { if (signal?.aborted) throw new Error('Stopped.'); };
    const draw = () => withPage({ width: 1280, height: 720 }, async (pg) => {
      await pg.open(url);
      const f = await pg.evaluate('({ fps: +window.FPS, total: Math.floor(window.TOTAL_FRAMES) })');
      fps = Math.min(60, Math.max(1, f.fps)); total = Math.min(60 * 60, f.total);
      // A film drawn on one full canvas can hand over its pixels, which is quicker than a screenshot.
      const grab = await pg.evaluate("(() => { const c = document.querySelector('canvas#film'); return !!c && c.width >= 1280 && Math.abs(c.width / c.height - 16 / 9) < 0.01; })()");
      while (next < total) {
        stopped();
        const i = next++;
        const data = grab
          ? (await slow(pg.evaluate(`window.renderFrame(${i}), document.querySelector('canvas#film').toDataURL('image/jpeg', 0.93)`))).split(',')[1]
          : (await slow(pg.evaluate(`window.renderFrame(${i}), new Promise((r) => requestAnimationFrame(() => r(0)))`)), (await pg.shot(92)).toString('base64'));
        await fs.promises.writeFile(path.join(dir, `${String(i).padStart(5, '0')}.jpg`), data, 'base64');
        onFrame(++done, total);
      }
    });
    await Promise.all(Array.from({ length: PAGES }, draw));
    stopped();
    const join = (codec) => new Promise((resolve) => {
      const p = startProcess(ffmpeg, ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(dir, '%05d.jpg'), '-vf', 'scale=1280:720', ...codec, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outFile], { stdio: 'ignore' });
      const stop = () => killGroup(p); signal?.addEventListener('abort', stop);
      p.on('error', () => resolve(false)); p.on('exit', (c) => { signal?.removeEventListener('abort', stop); resolve(c === 0); });
    });
    const ok = await join(['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19']) || await join(['-c:v', 'h264_videotoolbox', '-b:v', '6M']);
    stopped();
    return ok && fs.statSync(outFile).size > 1000;
  } finally { dropTemp(dir); }
}
