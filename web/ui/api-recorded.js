// Plays back a recording of a real run on the sample month, so the game opens from a link with no AI behind it.
// Same methods as api-live.js. The folder:
//
// recorded/index.json
// {
//   engines: [{id,label,installed,sessions,share}], engine: 'claude',
//   lines: [AskLine],                 // what the cat can bring; each has its answer in talk
//   ending: {title, lines},           // said when all six forms have been made
//   read: Read,                       // the whole result of the scan, as /api/scan `done` sends it
//   scan: [{t, event, data}],         // the scan's own events, t = ms from the start
//   talk: { designer: [{ask, text, offers: [Offer]}], … },   // ask = what the player can say, text = the real answer
//   works: [{
//     work: Work,                     // as /api/work sends it when ready; url and thumb relative to recorded/
//     events: [{t, event, data}],     // its /api/work/:id/events, t = ms from the start
//     offerId, findingId,             // what started it, or
//     redoes: '<work id>', correction: '<the note it was sent back with>', // it is that work after "Send it back", or
//     bigger: '<work id>'             // it is that work handed on in a bigger form
//   }]
// }
import { ApiError } from './api-live.js';
import { t } from './copy.js';
import { wait } from './dom.js';
import { person } from './people.js';

const LONGEST = 24000; // a job that really took four minutes plays in 24 seconds, and the screen says so

export async function createRecordedApi(base) {
  let rec;
  const load = async () => {
    if (rec) return rec;
    const r = await fetch(base + 'index.json').catch(() => null);
    if (!r?.ok) throw new ApiError('The recording is missing.', { code: 'server' });
    return (rec = await r.json());
  };
  const abs = (u) => (u && !/^[a-z]+:/i.test(u) ? new URL(base + u.replace(/^\.?\//, ''), document.baseURI).href : u);
  const started = new Map(); // id → entry, once the player has asked for it
  const done = new Set();
  const entries = () => rec?.works || [];
  const find = (id) => entries().find((e) => e.work.id === id);
  // Bigger forms of a thing, also offered on the version that came back after a note.
  const biggerOnes = (id) => { const ids = [id, find(id)?.redoes]; return entries().filter((e) => e.bigger && ids.includes(e.bigger)); };
  const speed = (e) => Math.max(1, (e.events.at(-1)?.t || 0) / LONGEST);
  // A rule counts as remembered only if this player sent something back with it.
  const taught = (text) => [...started.values()].some((e) => e.correction === text);
  const shown = (e) => ({ ...e.work, rulesUsed: (e.work.rulesUsed || []).filter((r, i) => taught(e.work.rulesFrom?.[i] ?? r.text ?? r)), url: abs(e.work.url), thumb: abs(e.work.thumb), kept: !!e.kept });
  const begin = (e, missing) => {
    if (!e) throw new ApiError(missing, { code: 'recorded' });
    started.set(e.work.id, e);
    return { id: e.work.id, who: e.work.who };
  };

  // Plays a list of timed events; returns a way to stop it.
  function play(events, rate, on) {
    let stopped = false;
    (async () => {
      let at = 0;
      for (const e of events) {
        await wait(Math.max(0, (e.t - at) / rate));
        at = e.t;
        if (stopped) return;
        on(e.event, e.data);
      }
    })();
    return () => (stopped = true);
  }
  return {
    recorded: true,
    async hello() {
      const r = await load();
      const ran = r.engine || r.read.engine || 'claude';
      return { engines: (r.engines || r.read.engines || []).filter((e) => e.id === ran).map((e) => ({ installed: true, ...e })), engine: ran, sample: true, hasRead: false, user: r.user || {} };
    },
    async setEngine() {},
    async lines() { return rec.lines || []; },
    async ending() { return rec.ending || { title: '', lines: [] }; },
    scan(_, on) {
      return play(rec.scan, Math.max(1, rec.scan.at(-1).t / 20000), on);
    },
    // What this person was really asked in the recording. Offered as buttons; nothing else has an answer.
    asks: (who) => (rec.talk?.[who] || []).map((x) => x.ask).filter((a) => a !== t('find.more.say') && !a.startsWith(t('cat.say'))),
    talk(who, text, on) {
      const turns = rec.talk?.[who] || [];
      const turn = turns.find((x) => x.ask === text) || (text === t('find.more.say') ? turns[0] : null);
      let stopped = false;
      (async () => {
        await wait(700);
        const words = (turn?.text || t('talk.recorded', { name: person(who).name })).match(/\S+\s*/g) || [];
        for (const w of words) { if (stopped) return; on('delta', { text: w }); await wait(28); }
        for (const o of turn?.offers || []) on('offer', o);
        on('done', {});
      })();
      return () => (stopped = true);
    },
    async make(b) { return begin(entries().find((e) => (b.offerId && e.offerId === b.offerId) || (b.findingId && e.findingId === b.findingId && !e.redoes)), t('rec.make')); },
    events(id, on) {
      const e = started.get(id);
      return play(e.events, speed(e), (event, data) => { if (event === 'ready') done.add(id); on(event, event === 'ready' ? shown(e) : data); });
    },
    async work() { return []; },
    async keep(id) { const e = find(id); if (e) e.kept = true; },
    canRedo: (id) => entries().some((e) => e.redoes === id),
    redoText: (id) => entries().find((e) => e.redoes === id)?.correction || null,
    async back(id) { return begin(entries().find((e) => e.redoes === id), t('rec.back', { name: '' })); },
    biggerFrom: (id) => biggerOnes(id).map((e) => e.work.format),
    takerOf: (id, format) => biggerOnes(id).find((e) => e.work.format === format)?.work.who,
    async bigger(id, format) { return begin(biggerOnes(id).find((e) => e.work.format === format), t('rec.make')); },
    async stop() {},
    async memory(who) { return { rules: [...started.values()].filter((e) => e.redoes && e.work.who === who && e.correction).map((e) => ({ text: e.correction })), memories: [] }; },
    async wrong() {},
    async kit() { return { files: [] }; },
    async writeKit() { return { paths: [] }; },
    realSeconds: (id) => { const e = started.get(id); return e && speed(e) > 1.2 ? (e.events.at(-1)?.t || 0) / 1000 : null; },
  };
}
