// Talks to server.mjs on this computer.
export class ApiError extends Error {
  constructor(message, info = {}) { super(message); Object.assign(this, info); }
}

// Reads server-sent events from any response, so GET and POST streams work alike.
export async function readEvents(body, on) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    buf += value || '';
    let m;
    while ((m = buf.match(/\r?\n\r?\n/))) {
      const block = buf.slice(0, m.index);
      buf = buf.slice(m.index + m[0].length);
      let event = '', data = '';
      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data += line.slice(5).trim();
      }
      if (!data && !event) continue;
      let obj = {};
      try { obj = JSON.parse(data || '{}'); } catch { continue; }
      on(event || obj.type, obj);
    }
    if (done) return;
  }
}

export function createLiveApi(token) {
  const url = (path) => path + (path.includes('?') ? '&' : '?') + 'k=' + encodeURIComponent(token);

  async function request(path, body, signal) {
    let r;
    try {
      r = await fetch(url(path), {
        method: body ? 'POST' : 'GET', signal,
        headers: body ? { 'content-type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      if (signal?.aborted) throw e;
      throw new ApiError('The game is not answering.', { code: 'server' });
    }
    if (!r.ok) {
      const info = await r.json().catch(() => ({}));
      throw new ApiError(info.message || info.error || `The game answered ${r.status}.`, { code: info.code || String(r.status), ...info });
    }
    return r;
  }
  const json = async (path, body) => (await request(path, body)).json().catch(() => ({}));

  // One stream. Ends with on('broken') if it stopped before an event in `last`.
  function stream(path, body, last, on) {
    const ctl = new AbortController();
    let finished = false;
    (async () => {
      try {
        const r = await request(path, body, ctl.signal);
        await readEvents(r.body, (event, data) => {
          if (ctl.signal.aborted) return;
          if (last.includes(event)) finished = true;
          on(event, data);
        });
        if (!finished && !ctl.signal.aborted) on('broken', {});
      } catch (e) {
        if (!ctl.signal.aborted && !finished) on('broken', { error: e.message, code: e.code });
      }
    })();
    return () => ctl.abort();
  }

  return {
    recorded: false,
    hello: () => json('/api/hello'),
    setEngine: (id) => json('/api/engine', { id }),
    reads: (id, on) => json('/api/reads', { id, on }),
    own: () => json('/api/own', {}),
    lines: () => json('/api/lines'),
    ending: () => json('/api/ending', {}),
    scan: (opts, on) => stream('/api/scan' + (opts?.fresh ? '?fresh=1' : ''), null, ['done', 'error'], on),
    talk: (who, text, on) => stream('/api/talk', { who, text }, ['done', 'error'], on),
    make: (body) => json('/api/make', body),
    // Replays from the start each time, so a dropped connection is simply opened again.
    // `after` is the last version already seen: a redo replays it first.
    events(id, on, after = 0) {
      let close = () => {}, stopped = false, tries = 0, over = false;
      const open = () => {
        close = stream(`/api/work/${encodeURIComponent(id)}/events`, null, ['ready'], (event, data) => {
          if ((event === 'ready' && !((data.work || data).version <= after)) || (event === 'status' && data.state === 'failed')) over = true;
          if (event !== 'broken') { tries = 0; return on(event, data); }
          if (stopped || over) return;
          if (++tries > 5) return on('status', { state: 'failed', error: data.error || 'Lost touch with the game.' });
          setTimeout(() => !stopped && open(), 400 * 2 ** tries);
        });
      };
      open();
      return () => { stopped = true; close(); };
    },
    work: () => json('/api/work'),
    copyUrl: (id) => url(`/api/work/${encodeURIComponent(id)}/copy`),
    keep: (id) => json(`/api/work/${encodeURIComponent(id)}/keep`, {}),
    back: (id, text) => json(`/api/work/${encodeURIComponent(id)}/back`, { text }),
    bigger: (id, format) => json(`/api/work/${encodeURIComponent(id)}/bigger`, { format }),
    stop: (id) => json(`/api/work/${encodeURIComponent(id)}/stop`, {}),
    memory: (who) => json(`/api/memory/${who}`),
    heard: (id) => json(`/api/finding/${encodeURIComponent(id)}/heard`, {}),
    wrong: (id) => json(`/api/finding/${encodeURIComponent(id)}/wrong`, {}),
    // With what is true: they answer, and the claim comes back put right, or not at all.
    correct: (id, text, on) => stream(`/api/finding/${encodeURIComponent(id)}/wrong`, { text }, ['done', 'error'], on),
    kit: () => json('/api/kit'),
    writeKit: (engine) => json('/api/kit', { engine }),
  };
}
