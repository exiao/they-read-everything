// Plays back a recording of a real run on the sample month (node team/record.mjs), so the game opens from a link
// with no AI behind it. Same methods as api-live.js. Supports 2-option v1 -> steer -> v2 steering on all 5 demo builders.
import { ApiError } from './api-live.js';
import { t } from './copy.js';
import { wait } from './dom.js';

const SCAN_CAP = 5500; // chat scan plays in at most 5.5 seconds
const LONGEST = 8500; // even a multi-minute real run plays in 8.5 seconds, while showing the real time
// Teammates stay away at their desks about twice as long as the raw replay, so the build reads as real work (never past 12 s).
const BUILD_STRETCH = 2;
const BUILD_CAP = 12000;

// Shared 2-option steering specs for all 5 demo deliverables (matches ?v=1|2&vibe=...&angle=a|b|c&fix=a|b contract).
const DEMO_STEERS = {
  m_daytrip_proto: {
    a: {
      note: 'Group stops by walkable neighborhood with walk times',
      rule: 'Group trip stops by walkable neighborhood with real walk times.',
      summary: 'Grouped by walkable neighborhood with walk times between stops. Walking drops to 20 minutes with zero cabs.',
      url: 'w/w_daytrip_proto_v2/daytrip-prototype.html',
      say1: 'Grouping your Lisbon stops into two walkable neighborhoods.',
      say2: 'Adding real walk times between every stop.',
    },
    b: {
      note: 'Trim to 4 relaxed stops with rainy-day backups',
      rule: 'Keep weekend plans to 4 relaxed stops with indoor rainy-day backups.',
      summary: 'Trimmed to 4 unhurried stops. Tap the rainy-day backup toggle on any stop to flip to a cozy indoor spot nearby.',
      url: 'w/w_daytrip_proto_v2/daytrip-prototype.html',
      say1: 'Trimming the itinerary down to 4 unhurried stops.',
      say2: 'Adding clickable indoor rainy-day backups on every card.',
    },
  },
  m_daytrip_map: {
    a: {
      note: 'Color steep uphill climbs vs. easy flat walks on the 3D path',
      rule: 'Color-code steep climbs vs. easy flat walks on every 3D route map.',
      summary: 'Color-coded every segment on the 3D path: emerald green for easy flat walks, terracotta red for steep uphill climbs.',
      url: 'w/w_daytrip_map/daytrip-3d-map.html',
      say1: 'Measuring elevation gain between each Lisbon stop.',
      say2: 'Coloring steep uphill climbs terracotta red and easy flat walks emerald green.',
    },
    b: {
      note: 'Pin walk-time labels directly onto each 3D path segment',
      rule: 'Pin walk-time labels directly onto 3D path segments with an animated walk preview.',
      summary: 'Pinned walk-time badges directly onto each 3D path segment and added a Walk route button to animate stops 1 to 4.',
      url: 'w/w_daytrip_map/daytrip-3d-map.html',
      say1: 'Pinning walk-time badges directly onto each 3D path midpoint.',
      say2: 'Adding a Walk route button to preview stops 1 to 4.',
    },
  },
  m_daytrip_launch: {
    a: {
      note: 'Cut the startup buzzwords. Write like a friend sharing a trip',
      rule: 'Cut startup buzzwords and write like a knowledgeable friend sharing a real trip.',
      summary: 'Cut the corporate jargon and rewrote the page in plain English with real Lisbon, Kyoto, and Mexico City previews.',
      url: 'w/w_daytrip_launch/daytrip-launch-page.html',
      say1: 'Cutting every corporate buzzword from the hero and cards.',
      say2: 'Rewriting the page like a friend recommending a weekend trip.',
    },
    b: {
      note: 'Put a live interactive Lisbon Saturday preview above the fold',
      rule: 'Lead launch pages with an interactive product preview above the fold instead of intro prose.',
      summary: 'Cut the long intro and placed a live interactive Lisbon Saturday stop-swapper right above the fold.',
      url: 'w/w_daytrip_launch/daytrip-launch-page.html',
      say1: 'Trimming the intro down to one clear line.',
      say2: 'Moving an interactive Lisbon Saturday preview right above the fold.',
    },
  },
  m_daytrip_story: {
    a: {
      note: 'Open right on the 14-browser-tab mess before showing Daytrip',
      rule: 'Open visual stories on the messy before-state before introducing the product.',
      summary: 'Dropped the slow overview slide and opened straight on 14 messy travel tabs collapsing into one calm Daytrip map.',
      url: 'w/w_daytrip_story/daytrip-launch-story.html',
      say1: 'Cutting the corporate title slide.',
      say2: 'Opening straight on 14 chaotic browser tabs collapsing into one walkable card.',
    },
    b: {
      note: 'Cut half the words so every scene lands in 3 seconds',
      rule: 'Keep visual story scenes under 8 words so every frame lands in 3 seconds.',
      summary: 'Trimmed every scene to 6–8 punchy poster words with an auto-play bar so the whole story lands in seconds.',
      url: 'w/w_daytrip_story/daytrip-launch-story.html',
      say1: 'Cutting each scene down to 6–8 poster words.',
      say2: 'Adding a fast auto-play progress bar across all scenes.',
    },
  },
  m_daytrip_research: {
    a: {
      note: 'Rank the top 3 trip-breakers with 1 clear product fix beside each',
      rule: 'Rank research findings into a top-3 table with one concrete product fix beside each.',
      summary: 'Turned the raw interview dump into a ranked table of the top 3 trip-breakers with one concrete product fix beside each.',
      docUrl: 'w/w_daytrip_research/daytrip-traveler-notes-v2a.md',
      say1: 'Ranking the top 3 trip-breakers across all five traveler transcripts.',
      say2: 'Pairing each trip-breaker with one concrete Daytrip product fix.',
    },
    b: {
      note: "Turn the interviews into a sharp Do / Don't checklist for the squad",
      rule: "Convert raw user interviews into a short quote-backed Do / Don't build checklist.",
      summary: "Turned the five traveler transcripts into a sharp Do / Don't build checklist backed by direct quotes.",
      docUrl: 'w/w_daytrip_research/daytrip-traveler-notes-v2b.md',
      say1: 'Distilling five traveler interviews into clear squad rules.',
      say2: "Building a quote-backed Do / Don't checklist for the squad.",
    },
  },
};

export async function createRecordedApi(base) {
  const r = await fetch(base + 'index.json').catch(() => null);
  if (!r?.ok) throw new ApiError('The recording is missing.', { code: 'server' });
  const rec = await r.json();
  const abs = (u) => (u && !/^[a-z]+:/i.test(u) ? new URL(base + u.replace(/^\.?\//, ''), document.baseURI).href : u);
  const entries = rec.works || [];
  const idOf = (e) => e.redoes || e.work?.id || `w${e.missionId.slice(1)}`;
  const versions = (work) => entries.filter((e) => idOf(e) === work); // in the order they were made
  const firstEntryOf = (work) => entries.find((e) => idOf(e) === work && !e.redoes) || versions(work)[0];
  const at = new Map(); // work id → version number (1 or 2+)
  const chosenFix = new Map(); // work id → { fix: 'a'|'b', note: string }
  const docCache = new Map();
  const started = new Set(), delivered = new Set(), steered = new Set(), kept = new Set(), stopped = new Set();
  const rules = [], dismissedRules = new Set();
  const none = () => new ApiError(t('rec.none'), { code: 'recorded' });

  async function fetchDoc(relPath, fallback = '') {
    if (!relPath) return fallback;
    const href = abs(relPath);
    if (docCache.has(href)) return docCache.get(href);
    try {
      const resp = await fetch(href);
      if (resp.ok) {
        const text = await resp.text();
        if (text.trim()) { docCache.set(href, text); return text; }
      }
    } catch { /* fall back to inline text */ }
    return fallback;
  }

  // Plays a list of timed events, `rate` times faster; returns a way to stop it.
  function play(events = [], rate, on) {
    let isStopped = false;
    (async () => {
      let last = 0;
      for (const e of events) {
        await wait(Math.max(0, (e.t - last) / rate));
        last = e.t;
        if (isStopped) return;
        await on(e.event, e.data);
      }
    })();
    return () => (isStopped = true);
  }
  const speed = (events, longest) => Math.max(1, (events?.at(-1)?.t || 0) / longest);
  const buildRate = (events) => {
    const rate = speed(events, LONGEST), shown = (events?.at(-1)?.t || 0) / rate;
    return rate / Math.max(1, Math.min(BUILD_STRETCH, BUILD_CAP / Math.max(1, shown)));
  };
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

  function steerOptionsFor(workId) {
    const first = firstEntryOf(workId);
    if (!first) return [];
    const curV = at.get(workId) || 1;
    if (curV > 1) return [];
    const spec = DEMO_STEERS[first.missionId];
    if (!spec) {
      const next = versions(workId)[1];
      return next?.note ? [{ id: 'a', note: next.note, rule: next.note }] : [];
    }
    // Let index.json override note/summary/rule if @copywriter provided explicit steerOptions on the entry.
    const recOpts = first.steerOptions || first.work?.steerOptions || null;
    return ['a', 'b'].map((id) => {
      const baseOpt = spec[id];
      const override = Array.isArray(recOpts) ? recOpts.find((x) => (x.fix || x.id) === id) : recOpts?.[id];
      return {
        id,
        note: override?.note || baseOpt.note,
        rule: override?.rule || baseOpt.rule,
        everyone: !!(override?.everyone),
        summary: override?.summary || baseOpt.summary,
        url: override?.url || baseOpt.url || null,
        docUrl: override?.docUrl || baseOpt.docUrl || null,
        say1: override?.say1 || baseOpt.say1,
        say2: override?.say2 || baseOpt.say2,
      };
    });
  }

  return {
    recorded: true,
    async hello() {
      const ran = rec.engine || 'claude';
      return { engines: (rec.engines || []).filter((e) => e.id === ran).map((e) => ({ ...e, installed: true })), engine: ran, sample: true, hasRead: false };
    },
    usage: async () => ({ recorded: true, sample: true, calls: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0, costUsd: 0, hasReportedUsage: false, runs: [] }),
    async setEngine() {},
    async setRoute() {},
    scan(_, on) { return play(rec.scan, speed(rec.scan, SCAN_CAP), on); },
    async stop(mission) { if (mission) stopped.add(mission); return { ok: true, left: [] }; },
    // Talking: only what was really typed in the run, and what came back.
    talkLine: (who) => rec.talks?.find((x) => x.who === who)?.text || null,
    talk(who, _, on) {
      const x = rec.talks?.find((y) => y.who === who);
      if (x) return play(x.events, speed(x.events, 3200), on);
      on('error', { message: t('rec.none'), code: 'recorded' });
      return () => {};
    },
    async go(mission) {
      const first = entries.find((e) => e.missionId === mission && !e.redoes);
      if (!first) throw none();
      started.add(mission);
      const wid = idOf(first);
      at.set(wid, 1);
      chosenFix.delete(wid);
      return { workId: wid };
    },
    events(workId, on, after = 0) {
      const ver = at.get(workId) || 1;
      if (ver <= after) return () => {};
      const first = firstEntryOf(workId);
      if (!first) return () => {};

      if (ver === 1) {
        const events = planned(first);
        return play(events, buildRate(events), async (event, data) => {
          if (event === 'ready') {
            if (first.missionId) delivered.add(first.missionId);
            let work = {
              ...first.work,
              version: 1,
              url: abs(first.work.url),
              thumb: abs(first.work.thumb),
              landed: landedOf(first),
            };
            if (work.kind === 'doc' && first.missionId === 'm_daytrip_research') {
              work.text = await fetchDoc('w/w_daytrip_research/daytrip-traveler-notes.md', work.text || '');
            }
            on('ready', { work });
            return;
          }
          on(event, data);
        });
      }

      // Version 2+: rebuild based on chosen steering fix (a or b).
      const picked = chosenFix.get(workId) || { fix: 'a', note: '' };
      const specAll = DEMO_STEERS[first.missionId];
      const spec = specAll?.[picked.fix] || specAll?.a || null;
      const recordedV2 = versions(workId).find((e) => e.redoes && e.fix === picked.fix)
        || (picked.fix === 'a' ? versions(workId).find((e) => e.redoes && !e.fix) : null)
        || null;
      const baseWork = recordedV2?.work || first.work;
      const fixNote = picked.note || spec?.note || recordedV2?.note || '';
      const fixRule = recordedV2?.rule || recordedV2?.work?.proposedRule?.text || spec?.rule || fixNote;
      const fixSummary = recordedV2?.work?.summary || spec?.summary || baseWork.summary;
      const v2Url = recordedV2?.work?.url ? abs(recordedV2.work.url) : spec?.url ? abs(spec.url) : abs(baseWork.url);
      const synthEvents = [
        { t: 40, event: 'status', data: { state: 'working' } },
        { t: 280, event: 'say', data: { text: spec?.say1 || `Rebuilding with your note: ${fixNote}` } },
        { t: 1050, event: 'say', data: { text: spec?.say2 || 'Polishing the new version for you to compare.' } },
        { t: 1750, event: 'ready', data: {} },
      ];
      return play(synthEvents, buildRate(synthEvents), async (event, data) => {
        if (event === 'ready') {
          if (first.missionId) delivered.add(first.missionId);
          let text = baseWork.text || null;
          if (baseWork.kind === 'doc' && spec?.docUrl) {
            text = await fetchDoc(spec.docUrl, text || '');
          }
          const work = {
            ...baseWork,
            id: workId,
            version: ver,
            fix: picked.fix,
            lastNote: fixNote,
            summary: fixSummary,
            text,
            url: baseWork.kind === 'doc' ? null : v2Url,
            thumb: abs(baseWork.thumb),
            landed: landedOf(first),
            rulesUsed: [],
            proposedRule: {
              text: fixRule,
              steeredNote: fixNote,
              everyone: !!(recordedV2?.work?.proposedRule?.everyone || spec?.everyone),
              saved: false,
              dismissed: false,
            },
          };
          on('ready', { work });
          return;
        }
        on(event, data);
      });
    },
    async work() { return []; },
    // All 5 demo builders offer 2 concrete steering choices on Draft 1.
    steerOptions: (workId) => steerOptionsFor(workId),
    redoNote: (workId) => steerOptionsFor(workId)[0]?.note || null,
    async comment(workId, note, opts = {}) {
      const first = firstEntryOf(workId);
      if (!first) throw none();
      const options = steerOptionsFor(workId);
      const matched = opts.fix
        ? options.find((o) => o.id === opts.fix)
        : options.find((o) => o.note === note) || options[0];
      const fix = opts.fix || matched?.id || 'a';
      const nextVer = (at.get(workId) || 1) + 1;
      if (first.missionId) steered.add(first.missionId);
      chosenFix.set(workId, { fix, note: note || matched?.note || '' });
      at.set(workId, nextVer);
      return { id: workId, version: nextVer, fix };
    },
    markKept(mission) { if (mission) kept.add(mission); },
    async getRules() { return { rules: [...rules] }; },
    async saveRule({ who, text, from = '', steeredNote = '', all = false } = {}) {
      const clean = String(text || '').trim();
      if (!clean) return { ok: false, rules: [...rules] };
      const key = clean.toLowerCase();
      const idx = rules.findIndex((r) => r.who === who && r.text.toLowerCase() === key);
      const entry = { who, text: clean, from, steeredNote: String(steeredNote || '').trim(), all: !!all, at: new Date().toISOString() };
      if (idx >= 0) rules[idx] = entry;
      else rules.push(entry);
      return { ok: true, rule: entry, rules: [...rules] };
    },
    async dismissRule(workId) {
      const wid = typeof workId === 'object' && workId ? workId.workId : workId;
      if (wid) dismissedRules.add(wid);
      return { ok: true };
    },
    async removeRule({ who, text } = {}) {
      const key = String(text || '').trim().toLowerCase();
      for (let i = rules.length - 1; i >= 0; i--) {
        if (rules[i].who === who && rules[i].text.toLowerCase() === key) rules.splice(i, 1);
      }
      return { ok: true, rules: [...rules] };
    },
    async killWork() {},
    realSeconds(workId) {
      if ((at.get(workId) || 1) > 1) return null;
      const e = firstEntryOf(workId);
      return e && speed(e.events, LONGEST) > 1.2 ? e.events.at(-1).t / 1000 : null;
    },
    async sessions(q = '') {
      const all = rec.viewer?.sessions || [], words = q.toLowerCase().split(/\s+/).filter(Boolean);
      if (!words.length) return { sessions: all, read: true };
      return { read: true, sessions: all.map((s) => ({ ...s, hits: (rec.viewer.turns?.[s.id] || []).filter((x) => words.every((w) => (x.you || '').toLowerCase().includes(w))).slice(0, 5).map((x) => ({ turn: x.n, text: x.you })) })).filter((s) => s.hits.length) };
    },
    async session(id) { const s = rec.viewer?.sessions?.find((x) => x.id === id); return s ? { session: s, turns: rec.viewer.turns?.[id] || [] } : null; },
    // Honest recap: never return fake pre-baked ending lines in demo mode.
    async learned() { return { lines: [] }; },
    async teach() { throw none(); },
  };
}
