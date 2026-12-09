// Plays back a recording of a real run on the sample month (node team/record.mjs), so the game opens from a link
// with no AI behind it. Same methods as api-live.js. What it reads from recorded/index.json:
//
//   engine, engines: [{id, label, installed, sessions}]
//   scan: [{t, event, data}]                    /api/scan as it streamed (progress, reading, mission…, done); t = ms from the start
//   works: [{ missionId, work, events, redoes?, note? }]
//                                               each version that was made: the first (no redoes), then each Comment with its note.
//                                               work is the Work from `ready` (null if it failed), url and thumb relative to recorded/.
//                                               Go plays the first; its events start with the plan (`plan`).
//   plans: { <missionId>: [{t, event, data}] }  only in recordings made before Go planned: the plan said before the work,
//                                               played here as the work's first line. `kept` on a version: where it landed then.
//   ending: { lines: [{who, text}] }
//   talks: [{ who, text, events }]              optional: /api/talk as it streamed (delta…, mission?, done) for what was typed then
//   viewer: { sessions: [Session], turns: { <sessionId>: [Turn] } }
//                                               /api/sessions and /api/sessions/:id of the sample month; search runs here
import { ApiError } from './api-live.js';
import { t } from './copy.js';
import { wait } from './dom.js';

const LONGEST = 24000; // a job that really took four minutes plays in 24 seconds, and the screen says so

export async function createRecordedApi(base) {
  const r = await fetch(base + 'index.json').catch(() => null);
  if (!r?.ok) throw new ApiError('The recording is missing.', { code: 'server' });
  const rec = await r.json();
  const abs = (u) => (u && !/^[a-z]+:/i.test(u) ? new URL(base + u.replace(/^\.?\//, ''), document.baseURI).href : u);
  const entries = rec.works || [];
  const idOf = (e) => e.redoes || e.work?.id || `w${e.missionId.slice(1)}`;
  const versions = (work) => entries.filter((e) => idOf(e) === work); // in the order they were made
  const at = new Map(); // work id → which version this player has got to
  const now = (work) => versions(work)[at.get(work) || 0];
  const none = () => new ApiError(t('rec.none'), { code: 'recorded' });

  // Plays a list of timed events, `rate` times faster; returns a way to stop it.
  function play(events = [], rate, on) {
    let stopped = false;
    (async () => {
      let last = 0;
      for (const e of events) {
        await wait(Math.max(0, (e.t - last) / rate));
        last = e.t;
        if (stopped) return;
        on(e.event, e.data);
      }
    })();
    return () => (stopped = true);
  }
  const speed = (events, longest) => Math.max(1, (events?.at(-1)?.t || 0) / longest);
  // An older recording said the plan before Go: it plays as the work's first line, and the work after it.
  function planned(e) {
    const done = !e.redoes && !e.events.some((x) => x.event === 'plan') && rec.plans?.[e.missionId]?.find((x) => x.event === 'done');
    if (!done?.data?.plan) return e.events;
    const i = e.events.findIndex((x) => x.event === 'status' && x.data.state === 'working'), t0 = i >= 0 ? e.events[i].t : 0;
    return [...e.events.slice(0, i + 1), { t: t0 + done.t, event: 'plan', data: { text: done.data.plan } }, ...e.events.slice(i + 1).map((x) => ({ ...x, t: x.t + done.t }))];
  }
  // Where it landed: a file in the project folder (an older recording ran Keep for that), or the branch for code.
  const missionOf = (id) => rec.read?.missions?.find((m) => m.id === id) || rec.talks?.flatMap((x) => x.events).find((x) => x.event === 'mission' && x.data.id === id)?.data;
  function landedOf(e) {
    const m = missionOf(e.missionId), l = (typeof e.kept === 'object' && e.kept) || (e.work.landed?.kind === 'local' && m?.project?.path ? { kind: 'file', where: m.lands } : e.work.landed);
    return l && { ...l, file: l.file || (l.kind === 'branch' ? undefined : l.where.split('/').pop()) };
  }

  return {
    recorded: true,
    missions: rec.read?.missions || [], // the month's cards: in the sample each teammate holds theirs until tapped
    async hello() {
      const ran = rec.engine || 'claude';
      return { engines: (rec.engines || []).filter((e) => e.id === ran).map((e) => ({ ...e, installed: true })), engine: ran, sample: true, hasRead: false };
    },
    async setEngine() {},
    async setRoute() {},
    scan(_, on) { return play(rec.scan, speed(rec.scan, 20000), on); },
    async stop() { return { ok: true, left: [] }; },
    // Talking: only what was really typed in the run, and what came back.
    talkLine: (who) => rec.talks?.find((x) => x.who === who)?.text || null,
    talk(who, _, on) {
      const x = rec.talks?.find((y) => y.who === who);
      if (x) return play(x.events, speed(x.events, 4000), on);
      on('error', { message: t('rec.none'), code: 'recorded' });
      return () => {};
    },
    async go(mission) {
      const first = entries.find((e) => e.missionId === mission && !e.redoes);
      if (!first) throw none();
      at.set(idOf(first), 0);
      return { workId: idOf(first) };
    },
    events(work, on, after = 0) {
      const e = now(work);
      if (!e || (e.work && (e.work.version || 1) <= after)) return () => {};
      const events = planned(e);
      return play(events, speed(events, LONGEST), (event, data) =>
        on(event, event === 'ready' && e.work ? { work: { ...e.work, url: abs(e.work.url), thumb: abs(e.work.thumb), landed: landedOf(e) } } : data));
    },
    async work() { return []; },
    // A comment can only be the one really sent in the run.
    redoNote: (work) => versions(work)[(at.get(work) || 0) + 1]?.note || null,
    async comment(work) {
      const n = (at.get(work) || 0) + 1;
      if (!versions(work)[n]) throw none();
      at.set(work, n);
      return { id: work, version: versions(work)[n].work?.version };
    },
    async killWork() {},
    realSeconds(work) { const e = now(work); return e && speed(e.events, LONGEST) > 1.2 ? e.events.at(-1).t / 1000 : null; },
    async sessions(q = '') {
      const all = rec.viewer?.sessions || [], words = q.toLowerCase().split(/\s+/).filter(Boolean);
      if (!words.length) return { sessions: all, read: true };
      return { read: true, sessions: all.map((s) => ({ ...s, hits: (rec.viewer.turns?.[s.id] || []).filter((x) => words.every((w) => (x.you || '').toLowerCase().includes(w))).slice(0, 5).map((x) => ({ turn: x.n, text: x.you })) })).filter((s) => s.hits.length) };
    },
    async session(id) { const s = rec.viewer?.sessions?.find((x) => x.id === id); return s ? { session: s, turns: rec.viewer.turns?.[id] || [] } : null; },
    async learned() { return { lines: rec.ending?.lines || [] }; },
    async teach() { throw none(); },
  };
}
