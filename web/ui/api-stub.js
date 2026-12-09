// A stand-in for the server, for working on the screens with no AI behind them: open the game with ?stub.
// Same methods as api-live.js, with a made-up month (Nell, Tubside). Nothing here is real.
import { wait } from './dom.js';

const day = (d) => `2026-11-${String(d).padStart(2, '0')}T10:00:00.000Z`;
const MISSIONS = [
  { id: 'k1', who: 'investor', title: 'Recount the no-show rate without test salons', why: 'You put 31% in the PRD. Nobody checked the export.',
    quote: { text: '31% is perfect. put it in the first line of the PRD', t: day(9), project: 'deposits', chats: 1, session: 's2', turn: 2 },
    deliverable: { kind: 'table', file: 'no-show-recount.csv' }, project: { name: 'deposits', path: '/Users/nell/work/deposits', git: false }, lands: '~/work/deposits/no-show-recount.csv' },
  { id: 'k2', who: 'engineer', title: 'Show double bookings in the day view', why: 'You asked twice. It changed the colour, not the overlap.',
    quote: { text: 'the day view still hides it when two dogs are on one table', t: day(17), project: 'calendar', chats: 2, session: 's4', turn: 1 },
    deliverable: { kind: 'code', file: 'day-view.js' }, project: { name: 'calendar', path: '/Users/nell/work/calendar', git: true }, lands: 'branch team/double-bookings in ~/work/calendar' },
  { id: 'k3', who: 'marketer', title: 'Write the update Margo reads on a walk', why: 'You said no emojis three times. You still rewrote it by hand.',
    quote: { text: 'no emojis. i said no emojis', t: day(6), project: 'weekly-update', chats: 4, session: 's1', turn: 3 },
    deliverable: { kind: 'doc', file: 'weekly-update.md' }, project: { name: 'weekly-update', path: '/Users/nell/work/weekly-update', git: false }, lands: '~/work/weekly-update/weekly-update.md' },
  { id: 'k4', who: 'storyteller', title: 'Film a Monday of no-shows, groomer side', why: 'The PRD argues with numbers. The groomer you invented was the proof.',
    quote: { text: 'make it sound less keen so its believable', t: day(10), project: 'deposits', chats: 1, session: 's3', turn: 3 },
    deliverable: { kind: 'film', file: 'monday.mp4' }, project: { name: 'deposits', path: '/Users/nell/work/deposits', git: false }, lands: '~/work/deposits/monday.mp4' },
  { id: 'k5', who: 'designer', title: 'A waitlist page salons can share', why: 'The spec stalled on one question for nine days.',
    quote: { text: 'do we even need a waitlist page or just an email', t: day(20), project: 'waitlist', chats: 3, session: 's5', turn: 1 },
    deliverable: { kind: 'page', file: 'index.html' }, project: { name: 'waitlist', path: '/Users/nell/work/waitlist', git: false }, lands: '~/work/waitlist/index.html' },
];
const SESSIONS = [
  { id: 's1', engine: 'claude', project: 'weekly-update', at: day(6), title: 'write my weekly update for margo', turns: [
    ['write my weekly update for margo. 5 bullets, lead with the number, no emojis', 'Here is your update:\n\n🚀 Weekly Update\n- 11 new salons joined this week…', ['Write weekly-update.md']],
    ['shorter', 'Trimmed to 5 short bullets.'], ['no emojis. i said no emojis', 'Sorry about that. Removed.'], ['ok thats the one', 'Glad it works.']] },
  { id: 's2', engine: 'claude', project: 'deposits', at: day(9), title: 'how bad are no shows', turns: [
    ['heres the bookings export for sept and oct. how bad are no shows. i need one number for the PRD', 'I looked at data/bookings_sep_oct.csv. 124 of 400 bookings did not happen, which is 31%.', ['Read data/bookings_sep_oct.csv']],
    ['31% is perfect. put it in the first line of the PRD', 'Done. The PRD now opens with the 31% figure.', ['Edit PRD_deposits_v9_FINAL.md']], ['ok looks good', 'Great.']] },
  { id: 's3', engine: 'claude', project: 'deposits', at: day(10), title: 'pretend youre a groomer', turns: [
    ['pretend youre a groomer with a 2 table salon. would you want deposits', 'As a groomer, absolutely! No-shows cost me a lot.'],
    ['nice. write that up as a customer quote for the PRD', '"Deposits would give me peace of mind." Independent groomer, two tables'],
    ['make it sound less keen so its believable', '"I was sceptical at first, but deposits would make my Mondays easier."'], ['perfect', 'Added to section 2.']] },
  { id: 's4', engine: 'codex', project: 'calendar', at: day(17), title: 'double bookings in day view', turns: [
    ['the day view still hides it when two dogs are on one table', 'I changed the booking colour to red when two overlap.', ['Edit day-view.js']], ['thats not it. they overlap so you only see one', 'I see. I made the red brighter.']] },
  { id: 's5', engine: 'claude', project: 'waitlist', at: day(20), title: 'waitlist page or email', turns: [
    ['do we even need a waitlist page or just an email', 'Both have merits. A page gives you a link to share; an email is faster to start.'], ['ok lets decide later', 'Sounds good.']] },
];
const PLAN = 'You put 31% in the PRD from an export with test salons in it; I will count it again without them.';
const LABEL = { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini' };
const turnsOf = (s) => s.turns.map(([you, ai, tools = []], i) => ({ n: i + 1, t: s.at, you, ai, tools: tools.map((x) => ({ name: x.split(' ')[0], detail: x.split(' ').slice(1).join(' ') })) }));
const meta = ({ turns, at, ...s }) => ({ ...s, label: LABEL[s.engine], start: at, end: at, typed: turns.length });

const WORK = {
  table: { text: 'salon,bookings,no-shows,rate\nPaws & Claws,62,7,11%\nThe Damp Corgi,48,5,10%\nTest salon A,120,84,70%\nAll real salons,280,40,14%', data: { columns: ['salon', 'bookings', 'no-shows', 'rate'], rows: [['Paws & Claws', '62', '7', '11%'], ['The Damp Corgi', '48', '5', '10%'], ['Test salon A', '120', '84', '70%'], ['All real salons', '280', '40', '14%']] } },
  code: { diff: 'diff --git a/day-view.js b/day-view.js\n--- a/day-view.js\n+++ b/day-view.js\n@@ -12,7 +12,9 @@\n-  slot.append(first);\n+  for (const b of bookings) {\n+    slot.append(card(b, { lane: lanes.get(b.id) }));\n+  }\n', landed: { kind: 'branch', where: 'team/double-bookings in ~/work/calendar', diffStat: ' day-view.js | 14 +++++++++-----\n 1 file changed, 9 insertions(+), 5 deletions(-)' } },
  doc: { text: '# Week 46\n\n- **11 new salons**, 4 from referrals\n- Waitlist spec started\n- Gus fixed the double booking bug\n- Deposits PRD kicked off\n- Support is drowning in reschedule calls' },
  page: { url: 'data:text/html,' + encodeURIComponent('<body style="font:20px system-ui;background:#fdf6e3;padding:40px"><h1>Get on the Tubside waitlist</h1><p>Your clients book, you groom.</p><button>Join</button></body>') },
  film: { url: 'data:text/html,' + encodeURIComponent('<body style="margin:0;background:#222;color:#fff;font:24px system-ui;display:grid;place-items:center;height:100vh">Monday, 9:00. Table two is empty.</body>') },
};

export function createStubApi() {
  const board = new Map(MISSIONS.map((m) => [m.id, m]));
  const works = new Map();
  const rules = [];
  let extra = 0;
  const play = (steps, on) => { let off = false; (async () => { for (const [ms, e, d] of steps) { await wait(ms); if (off) return; on(e, d); } })(); return () => (off = true); };
  const workOf = (id, version = 1, note) => {
    const m = board.get(id.replace(/^w/, 'k').replace(/-v\d+$/, '')) || [...board.values()].find((x) => x.workId === id);
    const kind = m.deliverable.kind;
    const proposedRule = version > 1 && note ? { text: note, everyone: false, saved: false, dismissed: false } : null;
    return { id, missionId: m.id, who: m.who, kind, title: m.title, state: 'ready', version, seconds: 74, engine: 'claude', rulesUsed: [], proposedRule, summary: 'Here it is. The numbers moved.', lands: m.lands,
      plan: PLAN, suggest: ['Lead with the 14%', 'Shorter, for a phone', 'Drop the test salon row'],
      landed: kind === 'code' ? { kind: 'branch', where: m.lands, files: [{ file: 'day-view.js', added: 9, removed: 5 }] } : { kind: m.project.path ? 'file' : 'local', where: m.lands, file: m.lands.split('/').pop() }, ...WORK[kind] };
  };
  return {
    recorded: false,
    hello: async () => ({ engines: [{ id: 'claude', label: 'Claude Code', installed: true, sessions: 44 }, { id: 'codex', label: 'Codex', installed: true, sessions: 12 }, { id: 'gemini', label: 'Gemini', installed: false }], engine: 'claude', from: 'claude', sample: true, hasRead: false }),
    usage: async () => ({
      recorded: false, sample: false, calls: 2, inputTokens: 11200, outputTokens: 2100, cachedTokens: 4800, totalTokens: 13300, costUsd: 0.06, hasReportedUsage: true,
      runs: [
        { at: new Date().toISOString(), engine: 'codex', label: 'Codex', job: 'read', tools: 'none', command: 'codex exec --ephemeral -s read-only -c model_reasoning_effort="low" (read-only, no shell)', ms: 4200, ok: true, usage: { inputTokens: 8200, outputTokens: 1100, totalTokens: 9300, costUsd: 0.04 } },
        { at: new Date().toISOString(), engine: 'codex', label: 'Codex', job: 'make', tools: 'make', command: 'codex exec --ephemeral -c model_reasoning_effort="low" -c web_search="disabled" (work-folder sandbox, no network)', ms: 8400, ok: true, usage: { inputTokens: 3000, outputTokens: 1000, totalTokens: 4000, costUsd: 0.02 } },
      ],
    }),
    setEngine: async () => ({}),
    setRoute: async () => ({}),
    scan: (_, on) => play([[300, 'progress', { files: 10, totalFiles: 56 }], [700, 'progress', { files: 56, totalFiles: 56 }], [500, 'reading', {}],
      ...MISSIONS.map((m) => [900, 'mission', { mission: m }]), [400, 'done', { read: { missions: MISSIONS } }]], on),
    stop: async (id) => { board.delete(id); return { ok: true, left: [] }; },
    go: async (id) => { const m = board.get(id); m.workId = 'w' + id.slice(1); return { workId: m.workId }; },
    talk: (who, text, on) => {
      const ask = /\b(make|build|write|can you|could you)\b/i.test(text);
      const m = ask && { id: `k9${++extra}`, who, title: 'A deposits game for the all-hands', why: 'You asked just now.', quote: { text, t: new Date().toISOString(), project: 'deposits', chats: 1 },
        deliverable: { kind: 'game', file: 'index.html' }, project: { name: 'deposits', path: null, git: false }, lands: '~/.ambition-team/work/w9/index.html' };
      if (m) board.set(m.id, m);
      return play([[500, 'delta', { text: ask ? 'Yes. I will put it on the board. ' : 'Mostly I read what you typed and look for what never got finished. ' }], [400, 'delta', { text: 'Tap Start building whenever you are ready.' }],
        ...(m ? [[200, 'mission', { mission: m }]] : []), [100, 'done', {}]], on);
    },
    events(id, on, after = 0) {
      const v = works.get(id)?.version || 1;
      if (v <= after) return () => {};
      return play([[200, 'status', { state: 'working' }], ...(v > 1 ? [] : [[900, 'plan', { text: PLAN }]]), [900, 'say', { text: 'Reading the export' }], [1400, 'say', { text: 'Dropping the test salons' }], [1400, 'file', { name: 'out', bytes: 900 }],
        [900, 'ready', { work: works.get(id) || workOf(id, v) }]], on);
    },
    work: async () => [],
    comment: async (id, note) => { const v = (works.get(id)?.version || 1) + 1; works.set(id, workOf(id, v, note)); return { id, version: v }; },
    getRules: async () => ({ rules: [...rules] }),
    saveRule: async ({ who, text, from = '', all = false } = {}) => {
      const clean = String(text || '').trim();
      if (!clean) return { ok: false, rules: [...rules] };
      const entry = { who, text: clean, from, all: !!all, at: new Date().toISOString() };
      const idx = rules.findIndex((r) => r.who === who && r.text.toLowerCase() === clean.toLowerCase());
      if (idx >= 0) rules[idx] = entry; else rules.push(entry);
      return { ok: true, rule: entry, rules: [...rules] };
    },
    dismissRule: async () => ({ ok: true }),
    removeRule: async ({ who, text } = {}) => {
      const key = String(text || '').trim().toLowerCase();
      for (let i = rules.length - 1; i >= 0; i--) {
        if (rules[i].who === who && rules[i].text.toLowerCase() === key) rules.splice(i, 1);
      }
      return { ok: true, rules: [...rules] };
    },
    learned: async () => ({ lines: [{ who: 'investor', text: 'Check the export before the number goes on a slide.' }, { who: 'marketer', text: 'No emojis, ever, for Margo.' }, { who: 'engineer', text: 'Overlap means two lanes, not a colour.' }] }),
    teach: async () => ({ paths: ['~/.claude/skills/team-investor/SKILL.md', '~/.claude/CLAUDE.md'] }),
    sessions: async (q = '') => {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      if (!words.length) return { sessions: SESSIONS.map(meta), read: true };
      return { read: true, sessions: SESSIONS.map((x) => ({ ...meta(x), hits: turnsOf(x).filter((t) => words.every((w) => t.you.toLowerCase().includes(w))).map((t) => ({ turn: t.n, text: t.you })) })).filter((x) => x.hits.length) };
    },
    session: async (id) => { const s = SESSIONS.find((x) => x.id === id); return s && { session: meta(s), turns: turnsOf(s) }; },
  };
}
