// The game: the room, a board of missions from your own month, and the team that does them.
// Board → Go (the plan, then the work) or Stop → delivered, it lands in their folder on its own → Keep, Comment or Stop → Teach my AI.
// Tap anyone or any studio prop to walk over and interact; asking for work puts a card on the board.
import { createWorld } from './world/world.js';
import { createLiveApi } from './ui/api-live.js';
import { createRecordedApi } from './ui/api-recorded.js';
import { createStubApi } from './ui/api-stub.js';
import { loadCopy, t } from './ui/copy.js';
import { h, $, reduced, speech, cut, clock, num } from './ui/dom.js';
import { PEOPLE, person, personLabel } from './ui/people.js';
import { button, speaker, plain, card, deskBrief, kindLabel, command, engineChoice } from './ui/panels.js';
import { portrait, paint, logo } from './ui/portraits.js';
import { renderWork, kindOf } from './ui/viewer.js';
import { logbook } from './ui/logbook.js';
import { thumb } from './ui/thumb.js';
import { canStop, guidedWaitBlocks as waitBlocks, guidedSheetMissions, inGuidedWait, revealAcks, revealId, viewerGate } from './ui/guide-rules.js';

const params = new URLSearchParams(location.search);
// The key is in the address once. After that it stays in this tab, not in the history.
const token = params.get('k') || (() => { try { return sessionStorage.getItem('team.k'); } catch { return null; } })();
if (params.has('k')) try { sessionStorage.setItem('team.k', token); const p = new URLSearchParams(params); p.delete('k'); history.replaceState(null, '', location.pathname + (p.size ? `?${p}` : '')); } catch { /* then it stays in the address */ }
const live = !!token && !params.has('sample');

const STEPS = ['partner', 'steer', 'parallel', 'teach'];
const SQUAD_ORDER = ['investor', 'designer', 'engineer', 'marketer', 'storyteller', 'expert'];
const DOCK_ORDER = ['designer', 'engineer', 'marketer', 'storyteller', 'expert', 'investor'];
const DEMO_ANGLES = {
  m_daytrip_proto: {
    prompt: 'Pick a Lisbon focus:',
    choices: [
      { id: 'a', vibe: 'cafes', label: '☕ Cozy cafés & views', reply: "Got it, cozy cafés and views. Press Start building and I'll make the first version." },
      { id: 'b', vibe: 'art', label: '🎨 Art, tiles & hidden streets', reply: "Got it, art, tiles, and hidden streets. Press Start building and I'll make the first version." },
      { id: 'c', vibe: 'food', label: '🍷 Street food & sunsets', reply: "Got it, street food and sunsets. Press Start building and I'll make the first version." },
    ],
  },
  m_daytrip_map: {
    prompt: 'Pick the 3D map focus:',
    choices: [
      { id: 'a', label: '⛰️ Steep hills vs. flat walks', reply: "Got it, steep hills versus flat walks. Press Start building for the first version." },
      { id: 'b', label: '🌅 Golden-hour sunset route', reply: "Got it, golden-hour sunset route. Press Start building for the first version." },
      { id: 'c', label: '⚡ Shortest 4-stop walking loop', reply: "Got it, shortest four-stop walking loop. Press Start building for the first version." },
    ],
  },
  m_daytrip_launch: {
    prompt: 'Pick the launch page angle:',
    choices: [
      { id: 'a', label: '🤝 Local friend sharing a trip', reply: "Got it, local friend sharing a trip. Press Start building for the first version." },
      { id: 'b', label: '⚡ 5 minutes vs. 14 open tabs', reply: "Got it, five minutes versus fourteen tabs. Press Start building for the first version." },
      { id: 'c', label: '🗺️ Walkable neighborhoods first', reply: "Got it, walkable neighborhoods first. Press Start building for the first version." },
    ],
  },
  m_daytrip_story: {
    prompt: 'Pick the 30-second story hook:',
    choices: [
      { id: 'a', label: '😩 14 open tabs vs. 1 calm map', reply: "Got it, fourteen open tabs versus one calm map. Press Start building for the first version." },
      { id: 'b', label: '👟 One Saturday morning on foot', reply: "Got it, one Saturday morning on foot. Press Start building for the first version." },
      { id: 'c', label: '✨ 3 bold visual scenes', reply: "Got it, three bold visual scenes. Press Start building for the first version." },
    ],
  },
  m_daytrip_research: {
    prompt: 'Pick what Wren pulls out first:',
    choices: [
      { id: 'a', label: '💥 Why weekend plans fall apart', reply: "Got it, why weekend plans fall apart. Press Start building for the first version." },
      { id: 'b', label: '💸 What travelers actually pay for', reply: "Got it, what travelers actually pay for. Press Start building for the first version." },
      { id: 'c', label: '🚫 Top 3 tourist traps to skip', reply: "Got it, top three tourist traps to skip. Press Start building for the first version." },
    ],
  },
};
const copyOr = (key, fallback, vars) => { const v = t(key, vars); return v === key ? fallback : v; };

const DEFAULT_COMMANDS = {
  engines: {
    neon: {
      label: 'Gemini 4 Argon & Neon',
      read: 'Gemini 4 Argon API (cleaned chat snippets only; keys, emails & phones stripped locally)',
      make: 'Gemini 4 Argon & Neon API (writes a fresh file locally in your project folder)',
      safety: 'Your chats stay on this computer. Passwords, keys, emails, and phones are stripped locally before anything is sent.',
    },
    claude: {
      label: 'Claude Code',
      read: 'claude -p --model sonnet --effort low --tools "" --no-session-persistence --strict-mcp-config',
      make: 'claude -p --model opus --effort low --tools Read,Write,Edit,Glob,Grep --permission-mode acceptEdits --no-session-persistence (work folder only; no shell, no web, no .env/keys)',
      safety: 'No shell or web access, no .env or key files, never pushes git.',
    },
    codex: {
      label: 'Codex',
      read: 'codex exec --ephemeral -s read-only -c model_reasoning_effort="low" -c web_search="disabled" (read-only, no shell)',
      make: 'codex exec --ephemeral -c model_reasoning_effort="low" -c web_search="disabled" (work-folder sandbox, no network)',
      safety: 'Work-folder sandbox only, no network, no .env or key files, never pushes git.',
    },
    gemini: {
      label: 'Gemini',
      read: 'agy --sandbox --effort low --disable-slash-commands -p "" (all file, shell & web tools denied)',
      make: 'agy --sandbox --effort low --disable-slash-commands -p "" (text-only output; all file, shell & web tools denied)',
      safety: 'Text-only sandbox with all file, shell, and web tools blocked.',
    },
  },
  estimates: [
    { action: 'Play (read chats)', calls: '~6 short calls', tokens: 'Low effort', apiCost: '~$0.15–$0.50' },
    { action: 'Start building (first version)', calls: '1 plan + 1 build', tokens: 'Low effort', apiCost: '~$0.10–$0.75' },
    { action: 'Tell them 1 fix (new version)', calls: '1 rebuild', tokens: 'Low effort', apiCost: '~$0.10–$0.50' },
  ],
  planNote: 'Included in flat monthly subscriptions (Claude Pro/Max, ChatGPT Plus/Pro, Gemini). Dollar figures are rough pay-per-token API-key equivalents.',
};

const FEED_CAP = 120;
const recordedGuideKeys = new Set();

const S = {
  phase: 'open', engines: [], engine: null, hosted: null, route: false, routeSaved: false,
  sample: !live, hasRead: false, scan: {},
  commands: DEFAULT_COMMANDS, usage: null,
  missions: new Map(), view: null,
  vibe: null, // 'cafes' | 'art' | 'food'
  angles: new Map(), // missionId -> 'a' | 'b' | 'c'
  rules: [], // { who, text, steeredNote, missionTitle, used, all }
  feed: [], // { at, who, text, kind, title }
  seenFeedCount: 0,
  arrived: new Set(),
  stopped: new Set(),
  steps: { partner: false, steer: false, parallel: false, teach: false },
  guide: { active: true, stage: 'intro_welcome', introBeat: 0, introFaqOpen: false, introFaqId: null, m1: null, m2: null, m3: null, reviewId: null, steered: false, introShown: false, completed: false },
};
const open_ = ['new', 'working', 'queued', 'failed']; // still to do; delivered work is done once it has been seen
let api, world, stopScan = () => {};
let sound = { isMuted: () => false, toggle: () => false, play: () => {} };

const el = {
  hud: $('#hud'), steps: $('#steps'), menuBtn: $('#menu-btn'), guide: $('#guide'),
  board: $('#board'), panel: $('#panel'), viewer: $('#viewer'), toast: $('#toast'), room: $('#room'),
};
const engineLabel = (id) => S.engines.find((e) => e.id === id)?.label || { neon: 'Gemini 4 Argon & Neon', claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini' }[id] || id || '';
const isHostedNeon = () => {
  const ne = S.engines.find((e) => e.id === 'neon');
  return !!(S.hosted ?? ne?.hosted ?? (ne?.mode === 'hosted'));
};
const ROUTE = { doc: 'gemini', page: 'claude', world: 'claude', game: 'claude', film: 'claude', code: 'codex', table: 'codex' };
const missions = () => [...S.missions.values()];
const EMOJI = { doc: '📝', table: '📊', page: '🖼️', world: '🌐', code: '🔧', film: '🎬', game: '🕹️' };
const kindLower = (k) => (!k ? '' : k.startsWith('3D ') ? `3D ${k.slice(3).toLowerCase()}` : k.toLowerCase());
const busyWith = (m) => world.setMood(m.who, 'working', EMOJI[m.deliverable?.kind]);
const settle = (p, ms = 7000) => Promise.race([Promise.resolve(p).catch(() => {}), new Promise((r) => setTimeout(r, ms))]); // the room never holds the game up

function deliverableUrl(work, m) {
  const url = work?.url;
  if (!api?.recorded || !url || !/\.html([?#]|$)/i.test(url)) return url;
  try {
    const u = new URL(url, document.baseURI);
    u.searchParams.set('v', String(work.version || 1));
    u.searchParams.set('vibe', S.vibe || 'cafes');
    u.searchParams.set('angle', (m && S.angles.get(m.id)) || 'a');
    if (work.fix) u.searchParams.set('fix', work.fix);
    else u.searchParams.delete('fix');
    return u.href;
  } catch {
    return url;
  }
}

function docWithAngle(work, m) {
  if (!api?.recorded || work?.kind !== 'doc' || !work.text || !m) return work.text;
  const spec = DEMO_ANGLES[m.id];
  const angleId = S.angles.get(m.id);
  const picked = spec?.choices?.find((c) => c.id === angleId);
  if (!picked || work.text.includes(picked.label)) return work.text;
  return `> **Angle chosen:** ${picked.label}\n\n${work.text}`;
}

function richText(str) {
  const frag = document.createDocumentFragment();
  const s = String(str ?? '');
  const re = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let last = 0, m;
  while ((m = re.exec(s))) {
    if (m.index > last) frag.append(s.slice(last, m.index));
    if (m[1]) frag.append(h('strong', {}, m[1]));
    else if (m[2]) frag.append(h('code', { class: 'guide-code' }, m[2]));
    last = m.index + m[0].length;
  }
  if (last < s.length) frag.append(s.slice(last));
  return frag;
}

function plannedEngine(m) {
  if (api?.recorded) return { label: t('run.replay.label'), short: t('run.replay.card'), recorded: true };
  const kind = m?.work?.kind || m?.deliverable?.kind || '';
  const canRoute = S.route && S.engine !== 'neon' && ROUTE[kind] && S.engines.some((e) => e.id === ROUTE[kind] && e.installed);
  const id = (canRoute ? ROUTE[kind] : S.engine) || S.engine;
  const name = engineLabel(id) || t('run.your.ai');
  const label = id === 'neon'
    ? t(isHostedNeon() ? 'run.neon.hosted' : 'run.neon.key')
    : t('run.engine.account', { engine: name });
  return { id, label, short: name, recorded: false };
}

function shortPlace(m) {
  const full = String(m?.work?.landed?.where || m?.lands || '').trim();
  const isBranch = /^branch\s+/i.test(full) || m?.work?.landed?.kind === 'branch';
  if (isBranch) {
    const inMatch = /\s+in\s+(.+)$/i.exec(full);
    const repoPath = inMatch ? inMatch[1].trim().replace(/\/+$/, '') : '';
    const repo = (repoPath ? repoPath.split('/').filter(Boolean).pop() : '') || m?.project?.name || 'repo';
    return { short: t('place.branch.short', { repo }), detail: t('place.branch.detail', { repo }), full };
  }
  if (full.includes('/')) {
    const shortPath = full.replace(/\/+$/, '').split('/').filter(Boolean).slice(-2).join('/');
    return { short: t('place.file.short', { path: shortPath }), detail: t('place.file.detail', { path: shortPath }), full };
  }
  const file = m?.work?.landed?.file || m?.deliverable?.file || '';
  return { short: file ? t('place.file.short', { path: file }) : '', detail: file ? t('place.file.detail', { path: file }) : full, full: full || file };
}

function commandsData() {
  const c = S.commands || S.usage?.commands;
  return {
    engines: { ...DEFAULT_COMMANDS.engines, ...(c?.engines || {}) },
    estimates: Array.isArray(c?.estimates) && c.estimates.length ? c.estimates : DEFAULT_COMMANDS.estimates,
    planNote: c?.planNote || DEFAULT_COMMANDS.planNote,
  };
}

function fmtTok(n) {
  const v = Number(n || 0);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M tok`;
  if (v >= 1000) return `${(v / 1000).toFixed(v >= 100_000 ? 0 : 1).replace(/\.0$/, '')}k tok`;
  return `${num(v)} tok`;
}

function fmtTokShort(n) {
  const v = Number(n || 0);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (v >= 1000) return `${(v / 1000).toFixed(v >= 100_000 ? 0 : 1).replace(/\.0$/, '')}k`;
  return num(v);
}

function fmtMs(ms) {
  const s = Number(ms || 0) / 1000;
  if (!s || s < 0.05) return '';
  return s < 60 ? `${s.toFixed(1)}s` : clock(s);
}

function jobLabel(job) {
  const k = String(job || '').toLowerCase();
  if (!k) return 'Run';
  const known = ['read', 'make', 'plan', 'talk', 'review', 'ending'];
  if (known.includes(k)) return t(`usage.job.${k}`);
  return k.charAt(0).toUpperCase() + k.slice(1);
}

function renderEngineCommands(ids, { showSingleLabel = false } = {}) {
  const all = commandsData().engines;
  const multi = ids.length > 1 || showSingleLabel;
  return ids.map((id) => {
    const spec = all[id] || DEFAULT_COMMANDS.engines[id] || DEFAULT_COMMANDS.engines.claude;
    return h('div', { class: 'cmd-card' },
      multi && h('div', { class: 'cmd-head' }, h('b', {}, spec.label || engineLabel(id))),
      spec.read && h('div', { class: 'cmd-row' }, h('span', { class: 'cmd-k' }, t('cmd.read')), h('code', { class: 'cmd-code' }, spec.read)),
      spec.make && h('div', { class: 'cmd-row' }, h('span', { class: 'cmd-k' }, t('cmd.make')), h('code', { class: 'cmd-code' }, spec.make)),
      spec.safety && h('p', { class: 'cmd-safe' }, spec.safety));
  });
}

async function refreshUsage() {
  if (!api?.usage) return S.usage;
  try {
    const u = await api.usage();
    if (u && typeof u === 'object') {
      S.usage = u;
      if (u.commands) S.commands = u.commands;
      S.view?.refresh?.();
    }
  } catch { /* keep last known usage */ }
  return S.usage;
}

function missionMeta(m) {
  const engine = plannedEngine(m);
  const place = shortPlace(m);
  const kind = m?.work?.kind || m?.deliverable?.kind || '';
  const cmds = commandsData();
  const engId = engine.recorded ? (ROUTE[kind] || S.engine || 'claude') : (engine.id || S.engine || 'claude');
  const spec = cmds.engines[engId] || DEFAULT_COMMANDS.engines[engId] || DEFAULT_COMMANDS.engines.claude;
  const isNeon = !engine.recorded && engId === 'neon';
  return {
    engine,
    place,
    destination: place.short,
    working: engine.recorded ? t('run.replaying') : t('run.working', { engine: engine.short }),
    estimate: engine.recorded ? t('run.est.demo') : isNeon ? t(isHostedNeon() ? 'run.est.neon.hosted' : 'run.est.neon.key') : t('run.est.live'),
    cardEstimate: engine.recorded ? t('run.replay.card') : isNeon ? t('run.card.neon') : t('run.card.live', { engine: engine.short }),
    command: spec.make,
    commandRead: spec.read,
    commandLabel: spec.label || engineLabel(engId),
    safety: spec.safety,
  };
}

function toast(text, ms = 2600, tone = '') {
  el.toast.textContent = text;
  el.toast.className = tone ? `on ${tone}` : 'on';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.toast.className = ''; }, ms);
}

// ---------- 4-step lesson plan, top bar, studio menu, rules & sound ----------
const isIntroStage = () => S.guide.active && ['intro_welcome', 'intro_squad', 'intro_handoff'].includes(S.guide.stage);
// Held back while it would compete with the step in front of the player (the guide card already shows "1 / 4"):
// the menu waits until the first draft is back, the lesson chip until the guided steps are over.
const isFirstBuildStage = () => S.guide.active && ['scan', 'meet1', 'choose1', 'launch1', 'wait1'].includes(S.guide.stage);
const inPlay = () => S.phase !== 'open' && S.phase !== 'end' && !isIntroStage();
const showMenu = () => inPlay() && !isFirstBuildStage();
const showSteps = () => inPlay() && !S.guide.active;

function usageModeSummary() {
  if (api?.recorded) return t('hud.demo');
  const u = S.usage;
  const calls = Number(u?.calls || 0);
  const tok = Number(u?.totalTokens || 0);
  if (calls > 0) {
    const word = calls === 1 ? 'call' : 'calls';
    return tok > 0
      ? t('hud.live.calls.tok', { calls: num(calls), word, tok: fmtTok(tok) })
      : t('hud.live.calls', { calls: num(calls), word });
  }
  return S.engine === 'neon' ? t('hud.live.neon') : t('hud.live.zero');
}

function drawMenuBtn() {
  if (!el.menuBtn) return;
  const show = showMenu();
  el.menuBtn.hidden = !show;
  if (!show) return;
  const unread = Math.max(0, S.feed.length - S.seenFeedCount);
  el.menuBtn.replaceChildren(...[
    h('span', {}, t('menu.btn')),
    unread > 0 && h('span', { class: 'menu-dot', 'aria-hidden': 'true' }),
  ].filter(Boolean));
  el.menuBtn.setAttribute('aria-label', unread > 0 ? `${t('menu.title')} (${unread} new notes)` : t('menu.title'));
}

function syncChrome() {
  if (isIntroStage()) document.body.dataset.intro = 'active';
  else delete document.body.dataset.intro;
  if (el.hud) el.hud.hidden = !showSteps();
  drawSteps();
  drawMenuBtn();
}

function drawSteps() {
  const show = showSteps();
  el.steps.hidden = !show;
  if (!show) return;
  const doneCount = STEPS.filter((k) => S.steps[k]).length;
  const allDone = doneCount === STEPS.length;
  const stageKey = S.guide.active
    ? ({
        intro_welcome: 'partner',
        intro_squad: 'partner',
        intro_handoff: 'partner',
        scan: 'partner',
        meet1: 'partner',
        choose1: 'partner',
        launch1: 'partner',
        wait1: 'partner',
        review1: 'steer',
        rebuilding1: 'steer',
        review1_v2: 'steer',
        unlock_parallel: 'parallel',
        parallel_second: 'parallel',
        wait_parallel: 'parallel',
      }[S.guide.stage] || 'partner')
    : (STEPS.find((k) => !S.steps[k]) || 'teach');
  const stepNum = STEPS.indexOf(stageKey) + 1;
  const stepName = t(`step.${stageKey}`);
  el.steps.className = `steps-chip${allDone ? ' all-done' : ''}`;
  if (allDone) {
    el.steps.replaceChildren(
      h('span', { class: 'step-sq done tnum', 'aria-hidden': 'true' }, `${STEPS.length}/${STEPS.length}`),
      h('span', { class: 'hud-full' }, t('steps.chip.done')),
      h('span', { class: 'hud-short' }, t('steps.chip.done.short')));
    el.steps.setAttribute('aria-label', `${STEPS.length} of ${STEPS.length} lessons done. Tap to open your Lesson Plan.`);
  } else {
    el.steps.replaceChildren(
      h('span', { class: 'step-prefix' }, t('steps.chip.prefix')),
      h('span', { class: 'step-sq tnum' }, `${stepNum}/${STEPS.length}`),
      h('span', { class: 'step-sep', 'aria-hidden': 'true' }, '·'),
      h('span', { class: 'step-name-txt' }, stepName));
    el.steps.setAttribute('aria-label', `Lesson ${stepNum} of ${STEPS.length}: ${stepName}. Tap to open your Lesson Plan.`);
  }
}

function unlockStep(key) {
  if (!STEPS.includes(key) || S.steps[key]) return;
  S.steps[key] = true;
  sound.play?.('unlock');
  drawSteps();
}

function openStepsGuide() {
  sound.play?.('tap');
  const next = STEPS.find((k) => !S.steps[k]);
  const goalLine = copyOr('steps.goal', 'Goal: shape what your squad builds and teach at least 2 rules to beat the game.');
  open({ name: 'steps' }, plain({
    title: t('steps.title'),
    onClose: close,
    cls: 'steps-panel',
    body: [
      h('p', { class: 'steps-goal' }, goalLine, ' ', h('b', { class: 'tnum' }, `(${S.rules.length}/2 rules taught)`)),
      h('ol', { class: 'steps-list' }, STEPS.map((k, i) => {
        const done = S.steps[k], isNext = k === next;
        const stepTitle = t(`step.${k}.title`);
        return h('li', { class: `steps-item${done ? ' done' : isNext ? ' next' : ''}` },
          h('span', { class: 'steps-badge' }, done ? '✓' : String(i + 1)),
          h('div', {},
            h('b', {}, stepTitle === `step.${k}.title` ? t(`step.${k}`) : stepTitle),
            h('p', { class: 'small' }, t(`step.${k}.desc`))));
      })),
      h('p', { class: 'steps-nudge' }, next ? t('steps.next', { hint: t(`step.${next}.desc`) }) : t('steps.all')),
    ],
    actions: button(t('close'), close, { kind: 'primary', 'data-main': true }),
  }));
}

function openMenu() {
  if (S.view?.name === 'menu') return close();
  sound.play?.('tap');
  const listEl = h('div', { class: 'menu-list' });
  const renderMenu = () => {
    const muted = !!sound.isMuted?.();
    const unread = Math.max(0, S.feed.length - S.seenFeedCount);
    const row = ({ label, sub = '', badge = '', highlight = false, onclick }) =>
      h('button', { type: 'button', class: `menu-item${highlight ? ' is-accent' : ''}`, onclick },
        h('span', { class: 'menu-item-main' },
          h('b', { class: 'menu-item-label' }, label),
          sub && h('span', { class: 'menu-item-sub' }, sub)),
        badge && h('span', { class: 'menu-item-badge tnum' }, badge));

    listEl.replaceChildren(
      row({
        label: t('menu.notes'),
        sub: 'Re-read everything your squad said',
        badge: S.feed.length > 0 ? (unread > 0 ? `${num(S.feed.length)} · new` : num(S.feed.length)) : '',
        onclick: () => openNotesPanel(),
      }),
      row({
        label: t('menu.shelf'),
        sub: 'Saved habits your squad remembers',
        badge: S.rules.length > 0 ? num(S.rules.length) : '',
        onclick: () => openShelf(),
      }),
      row({
        label: t('menu.logbook'),
        sub: 'Source chats your squad read',
        onclick: () => { sound.play?.('tap'); openLog(); },
      }),
      row({
        label: t(muted ? 'menu.sound.off' : 'menu.sound.on'),
        sub: muted ? 'Tap to turn sound effects on' : 'Tap to mute sound effects',
        badge: muted ? 'Off' : 'On',
        onclick: () => {
          sound.toggle?.();
          if (!sound.isMuted?.()) sound.play?.('tap');
          renderMenu();
        },
      }),
      row({
        label: t('menu.usage'),
        sub: 'Mode, safety & exact commands',
        badge: usageModeSummary(),
        onclick: () => openUsage(),
      }),
      row({
        label: t('menu.omar'),
        sub: 'Questions about how to play or what to do next',
        highlight: true,
        onclick: () => meet('investor', { openFaq: true }),
      }),
    );
  };
  renderMenu();
  open({ name: 'menu', refresh: renderMenu, refreshFeed: renderMenu }, plain({
    title: t('menu.title'),
    onClose: close,
    cls: 'menu-panel',
    body: listEl,
    actions: button(t('close'), close, { kind: 'primary', 'data-main': true }),
  }));
}

function normalizeRules(raw) {
  if (!raw) return [];
  const out = [];
  const pushOne = (who, r) => {
    const text = String(typeof r === 'string' ? r : r?.text || '').trim();
    if (!text) return;
    const owner = (typeof r === 'object' && (r.who || r.by)) || who || 'designer';
    if (out.some((x) => x.who === owner && x.text.toLowerCase() === text.toLowerCase())) return;
    out.push({
      who: owner,
      text,
      steeredNote: (typeof r === 'object' && r.steeredNote) || '',
      missionTitle: (typeof r === 'object' && (r.from || r.missionTitle)) || '',
      used: !!(typeof r === 'object' && r.used),
      all: !!(typeof r === 'object' && (r.all || r.everyone)),
    });
  };
  if (Array.isArray(raw)) {
    for (const r of raw) pushOne(r?.who || r?.by, r);
  } else if (typeof raw === 'object') {
    for (const [who, list] of Object.entries(raw)) {
      if (Array.isArray(list)) for (const r of list) pushOne(who, r);
    }
  }
  return out;
}

function markRulesUsed(who, usedList = []) {
  for (const item of usedList) {
    const text = String(item?.text || item || '').trim().toLowerCase();
    if (!text) continue;
    const hit = S.rules.find((r) => (r.who === who || r.all) && r.text.toLowerCase() === text);
    if (hit) hit.used = true;
  }
  syncWorldStats();
}
function addRule(who, text, missionTitle = '', used = false, all = false, steeredNote = '') {
  const clean = String(text || '').trim();
  if (!clean) return;
  const hit = S.rules.find((r) => r.who === who && r.text.toLowerCase() === clean.toLowerCase());
  if (hit) {
    if (used) hit.used = true;
    if (all) hit.all = true;
    if (steeredNote && !hit.steeredNote) hit.steeredNote = steeredNote;
    syncWorldStats();
    return;
  }
  S.rules.push({ who, text: clean, steeredNote: String(steeredNote || '').trim(), missionTitle, used, all: !!all });
  syncWorldStats();
}

// ---------- Team Notes (persistent activity feed) ----------
const feedStorageKey = () => `team.feed.${api?.recorded ? 'demo' : params.has('stub') ? 'stub' : 'live'}`;
const stripInlineMd = (s) => String(s ?? '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');
const fmtTime = (ms) => {
  try { return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
  catch { return ''; }
};

function loadFeed() {
  try {
    const raw = sessionStorage.getItem(feedStorageKey());
    const arr = raw ? JSON.parse(raw) : [];
    if (Array.isArray(arr)) {
      S.feed = arr.filter((x) => x && typeof x.text === 'string' && x.text.trim()).slice(-FEED_CAP);
    }
  } catch { S.feed = []; }
  S.seenFeedCount = S.feed.length;
}

function saveFeed() {
  try { sessionStorage.setItem(feedStorageKey(), JSON.stringify(S.feed.slice(-FEED_CAP))); } catch { /* ignore storage quota */ }
}

function recordFeed(who, text, kind = 'say', title = '') {
  const clean = stripInlineMd(text).replace(/\s+/g, ' ').trim();
  if (!clean || clean.length < 2 || /^[.…\-—·]+$/.test(clean)) return;
  const owner = who || 'team';
  const last = S.feed[S.feed.length - 1];
  if (last && last.who === owner && last.text === clean) return;
  S.feed.push({ at: Date.now(), who: owner, text: clean, kind, title: String(title || '').trim() });
  if (S.feed.length > FEED_CAP) S.feed.splice(0, S.feed.length - FEED_CAP);
  saveFeed();
  if (S.view?.name === 'notes') S.seenFeedCount = S.feed.length;
  drawMenuBtn();
  S.view?.refreshFeed?.();
}

function recordGuideLine(key, who, text, title = '') {
  if (!key || recordedGuideKeys.has(key)) return;
  recordedGuideKeys.add(key);
  const clean = stripInlineMd(text).replace(/\s+/g, ' ').trim();
  if (!clean) return;
  if (S.feed.slice(-6).some((x) => x.who === who && x.kind === 'guide' && x.text === clean)) return;
  recordFeed(who, clean, 'guide', title);
}

function renderNoteRow(entry, { compact = false } = {}) {
  const label = personLabel(entry.who);
  const kindText = t(`notes.kind.${entry.kind}`) || entry.kind;
  const speakerLabel = entry.kind === 'you'
    ? (compact ? t('notes.kind.you') : `${t('notes.kind.you')} → ${label}`)
    : entry.kind === 'feedback'
      ? (compact ? t('notes.kind.feedback') : `${t('notes.kind.feedback')} → ${label}`)
      : label;
  return h('article', { class: 'note-row', 'data-who': entry.who, 'data-kind': entry.kind },
    h('div', { class: 'note-meta' },
      entry.at && h('time', { class: 'note-time tnum' }, fmtTime(entry.at)),
      h('b', { class: 'note-who' }, speakerLabel),
      kindText && h('span', { class: 'note-kind' }, kindText)),
    entry.title && h('p', { class: 'note-title' }, entry.title),
    h('p', { class: 'note-text' }, entry.text));
}

function openNotesPanel(filterWho = null) {
  if (S.view?.name === 'notes' && !filterWho) return close();
  sound.play?.('tap');
  S.seenFeedCount = S.feed.length;
  drawMenuBtn();
  let activeWho = filterWho || null;
  const filtersEl = h('div', { class: 'notes-filters', role: 'tablist', 'aria-label': t('notes.title') });
  const listEl = h('div', { class: 'notes-list' });
  const renderNotes = (forceScroll = false) => {
    S.seenFeedCount = S.feed.length;
    const nearBottom = forceScroll || (listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 64);
    const counts = new Map();
    for (const item of S.feed) counts.set(item.who, (counts.get(item.who) || 0) + 1);
    const speakers = PEOPLE.filter((p) => counts.has(p.id) || p.id === activeWho);
    filtersEl.replaceChildren(
      h('button', {
        type: 'button',
        role: 'tab',
        class: 'notes-filter',
        'aria-selected': String(!activeWho),
        onclick: () => { sound.play?.('tap'); activeWho = null; renderNotes(true); },
      }, h('span', {}, t('notes.all')), S.feed.length > 0 && h('span', { class: 'notes-filter-n tnum' }, num(S.feed.length))),
      ...speakers.map((p) => h('button', {
        type: 'button',
        role: 'tab',
        class: 'notes-filter',
        'data-who': p.id,
        'aria-selected': String(activeWho === p.id),
        onclick: () => { sound.play?.('tap'); activeWho = p.id; renderNotes(true); },
      },
        h('span', {}, personLabel(p.id)),
        counts.get(p.id) > 0 && h('span', { class: 'notes-filter-n tnum' }, num(counts.get(p.id))))));
    const items = activeWho ? S.feed.filter((x) => x.who === activeWho) : S.feed;
    if (items.length) {
      listEl.replaceChildren(...items.map((entry) => renderNoteRow(entry)));
    } else {
      const emptyMsg = activeWho ? t('notes.empty.who', { name: personLabel(activeWho) }) : t('notes.empty');
      listEl.replaceChildren(h('p', { class: 'small' }, emptyMsg));
    }
    if (nearBottom) requestAnimationFrame(() => { listEl.scrollTop = listEl.scrollHeight; });
  };
  renderNotes(true);
  open({ name: 'notes', refreshFeed: () => renderNotes(false) }, plain({
    title: t('notes.title'),
    onClose: close,
    cls: 'notes-panel',
    body: h('div', { class: 'notes-wrap' }, filtersEl, listEl),
    actions: button(t('close'), close, { kind: 'primary', 'data-main': true }),
  }));
}

function syncWorldStats() {
  const list = missions();
  const working = list.filter((m) => m.state === 'working').length;
  const done = list.filter((m) => m.state === 'ready').length;
  const rules = S.rules.length;
  world?.setStats?.({ working, done, rules });
  world?.setRules?.(rules);
}

function syncCameraBottom() {
  if (S.view) return;
  if (!el.guide.hidden) {
    const rect = el.guide.getBoundingClientRect();
    const bottom = rect.height > 0
      ? Math.min(Math.round(innerHeight * 0.56), Math.max(Math.round(rect.height + 12), Math.round(innerHeight - rect.top + 12)))
      : 0;
    world.view({ bottom });
  } else if (!el.board.hidden) {
    world.view({ bottom: Math.round(el.board.getBoundingClientRect().height) });
  } else {
    world.view({ bottom: 0 });
  }
}

// ---------- the one thing open at a time ----------
function open(view, node, { who = null, full = false, focus = '[data-main]' } = {}) {
  S.view?.onClose?.();
  S.view?.ro?.disconnect();
  S.view = { ...view, who, full };
  el.panel.replaceChildren(full ? '' : node);
  el.viewer.replaceChildren(full ? node : '');
  document.body.dataset.view = view.name;
  if (!full) document.body.dataset.panel = 'open';
  else delete document.body.dataset.panel;
  world.view({ bottom: 0 });
  // The room shows its person or prop in whatever the panel leaves free, also when the panel grows.
  const frame = () => world.focus(full ? null : who, { inset: innerWidth < 820 ? { bottom: Math.min(innerHeight * 0.72, innerHeight - node.getBoundingClientRect().top) } : { right: innerWidth - node.getBoundingClientRect().left } });
  frame();
  if (!full) (S.view.ro = new ResizeObserver(frame)).observe(node);
  const target = focus && $(focus, node);
  (target || Object.assign(node, { tabIndex: -1 })).focus({ preventScroll: true });
}
function close() {
  if (!S.view) return;
  S.view.onClose?.();
  S.view.ro?.disconnect();
  S.view = null;
  el.panel.replaceChildren();
  el.viewer.replaceChildren();
  delete document.body.dataset.view;
  delete document.body.dataset.panel;
  world.focus(null);
  el.room.focus({ preventScroll: true });
  drawBoard();
}
let speaking = null;
const says = (text) => (speaking = speech(text));

// ---------- 1. open ----------
async function opening() {
  let hello;
  try { hello = await api.hello(); } catch (e) { return serverGone(opening, e); }
  const neonInfo = (hello.engines || []).find((e) => e.id === 'neon');
  const hosted = hello.hosted ?? hello.neonHosted ?? neonInfo?.hosted ?? (neonInfo?.mode === 'hosted' ? true : null);
  Object.assign(S, {
    engines: hello.engines || [],
    engine: hello.engine,
    hosted,
    from: hello.from || null,
    sample: !!hello.sample || !live,
    hasRead: !!hello.hasRead,
    route: hello.route === true,
    routeSaved: hello.route === true,
    commands: hello.commands || DEFAULT_COMMANDS,
  });
  if (hello.rules) {
    S.rules = normalizeRules(hello.rules);
    syncWorldStats();
  }
  const any = S.engines.some((e) => e.installed);
  if (!S.engines.find((e) => e.id === S.engine)?.installed) S.engine = S.engines.find((e) => e.installed)?.id || S.engine;
  let setupOpen = false, peekOpen = false;
  const previewIds = () => {
    const installed = S.engines.filter((e) => e.installed).map((e) => e.id);
    if (!installed.length) return [S.engine || 'claude'];
    if (S.engine === 'neon') return ['neon'];
    const localIds = installed.filter((id) => id !== 'neon');
    if (!S.route || localIds.length <= 1) return [S.engine && installed.includes(S.engine) ? S.engine : installed[0]];
    return [S.engine, ...localIds.filter((id) => id !== S.engine)].filter((id) => installed.includes(id));
  };
  const pick = async (id) => { S.engine = id; draw(); $(`[role=radio][data-id=${id}]`)?.focus(); try { await api.setEngine(id); } catch (e) { toast(e.message); } };
  const draw = () => {
    const isNeon = !api.recorded && S.engine === 'neon';
    const localInstalled = S.engines.filter((e) => e.installed && e.id !== 'neon');
    const chosenEng = S.engines.find((e) => e.id === S.engine);
    const topSessions = Math.max(0, ...S.engines.map((e) => Number(e.sessions || 0)));
    const isMost = chosenEng && Number(chosenEng.sessions || 0) > 0 && Number(chosenEng.sessions || 0) >= topSessions;
    const badgeText = isNeon
      ? t(isHostedNeon() ? 'open.neon.hosted' : 'open.neon.key')
      : S.from && S.from === S.engine
        ? t('open.in', { engine: engineLabel(S.from) })
        : t(isMost ? 'open.most' : 'open.using', { engine: engineLabel(S.engine) });
    const cmdListEl = h('div', { class: 'cmd-list' });
    const fillCmdList = () => {
      cmdListEl.replaceChildren(...[
        ...renderEngineCommands(previewIds()),
        h('p', { class: 'cmd-ballpark' }, t('open.cost.ballpark')),
        !isNeon && h('p', { class: 'cmd-safe-all' }, t('open.cost.safety')),
      ].filter(Boolean));
    };
    if (setupOpen) fillCmdList();
    const setupDrawer = any && !api.recorded && setupOpen
      ? h('div', { class: 'open-setup-drawer' },
          h('p', { class: 'in' }, badgeText),
          S.engines.filter((e) => e.installed).length > 1 && engineChoice({ engines: S.engines, chosen: S.engine, onPick: pick }),
          !isNeon && localInstalled.length > 1 && h('label', { class: 'route' },
            h('input', {
              type: 'checkbox',
              checked: S.route,
              disabled: !!S.starting,
              onchange: (e) => {
                const box = e.target, want = box.checked, n = S.routeAsk = (S.routeAsk ?? 0) + 1;
                S.route = want;
                fillCmdList();
                S.saving = (S.saving ?? Promise.resolve()).catch(() => {}).then(() => api.setRoute(want)).then(
                  (r) => { S.routeSaved = r?.route ?? want; },
                  (err) => { toast(err.message); throw err; },
                ).finally(() => {
                  if (n === S.routeAsk) { S.route = S.routeSaved; box.checked = S.routeSaved; fillCmdList(); }
                });
              },
            }),
            h('span', {}, t('open.route'))),
          h('section', { class: 'cost-box' },
            isNeon
              ? h('p', { class: 'cost-summary' }, h('b', {}, t(isHostedNeon() ? 'open.neon.cost.title' : 'open.neon.cost.key.title')), ' — ', t('open.neon.privacy'))
              : h('p', { class: 'cost-summary' }, h('b', {}, t('open.cost.title')), ' — ', t('open.cost.body')),
            h('details', { class: 'cmd-peek', open: peekOpen, ontoggle: (e) => { peekOpen = e.currentTarget.open; } },
              h('summary', {}, t(isNeon ? 'open.neon.peek' : 'open.cost.peek')),
              h('div', { class: 'cmd-body' }, cmdListEl))))
      : null;

    open({ name: 'opening' }, h('section', { class: `panel opening${setupOpen ? ' has-setup' : ''}`, 'aria-label': t('title') },
      h('h1', { class: 'logo' }, h('span', { class: 'sr-only' }, `${t('title')}, ${t('title.sub')}`), logo(t('title')), h('span', { class: 'sub', 'aria-hidden': 'true' }, t('title.sub'))),
      h('div', { class: 'opening-body' },
        h('p', { class: 'lead open-hook' }, t(!any ? 'err.noengine.title' : S.sample ? 'open.line.sample' : 'open.line')),
        !any && h('p', { class: 'small' }, t('err.noengine'))),
      h('div', { class: 'opening-foot' },
        any ? button(t('open.start'), async () => {
          if (S.starting) return; S.starting = true; const box = $('.route input'); if (box) box.disabled = true;
          let p, ok = true; do { p = S.saving; ok = !p || await p.then(() => true, () => false); } while (p !== S.saving);
          S.starting = false; if (box) box.disabled = false;
          if (ok && S.route === S.routeSaved) { sound.play?.('tap'); enter(); }
        }, { kind: 'primary wide open-play', 'data-main': true }) : button(t('err.again'), opening, { kind: 'primary wide', 'data-main': true }),
        any && !api.recorded && h('button', {
          type: 'button',
          class: 'open-setup-toggle',
          'aria-expanded': String(setupOpen),
          onclick: () => { sound.play?.('tap'); setupOpen = !setupOpen; draw(); },
        }, t('open.setup.toggle')),
        setupDrawer)));
  };
  draw();
}

function openUsage() {
  sound.play?.('tap');
  const content = h('div', { class: 'usage-content' });
  const render = () => {
    const u = S.usage || { recorded: api.recorded, calls: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0, costUsd: 0, hasReportedUsage: false, runs: [] };
    const cmds = commandsData();
    const calls = Number(u.calls || 0);
    const totalTok = Number(u.totalTokens || 0);
    const cost = Number(u.costUsd || 0);
    const tokText = totalTok > 0 ? fmtTok(totalTok) : (api.recorded ? t('usage.tok.demo') : calls > 0 ? t('usage.tok.unreported') : '0');
    const costText = cost >= 0.01 ? `$${cost.toFixed(2)}` : cost > 0 ? '<$0.01' : (api.recorded ? '$0.00' : S.engine === 'neon' && isHostedNeon() ? t('usage.cost.free') : t('usage.cost.plan'));
    const runs = Array.isArray(u.runs) ? [...u.runs].reverse() : [];
    const installed = S.engines.filter((e) => e.installed).map((e) => e.id);
    const fallbackIds = api.recorded ? ['claude', 'codex', 'gemini'] : S.engine === 'neon' ? ['neon'] : (installed.length ? installed : ['claude', 'codex', 'gemini']);

    content.replaceChildren(...[
      api.recorded && h('section', { class: 'usage-banner' },
        h('b', {}, t('usage.demo.title')),
        h('p', { class: 'small' }, t('usage.demo.body'))),
      h('div', { class: 'stat-grid usage-stats' },
        h('div', { class: 'stat-box' }, h('b', { class: 'tnum' }, num(calls)), h('span', {}, t('usage.stat.calls'))),
        h('div', { class: 'stat-box' }, h('b', { class: 'tnum' }, tokText), h('span', {}, t('usage.stat.tokens'))),
        h('div', { class: 'stat-box' }, h('b', { class: 'tnum' }, costText), h('span', {}, t('usage.stat.cost')))),
      h('section', { class: 'usage-sec' },
        h('h3', { class: 'usage-h' }, t('usage.est.title')),
        h('ul', { class: 'est-list' }, cmds.estimates.map((e) => {
          const actionLabel = {
            'Start (read month)': 'Play (read chats)',
            'Go (build mission)': 'Start building (first version)',
            'Steer (rebuild v2)': 'Tell them 1 fix (new version)',
          }[e.action] || e.action;
          return h('li', { class: 'est-row' },
            h('b', { class: 'est-action' }, actionLabel),
            h('span', { class: 'est-meta tnum' }, [e.calls, e.apiCost].filter(Boolean).join(' · ')));
        })),
        cmds.planNote && h('p', { class: 'small usage-note' }, cmds.planNote)),
      h('section', { class: 'usage-sec' },
        h('h3', { class: 'usage-h' }, t(runs.length ? 'usage.runs.title' : api.recorded ? 'usage.cmds.demo' : 'usage.cmds.title')),
        runs.length
          ? h('ul', { class: 'run-list' }, runs.map((r) => {
              const rTok = Number(r.usage?.totalTokens || 0);
              const metaParts = [fmtMs(r.ms), rTok > 0 ? fmtTok(rTok) : ''].filter(Boolean);
              return h('li', { class: `run-item${r.ok === false ? ' bad' : ''}` },
                h('div', { class: 'run-top' },
                  h('span', { class: 'run-badge' }, r.label || engineLabel(r.engine)),
                  h('span', { class: 'run-job' }, jobLabel(r.job)),
                  r.ok === false && h('span', { class: 'run-fail' }, t('usage.run.failed')),
                  metaParts.length > 0 && h('span', { class: 'run-meta tnum' }, metaParts.join(' · '))),
                r.command && h('code', { class: 'cmd-code' }, r.command));
            }))
          : h('div', { class: 'cmd-list' }, renderEngineCommands(fallbackIds, { showSingleLabel: true }))),
      api.recorded && ownBox(),
    ].filter(Boolean));
  };
  render();
  open({ name: 'usage', refresh: render }, plain({
    title: t('usage.title'),
    onClose: close,
    cls: 'usage-panel',
    body: content,
    actions: button(t('close'), close, { kind: 'primary', 'data-main': true }),
  }));
  refreshUsage();
}

// ---------- 2. reading & Mentor intro ----------
function enter() {
  close();
  stopScan();
  Object.assign(S, { phase: 'reading', scan: { startedAt: Date.now() } });
  if (!S.guide.completed && !S.missions.size) {
    S.vibe = null;
    S.angles.clear();
    Object.assign(S.guide, {
      active: true,
      stage: 'intro_welcome',
      introBeat: 0,
      introFaqOpen: false,
      introFaqId: null,
      m1: null,
      m2: null,
      m3: null,
      reviewId: null,
      steered: false,
      introShown: true,
    });
    S.arrived.add('investor');
    world.stageIntro?.('welcome');
  }
  syncChrome();
  refreshUsage();
  drawBoard();
  stopScan = api.scan({}, onScan);
  if (!S.guide.active) comeIn();
  tick();
}
function onScan(event, d) {
  const s = S.scan;
  if (event === 'progress') Object.assign(s, d);
  else if (event === 'reading') { s.reading = true; s.readingAt = Date.now(); }
  else if (event === 'mission') addMission(d.mission || d);
  else if (event === 'done') {
    const read = d.read || d;
    (read.missions || []).forEach(addMission);
    s.over = true;
    S.hasRead = true;
    restore().finally(() => afterRead());
    tick();
    return;
  }
  else if (event === 'error' || event === 'broken') { s.over = true; s.error = d; }
  if (s.over) afterRead();
  tick();
}
function addMission(m) {
  if (!m?.id || S.missions.has(m.id)) return;
  S.missions.set(m.id, { ...m, state: 'new' });
  if (S.phase === 'reading' && !S.view && !S.guide.active) S.phase = 'board';
  if (!S.guide.active) world.setMood(m.who, 'alert');
  if (S.guide.active && (S.guide.stage === 'intro_welcome' || S.guide.stage === 'intro_squad')) {
    // Stay calm during Omar's welcome & roll call; missions will be waiting at intro_handoff.
    world.setBoard(missions().map((x) => ({ id: x.id, who: x.who, state: x.state === 'ready' ? (x.seen ? 'seen' : 'ready') : x.state === 'working' ? 'working' : 'new' })));
    return;
  }
  if (S.guide.active && S.guide.stage === 'scan' && Date.now() - (S.scan.startedAt || 0) > 7000) {
    S.phase = 'board';
    exitGuide();
    return;
  }
  drawBoard();
}
function guideActorId() {
  if (!S.guide.active) return null;
  const st = S.guide.stage;
  if (st === 'intro_welcome' || st === 'intro_squad') return 'investor';
  if (st === 'intro_handoff') return S.guide.m1 ? (S.missions.get(S.guide.m1)?.who || 'investor') : 'investor';
  const id = (st === 'meet1' || st === 'choose1' || st === 'launch1') ? S.guide.m1
    : (st === 'review1' || st === 'review1_v2') ? (S.guide.reviewId || S.guide.m1)
      : st === 'unlock_parallel' ? S.guide.m2
        : st === 'parallel_second' ? S.guide.m3 : null;
  return id ? S.missions.get(id)?.who || null : null;
}
let teamArriving = false;
function arriveRemainingTeam() {
  if (teamArriving) return;
  const missing = PEOPLE.filter((p) => !S.arrived.has(p.id));
  if (!missing.length) return;
  teamArriving = true;
  (async () => {
    for (const p of missing) {
      if (S.arrived.has(p.id)) continue;
      S.arrived.add(p.id);
      world.arrive(p.id).then(() => {
        const mine = missions().filter((m) => m.who === p.id);
        if (mine.some((m) => m.state === 'new') && !mine.some((m) => m.state === 'working' || m.state === 'ready')) {
          world.setMood(p.id, 'alert');
        }
      });
      await new Promise((r) => setTimeout(r, 350));
    }
    teamArriving = false;
  })();
}
async function comeIn() {
  if (S.hasRead) {
    PEOPLE.forEach((p) => S.arrived.add(p.id));
    world.settle();
    return;
  }
  if (S.guide.active) {
    await settle(world.arrive('player'), 2500);
    return;
  }
  for (const p of PEOPLE) {
    if (S.arrived.has(p.id)) continue;
    S.arrived.add(p.id);
    await settle(Promise.race([world.arrive(p.id), new Promise((r) => setTimeout(r, 900))]));
  }
  if (!S.scan.over) world.gather(); // they work it out at the board while your AI reads
}
function showScanTrouble() {
  world.endIntro?.();
  world.disperse();
  S.guide.active = false;
  el.guide.hidden = true;
  syncChrome();
  const err = S.scan.error;
  if (err && err.code === 'server') return serverGone(enter, err);
  const signin = err && isSignIn(err);
  open({ name: 'trouble' }, plain({
    title: err ? (signin ? t('err.signin.title', { engine: engineLabel(err.engine || S.engine) }) : t('err.read.title')) : t('err.empty.title'),
    body: [
      h('p', {}, err ? t(signin ? 'err.signin' : 'err.read') : t('err.empty')),
      signin && command(err.run || { claude: 'claude', codex: 'codex login', gemini: 'agy' }[err.engine || S.engine] || 'claude'),
      err?.message && !signin && h('p', { class: 'small' }, cut(err.message || err.error, 140)),
    ],
    actions: [
      button(t('err.again'), enter, { kind: 'primary', 'data-main': true }),
      !S.sample && button(t('err.sample'), useSample),
    ],
  }));
}
function afterRead() {
  if (S.scan.afterDone) return;
  S.scan.afterDone = true;
  refreshUsage();
  if (S.phase === 'end') return;
  S.phase = 'board';
  if (S.missions.size) {
    if (S.guide.active) {
      if (S.guide.stage === 'intro_welcome' || S.guide.stage === 'intro_squad') {
        // Let the player finish Omar's calm intro without interrupting.
        world.setBoard(missions().map((m) => ({ id: m.id, who: m.who, state: m.state === 'ready' ? (m.seen ? 'seen' : 'ready') : m.state === 'working' ? 'working' : 'new' })));
        return;
      }
      if (S.guide.stage === 'scan') {
        exitGuide();
      } else {
        drawBoard();
      }
    } else {
      world.disperse();
      for (const p of PEOPLE) {
        if (!S.arrived.has(p.id)) continue;
        const mine = missions().filter((m) => m.who === p.id);
        if (mine.some((m) => m.state === 'new') && !mine.some((m) => m.state === 'working' || m.state === 'ready')) {
          world.setMood(p.id, 'alert');
        }
      }
      arriveRemainingTeam();
      syncChrome();
      drawBoard();
    }
    return;
  }
  if (S.guide.active && (S.guide.stage === 'intro_welcome' || S.guide.stage === 'intro_squad') && S.scan.error?.code !== 'server') {
    return; // wait until handoff beat to show trouble or let them skip
  }
  showScanTrouble();
}
const isSignIn = (e) => /sign-?in|auth|login/i.test(`${e.code || ''} ${e.reason || ''}`) || /not (signed|logged) in|log ?in|sign ?in|unauthori[sz]ed|\b401\b/i.test(e.message || e.error || '');
function serverGone(again, e) {
  open({ name: 'trouble' }, plain({ title: t('err.server.title'), body: [h('p', {}, e?.code === '403' ? e.message : t('err.server')), command(t('run.local'))],
    actions: button(t('err.again'), () => { close(); again(); }, { kind: 'primary', 'data-main': true }) }));
}
// The bundled month needs no AI and no logs when its recording is here; otherwise say how to start it.
async function useSample() {
  if (await fetch('./recorded/index.json', { method: 'HEAD' }).then((r) => r.ok, () => false)) { params.set('sample', '1'); location.search = params; return; }
  open({ name: 'trouble' }, plain({ title: t('hud.sample'), body: [h('p', {}, t('err.sample.run')), command(t('run.local') + ' --sample')], actions: button(t('close'), close, { kind: 'primary', 'data-main': true }) }));
}
// Work started before this page was opened: back on its card, and followed again if it is still going.
async function restore() {
  let list = [];
  try { list = (await api.work()) || []; } catch { return; }
  let resumedExisting = false;
  for (const w of Array.isArray(list) ? list : list.work || []) {
    const m = S.missions.get(w.missionId);
    if (!m || m.state !== 'new') continue;
    Object.assign(m, { workId: w.id, startedAt: +new Date(w.startedAt || w.madeAt) || Date.now() });
    if (w.state === 'ready') {
      Object.assign(m, { work: w, state: 'ready', seen: true });
      markRulesUsed(m.who, [...(w.rulesFrom || []), ...(w.rulesUsed || [])]);
      resumedExisting = true;
    } else if (w.state === 'failed') Object.assign(m, { state: 'failed', error: w.error || '' });
    else { m.state = 'working'; follow(m); resumedExisting = true; }
    if (m.state === 'working') { S.arrived.add(m.who); busyWith(m); } else world.setMood(m.who, 'idle');
  }
  if (resumedExisting) {
    world.endIntro?.();
    S.guide.active = false;
    world.setGuideTarget?.(null);
    unlockStep('partner');
    if (S.rules.length) unlockStep('steer');
    if (missions().filter((x) => x.state === 'working').length >= 2) unlockStep('parallel');
    arriveRemainingTeam();
    syncChrome();
  }
  if (!S.guide.active) drawBoard();
}

// ---------- 3. Professor Oak Mentor intro, guided 4-step FTUE & open studio board ----------
function pickFirstMission() {
  const list = missions();
  if (!list.length) return null;
  if (api.recorded) {
    const demoFirst = list.find((x) => x.id === 'm_daytrip_proto' && x.state === 'new');
    if (demoFirst) return demoFirst;
  }
  return list.find((x) => x.state === 'new') || list[0];
}

function mentorFaqItems({ inIntro = false } = {}) {
  const handoffReady = inIntro && S.guide.stage === 'intro_handoff' && !!pickFirstMission();
  const whatNowAnswer = !inIntro
    ? t('mentor.a4')
    : handoffReady
      ? t(api.recorded ? 'mentor.a4.intro.demo' : 'mentor.a4.intro.live')
      : S.guide.stage === 'intro_handoff'
        ? t('intro.scan.live')
        : t('mentor.a4.intro.welcome');
  return [
    { id: 'what', q: t('mentor.q1'), a: t('mentor.a1') },
    { id: 'win', q: t('mentor.q2'), a: t('mentor.a2') },
    { id: 'safe', q: t('mentor.q3'), a: t('mentor.a3') },
    { id: 'now', q: t('mentor.q4'), a: whatNowAnswer },
  ];
}

function isSteerable(m) {
  if (!m) return false;
  return !api.recorded || !!api.redoNote?.(m.workId);
}

function pickReview1Mission() {
  const ready = missions().filter((x) => x.state === 'ready' && !x.kept);
  if (!ready.length) return null;
  const m1 = S.guide.m1 && ready.find((x) => x.id === S.guide.m1);
  if (m1) return m1;
  return ready.find((x) => isSteerable(x)) || ready[0];
}

function pickNextMission(excludeIds = [], avoidWho = []) {
  const skipId = new Set(excludeIds.filter(Boolean));
  const skipWho = new Set(avoidWho.filter(Boolean));
  const fresh = missions().filter((x) => x.state === 'new' && !skipId.has(x.id));
  return fresh.find((x) => !skipWho.has(x.who)) || fresh[0] || null;
}

function calmOtherTeammates(allowedAlertWho = null) {
  for (const p of PEOPLE) {
    if (p.id === allowedAlertWho) continue;
    const mine = missions().filter((m) => m.who === p.id);
    if (!mine.some((m) => m.state === 'working' || m.state === 'ready')) world.setMood(p.id, 'idle');
  }
}

function exitGuide({ completed = false } = {}) {
  world.endIntro?.();
  S.guide.active = false;
  S.guide.introFaqOpen = false;
  S.guide.introFaqId = null;
  if (completed) S.guide.completed = true;
  world.setGuideTarget?.(null);
  for (const p of PEOPLE) {
    if (!S.arrived.has(p.id)) continue;
    const mine = missions().filter((m) => m.who === p.id);
    if (mine.some((m) => m.state === 'new') && !mine.some((m) => m.state === 'working' || m.state === 'ready')) {
      world.setMood(p.id, 'alert');
    }
  }
  arriveRemainingTeam();
  syncChrome();
  drawBoard();
}

function skipIntro() {
  sound.play?.('tap');
  world.endIntro?.();
  S.guide.introFaqOpen = false;
  S.guide.introFaqId = null;
  if (S.missions.size) {
    exitGuide();
    return;
  }
  if (S.scan.over) {
    showScanTrouble();
    return;
  }
  S.guide.stage = 'scan';
  syncChrome();
  drawBoard();
}

function finishIntroAndChat(m1) {
  sound.play?.('pop');
  S.phase = 'board';
  S.guide.m1 = m1.id;
  S.guide.stage = 'meet1';
  S.guide.introFaqOpen = false;
  S.guide.introFaqId = null;
  S.arrived.add(m1.who);
  world.endIntro?.({ keepWho: m1.who });
  calmOtherTeammates(m1.who);
  world.setGuideTarget?.(m1.who);
  world.setMood(m1.who, 'alert');
  syncChrome();
  drawBoard();
  meet(m1.who);
}

function finishGuide() {
  exitGuide({ completed: true });
}

function celebrateStudioUnlock(m, { playSound = true } = {}) {
  if (playSound) sound.play?.('deliver');
  if (m) {
    world.pop?.(m.who, 'deliver');
    world.burst?.(m.who, '#ffd275');
  }
  finishGuide();
  if (m && !S.view) pulseDockMate(m.who);
}

function startGuideMeet1() {
  const m1 = pickFirstMission();
  if (!m1) return;
  S.phase = 'board';
  S.guide.stage = 'meet1';
  S.guide.m1 = m1.id;
  S.guide.introShown = true;
  S.arrived.add(m1.who);
  world.endIntro?.({ keepWho: m1.who });
  calmOtherTeammates(m1.who);
  world.setGuideTarget?.(m1.who);
  world.setMood(m1.who, 'alert');
  world.approach(m1.who);
  syncChrome();
  drawBoard();
}

function enterGuideWait1(m) {
  if (m) S.guide.m1 = m.id;
  S.guide.stage = 'wait1';
  world.setGuideTarget?.(null);
  calmOtherTeammates(null);
  drawSteps();
  drawBoard();
}

function enterGuideReview1(m) {
  const target = m || pickReview1Mission();
  if (!target) { enterGuideWait1(); return; }
  S.guide.stage = 'review1';
  S.guide.reviewId = target.id;
  calmOtherTeammates(null);
  world.setGuideTarget?.(target.who);
  drawSteps();
  drawBoard();
}

function enterGuideUnlockParallel() {
  const m1 = S.guide.m1 && S.missions.get(S.guide.m1);
  const m2 = pickNextMission([S.guide.m1], [m1?.who]);
  if (!m2) { finishGuide(); return; }
  S.guide.stage = 'unlock_parallel';
  S.guide.m2 = m2.id;
  S.arrived.add(m2.who);
  calmOtherTeammates(m2.who);
  world.setGuideTarget?.(m2.who);
  world.setMood(m2.who, 'alert');
  world.approach(m2.who);
  drawSteps();
  drawBoard();
}

function enterGuideParallelSecond(startedM2) {
  const m1 = S.guide.m1 && S.missions.get(S.guide.m1);
  const m3 = pickNextMission([S.guide.m1, startedM2?.id], [m1?.who, startedM2?.who]);
  if (!m3) { enterGuideWaitParallel(); return; }
  S.guide.stage = 'parallel_second';
  S.guide.m3 = m3.id;
  S.arrived.add(m3.who);
  calmOtherTeammates(m3.who);
  world.setGuideTarget?.(m3.who);
  world.setMood(m3.who, 'alert');
  world.approach(m3.who);
  drawSteps();
  drawBoard();
}

function enterGuideWaitParallel() {
  const m2 = S.guide.m2 && S.missions.get(S.guide.m2);
  const m3 = S.guide.m3 && S.missions.get(S.guide.m3);
  const readyParallel = [m2, m3].find((x) => x && x.state === 'ready' && !x.kept);
  if (readyParallel) {
    celebrateStudioUnlock(readyParallel, { playSound: true });
    return;
  }
  S.guide.stage = 'wait_parallel';
  world.setGuideTarget?.(null);
  calmOtherTeammates(null);
  drawSteps();
  drawBoard();
}

function scanStatusText() {
  if (api.recorded) return t('guide.scan.demo');
  const s = S.scan;
  const elapsed = clock(Math.max(0, (Date.now() - (s.readingAt || s.startedAt || Date.now())) / 1000));
  if (s.reading) return t('scan.reading', { engine: engineLabel(S.engine), time: elapsed });
  if (s.totalFiles) return t('scan.files', { n: num(s.files), total: num(s.totalFiles) });
  return t('guide.scan.line', { time: elapsed });
}

// Omar's intro lines type on (about 38 characters a second). A tap finishes the line; reduced motion shows it whole.
// The line keeps its place when the card redraws, and a line already read shows in full.
const typedDone = new Set();
let typing = null; // { key, line }
function typedLine(key, text) {
  const full = () => h('p', { class: 'guide-say mentor-say' }, richText(text));
  if (typedDone.has(key) || reduced.matches) {
    typedDone.add(key);
    return { node: full(), finish: () => false };
  }
  if (typing?.key !== key) {
    const line = speech(stripInlineMd(text), { cps: 38, steady: true, cls: 'guide-say mentor-say typed' });
    typing = { key, line };
    line.done.then(() => {
      typedDone.add(key);
      if (typing?.key === key && line.el.isConnected) line.el.replaceWith(full());
      if (typing?.key === key) typing = null;
    });
  }
  const { line } = typing;
  line.el.onclick = () => line.finish();
  return { node: line.el, finish: () => { if (!line.typing) return false; line.finish(); return true; } };
}

function renderGuide() {
  const skipBtn = (labelKey = 'guide.skip', onClick = () => { sound.play?.('tap'); exitGuide(); }) => h('button', {
    type: 'button',
    class: 'guide-skip',
    onclick: onClick,
  }, t(labelKey));

  const guideHead = (who, stepNum, { mood = '', showSkip = true, skipLabel = 'guide.skip', onSkip = null, dots = null } = {}) => {
    const p = person(who);
    return h('div', { class: 'guide-head' },
      portrait(who, mood),
      h('div', { class: 'guide-id' },
        h('b', { class: 'guide-who-name' }, personLabel(who)),
        p.role && h('span', { class: 'guide-who-role' }, p.role)),
      h('div', { class: 'guide-meta' },
        dots && h('span', { class: 'intro-dots', 'aria-hidden': 'true' }, dots),
        stepNum && h('span', { class: 'guide-step tnum' }, `${stepNum} / 4`),
        showSkip && skipBtn(skipLabel, onSkip || (() => { sound.play?.('tap'); exitGuide(); }))));
  };

  const renderIntroFaq = ({ inIntro = true, alwaysOpen = false } = {}) => {
    if (!alwaysOpen && !S.guide.introFaqOpen) return null;
    const items = mentorFaqItems({ inIntro });
    const chosen = items.find((x) => x.id === S.guide.introFaqId) || null;
    return h('div', { class: 'mentor-faq' },
      chosen && h('div', { class: 'mentor-answer', role: 'status', 'aria-live': 'polite' },
        h('p', { class: 'mentor-answer-q' }, chosen.q),
        h('p', { class: 'mentor-answer-a' }, chosen.a)),
      h('div', { class: 'mentor-pills', role: 'group', 'aria-label': t('mentor.title') },
        items.map((item) => h('button', {
          type: 'button',
          class: 'mentor-pill',
          'aria-pressed': String(S.guide.introFaqId === item.id),
          onclick: () => {
            sound.play?.('tap');
            S.guide.introFaqId = item.id;
            recordFeed('investor', item.q, 'you');
            recordFeed('investor', item.a, 'talk');
            drawBoard();
          },
        }, item.q))));
  };

  const askOmarToggle = () => h('button', {
    type: 'button',
    class: 'btn quiet mentor-ask-btn',
    'aria-expanded': String(!!S.guide.introFaqOpen),
    onclick: () => {
      sound.play?.('tap');
      S.guide.introFaqOpen = !S.guide.introFaqOpen;
      drawBoard();
    },
  }, h('span', {}, t('mentor.ask')));

  const workingChips = () => {
    const busy = missions().filter((x) => x.state === 'working');
    if (!busy.length) return null;
    return h('div', { class: 'guide-chips' }, busy.map((x) => h('button', {
      type: 'button',
      class: 'guide-chip',
      onclick: () => meet(x.who),
    },
      h('b', {}, personLabel(x.who)),
      ' ',
      h('span', { class: 'tnum', 'data-since': x.startedAt }, ''))));
  };

  const mount = (animKey, node) => {
    const sameStage = el.guide.dataset.animKey === animKey && !el.guide.hidden;
    if (sameStage) node.classList.add('steady');
    el.guide.dataset.animKey = animKey;
    el.guide.hidden = false;
    el.guide.replaceChildren(node);
    syncCameraBottom();
    tick();
  };

  const renderError = (m, stepNum) => {
    const errText = m.error ? cut(m.error, 110) : t('guide.error.line', { name: personLabel(m.who) });
    recordGuideLine(`error:${m.id}:${errText}`, m.who, errText, m.title);
    mount(`error:${m.id}`, h('article', { class: 'guide-card compact', 'data-who': m.who },
      guideHead(m.who, stepNum, { mood: 'sorry' }),
      h('p', { class: 'guide-say' }, errText),
      h('div', { class: 'guide-actions' },
        button(t('err.again'), () => on.again(m), { kind: 'primary' }))));
  };

  const stage = S.guide.stage;

  if (stage === 'intro_welcome') {
    const howKey = api.recorded || S.sample ? 'intro.how.demo' : 'intro.how.live';
    // Omar teaches the loop in a few short typed lines: who the squad is, what they build, draft 1 → draft 2 → a saved rule.
    const beats = [
      { id: 'welcome', mood: 'proud', text: t('intro.welcome'), cta: t('intro.next') },
      { id: 'purpose', mood: '', text: t('intro.purpose'), cta: t('intro.next') },
      { id: 'how', mood: 'proud', text: t(howKey), cta: t('intro.next') },
      { id: 'loop1', mood: '', text: t('intro.loop1'), cta: t('intro.next') },
      { id: 'loop2', mood: 'thinking', text: t('intro.loop2'), cta: t('intro.next') },
      { id: 'loop3', mood: 'proud', text: t('intro.loop3'), cta: t('intro.meet.cta') },
    ];
    const idx = Math.min(beats.length - 1, Math.max(0, S.guide.introBeat || 0));
    const beat = beats[idx];
    recordGuideLine(`intro:${beat.id}`, 'investor', beat.text);
    const dots = beats.map((_, i) => h('span', { class: `intro-dot${i === idx ? ' on' : ''}` }));
    const line = typedLine(`intro:${beat.id}`, beat.text);
    mount(`intro_welcome:${idx}`, h('article', { class: 'guide-card mentor-card', 'data-who': 'investor' },
      guideHead('investor', null, { mood: beat.mood, skipLabel: 'intro.skip', onSkip: skipIntro, dots }),
      line.node,
      h('div', { class: 'guide-actions' },
        button(beat.cta, () => {
          if (line.finish()) return; // the first tap finishes the line, the next one moves on
          sound.play?.('pop');
          S.guide.introFaqOpen = false;
          S.guide.introFaqId = null;
          if (idx + 1 < beats.length) {
            S.guide.introBeat = idx + 1;
            drawBoard();
          } else {
            S.guide.stage = 'intro_squad';
            PEOPLE.forEach((p) => S.arrived.add(p.id));
            world.stageIntro?.('squad');
            drawBoard();
          }
        }, { kind: 'primary', 'data-main': true }))));
    return;
  }

  if (stage === 'intro_squad') {
    const heading = t('intro.roll.title');
    recordGuideLine('intro:squad', 'investor', heading);
    const roster = SQUAD_ORDER.map((id) => person(id));
    mount('intro_squad', h('article', { class: 'guide-card mentor-card squad-card', 'data-who': 'investor' },
      guideHead('investor', null, { mood: 'proud', skipLabel: 'intro.skip', onSkip: skipIntro }),
      h('div', { class: 'squad-head' },
        h('h2', { class: 'squad-title' }, heading),
        h('p', { class: 'small squad-sub' }, t('intro.roll.sub'))),
      h('ul', { class: 'squad-grid' }, roster.map((p) => h('li', { class: 'squad-item', 'data-who': p.id },
        portrait(p.id),
        h('div', { class: 'squad-copy' },
          h('b', { class: 'squad-name' }, personLabel(p.id)),
          h('p', { class: 'squad-line' }, t(`intro.line.${p.id}`)))))),
      h('div', { class: 'guide-actions' },
        button(t('intro.next'), () => {
          sound.play?.('pop');
          S.guide.introFaqOpen = false;
          S.guide.introFaqId = null;
          S.guide.stage = 'intro_handoff';
          drawBoard();
        }, { kind: 'primary', 'data-main': true }))));
    return;
  }

  if (stage === 'intro_handoff') {
    const m1 = pickFirstMission();
    if (!m1) {
      if (S.scan.over) {
        showScanTrouble();
        return;
      }
      const waitLine = t('intro.scan.live');
      mount('intro_handoff:wait', h('article', { class: 'guide-card mentor-card', 'data-who': 'investor' },
        guideHead('investor', null, { mood: 'thinking', skipLabel: 'intro.skip', onSkip: skipIntro }),
        h('p', { class: 'guide-say mentor-say' }, waitLine),
        h('div', { class: 'mentor-scan-row', role: 'status', 'aria-live': 'polite' },
          h('span', { class: 'scan-dot', 'aria-hidden': 'true' }),
          h('span', { class: 'scan-status tnum', 'data-scan-status': '' }, scanStatusText())),
        renderIntroFaq({ inIntro: true, alwaysOpen: true })));
      return;
    }
    S.guide.m1 = m1.id;
    const p1 = person(m1.who);
    world.setGuideTarget?.(m1.who);
    world.setMood(m1.who, 'alert');
    const handoffLine = api.recorded
      ? t('intro.handoff.demo')
      : t('intro.handoff.live', { emoji: p1.emoji, name: p1.name });
    const handoffCta = api.recorded
      ? t('intro.handoff.cta.demo')
      : t('intro.handoff.cta.live', { name: p1.name });
    recordGuideLine(`intro:handoff:${m1.id}`, 'investor', handoffLine, m1.title);
    const handoff = typedLine(`intro:handoff:${m1.id}`, handoffLine);
    mount(`intro_handoff:${m1.id}`, h('article', { class: 'guide-card mentor-card', 'data-who': 'investor' },
      guideHead('investor', null, { mood: 'proud', skipLabel: 'intro.skip', onSkip: skipIntro }),
      handoff.node,
      renderIntroFaq({ inIntro: true }),
      h('div', { class: 'guide-actions' },
        button(handoffCta, () => { if (!handoff.finish()) finishIntroAndChat(m1); }, { kind: 'primary', 'data-main': true }),
        askOmarToggle())));
    return;
  }

  if (stage === 'scan') {
    if (el.guide.dataset.animKey === 'scan' && !el.guide.hidden) {
      const statusNode = $('[data-scan-status]', el.guide);
      if (statusNode) statusNode.textContent = scanStatusText();
      return;
    }
    mount('scan', h('article', { class: 'guide-card scan-pill', role: 'status', 'aria-live': 'polite' },
      h('span', { class: 'scan-dot', 'aria-hidden': 'true' }),
      h('p', { class: 'scan-status tnum', 'data-scan-status': '' }, scanStatusText())));
    return;
  }

  if (stage === 'meet1' || stage === 'choose1' || stage === 'launch1') {
    const m = S.missions.get(S.guide.m1) || pickFirstMission();
    if (!m) { el.guide.hidden = true; syncCameraBottom(); return; }
    const p = person(m.who);
    const text = api.recorded
      ? t('guide.meet1.demo', { name: p.name })
      : t('guide.meet1.live', { name: p.name, role: (p.role || 'helper').toLowerCase(), title: m.title });
    recordGuideLine(`meet1:${m.id}`, m.who, text, m.title);
    mount(`meet1:${m.id}`, h('article', { class: 'guide-card', 'data-who': m.who, 'data-mission': m.id },
      guideHead(m.who, 1),
      h('p', { class: 'guide-say' }, richText(text)),
      h('div', { class: 'guide-actions' },
        button(t('card.chat.who', { name: p.name }), () => meet(m.who), { kind: 'primary wide' }))));
    return;
  }

  if (stage === 'wait1') {
    const m = (S.guide.m1 && S.missions.get(S.guide.m1)) || missions().find((x) => x.state === 'working');
    if (m?.state === 'ready') { enterGuideReview1(m); return; }
    if (m?.state === 'failed') { renderError(m, 1); return; }
    const busy = missions().filter((x) => x.state === 'working');
    if (!busy.length) {
      const readyM = pickReview1Mission();
      if (readyM) { enterGuideReview1(readyM); return; }
      const failedM = missions().find((x) => x.state === 'failed');
      if (failedM) { renderError(failedM, 1); return; }
      exitGuide();
      return;
    }
    const active = m && m.state === 'working' ? m : busy[0];
    mount('wait1', h('article', { class: 'guide-card guide-bar', 'data-who': active.who, role: 'status', 'aria-live': 'polite' },
      workingChips(),
      h('p', { class: 'guide-bar-text' }, t(api.recorded ? 'guide.wait1.demo' : 'guide.wait1.live', { name: api.recorded ? person(active.who).name : personLabel(active.who) })),
      button(t('card.stop'), () => stop(active), { kind: 'small quiet' })));
    return;
  }

  if (stage === 'review1') {
    const m = (S.guide.reviewId && S.missions.get(S.guide.reviewId)) || pickReview1Mission();
    if (!m || m.state !== 'ready') {
      if (missions().some((x) => x.state === 'working')) enterGuideWait1();
      else enterGuideUnlockParallel();
      return;
    }
    const p = person(m.who);
    const canSteer = isSteerable(m);
    const isDaytripDemo = api.recorded && m.id === 'm_daytrip_proto';
    const textKey = isDaytripDemo ? 'guide.review1.demo' : canSteer ? 'guide.review1.live' : 'guide.review1.keep';
    const ctaKey = isDaytripDemo ? 'guide.review1.cta.demo' : 'guide.review1.cta.live';
    const reviewText = t(textKey, { name: p.name });
    recordGuideLine(`review1:${m.id}`, m.who, reviewText, m.title);
    mount(`review1:${m.id}`, h('article', { class: 'guide-card', 'data-who': m.who, 'data-mission': m.id },
      guideHead(m.who, 2, { mood: 'proud' }),
      h('p', { class: 'guide-say' }, richText(reviewText)),
      h('div', { class: 'guide-actions' },
        button(t(ctaKey, { name: p.name }), () => { sound.play?.('tap'); openViewer(m); }, { kind: 'primary wide' }))));
    return;
  }

  if (stage === 'rebuilding1') {
    const m = (S.guide.reviewId && S.missions.get(S.guide.reviewId)) || missions().find((x) => x.state === 'working');
    if (!m) { enterGuideUnlockParallel(); return; }
    if (m.state === 'ready') { S.guide.stage = 'review1_v2'; world.setGuideTarget?.(m.who); drawSteps(); drawBoard(); return; }
    if (m.state === 'failed') { renderError(m, 2); return; }
    mount(`rebuilding1:${m.id}`, h('article', { class: 'guide-card guide-bar', 'data-who': m.who, 'data-mission': m.id, role: 'status', 'aria-live': 'polite' },
      h('button', { type: 'button', class: 'guide-chip', onclick: () => meet(m.who) },
        h('b', {}, personLabel(m.who)),
        ' ',
        h('span', { class: 'tnum', 'data-since': m.startedAt }, '')),
      h('p', { class: 'guide-bar-text' }, t('guide.rebuilding1.line', { name: personLabel(m.who) })),
      button(t('card.stop'), () => stop(m), { kind: 'small quiet' })));
    return;
  }

  if (stage === 'review1_v2') {
    const m = (S.guide.reviewId && S.missions.get(S.guide.reviewId)) || pickReview1Mission();
    if (!m || m.state !== 'ready') { enterGuideUnlockParallel(); return; }
    const p = person(m.who);
    const v2Text = t('guide.review1_v2.line', { name: p.name });
    recordGuideLine(`review1_v2:${m.id}`, m.who, v2Text, m.title);
    mount(`review1_v2:${m.id}`, h('article', { class: 'guide-card', 'data-who': m.who, 'data-mission': m.id },
      guideHead(m.who, 2, { mood: 'proud' }),
      h('p', { class: 'guide-say' }, richText(v2Text)),
      h('div', { class: 'guide-actions' },
        button(t('guide.review1_v2.cta'), () => { sound.play?.('tap'); openViewer(m); }, { kind: 'primary wide' }))));
    return;
  }

  if (stage === 'unlock_parallel') {
    const m2 = (S.guide.m2 && S.missions.get(S.guide.m2)) || pickNextMission([S.guide.m1]);
    if (!m2 || m2.state !== 'new') { finishGuide(); return; }
    const m1 = S.guide.m1 && S.missions.get(S.guide.m1);
    const m1Label = m1 ? personLabel(m1.who) : personLabel('designer');
    const p2 = person(m2.who);
    const isMapDemo = api.recorded && (m2.id === 'm_daytrip_map' || m2.deliverable?.kind === 'world');
    const p1Text = t(isMapDemo ? 'guide.parallel1.demo' : 'guide.parallel1.live', { m1: m1Label, title: m2.title });
    recordGuideLine(`unlock_parallel:${m2.id}`, m2.who, p1Text, m2.title);
    mount(`unlock_parallel:${m2.id}`, h('article', { class: 'guide-card', 'data-who': m2.who, 'data-mission': m2.id },
      guideHead(m2.who, 3),
      h('p', { class: 'guide-say' }, richText(p1Text)),
      h('div', { class: 'guide-actions' },
        button(t('card.chat.who', { name: p2.name }), () => meet(m2.who), { kind: 'primary' }),
        h('button', {
          type: 'button',
          class: 'guide-link',
          onclick: () => { sound.play?.('tap'); exitGuide(); },
        }, t('guide.explore')))));
    return;
  }

  if (stage === 'parallel_second') {
    const m3 = (S.guide.m3 && S.missions.get(S.guide.m3)) || pickNextMission([S.guide.m1, S.guide.m2]);
    if (!m3 || m3.state !== 'new') { enterGuideWaitParallel(); return; }
    const m2 = S.guide.m2 && S.missions.get(S.guide.m2);
    const m2Label = m2 ? personLabel(m2.who) : personLabel('engineer');
    const m2Name = m2 ? person(m2.who).name : person('engineer').name;
    const p3 = person(m3.who);
    const isLaunchDemo = api.recorded && m3.id === 'm_daytrip_launch';
    const p2Text = t(isLaunchDemo ? 'guide.parallel2.demo' : 'guide.parallel2.live', { m2: m2Label, title: m3.title });
    recordGuideLine(`parallel_second:${m3.id}`, m3.who, p2Text, m3.title);
    mount(`parallel_second:${m3.id}`, h('article', { class: 'guide-card', 'data-who': m3.who, 'data-mission': m3.id },
      guideHead(m3.who, 3),
      h('p', { class: 'guide-say' }, richText(p2Text)),
      h('div', { class: 'guide-actions' },
        button(t('card.chat.who', { name: p3.name }), () => meet(m3.who), { kind: 'primary' }),
        h('button', {
          type: 'button',
          class: 'guide-link',
          onclick: () => { sound.play?.('tap'); enterGuideWaitParallel(); },
        }, t('guide.parallel2.wait', { m2: m2Name })))));
    return;
  }

  if (stage === 'wait_parallel') {
    const m2 = S.guide.m2 && S.missions.get(S.guide.m2);
    const m3 = S.guide.m3 && S.missions.get(S.guide.m3);
    const readyParallel = [m2, m3].find((x) => x && x.state === 'ready' && !x.kept);
    if (readyParallel) { celebrateStudioUnlock(readyParallel, { playSound: false }); return; }
    const busy = missions().filter((x) => x.state === 'working');
    if (!busy.length) {
      const failedM = missions().find((x) => x.state === 'failed');
      if (failedM) { renderError(failedM, 3); return; }
      finishGuide();
      return;
    }
    const hasMap = m2 && (m2.deliverable?.kind === 'world' || m2.id === 'm_daytrip_map');
    const mapLabel = m2 ? personLabel(m2.who) : personLabel(busy[0].who);
    const line = busy.length >= 2
      ? t(hasMap ? 'guide.wait_parallel.map' : 'guide.wait_parallel.both', { name: mapLabel })
      : t(hasMap && busy[0].id === m2?.id ? 'guide.wait_parallel.single.map' : 'guide.wait_parallel.single', { name: personLabel(busy[0].who) });
    mount('wait_parallel', h('article', { class: 'guide-card guide-bar', role: 'status', 'aria-live': 'polite' },
      workingChips(),
      h('p', { class: 'guide-bar-text' }, line),
      busy.length === 1 && button(t('card.stop'), () => stop(busy[0]), { kind: 'small quiet' }),
      skipBtn('guide.open_now', () => { sound.play?.('tap'); finishGuide(); })));
  }
}

function drawBoard() {
  const list = missions();
  world.setBoard(list.map((m) => ({ id: m.id, who: m.who, state: m.state === 'ready' ? (m.seen ? 'seen' : 'ready') : m.state === 'working' ? 'working' : 'new' })));
  syncWorldStats();
  syncChrome();
  if (S.phase === 'open' || S.phase === 'end') {
    el.guide.hidden = true;
    el.board.hidden = true;
    if (!S.view) world.view({ bottom: 0 });
    return;
  }
  if (S.guide.active) {
    el.board.hidden = true;
    renderGuide();
    return;
  }
  el.guide.hidden = true;
  el.guide.dataset.animKey = '';
  el.guide.replaceChildren();
  el.board.hidden = false;
  const x = $('.squad-dock', el.board)?.scrollLeft ?? 0;
  const finishLabel = S.rules.length > 0
    ? `${t('board.done')} · ${S.rules.length}★`
    : t('board.done');
  el.board.replaceChildren(
    h('div', { class: 'dock-bar' },
      squadDock(),
      S.scan.over && button(finishLabel, ending, { kind: 'small dock-finish' })));
  const dockEl = $('.squad-dock', el.board);
  if (dockEl) dockEl.scrollLeft = x;
  syncCameraBottom();
  tick();
}

function dockStatusFor(p) {
  const mine = missions().filter((m) => m.who === p.id);
  const busy = mine.find((m) => m.state === 'working' || m.state === 'queued');
  if (busy) return { kind: 'working', mood: 'working', label: t('dock.status.working'), since: busy.startedAt, count: mine.length };
  const readyUnkept = mine.find((m) => m.state === 'ready' && !m.kept);
  if (readyUnkept) return { kind: 'ready', mood: 'proud', label: t('dock.status.open'), mission: readyUnkept, count: mine.length };
  const fresh = mine.find((m) => m.state === 'new');
  if (fresh) return { kind: 'new', mood: '', label: t('dock.status.chat'), count: mine.length };
  const failed = mine.find((m) => m.state === 'failed');
  if (failed) return { kind: 'failed', mood: 'sorry', label: copyOr('dock.retry', 'Retry'), count: mine.length };
  const kept = mine.find((m) => m.state === 'ready' && m.kept);
  if (kept) {
    const steered = kept.steered && (kept.work?.version || 1) > 1;
    return { kind: 'kept', mood: 'proud', label: t(steered ? 'dock.status.v2' : 'dock.status.kept'), count: mine.length };
  }
  if (p.id === 'investor') return { kind: 'mentor', mood: '', label: t('dock.status.mentor'), count: 0 };
  return { kind: 'idle', mood: '', label: t('dock.status.chat'), count: 0 };
}

// Slim single-row RPG Squad Dock: 6 compact chips keeping ~85% of the studio room open at all times.
const squadDock = () => h('ul', { class: 'squad-dock', 'aria-label': t('board.team') }, DOCK_ORDER.map((id) => {
  const p = person(id);
  const st = dockStatusFor(p);
  return h('li', {}, h('button', {
    type: 'button',
    class: `dock-mate is-${st.kind}`,
    'data-who': p.id,
    'aria-label': `${personLabel(p.id)}: ${st.label}`,
    onclick: () => meet(p.id),
  },
    portrait(p.id, st.mood),
    h('span', { class: 'dock-info' },
      h('span', { class: 'dock-name' }, personLabel(p.id)),
      h('span', { class: `dock-status is-${st.kind}` },
        st.label,
        st.since && h('span', { class: 'dock-time tnum', 'data-since': st.since }, ''),
        st.count > 1 && h('span', { class: 'dock-multi tnum' }, ` · ${st.count}`)))));
}));

const guidedWaitBlocks = (id) => waitBlocks({ guide: S.guide, missions: missions(), recorded: !!api?.recorded }, id);

// Walking up to or tapping a teammate (in room or on Squad Dock) opens that ONE teammate's work or chat sheet.
function meet(id, opts = {}) {
  sound.play?.('tap');
  // While the guide waits on a build, anyone without a build of their own just says hello, so nothing new starts
  // out of order. Omar's help questions stay open in the demo, where his sheet cannot start work.
  if (guidedWaitBlocks(id)) {
    world.movePlayerTo(id);
    world.pop?.(id, 'launch');
    world.say(id, t(`intro.line.${id}`), { ms: 4000 });
    return;
  }
  // A reveal already on screen for this teammate stays put until See draft is pressed.
  if (S.view?.name === 'reveal' && S.view.who === id) return;
  if (isIntroStage() && id !== 'investor') {
    world.endIntro?.({ keepWho: id });
    S.guide.stage = 'meet1';
    syncChrome();
  }
  world.movePlayerTo(id);
  const mine = missions().filter((m) => m.who === id);
  // If they have one unkept finished build ready to inspect ("Open"), jump straight into the Viewer in 1 tap.
  if (!opts.openFaq && !opts.forceChat && mine.length === 1 && mine[0].state === 'ready' && !mine[0].kept) {
    close();
    openViewer(mine[0]);
    return;
  }
  if (S.view?.who === id && !opts.openFaq) return;
  close();
  talk(id, opts);
}

function pulseDockMate(who) {
  const btn = who && el.board.querySelector(`.dock-mate[data-who="${CSS.escape(who)}"]`);
  if (!btn) return;
  btn.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'nearest', inline: 'center' });
  btn.classList.remove('lit'); void btn.offsetWidth; btn.classList.add('lit');
}

// ---------- 4. go: the plan is the first thing they say, then the work ----------
async function go(m) {
  sound.play?.('go');
  close();
  Object.assign(m, { state: 'working', startedAt: Date.now(), line: '', error: null, kept: false });
  S.arrived.add(m.who);
  busyWith(m);
  world.pop?.(m.who, 'launch');
  unlockStep('partner');
  const workingNow = missions().filter((x) => x.state === 'working').length;
  if (workingNow >= 2) unlockStep('parallel');
  if (S.guide.active) {
    if (['intro_welcome', 'intro_squad', 'intro_handoff', 'meet1', 'choose1', 'launch1'].includes(S.guide.stage)) {
      world.endIntro?.();
      enterGuideWait1(m);
    } else if (S.guide.stage === 'unlock_parallel') {
      S.guide.m2 = m.id;
      enterGuideParallelSecond(m);
    } else if (S.guide.stage === 'parallel_second') {
      S.guide.m3 = m.id;
      unlockStep('parallel');
      enterGuideWaitParallel();
    } else {
      drawBoard();
    }
  } else {
    drawBoard();
  }
  syncChrome();
  try {
    const r = await api.go(m.id);
    m.workId = r.workId || r.id;
    refreshUsage();
    follow(m);
  } catch (e) { fail(m, e); }
}

// ---------- Desk Sheet & Talk: mission brief + Omar Mentor FAQ + live or recorded prompts ----------
function chatOpenerFor(m) {
  if (!m || m.state !== 'new') return null;
  const p = person(m.who);
  if (api.recorded) {
    if (m.id === 'm_daytrip_proto') return richText(t('guide.choose1.demo'));
    if (m.id === 'm_daytrip_map') return richText(t('guide.parallel1.chat.demo'));
    if (m.id === 'm_daytrip_launch') return richText(t('guide.parallel2.chat.demo', { m2: personLabel('engineer') }));
    if (m.id === 'm_daytrip_story') return richText(`I'm ${personLabel(m.who)}. ${m.why || 'I can build a quick 30-second visual story for Daytrip.'}`);
    if (m.id === 'm_daytrip_research') return richText(`I'm ${personLabel(m.who)}. ${m.why || 'I read the five traveler interviews and can pull out what actually matters.'}`);
  }
  if (S.guide.active) {
    if (m.id === S.guide.m1) return richText(t('guide.meet1.live', { name: p.name, role: (p.role || 'helper').toLowerCase(), title: m.title }));
    if (m.id === S.guide.m2) return richText(t('guide.parallel1.chat.live', { name: personLabel(m.who), title: m.title }));
    if (m.id === S.guide.m3) {
      const m2 = S.guide.m2 && S.missions.get(S.guide.m2);
      return richText(t('guide.parallel2.chat.live', { name: personLabel(m.who), title: m.title, m2: m2 ? personLabel(m2.who) : 'your teammate' }));
    }
  }
  return null;
}

function buildAnglePicker(m) {
  const spec = DEMO_ANGLES[m.id];
  if (!api.recorded || !spec || m.state !== 'new') return null;
  const promptText = copyOr(`angle.prompt.${m.who}`, spec.prompt);
  const currentId = S.angles.get(m.id) || (m.id === 'm_daytrip_proto' && S.vibe ? spec.choices.find((c) => c.vibe === S.vibe)?.id : null) || null;
  const currentReply = currentId ? copyOr(`angle.reply.${m.who}.${currentId}`, spec.choices.find((c) => c.id === currentId)?.reply || '') : '';
  const replyEl = h('p', { class: 'vibe-reply', hidden: !currentReply }, currentReply ? richText(currentReply) : '');
  return h('div', { class: 'chat-vibes' },
    h('p', { class: 'small chat-vibe-label' }, promptText),
    h('div', { class: 'guide-choices chat-vibe-grid', role: 'group', 'aria-label': promptText },
      spec.choices.map((c) => {
        const label = copyOr(`angle.${m.who}.${c.id}`, c.label);
        const reply = copyOr(`angle.reply.${m.who}.${c.id}`, c.reply);
        return h('button', {
          type: 'button',
          class: 'guide-choice',
          'data-angle': c.id,
          'data-vibe': c.vibe || undefined,
          'aria-pressed': String(currentId === c.id),
          onclick: (e) => {
            S.angles.set(m.id, c.id);
            if (c.vibe) S.vibe = c.vibe;
            sound.play?.('pop');
            world.pop?.(m.who, 'launch');
            for (const b of e.currentTarget.parentElement.querySelectorAll('.guide-choice')) {
              b.setAttribute('aria-pressed', String(b.dataset.angle === c.id));
            }
            replyEl.hidden = false;
            replyEl.replaceChildren(richText(reply));
            const acts = e.currentTarget.closest('.desk-brief')?.querySelector('.brief-actions');
            if (acts?.hidden) { acts.hidden = false; acts.querySelector('[data-main]')?.focus({ preventScroll: true }); }
            recordFeed(m.who, label, 'you', m.title);
            recordFeed(m.who, reply, 'talk', m.title);
          },
        }, label);
      })),
    replyEl);
}

function talk(who) {
  const p = person(who), said = h('div', { class: 'said', 'aria-live': 'polite' });
  const guidedWait = inGuidedWait(S.guide); // a busy teammate's sheet shows only their build: status and Stop
  const mine = guidedSheetMissions(S.guide, missions().filter((x) => x.who === who)).sort((a, b) => {
    const rank = (m) => (m.state === 'ready' && !m.seen ? 0 : m.state === 'working' ? 1 : m.state === 'new' ? 2 : m.state === 'ready' ? 3 : 4);
    return rank(a) - rank(b);
  });
  const full = missions().filter((m) => m.state === 'working').length >= 3;
  const busy = () => missions().some((x) => x.who === who && x.state === 'working');
  const hasReady = mine.some((x) => x.state === 'ready');
  let stopTalk = () => {};
  let activeIdx = 0;

  const briefOn = {
    go,
    notNow: () => { sound.play?.('tap'); close(); },
    stop: (m) => { close(); stop(m); },
    see: (m) => { close(); openViewer(m); },
    again: (m) => (m.workId ? comment(m, '') : go(m)),
    quote: (m) => openLog({ session: m.quote.session, turn: m.quote.turn, title: m.title, why: m.why }),
  };

  const renderBriefFor = (m) => {
    const opener = chatOpenerFor(m);
    let extra = buildAnglePicker(m);
    if (!extra && !api.recorded && m.state === 'new' && S.guide.active && m.id === S.guide.m1) {
      const meta = missionMeta(m);
      extra = h('p', { class: 'small chat-safety-note' }, meta.engine.id === 'neon' ? t('guide.choose1.neon') : t('guide.choose1.live', { engine: meta.engine.short }));
    }
    const node = deskBrief(m, S.guide.active ? { ...briefOn, notNow: null } : briefOn, { full, meta: missionMeta(m), opener, extra });
    // Start building waits until a direction is picked, so the sheet asks one thing at a time.
    if (extra?.classList?.contains('chat-vibes') && !extra.querySelector('[aria-pressed="true"]')) {
      const acts = node.querySelector('.brief-actions');
      if (acts) acts.hidden = true;
      extra.querySelector('.guide-choice')?.setAttribute('data-main', ''); // focus lands on the first direction instead
    }
    return node;
  };

  // Show ONLY ONE mission brief at a time (if a teammate has 2+ live missions, render a clean switcher).
  const briefHost = h('div', { class: 'brief-host' });
  const renderActiveBrief = () => {
    if (!mine.length) { briefHost.replaceChildren(); return; }
    const m = mine[activeIdx] || mine[0];
    const switcher = mine.length > 1
      ? h('div', { class: 'brief-switcher', role: 'tablist', 'aria-label': 'Tasks' },
          mine.map((x, idx) => h('button', {
            type: 'button',
            role: 'tab',
            class: 'brief-tab',
            'aria-selected': String(idx === activeIdx),
            onclick: () => { sound.play?.('tap'); activeIdx = idx; renderActiveBrief(); },
          }, cut(x.title, 26))))
      : null;
    briefHost.replaceChildren(...[switcher, renderBriefFor(m)].filter(Boolean));
  };
  renderActiveBrief();

  // Omar is ALWAYS the player's Mentor too: 4 instant zero-token FAQ pills in BOTH Demo & Live.
  let mentorBlock = null;
  if (who === 'investor') {
    const items = mentorFaqItems({ inIntro: false });
    const askMentorFaq = (item, btn) => {
      stopTalk();
      sound.play?.('tap');
      for (const b of btn.parentElement.querySelectorAll('.mentor-pill')) b.setAttribute('aria-pressed', String(b === btn));
      recordFeed('investor', item.q, 'you');
      recordFeed('investor', item.a, 'talk');
      const line = says(item.a);
      said.replaceChildren(h('p', { class: 'you' }, item.q), line.el);
    };
    mentorBlock = h('section', { class: 'mentor-faq mentor-chat-box' },
      h('div', { class: 'mentor-chat-head' },
        h('b', {}, t('mentor.title')),
        h('p', { class: 'small' }, t('mentor.sub'))),
      h('div', { class: 'mentor-pills', role: 'group', 'aria-label': t('mentor.title') },
        items.map((item) => h('button', {
          type: 'button',
          class: 'mentor-pill',
          'aria-pressed': 'false',
          onclick: (e) => askMentorFaq(item, e.currentTarget),
        }, item.q))));
  }

  let talkArea;
  if (guidedWait) {
    talkArea = [mentorBlock, said].filter(Boolean); // nothing here can start a task until the guide moves on
  } else if (api.recorded) {
    // In demo mode: zero dead "Why this idea?" / "Play on your own chats" filler on builder sheets.
    talkArea = [mentorBlock, said].filter(Boolean);
  } else {
    const box = h('input', { type: 'text', maxlength: '400', enterkeyhint: 'send', autocomplete: 'off', placeholder: t('talk.hint', { name: p.name }), 'aria-label': t('talk.hint', { name: p.name }), 'data-main': !mine.length || undefined });
    const send = h('button', { type: 'submit', class: 'btn primary' }, h('span', {}, t('talk.send')));
    const ask = (text) => {
      stopTalk();
      recordFeed(who, text, 'you');
      const line = says(''), dots = h('span', { class: 'thinking', 'aria-hidden': true }, h('i'), h('i'), h('i'));
      line.el.prepend(dots);
      said.replaceChildren(h('p', { class: 'you' }, text), line.el);
      box.value = ''; send.disabled = true;
      if (!busy()) world.setMood(who, 'thinking');
      stopTalk = api.talk(who, text, (event, d) => {
        if (event === 'delta') { dots.remove(); line.append(d.text || ''); }
        else if (event === 'mission') {
          const m = d.mission || d;
          addMission(m);
          const gm = S.missions.get(m.id);
          const c = gm && card(gm, { ...briefOn, chat: (x) => meet(x.who), stop: (x) => { c.remove(); stop(x); } }, { meta: missionMeta(gm) });
          if (c) said.append(c);
        } else if (['done', 'error', 'broken'].includes(event)) {
          dots.remove();
          if (event !== 'done' || !line.text.trim()) line.append((line.text ? ' ' : '') + (d.message || d.error || (event === 'done' ? '' : t('talk.lost'))));
          line.end(); send.disabled = false;
          if (event === 'done' && line.text.trim()) recordFeed(who, line.text.trim(), 'talk');
          if (!busy()) world.setMood(who, 'idle');
          refreshUsage();
        }
      });
    };
    const words = h('div', { class: 'words', 'aria-label': p.role }, (p.words || []).map((w) => h('button', { type: 'button', class: 'word', onclick: () => { sound.play?.('tap'); box.value = box.value.trim() ? `${box.value.trim()} ${w}` : `${w}: `; box.focus(); } }, w)));
    talkArea = [
      mentorBlock,
      !mine.length && who !== 'investor' && h('p', { class: 'small' }, t('brief.free', { name: p.name })),
      said,
      words,
      h('form', { class: 'say', onsubmit: (e) => { e.preventDefault(); const text = box.value.trim(); if (text) ask(text); else box.focus(); } }, box, send),
    ].filter(Boolean);
  }

  let historyOpen = false;
  const historyWrap = h('div', { class: 'desk-history-wrap' });
  const renderHistory = () => {
    const mineFeed = S.feed.filter((x) => x.who === who);
    if (!mineFeed.length || S.guide.active) { historyWrap.replaceChildren(); return; }
    historyWrap.replaceChildren(
      h('details', { class: 'cmd-peek desk-history', open: historyOpen, ontoggle: (e) => { historyOpen = e.currentTarget.open; } },
        h('summary', {}, t('notes.earlier', { name: p.name, n: num(mineFeed.length) })),
        h('div', { class: 'desk-history-list' }, mineFeed.map((entry) => renderNoteRow(entry, { compact: true }))),
        h('div', { class: 'desk-history-foot' },
          h('button', { type: 'button', class: 'desk-history-all', onclick: () => openNotesPanel(who) }, t('notes.see.all')))));
  };
  renderHistory();

  const restoreMood = () => {
    if (busy()) return;
    const mineNow = missions().filter((x) => x.who === who);
    if (mineNow.some((x) => x.state === 'ready' && x.kept)) world.setMood(who, 'proud');
    else if (mineNow.some((x) => x.state === 'ready')) world.setMood(who, 'done');
    else if ((!S.guide.active || who === guideActorId()) && mineNow.some((x) => x.state === 'new')) world.setMood(who, 'alert');
    else world.setMood(who, 'idle');
  };

  open({ name: 'talk', onClose: () => { stopTalk(); restoreMood(); }, refreshFeed: renderHistory },
    speaker({ who, mood: busy() ? 'working' : hasReady ? 'proud' : '', onClose: close, cls: 'talk', body: [briefHost, ...talkArea, historyWrap] }), { who });
}

// ---------- Interactive Studio Props ----------
function openShelf() {
  sound.play?.('tap');
  const wrap = h('div', { class: 'shelf-wrap' });
  const renderShelf = () => {
    if (!S.rules.length) {
      wrap.replaceChildren(h('p', {}, t('shelf.empty')));
      return;
    }
    wrap.replaceChildren(h('ul', { class: 'rule-list' }, S.rules.map((r) => {
      const p = person(r.who);
      const delBtn = h('button', {
        type: 'button',
        class: 'rule-remove',
        'aria-label': t('shelf.remove'),
        title: t('shelf.remove'),
        onclick: async () => {
          delBtn.disabled = true;
          try {
            await api.removeRule?.({ who: r.who, text: r.text });
            const key = r.text.toLowerCase();
            S.rules = S.rules.filter((x) => !(x.who === r.who && x.text.toLowerCase() === key));
            syncWorldStats();
            sound.play?.('tap');
            renderShelf();
          } catch (e) {
            delBtn.disabled = false;
            toast(e.message);
          }
        },
      }, '×');
      return h('li', { class: 'rule-item', 'data-who': r.who },
        portrait(r.who),
        h('div', { class: 'rule-copy' },
          h('div', { class: 'rule-meta' },
            h('b', {}, personLabel(r.who)),
            r.all && h('span', { class: 'rule-scope' }, t('shelf.team')),
            h('span', { class: `rule-tag${r.used ? ' used' : ''}` }, t(r.used ? 'shelf.used' : 'shelf.pinned')),
            delBtn),
          h('p', { class: 'rule-text' }, `“${r.text}”`)));
    })));
  };
  renderShelf();
  open({ name: 'shelf' }, plain({
    title: t('shelf.title'),
    onClose: close,
    cls: 'shelf-panel',
    body: wrap,
    actions: button(t('close'), close, { kind: 'primary', 'data-main': true }),
  }), { who: 'shelf' });
  if (!api?.recorded && api?.getRules) {
    api.getRules().then((r) => {
      const incoming = r?.rules ?? (Array.isArray(r) ? r : null);
      if (!incoming) return;
      S.rules = normalizeRules(incoming);
      syncWorldStats();
      if (S.view?.name === 'shelf') renderShelf();
    }).catch(() => {});
  }
}

function openCoffee() {
  sound.play?.('tap');
  const list = missions();
  const working = list.filter((m) => m.state === 'working');
  const ready = list.filter((m) => m.state === 'ready' && !m.kept);
  const parts = [];
  if (working.length) parts.push(working.map((m) => `${personLabel(m.who)} is building a ${kindLower(kindLabel(m)) || 'first version'}`).join(' · '));
  if (ready.length) parts.push(`${personLabel(ready[0].who)} finished ${cut(ready[0].title, 42)}`);
  const line = parts.length
    ? `${parts.join(' · ')} · Grab a seat or chat with another teammate while they build.`
    : list.some((m) => m.state === 'new')
      ? 'Fresh pot is on. Tap Chat on any teammate to start a build. They work at their desks while you roam.'
      : 'Everything on the board is handled. Ready to wrap up and teach your AI?';
  open({ name: 'coffee' }, plain({
    title: t('coffee.title'),
    onClose: close,
    cls: 'coffee-panel',
    body: h('p', {}, line),
    actions: button(t('close'), close, { kind: 'primary', 'data-main': true }),
  }), { who: 'coffee' });
}

function openScreens() {
  sound.play?.('tap');
  const list = missions();
  const working = list.filter((m) => m.state === 'working');
  const done = list.filter((m) => m.state === 'ready');
  const kept = done.filter((m) => m.kept);
  const usageStrip = h('p', { class: 'screen-usage tnum' });
  const fillUsage = () => {
    const u = S.usage || { calls: 0, totalTokens: 0 };
    const calls = Number(u.calls || 0);
    const tok = Number(u.totalTokens || 0);
    const tokText = tok > 0 ? fmtTok(tok) : (api.recorded ? t('usage.tok.demo') : calls > 0 ? t('usage.tok.unreported') : '0');
    usageStrip.replaceChildren(
      h('span', {}, h('b', {}, `${t('screens.calls')}: `), num(calls)),
      h('span', { class: 'run-sep', 'aria-hidden': 'true' }, ' · '),
      h('span', {}, h('b', {}, `${t('screens.tokens')}: `), tokText));
  };
  fillUsage();
  const activeRows = list.slice(0, 6).map((m) => {
    const st = m.state === 'working' ? t('dock.status.working') : m.kept ? (m.steered && (m.work?.version || 1) > 1 ? t('dock.status.v2') : t('dock.status.kept')) : m.state === 'ready' ? t('dock.status.open') : m.state === 'failed' ? 'Stopped' : t('dock.status.chat');
    return h('li', {},
      h('button', {
        type: 'button',
        class: 'screen-row screen-row-btn',
        onclick: () => { close(); meet(m.who); },
      },
        portrait(m.who),
        h('div', {}, h('b', {}, personLabel(m.who)), h('span', { class: 'small' }, ` · ${cut(m.title, 44)}`)),
        h('span', { class: `brief-state ${m.kept ? 'kept' : m.state}` }, st)));
  });
  open({ name: 'screens', refresh: fillUsage }, plain({
    title: t('screens.title'),
    onClose: close,
    cls: 'screens-panel',
    body: [
      h('div', { class: 'stat-grid' },
        h('div', { class: 'stat-box' }, h('b', { class: 'tnum' }, num(working.length)), h('span', {}, t('screens.working'))),
        h('div', { class: 'stat-box' }, h('b', { class: 'tnum' }, `${num(done.length)}${kept.length ? ` (${num(kept.length)} ✓)` : ''}`), h('span', {}, t('screens.done'))),
        h('div', { class: 'stat-box' }, h('b', { class: 'tnum' }, num(S.rules.length)), h('span', {}, t('screens.rules')))),
      usageStrip,
      activeRows.length ? h('ul', { class: 'screen-list' }, activeRows) : null,
      S.sample && ownBox(),
    ],
    actions: [
      button(t('screens.usage'), () => openUsage()),
      button(t('close'), close, { kind: 'primary', 'data-main': true }),
    ],
  }), { who: 'screens' });
  refreshUsage();
}

// ---------- 5. working ----------
function follow(m, after = 0) {
  m.stopEvents?.();
  let said = 0;
  const setLive = (text) => {
    for (const n of document.querySelectorAll(`[data-mission="${CSS.escape(m.id)}"] .live`)) {
      if (n.lastChild) n.lastChild.textContent = text;
    }
  };
  m.stopEvents = api.events(m.workId, (event, d) => {
    if (S.missions.get(m.id) !== m || m.state !== 'working') return;
    if (event === 'status' && d.state === 'failed') return fail(m, d);
    if (event === 'plan' && d.text) { // the plan: their first line, and it stays a while, so they hear it and can still Stop
      m.line = d.text; m.planUntil = Date.now() + 6000;
      setLive(d.text);
      recordFeed(m.who, d.text, 'plan', m.title);
      said = Date.now() + 3500; world.say(m.who, d.text, { ms: 6000 });
      refreshUsage();
    } else if (event === 'say' && d.text) {
      recordFeed(m.who, d.text, 'say', m.title);
      if (Date.now() < (m.planUntil || 0)) return;
      m.line = d.text;
      setLive(d.text); // only the line changes, so nothing under the keyboard moves
      if (Date.now() - said > 2500) { said = Date.now(); world.say(m.who, cut(d.text, 60), { ms: 4000 }); }
    } else if (event === 'ready') {
      const w = d.work || d;
      if ((w.version || 1) > after) delivered(m, w);
    }
  }, after);
}
function fail(m, e) {
  Object.assign(m, { state: 'failed', error: e.error || e.message || '' });
  world.setMood(m.who, 'sorry');
  drawBoard();
  refreshUsage();
}

// ---------- 6. delivered ----------
const pictureOf = (m) => m.work?.thumb || thumb({ kind: kindOf(m.work || m.deliverable || {}), title: m.title });
async function delivered(m, work) {
  m.stopEvents?.();
  const guidedWait = inGuidedWait(S.guide); // read before the guide moves on below
  if (api.recorded && (work.version || 1) > 1 && !work.proposedRule) {
    const fallbackRule = m.lastNote || 'Group trip stops by walkable neighborhood with real walk times';
    work = {
      ...work,
      rulesUsed: [],
      proposedRule: {
        text: fallbackRule,
        steeredNote: m.lastNote || '',
        everyone: false,
        saved: false,
        dismissed: false,
      },
    };
  }
  markRulesUsed(m.who, [...(work.rulesFrom || []), ...(work.rulesUsed || [])]);
  Object.assign(m, { work, state: 'ready', kept: false });
  if (work.summary) recordFeed(m.who, work.summary, 'ready', m.title);
  sound.play?.('deliver');
  world.pop?.(m.who, 'deliver');
  world.shake?.(0.18);
  world.setMood(m.who, 'done');
  refreshUsage();
  if (S.guide.active) {
    const ver = work.version || 1;
    if (ver > 1 || (S.guide.stage === 'rebuilding1' && m.id === S.guide.reviewId)) {
      S.guide.stage = 'review1_v2';
      S.guide.reviewId = m.id;
      world.setGuideTarget?.(m.who);
      drawSteps();
    } else if (S.guide.stage === 'wait1' || (ver === 1 && !S.guide.steered && ['meet1', 'choose1', 'launch1'].includes(S.guide.stage) && m.id === S.guide.m1)) {
      S.guide.stage = 'review1';
      S.guide.reviewId = m.id;
      world.setGuideTarget?.(m.who);
      drawSteps();
    } else if (S.guide.stage === 'wait_parallel') {
      celebrateStudioUnlock(m, { playSound: false });
    }
  }
  drawBoard();
  // Their sheet was open while they built. In a guided wait it has no chat box, so it is simply redrawn to offer
  // the draft. Elsewhere it may hold typed text or a reply still coming in, so only the Stop becomes Open.
  if (S.view?.name === 'talk' && S.view.who === m.who) {
    if (guidedWait) { close(); talk(m.who); }
    else {
      for (const acts of el.panel.querySelectorAll(`[data-mission="${CSS.escape(m.id)}"] .brief-actions`)) {
        acts.replaceChildren(button(t('card.open'), () => { close(); openViewer(m); }, { kind: 'primary', ic: 'go' }));
      }
      for (const live of el.panel.querySelectorAll(`[data-mission="${CSS.escape(m.id)}"] .live`)) live.remove();
    }
  }
  if (S.view) return;
  if (S.guide.active && (['wait1', 'rebuilding1', 'parallel_second', 'wait_parallel'].includes(S.guide.stage) || (S.guide.reviewId && S.guide.reviewId !== m.id && ['review1', 'review1_v2'].includes(S.guide.stage)))) return;
  await settle(world.approach(m.who, { carry: pictureOf(m) }), 9000); // they bring it
  if (work.summary) world.say(m.who, cut(work.summary, 60), { ms: 4500 });
  if (!S.view && !S.guide.active) pulseDockMate(m.who);
}
// A short reveal before each new draft: who made it, what it is, one thing to look for, one button to open it.
const firstSentence = (s) => { const x = String(s || '').trim(); const i = x.search(/[.!?](\s|$)/); return i >= 0 ? x.slice(0, i + 1) : x; };
// One acknowledgment per work and version, set only by See draft. Live play keeps them across reloads;
// the demo starts fresh on every load, so it keeps them in memory only.
const revealed = (() => { try { return revealAcks(localStorage, live && !params.has('stub') ? 'team.revealed.live:' : null); } catch { return revealAcks(); } })();
function openViewer(m) {
  if (!m.work) return;
  const gate = viewerGate({ m, acks: revealed, view: S.view });
  if (gate === 'viewer') showViewer(m);
  else if (gate === 'reveal') revealDraft(m);
}
function revealDraft(m) {
  const w = m.work, ver = w.version || 1, p = person(m.who);
  const lookKey = `reveal.look.${m.who}`;
  // Draft 2 and later: name the earlier draft the viewer can switch to, or say nothing when there is none.
  const prevVer = m.prevWork && ver > 1 ? (m.prevWork.version || 1) : null;
  const look = ver > 1
    ? (prevVer ? t('reveal.look.prev', { n: prevVer }) : '')
    : api.recorded ? copyOr(lookKey, t('reveal.look.default')) : t('reveal.look.default');
  // Demo: one written line per teammate for the first version. Live: the builder's own "made" line for every version
  // (one plain sentence on what it is), else the first sentence of their summary.
  const made = (api.recorded ? (ver === 1 ? copyOr(`reveal.made.${m.who}`, '') : '') : w.made) || firstSentence(w.summary) || m.title;
  sound.play?.('tap');
  world.setMood(m.who, 'proud');
  const go = () => { sound.play?.('tap'); revealed.ack(m); close(); showViewer(m); };
  open({ name: 'reveal', reveal: revealId(m) }, speaker({
    who: m.who,
    mood: 'proud',
    onClose: close,
    cls: 'reveal',
    body: h('div', { class: 'reveal-body', 'data-mission': m.id },
      h('p', { class: 'reveal-kicker' }, kindLabel(m) || p.role || ''),
      h('h3', { class: 'reveal-title' }, t(ver > 1 ? 'reveal.title.new' : 'reveal.title.first')),
      h('div', { class: 'reveal-row' }, h('span', { class: 'reveal-label' }, t('reveal.made')), h('p', {}, made)),
      look && h('div', { class: 'reveal-row look' }, h('span', { class: 'reveal-label' }, t('reveal.look')), h('p', {}, look))),
    actions: button(t(ver > 1 ? 'reveal.open.new' : 'reveal.open.first'), go, { kind: 'primary wide', ic: 'go', 'data-main': true }),
  }), { who: m.who });
}
function showViewer(m) {
  const w = m.work;
  if (!w) return;
  m.seen = true;
  world.focus(null);
  const hasCompare = !!(m.prevWork && (w.version || 1) > 1);
  const curVer = w.version || 1;
  const prevVer = m.prevWork?.version || 1;
  const noteText = m.lastNote || w.lastNote || (Array.isArray(w.rulesUsed) && w.rulesUsed.length ? (w.rulesUsed[0].text || w.rulesUsed[0]) : '') || '';
  let showing = 'current';
  const steerOpts = api.recorded ? (api.steerOptions ? api.steerOptions(m.workId) : (api.redoNote?.(m.workId) ? [{ id: 'a', note: api.redoNote(m.workId) }] : [])) : [];
  const canSteerV1 = curVer === 1 && (api.recorded ? steerOpts.length > 0 : true);
  const tips = api.recorded ? [] : (w.suggest || []).slice(0, 3);
  const send = (note, opts) => comment(m, note, opts);
  const keepWork = () => {
    m.kept = true;
    m.seen = true;
    api.markKept?.(m.id);
    if (sound.play?.('keep') === false) sound.play?.('deliver');
    world.setMood(m.who, 'proud');
    world.pop?.(m.who, 'keep');
    world.burst?.(m.who, '#ffd275');
    const wasGuide = S.guide.active;
    const wasStage = S.guide.stage;
    close();
    if (wasGuide) {
      if (['review1', 'review1_v2', 'rebuilding1', 'wait1'].includes(wasStage)) {
        enterGuideUnlockParallel();
      } else {
        finishGuide();
      }
    }
  };

  const landedLine = (active) => {
    const landed = active.landed || {};
    const names = landed.file ? [landed.file] : (landed.files || []).map((f) => f.file);
    const rawWhere = String(landed.where || active.lands || m.lands || '').trim();
    const whereTitle = [rawWhere, landed.diffStat].filter(Boolean).join('\n');
    const isBranch = landed.kind === 'branch' || /^branch\s+/i.test(rawWhere);
    if (isBranch) {
      const branchName = rawWhere.replace(/^branch\s+/i, '').replace(/\s+in\s+.+$/i, '').trim() || rawWhere;
      return h('p', { class: 'landed' }, h('span', {}, t('view.committed.to')), h('code', { title: whereTitle }, branchName));
    }
    if (names.length) return h('p', { class: 'landed' }, h('span', {}, t('view.saved.to')), h('code', { title: whereTitle }, names.join(', ')));
    if (rawWhere) return h('p', { class: 'landed' }, h('span', {}, t('view.saved.to')), h('code', { title: whereTitle }, rawWhere.split('/').filter(Boolean).slice(-2).join('/') || rawWhere));
    return null;
  };

  let say = null;
  if (api.recorded) {
    if (curVer === 1 && steerOpts.length) {
      say = h('div', { class: 'comment rec-steer' },
        h('p', { class: 'small steer-label' }, h('b', {}, t('rec.steer.ask', { name: person(m.who).name }))),
        h('div', { class: 'steer-choices' }, steerOpts.map((opt, idx) =>
          button(t('rec.steer.btn', { note: opt.note }), () => send(opt.note, { fix: opt.id }), {
            kind: idx === 0 ? 'primary steer-btn' : 'steer-btn steer-alt',
            'data-fix': opt.id,
          }))));
    }
  } else {
    const box = h('textarea', { rows: '1', maxlength: '600', placeholder: t('redo.hint'), 'aria-label': t('redo.hint') });
    const rebuildLabel = curVer > 1 ? t('view.rebuild.next', { n: num(curVer + 1) }) : t('view.comment');
    say = h('form', { class: 'comment', onsubmit: (e) => { e.preventDefault(); const note = box.value.trim(); if (!note) return box.focus(); send(note); } },
      h('p', { class: 'small steer-label' }, h('b', {}, t('redo.title', { name: person(m.who).name })), ' ', t('redo.remember')),
      tips.length ? h('div', { class: 'words suggest' }, tips.map((x) => h('button', { type: 'button', class: 'word', onclick: () => send(x) }, x))) : null,
      h('div', { class: 'comment-row' }, box, h('button', { type: 'submit', class: 'btn primary' }, h('span', {}, rebuildLabel))));
  }

  const verName = (v, prev = false) => (prev ? t('view.tab.compare') : t(v > 1 ? 'view.version.new' : 'view.version.first'));
  const verEl = h('p', { class: 'small tnum' }, verName(curVer));
  const stageEl = h('div', { class: 'stage' });
  const saysCopy = h('div', { class: 'view-says-copy' });
  const proposalEl = h('div', { class: 'rule-proposal', hidden: true });

  let bannerEl = null, bannerMsg = null, curTab = null, prevTab = null;
  const flipTo = (which) => {
    if (showing === which) return;
    showing = which;
    sound.play?.('tap');
    renderVersion();
  };
  if (hasCompare) {
    bannerMsg = h('div', { class: 'steer-msg' });
    curTab = h('button', { type: 'button', role: 'tab', class: 'ver-tab', 'aria-selected': 'true', onclick: () => flipTo('current') }, t('view.tab.steered', { n: num(curVer) }));
    prevTab = h('button', { type: 'button', role: 'tab', class: 'ver-tab', 'aria-selected': 'false', onclick: () => flipTo('prev') }, t('view.tab.compare', { n: num(prevVer) }));
    bannerEl = h('div', { class: 'steer-banner' },
      bannerMsg,
      h('div', { class: 'ver-tabs', role: 'tablist', 'aria-label': t('view.tab.label') }, curTab, prevTab));
  }

  function renderVersion() {
    const isPrev = hasCompare && showing === 'prev';
    const active = isPrev ? m.prevWork : w;
    const prop = !isPrev && w.proposedRule && !w.proposedRule.saved && !w.proposedRule.dismissed ? w.proposedRule : null;
    const savedOnShelf = !isPrev && !!w.proposedRule?.saved;
    const hasUsedRules = Array.isArray(active.rulesUsed) && active.rulesUsed.length > 0;
    const openShelfBtn = (labelKey) => h('button', {
      type: 'button',
      class: 'rule-pill',
      onclick: () => { sound.play?.('tap'); close(); openShelf(); },
    }, t(labelKey));

    const renderedWork = {
      ...active,
      url: deliverableUrl(active, m),
      text: docWithAngle(active, m),
      kind: active.kind || m.deliverable?.kind,
    };
    stageEl.replaceChildren(renderWork(renderedWork));
    saysCopy.replaceChildren(...[
      active.summary && h('p', {}, active.summary),
      hasUsedRules ? h('p', { class: 'remembered' }, t('view.remembered', { rule: active.rulesUsed.map((r) => r.text || r).join(' · ') })) : null,
      !hasCompare && savedOnShelf ? h('p', {}, openShelfBtn('view.rule.saved')) : null,
      !api.recorded && landedLine(active),
      !api.recorded && active.left?.length && h('p', { class: 'landed small' }, h('span', {}, t('view.left')), ' ', h('code', {}, active.left.join(', '))),
      !isPrev && api.realSeconds?.(m.workId) && h('p', { class: 'small' }, t('rec.speed', { time: clock(api.realSeconds(m.workId)) })),
    ].filter(Boolean));
    if (verEl) verEl.textContent = verName(isPrev ? prevVer : curVer, isPrev);

    if (prop) {
      const forAll = !!(prop.everyone || prop.all);
      const scopeText = forAll ? t('rule.propose.all') : t('rule.propose.one', { name: person(m.who).name });
      let saveBtn, skipBtn;
      const setBusy = (on) => { if (saveBtn) saveBtn.disabled = on; if (skipBtn) skipBtn.disabled = on; };
      saveBtn = button(t('rule.propose.save'), async () => {
        setBusy(true);
        try {
          const steeredNote = prop.steeredNote || m.lastNote || noteText || '';
          await api.saveRule?.({ who: m.who, text: prop.text, from: m.title, steeredNote, all: forAll, workId: m.workId });
          prop.saved = true;
          addRule(m.who, prop.text, m.title, false, forAll, steeredNote);
          sound.play?.('rule');
          world.pulseRule?.(m.who);
          world.hitstop?.(45);
          world.shake?.(0.28);
          toast(t('rule.saved.toast'), 3000, 'gold');
          renderVersion();
        } catch (e) {
          setBusy(false);
          toast(e.message);
        }
      }, { kind: 'small primary' });
      skipBtn = button(t('rule.propose.skip'), async () => {
        setBusy(true);
        try {
          await api.dismissRule?.(m.workId);
          prop.dismissed = true;
          sound.play?.('tap');
          renderVersion();
        } catch (e) {
          setBusy(false);
          toast(e.message);
        }
      }, { kind: 'small quiet' });
      proposalEl.hidden = false;
      proposalEl.replaceChildren(
        h('div', { class: 'rule-prop-copy' },
          h('div', { class: 'rule-prop-head' },
            h('b', {}, t('rule.propose.title')),
            h('span', { class: 'rule-prop-scope' }, `· ${scopeText}`)),
          h('p', { class: 'rule-prop-text' }, `“${prop.text}”`)),
        h('div', { class: 'rule-prop-actions' }, saveBtn, skipBtn));
    } else {
      proposalEl.hidden = true;
      proposalEl.replaceChildren();
    }

    if (hasCompare) {
      curTab.setAttribute('aria-selected', String(!isPrev));
      prevTab.setAttribute('aria-selected', String(isPrev));
      bannerEl.classList.toggle('viewing-prev', isPrev);
      if (isPrev) {
        bannerMsg.replaceChildren(
          h('span', { class: 'steer-note' }, noteText ? t('view.comparing', { n: num(prevVer), note: noteText }) : t('view.comparing.bare', { n: num(prevVer) })));
      } else {
        bannerMsg.replaceChildren(...[
          h('span', { class: 'steer-note' }, noteText ? t('view.rebuilt', { n: num(curVer), note: noteText }) : t('view.rebuilt.bare', { n: num(curVer) })),
          savedOnShelf ? openShelfBtn('view.rule.saved') : hasUsedRules ? openShelfBtn('view.rule.shelf') : null,
        ].filter(Boolean));
      }
    }
  }
  renderVersion();

  const keepLabel = m.kept ? t('view.kept') : canSteerV1 ? copyOr('view.keep.v1', 'Keep first version') : t('view.keep');
  const keepKind = m.kept ? 'small done' : canSteerV1 ? 'small quiet' : 'primary';
  const foot = h('footer', { class: 'view-foot' },
    h('div', { class: 'view-says' }, portrait(m.who, 'proud'), saysCopy),
    h('div', { class: 'view-actions' },
      button(keepLabel, keepWork, { kind: keepKind, 'data-main': !canSteerV1 || undefined })),
    say);
  open({ name: 'viewer', onClose: boardEmpty }, h('section', { class: `viewer${hasCompare ? ' has-banner' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': m.title },
    h('header', { class: 'view-head' }, h('div', {}, h('h2', {}, m.title), verEl),
      button(t('view.close'), close, { kind: 'small', ic: 'close' })),
    bannerEl,
    proposalEl,
    stageEl, foot), { full: true, focus: '.steer-btn, .word, textarea, [data-main]' });
}
// Comment: rebuilds v2 from the note; if the feedback generalizes, v2 offers a Smart Rule Proposal instead of auto-saving.
async function comment(m, note, opts = {}) {
  const prevStage = S.guide.stage;
  close();
  const after = m.work?.version || 0;
  const cleanNote = String(note || '').trim();
  if (m.work) m.prevWork = { ...m.work };
  if (cleanNote) m.lastNote = cleanNote;
  if (opts.fix) m.fix = opts.fix;
  Object.assign(m, { state: 'working', startedAt: Date.now(), line: '', seen: false, kept: false });
  world.say(m.who, '');
  busyWith(m);
  if (cleanNote) {
    m.steered = true;
    recordFeed(m.who, cleanNote, 'feedback', m.title);
    sound.play?.('go');
    unlockStep('steer');
    if (S.guide.active) {
      S.guide.steered = true;
      S.guide.stage = 'rebuilding1';
      S.guide.reviewId = m.id;
      world.setGuideTarget?.(m.who);
      drawSteps();
    }
  } else {
    sound.play?.('go');
  }
  drawBoard();
  try { const r = await api.comment(m.workId, note, opts); m.workId = r?.workId || r?.id || m.workId; refreshUsage(); follow(m, after); }
  catch (e) {
    Object.assign(m, { state: m.work ? 'ready' : 'failed' });
    world.setMood(m.who, 'idle');
    if (S.guide.active && S.guide.stage === 'rebuilding1') {
      S.guide.stage = m.work ? 'review1' : prevStage;
      if (m.work) world.setGuideTarget?.(m.who);
      drawSteps();
    }
    drawBoard();
    toast(e.message);
  }
}
// Stop is focus: the card leaves the board for good. Nothing the game made is deleted; the toast says where it is.
async function stop(m) {
  if (!canStop(m)) { drawBoard(); return; } // a Stop pressed on a sheet left open after the draft finished
  sound.play?.('stop');
  m.stopEvents?.();
  S.stopped.add(m.who);
  S.missions.delete(m.id);
  world.setMood(m.who, 'idle');
  if (S.guide.active) {
    if (!S.missions.size) {
      S.guide.active = false;
      world.setGuideTarget?.(null);
      arriveRemainingTeam();
    } else if (['meet1', 'choose1', 'launch1', 'wait1'].includes(S.guide.stage) && m.id === S.guide.m1) {
      const nextM1 = missions().find((x) => x.state === 'new') || missions()[0];
      if (nextM1) startGuideMeet1();
      else exitGuide();
    } else if (['review1', 'rebuilding1', 'review1_v2'].includes(S.guide.stage) && m.id === S.guide.reviewId) {
      enterGuideUnlockParallel();
    } else if (S.guide.stage === 'unlock_parallel' && m.id === S.guide.m2) {
      enterGuideUnlockParallel();
    } else if (S.guide.stage === 'parallel_second' && m.id === S.guide.m3) {
      enterGuideWaitParallel();
    } else if (S.guide.stage === 'wait_parallel' && (m.id === S.guide.m2 || m.id === S.guide.m3)) {
      const stillWorking = missions().some((x) => x.state === 'working');
      if (!stillWorking) {
        const readyM = [S.guide.m2, S.guide.m3].map((id) => id && S.missions.get(id)).find((x) => x && x.state === 'ready' && !x.kept);
        if (readyM) celebrateStudioUnlock(readyM, { playSound: false });
        else exitGuide();
      }
    }
  }
  drawBoard();
  try {
    const r = await api.stop(m.id);
    const where = (r?.left || []).filter((x) => !x.includes('.ambition-team')); // their folders first; the team's own only when that is all there is
    if (r?.left?.length) toast((where.length ? where : r.left).join(', '), 6000);
  } catch (e) { S.missions.set(m.id, m); drawBoard(); toast(e.message); return; } // refused: it stays
  boardEmpty();
}
const boardEmpty = () => !S.guide.active && S.scan.over && !missions().some((m) => open_.includes(m.state)) && setTimeout(() => !S.view && !S.guide.active && !missions().some((m) => open_.includes(m.state)) && ending(), 1200);

// ---------- the logbook: everything they read, on this computer ----------
function openLog(at) {
  if (S.view?.name === 'logbook' && !at) return close();
  close();
  open({ name: 'logbook' }, logbook(api, { at, sample: S.sample, onClose: close }), { full: true, focus: '.log-search' });
}

// ---------- 7. ending ----------
// After the sample month: how to play your own.
const ownBox = () => h('section', { class: 'own-box' },
  h('h3', { class: 'own-title' }, t('end.own.title')),
  h('p', { class: 'small' }, t(api.recorded ? 'end.own' : 'end.own.local')),
  command(t(api.recorded ? 'own.prompt' : 'run.local')));

async function ending() {
  if (S.phase === 'end') return;
  S.phase = 'end';
  if (S.guide.active) {
    S.guide.active = false;
    world.setGuideTarget?.(null);
  }
  if (S.rules.length > 0 || !api.recorded) unlockStep('teach');
  close();
  drawBoard();
  PEOPLE.forEach((p) => S.arrived.add(p.id));
  world.gather();
  const back = () => { S.phase = 'board'; close(); world.disperse(); };
  const teach = async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      const r = await api.teach(S.engine);
      const paths = (r.paths || r.files || []).map((f) => (typeof f === 'string' ? f : f.path).replace(/^(\/Users|\/home)\/[^/]+\//, '~/'));
      const at = paths.length ? paths.reduce((a, x) => { while (!x.startsWith(a)) a = a.slice(0, a.lastIndexOf('/', a.length - 2) + 1); return a; }, paths[0].slice(0, paths[0].lastIndexOf('/') + 1)) : '';
      open({ name: 'end' }, plain({ title: t('end.taught'), onClose: back, cls: 'end',
        body: [S.sample && h('p', {}, t('end.sample')), at && h('p', { class: 'small' }, h('code', {}, at)), h('ul', { class: 'paths' }, paths.map((x) => h('li', {}, x.slice(at.length)))), S.sample && ownBox()],
        actions: button(t('close'), back, { kind: 'primary', 'data-main': true }) }));
    } catch (err) { b.disabled = false; toast(err.message); }
  };

  // Section 1: 100% earned rules — ONLY what the player actually steered & saved.
  const rulesSection = h('section', { class: `end-rules${S.rules.length ? '' : ' is-empty'}` },
    h('h3', {}, t('end.rules', { n: num(S.rules.length) })),
    S.rules.length
      ? h('ul', { class: 'earned-rules' }, S.rules.map((r) => h('li', { class: 'earned-rule-row', 'data-who': r.who },
          portrait(r.who, 'proud'),
          h('div', { class: 'earned-rule-copy' },
            h('div', { class: 'earned-rule-head' },
              h('b', {}, personLabel(r.who)),
              r.all && h('span', { class: 'rule-scope' }, t('shelf.team')),
              r.used && h('span', { class: 'rule-tag used' }, t('shelf.used'))),
            r.steeredNote && h('p', { class: 'earned-steered' }, h('span', { class: 'earned-k' }, `${t('end.steered.label')} `), `“${r.steeredNote}”`),
            h('p', { class: 'earned-saved' }, h('span', { class: 'earned-k' }, `${t('end.rule.label')} `), `“${r.text}”`)))))
      : h('div', { class: 'end-empty-rules' },
          h('p', {}, t('end.rules.empty')),
          button(t('end.back'), back, { kind: 'primary wide', 'data-main': true })));

  // Section 2: Honest list of what was actually built today (never inventing fake "learned" lines).
  const built = missions().filter((m) => m.state === 'ready' || m.kept);
  const builtSection = h('section', { class: 'end-built' },
    h('h3', {}, t('end.built', { n: num(built.length) })),
    built.length
      ? h('ul', { class: 'built-list' }, built.map((m) => {
          const steeredV2 = !!(m.steered && (m.work?.version || 1) > 1);
          const statusLabel = steeredV2
            ? t('end.status.v2')
            : m.kept
              ? t('end.status.v1')
              : t((m.work?.version || 1) > 1 ? 'end.status.ready.new' : 'end.status.ready.first');
          return h('li', { class: 'built-row', 'data-who': m.who },
            portrait(m.who, steeredV2 ? 'proud' : ''),
            h('div', { class: 'built-copy' },
              h('b', {}, personLabel(m.who)),
              h('span', { class: 'built-title' }, ` · ${m.title}`)),
            h('span', { class: `built-badge${steeredV2 ? ' is-v2' : m.kept ? ' is-v1' : ''}` }, statusLabel));
        }))
      : h('p', { class: 'small' }, t('end.built.empty')));

  const endActions = !api.recorded
    ? [
        h('p', { class: 'small teach-explain' }, t('end.teach.live')),
        button(t('end.teach'), teach, { kind: 'primary wide', 'data-main': true }),
        button(t('end.back'), back, { kind: 'quiet' }),
      ]
    : S.rules.length
      ? [button(t('end.back'), back, { kind: 'quiet wide', 'data-main': true })]
      : null;

  open({ name: 'end', onClose: () => { if (S.phase === 'end') { S.phase = 'board'; world.disperse(); } } }, plain({
    title: t('end.title'),
    onClose: back,
    cls: 'end',
    body: [rulesSection, builtSection, api.recorded && h('p', { class: 'small teach-explain rec-teach-note' }, t('end.teach.recorded')), S.sample && ownBox()],
    actions: endActions,
  }));
}

// ---------- every second ----------
function tick() {
  if (S.guide.active && (S.guide.stage === 'scan' || S.guide.stage === 'intro_handoff') && S.phase !== 'open' && S.phase !== 'end') {
    const statusNode = $('[data-scan-status]', el.guide);
    if (statusNode) statusNode.textContent = scanStatusText();
    if (S.guide.stage === 'scan' && !S.scan.over && S.missions.size >= 1 && Date.now() - (S.scan.startedAt || 0) > 7000) {
      S.phase = 'board';
      exitGuide();
    }
  }
  for (const n of document.querySelectorAll('[data-since]')) {
    n.textContent = clock(Math.max(0, (Date.now() - Number(n.dataset.since)) / 1000));
  }
}

function listen() {
  world.on('tap', ({ kind, id }) => {
    if (S.view?.name === 'opening' || S.view?.full) return;
    if (kind === 'person') {
      meet(id);
    } else if (kind === 'spot') {
      if (id === 'whiteboard') {
        sound.play?.('tap');
        close();
        if (S.guide.active) exitGuide();
        openScreens();
      } else if (id === 'shelf') { world.movePlayerTo('shelf'); close(); openShelf(); }
      else if (id === 'coffee') { world.movePlayerTo('coffee'); close(); openCoffee(); }
      else if (id === 'screens') { world.movePlayerTo('screens'); close(); openScreens(); }
    } else if (kind === 'floor' && S.view && S.view.name !== 'trouble' && S.view.name !== 'end') {
      close();
    }
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && S.view && S.view.name !== 'opening') { e.preventDefault(); close(); }
  });
  addEventListener('keydown', () => (document.body.dataset.keys = ''), true); // focus rings are for people using keys
  addEventListener('pointerdown', () => delete document.body.dataset.keys, true);
  const ro = new ResizeObserver(() => syncCameraBottom());
  ro.observe(el.board);
  ro.observe(el.guide);
  setInterval(tick, 1000);
  // Faces move while they talk.
  let beat = 0;
  setInterval(() => {
    const face = $('.face .portrait');
    if (!face) return;
    const talking = speaking?.typing && speaking.el.isConnected;
    beat = (beat + 1) % 30;
    paint(face, talking && !reduced.matches && beat % 2 ? 1 : 0, !talking && beat === 29);
  }, 130);
}

async function boot() {
  // Paint the cozy pixel studio immediately on frame 1 before any network fetches.
  world = createWorld(el.room, { people: PEOPLE, reducedMotion: reduced.matches });
  await loadCopy();
  try { const m = await import('./ui/sound.js'); if (m?.sound) sound = m.sound; } catch { /* sound optional */ }
  document.title = `${t('title')}, ${t('title.sub')}`;
  el.steps.addEventListener('click', () => openStepsGuide());
  el.menuBtn.addEventListener('click', () => openMenu());
  try { api = params.has('stub') ? createStubApi() : live ? createLiveApi(token) : await createRecordedApi('./recorded/'); } catch (e) { return serverGone(() => location.reload(), e); }
  loadFeed();
  listen();
  if (params.has('probe')) window.__team = { S, world, api };
  await opening();
}
boot();
