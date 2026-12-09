// HTTP pieces: who may talk to us, safe static files, server-sent events.
import fs from 'node:fs';
import path from 'node:path';

const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };

/** A web page elsewhere can reach 127.0.0.1, under its own name (DNS rebinding) or with its own Origin. Neither gets in. */
export function fromHere(req, port, publicHost = null) {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  const origins = hosts.map((h) => `http://${h}`);
  if (publicHost) {
    hosts.push(`${publicHost}:${port}`);
    origins.push(`https://${publicHost}:${port}`);
  }
  if (!hosts.includes(req.headers.host)) return false;
  const o = req.headers.origin;
  return o === undefined || origins.includes(o);
}

export function send(res, code, body, headers = {}) {
  const json = typeof body !== 'string' && !Buffer.isBuffer(body);
  res.writeHead(code, { 'content-type': json ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers });
  res.end(json ? JSON.stringify(body) : body);
}

/** The file for a URL path inside root, or null: no dot files, nothing outside, also not through a link. */
export function fileIn(root, urlPath) {
  let p; try { p = decodeURIComponent(urlPath); } catch { return null; }
  if (/[\0\\]/.test(p)) return null;
  const parts = p.split('/').filter(Boolean);
  if (!parts.length || parts.some((x) => x.startsWith('.') || x.includes(':'))) return null;
  try {
    const base = fs.realpathSync(root), f = fs.realpathSync(path.join(base, ...parts));
    return f.startsWith(base + path.sep) && TYPE[path.extname(f)] && fs.statSync(f).isFile() ? f : null;
  } catch { return null; }
}

/**
 * A file that the AI made, or null. Its shell can put a link or a pipe where a file should be, and the server has no fence:
 * only a plain file with one name counts, opened so that it cannot be swapped for a link in between.
 */
export function openMade(dir, name, max = 4e8) {
  let fd = null;
  try {
    const at = fs.lstatSync(path.join(dir, name));
    if (!at.isFile() || at.nlink > 1 || at.size > max) return null;
    fd = fs.openSync(path.join(dir, name), fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
    const st = fs.fstatSync(fd);
    if (st.ino === at.ino && st.isFile() && st.nlink === 1) return { fd, size: st.size };
  } catch { /* below */ }
  if (fd !== null) fs.closeSync(fd);
  return null;
}
export function readMade(dir, name) { const m = openMade(dir, name); if (!m) return null; try { return fs.readFileSync(m.fd); } finally { fs.closeSync(m.fd); } }
/** Writes beside made files: never through something that was planted there. */
export function putMade(dir, name, data) { const f = path.join(dir, name); fs.rmSync(f, { recursive: true, force: true }); fs.writeFileSync(f, data, { flag: 'wx' }); }

/** made: { fd, size } from openMade, streamed instead of the path, so that what was checked is what is sent. */
export function sendFile(req, res, file, headers = {}, made = null) {
  const size = made?.size ?? fs.statSync(file).size, h = { 'content-type': TYPE[path.extname(file)], 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'accept-ranges': 'bytes', ...headers };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  let from = 0, to = size - 1, code = 200;
  if (m && (m[1] || m[2])) { // video players ask for pieces
    from = m[1] ? +m[1] : Math.max(0, size - +m[2]); to = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
    if (from > to) { if (made) fs.closeSync(made.fd); res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
    code = 206; h['content-range'] = `bytes ${from}-${to}/${size}`;
  }
  res.writeHead(code, { ...h, 'content-length': size ? to - from + 1 : 0 });
  if (req.method === 'HEAD' || !size) { if (made) fs.closeSync(made.fd); return res.end(); }
  fs.createReadStream(made ? null : file, { ...(made && { fd: made.fd }), start: from, end: to }).on('error', () => res.destroy()).pipe(res);
}

export function sse(req, res) {
  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', connection: 'keep-alive' });
  res.flushHeaders(); res.socket?.setNoDelay(true);
  const beat = setInterval(() => res.write(':\n\n'), 15000);
  res.on('close', () => clearInterval(beat));
  return { event: (name, data, id) => { if (!res.writableEnded) res.write(`${id ? `id: ${id}\n` : ''}event: ${name}\ndata: ${JSON.stringify(data)}\n\n`); }, end: () => { clearInterval(beat); res.end(); } };
}

export async function readBody(req, max = 64 * 1024) {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw Object.assign(new Error('Send JSON.'), { status: 415 });
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw Object.assign(new Error('That is too long.'), { status: 413 }); parts.push(c); }
  try { const b = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); if (b && typeof b === 'object' && !Array.isArray(b)) return b; } catch { /* below */ }
  throw Object.assign(new Error('That is not JSON.'), { status: 400 });
}
