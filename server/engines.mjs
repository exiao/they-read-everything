// One adapter per coding agent. The player's own sign-in does the work; this file decides what it may touch.
//   run({ id, system, prompt, cwd, tools: 'none' | 'make', readDirs, job: 'talk' | 'read' | 'check' | 'plan' | 'ending' | 'make', kind, onText, onTool, onBytes, signal, timeoutMs })
//   -> { text, delivered }   delivered 'files' = it wrote in cwd, 'text' = the file is inside the answer
import { spawn, execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_NEON_PROXY = 'https://ambition-game-neon-proxy.aman-apps.workers.dev';
export const DEFAULT_NEON_PASS = 'ambition-v1-playtest';
export const NEON_MODEL = process.env.TEAM_NEON_MODEL || 'gemini-4-neon';
export const COPY_MODEL = process.env.TEAM_COPY_MODEL || 'gemini-4-argon';

const LABEL = { neon: 'Gemini 4 (Neon + Argon)', claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini' };
const SIGN_IN = { claude: 'claude', codex: 'codex login', gemini: 'agy' };

const COPY_JOBS = new Set(['read', 'talk', 'plan', 'ending']);
export const isCopyJob = (job, kind = null) => COPY_JOBS.has(job) || (job === 'make' && kind === 'doc');

const neonModel = (env = process.env) => (env.TEAM_NEON_MODEL || NEON_MODEL).trim() || 'gemini-4-neon';
const copyModel = (env = process.env) => (env.TEAM_COPY_MODEL || COPY_MODEL).trim() || 'gemini-4-argon';
export const neonModelFor = (job = 'talk', kind = null, env = process.env) => (isCopyJob(job, kind) ? copyModel(env) : neonModel(env));
const neonPass = (env = process.env) => (env.TEAM_NEON_PASS ?? DEFAULT_NEON_PASS).trim();
const neonDirectKey = (env = process.env) => (env.GEMINI_API_KEY || '').trim();
export function neonProxyUrl(env = process.env) {
  const raw = env.TEAM_NEON_PROXY;
  if (raw !== undefined) {
    const trimmed = raw.trim();
    if (!trimmed || /^(?:off|false|0|none)$/i.test(trimmed)) return null;
    return trimmed.replace(/\/+$/, '');
  }
  // When TEAM_AGENT_DIRS is set in tests, keep unit tests hermetic and offline unless TEAM_NEON_PROXY or GEMINI_API_KEY is explicitly set.
  if (env.TEAM_AGENT_DIRS) return null;
  return DEFAULT_NEON_PROXY;
}
function neonMode(env = process.env) {
  const key = neonDirectKey(env);
  if (key && env.TEAM_NEON_USE_PROXY !== '1') return { mode: 'direct', key };
  const proxyUrl = neonProxyUrl(env);
  if (proxyUrl) return { mode: 'proxy', proxyUrl, pass: neonPass(env) };
  return null;
}
export const neonThinkingLevel = (job = 'talk', kind = null) => (job === 'make' && kind !== 'doc' ? 'MEDIUM' : 'LOW');

const NEON_HEALTH_OK_TTL = 30000;
const NEON_HEALTH_ERR_TTL = 10000;
const neonHealthCache = new Map();
export function resetNeonHealthCache() { neonHealthCache.clear(); }

export async function checkNeonHealth(proxyUrl = neonProxyUrl(), { force = false, env = process.env } = {}) {
  if (!proxyUrl) return { ok: false, enabled: false, reachable: false, model: null, copyModel: null, models: null, remainingToday: null, dailyLimit: null };
  const cached = !force && neonHealthCache.get(proxyUrl);
  if (cached && Date.now() - cached.at < cached.ttl) return cached.data;
  try {
    const res = await fetch(`${proxyUrl}/health`, {
      headers: { 'x-ambition-pass': neonPass(env) },
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) {
      const data = { ok: false, enabled: false, reachable: true, status: res.status, model: null, copyModel: null, models: null, remainingToday: null, dailyLimit: null };
      neonHealthCache.set(proxyUrl, { at: Date.now(), ttl: NEON_HEALTH_ERR_TTL, data });
      return data;
    }
    const j = await res.json().catch(() => ({}));
    const enabled = j?.enabled !== false && j?.ok !== false;
    const data = {
      ok: Boolean(j?.ok !== false && enabled),
      enabled,
      reachable: true,
      model: typeof j?.model === 'string' && j.model.trim() ? j.model.trim() : null,
      copyModel: typeof j?.copyModel === 'string' && j.copyModel.trim() ? j.copyModel.trim() : null,
      models: Array.isArray(j?.models) ? j.models.filter((m) => typeof m === 'string' && m.trim()).map((m) => m.trim()) : null,
      remainingToday: finiteNum(j?.remainingToday ?? j?.remaining),
      dailyLimit: finiteNum(j?.dailyLimit ?? j?.limit),
      message: typeof j?.message === 'string' ? j.message : null,
    };
    neonHealthCache.set(proxyUrl, { at: Date.now(), ttl: NEON_HEALTH_OK_TTL, data });
    return data;
  } catch {
    const data = { ok: false, enabled: false, reachable: false, model: null, copyModel: null, models: null, remainingToday: null, dailyLimit: null };
    neonHealthCache.set(proxyUrl, { at: Date.now(), ttl: NEON_HEALTH_ERR_TTL, data });
    return data;
  }
}

const DIRS = [...(process.env.PATH ?? '').split(path.delimiter), path.join(os.homedir(), '.local/bin'), path.join(os.homedir(), '.claude/local'), '/opt/homebrew/bin', '/usr/local/bin'];
const exts = process.platform === 'win32' ? ['.cmd', '.exe', ''] : [''];
// TEAM_AGENT_DIRS: look for agents only there (the tests use it so that no real agent on this computer gets their work).
const AGENT_DIRS = process.env.TEAM_AGENT_DIRS ? process.env.TEAM_AGENT_DIRS.split(path.delimiter) : DIRS;
const look = (dirs, name) => { for (const d of dirs) for (const e of exts) { const p = path.join(d, name + e); try { fs.accessSync(p, fs.constants.X_OK); if (fs.statSync(p).isFile()) return p; } catch { /* next */ } } return null; };
/** A tool such as ffmpeg or Chrome, wherever it is. */
export const which = (name) => look(DIRS, name);
/** A coding agent: only in TEAM_AGENT_DIRS when that is set. */
const agent = (name) => look(AGENT_DIRS, name);

/**
 * What a child process may know: the basics, and what its own sign-in needs. Never the whole environment, which is full of
 * other programs' keys, and never the marks of the agent this game may have been started from.
 */
const BASIC = /^(?:HOME|USER|LOGNAME|SHELL|LANG|LC_[A-Z]+|TZ|TMPDIR|TMP|TEMP|TERM|XDG_[A-Z_]+|SSL_CERT_(?:FILE|DIR)|NODE_EXTRA_CA_CERTS|(?:https?|all|no)_proxy|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|USERPROFILE|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|PROGRAMDATA|PROGRAMFILES(?:\(X86\))?)$/i;
const OWN = {
  // Bedrock and Vertex sign in with the cloud's own variables. Claude has no shell in these jobs, so it cannot print them.
  claude: /^(?:CLAUDE_CONFIG_DIR|ANTHROPIC_(?:API_KEY|AUTH_TOKEN|BASE_URL|VERTEX_PROJECT_ID|BEDROCK_BASE_URL)|CLAUDE_CODE_USE_(?:BEDROCK|VERTEX|FOUNDRY)|AWS_(?:PROFILE|REGION|DEFAULT_REGION|ACCESS_KEY_ID|SECRET_ACCESS_KEY|SESSION_TOKEN|BEARER_TOKEN_BEDROCK|CONFIG_FILE|SHARED_CREDENTIALS_FILE)|CLOUD_ML_REGION|GOOGLE_APPLICATION_CREDENTIALS|GOOGLE_CLOUD_PROJECT)$/,
  codex: /^(?:CODEX_HOME|OPENAI_API_KEY|OPENAI_BASE_URL)$/,
  gemini: /^(?:GEMINI_API_KEY|GOOGLE_API_KEY|GOOGLE_CLOUD_(?:PROJECT|LOCATION)|GOOGLE_GENAI_USE_VERTEXAI)$/,
};
export function childEnv(engine = null, env = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env)) if (BASIC.test(k) || (OWN[engine]?.test(k) && !(/^AWS_|^GOOGLE_APPLICATION/.test(k) && !env.CLAUDE_CODE_USE_BEDROCK && !env.CLAUDE_CODE_USE_VERTEX))) out[k] = v;
  out.PATH = [...new Set(DIRS)].filter(Boolean).join(path.delimiter);
  return out;
}
/** The agent this game was started from, if any: that is the one the player is in right now. */
export const startedFrom = (env = process.env) => env.CLAUDECODE ? 'claude' : env.CODEX_THREAD_ID || env.CODEX_SANDBOX ? 'codex' : env.GEMINI_CLI || env.ANTIGRAVITY_CONVERSATION_ID ? 'gemini' : null;

const PREFIX = 'ambition-team-';
export const tempDir = (name = '') => { const d = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX + name)); temps.add(d); return d; };
const temps = new Set();
export const dropTemp = (d) => { try { fs.rmSync(d, { recursive: true, force: true }); temps.delete(d); } catch { /* still being written to: once more at exit */ } };
const startOf = (pid) => { try { return execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
/** A game that was killed hard leaves its agents running and its private files behind. The next one clears up. */
export function sweep() {
  for (const name of fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith(PREFIX))) {
    const d = path.join(os.tmpdir(), name); let mark;
    try { if (temps.has(d) || fs.lstatSync(d).uid !== process.getuid?.()) continue; mark = JSON.parse(fs.readFileSync(path.join(d, 'owner.json'), 'utf8')); } catch { mark = null; }
    try {
      if (!mark) { if (Date.now() - fs.statSync(d).mtimeMs > 864e5) dropTemp(d); continue; }
      if (startOf(mark.game.pid) === mark.game.start) continue; // that game is still open
      if (mark.child?.start && startOf(mark.child.pid) === mark.child.start) signalGroup(mark.child, 'SIGKILL');
      dropTemp(d);
    } catch { /* somebody else's, or gone */ }
  }
}
let me;
/** Written beside the private files, so that a later game can tell whose they are. */
const own = (d, p) => { if (process.platform === 'win32') return; me ??= { pid: process.pid, start: startOf(process.pid) }; const put = (child) => { try { fs.writeFileSync(path.join(d, 'owner.json'), JSON.stringify({ game: me, child })); } catch { /* already finished */ } }; put(null); if (p?.pid) execFile('ps', ['-o', 'lstart=', '-p', String(p.pid)], (e, out) => { if (!e) put({ pid: p.pid, start: out.trim() }); }); };

const live = new Set();
/** Own process group, so that stopping it stops whatever it started too. */
export function startProcess(cmd, args, opts = {}) {
  const p = spawn(cmd, args, { ...opts, detached: process.platform !== 'win32' });
  live.add(p);
  const gone = () => { live.delete(p); };
  p.once('exit', gone); p.once('error', gone);
  return p;
}
const signalGroup = (p, sig) => { try { process.kill(-p.pid, sig); return true; } catch { try { return p.kill(sig); } catch { return false; } } };
export function killGroup(p, graceMs = 1500) {
  if (!p.pid) return;
  signalGroup(p, 'SIGTERM');
  setTimeout(() => signalGroup(p, 'SIGKILL'), graceMs).unref(); // the group can outlive its leader
}
export function killAll() { for (const p of live) signalGroup(p, 'SIGKILL'); for (const d of temps) dropTemp(d); }

export class EngineError extends Error {
  constructor(code, message, engine) { super(message); this.code = code; this.engine = engine; if (code === 'signin' || code === 'missing') this.run = SIGN_IN[engine]; }
  toJSON() { return { code: this.code, message: this.message, engine: this.engine, run: this.run }; }
}
export function explain(engine, raw) {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  const label = LABEL[engine] ?? engine;
  if (/log ?in\b|logged out|sign(?:ed)?[ -]?in|unauthori[sz]ed|\b401\b|invalid (?:api key|authentication)|credentials?|authenticat/i.test(s)) return new EngineError('signin', `${label} is not signed in.`, engine);
  if (/usage limit|rate.?limit|\b429\b|\b402\b|quota|hit your (?:[\w-]+ )?limit|out of credits|overloaded|\b529\b/i.test(s)) { const until = /\bresets? (?:at |in )?([\w: ]{3,20}?)\s*(?:\(|\u00b7|$)/i.exec(s)?.[1]; return new EngineError('limit', `${label} says you have used up your limit for now${until ? `, until ${until}` : ''}.`, engine); }
  return new EngineError('failed', s ? `${label} stopped: ${s.slice(0, 160)}` : `${label} stopped without an answer.`, engine);
}

const CLAUDE_MODEL = { talk: 'sonnet', read: 'sonnet', check: 'sonnet', plan: 'sonnet', ending: 'sonnet', make: 'opus' };
// Opus at low effort made pages, worlds, games and films as good as at medium, in three quarters of the time.
const EFFORT = { talk: 'low', read: 'low', check: 'low', plan: 'low', ending: 'low', make: 'low' };
const SECRET_FILES = ['.env*', '*.pem', '*.key', '*.p12', '*.pfx', 'id_rsa*', 'id_ed25519*', '*credential*', '*secret*', '.npmrc', '.netrc', '.git/config', '*.keystore', 'service-account*.json', 'settings.local.json', 'hosts.yml', '*token*'];

const abs = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };

export function commandSummary(engine, job = 'make', tools = 'make', kind = null) {
  if (engine === 'neon') {
    const modelLabel = isCopyJob(job, kind) ? 'Gemini 4 Argon' : 'Gemini 4 Neon';
    const level = neonThinkingLevel(job, kind);
    return `${modelLabel} · ${level} thinking (direct API, zero local shell, cleaned text only, no prompt logging)`;
  }
  if (engine === 'claude') {
    return tools === 'make'
      ? 'claude -p --model opus --effort low --tools Read,Write,Edit,Glob,Grep (no shell, no web, no .env)'
      : 'claude -p --model sonnet --effort low --tools "" (text only, no files)';
  }
  if (engine === 'codex') {
    return tools === 'make'
      ? 'codex exec --ephemeral -c model_reasoning_effort="low" -c web_search="disabled" (work-folder sandbox, no network)'
      : 'codex exec --ephemeral -s read-only -c model_reasoning_effort="low" (read-only, no shell)';
  }
  if (engine === 'gemini') {
    return job === 'watch'
      ? 'agy --sandbox -p "Watch film.mp4..." (read-only film folder)'
      : 'agy --sandbox --effort low -p ... (text only, all file & web tools blocked)';
  }
  return '';
}

export function commandCatalog() {
  return {
    engines: {
      neon: { label: LABEL.neon, read: commandSummary('neon', 'read', 'none'), make: commandSummary('neon', 'make', 'make'), safety: 'Zero local shell, cleaned text only, no prompt logging; files come back inline as text.' },
      claude: { label: 'Claude Code', read: commandSummary('claude', 'read', 'none'), make: commandSummary('claude', 'make', 'make'), safety: 'No shell, no web, no .env/key files; edits only its work folder or git worktree.' },
      codex: { label: 'Codex', read: commandSummary('codex', 'read', 'none'), make: commandSummary('codex', 'make', 'make'), safety: 'No network, no keys; writes only to its work folder or git worktree.' },
      gemini: { label: 'Gemini', read: commandSummary('gemini', 'read', 'none'), make: commandSummary('gemini', 'make', 'make'), safety: 'All file and web tools blocked; returns text only.' },
    },
    estimates: [
      { action: 'Start (read last 30 days)', calls: '2 fast calls (1 Argon read + 1 Neon batch check, LOW thinking)', tokens: '~40k–100k tokens', apiCost: '~$0.05–$0.30 if pay-per-token' },
      { action: 'Go (1 mission)', calls: '1 short Argon plan + 1 build (Argon for docs, Neon MEDIUM for interactive/code)', tokens: '~30k–150k tokens', apiCost: '~$0.10–$0.75 if pay-per-token' },
      { action: 'Rebuild v2 (Steer)', calls: '1 focused rebuild', tokens: '~20k–80k tokens', apiCost: '~$0.05–$0.40 if pay-per-token' },
    ],
    planNote: 'Included in flat monthly subscriptions (Claude Pro/Max, ChatGPT Plus/Pro, Gemini) or the shared Gemini 4 (Neon + Argon) test pass. Only bills per-token if you signed in with a pay-as-you-go API key.',
  };
}

const finiteNum = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const firstNum = (...vals) => { for (const v of vals) { const n = finiteNum(v); if (n !== null) return n; } return null; };

export function extractUsage(engine, obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (engine === 'claude') {
    if (obj.type !== 'result') return null;
    const u = obj.usage && typeof obj.usage === 'object' ? obj.usage : null;
    const rawIn = finiteNum(u?.input_tokens);
    const rawOut = finiteNum(u?.output_tokens);
    const rawCacheRead = finiteNum(u?.cache_read_input_tokens);
    const rawCacheCreate = finiteNum(u?.cache_creation_input_tokens);
    const costUsd = finiteNum(obj.total_cost_usd);
    if (rawIn === null && rawOut === null && rawCacheRead === null && rawCacheCreate === null && costUsd === null) return null;
    const inputTokens = rawIn ?? 0;
    const outputTokens = rawOut ?? 0;
    const cachedTokens = (rawCacheRead ?? 0) + (rawCacheCreate ?? 0);
    return { inputTokens, outputTokens, cachedTokens, totalTokens: inputTokens + outputTokens + cachedTokens, costUsd };
  }
  if (engine === 'codex') {
    if (obj.type !== 'turn.completed') return null;
    const u = obj.usage && typeof obj.usage === 'object' ? obj.usage : null;
    const rawIn = finiteNum(u?.input_tokens);
    const rawOut = finiteNum(u?.output_tokens);
    const rawCached = finiteNum(u?.cached_input_tokens);
    const rawTotal = finiteNum(u?.total_tokens);
    const costUsd = firstNum(obj.total_cost_usd, u?.total_cost_usd, u?.cost_usd);
    if (rawIn === null && rawOut === null && rawCached === null && rawTotal === null && costUsd === null) return null;
    const inputTokens = rawIn ?? 0;
    const outputTokens = rawOut ?? 0;
    const cachedTokens = rawCached ?? 0;
    const totalTokens = rawTotal ?? (Math.max(inputTokens, cachedTokens) + outputTokens);
    return { inputTokens, outputTokens, cachedTokens, totalTokens, costUsd };
  }
  if (engine === 'gemini' || engine === 'neon') {
    const sources = [
      obj.result?.usage,
      obj.result?.stats,
      obj.result?.usageMetadata,
      obj.usage,
      obj.stats,
      obj.usageMetadata,
      obj.event === 'result' ? obj.result : null,
    ].filter((x) => x && typeof x === 'object');
    let rawIn = null, rawOut = null, rawCached = null, rawTotal = null;
    let costUsd = firstNum(obj.total_cost_usd, obj.result?.total_cost_usd);
    for (const u of sources) {
      rawIn ??= firstNum(u.input_tokens, u.promptTokenCount, u.inputTokens);
      rawOut ??= firstNum(u.output_tokens, u.candidatesTokenCount, u.outputTokens);
      rawCached ??= firstNum(u.cached_tokens, u.cachedContentTokenCount, u.cachedTokens);
      rawTotal ??= firstNum(u.total_tokens, u.totalTokenCount, u.totalTokens);
      costUsd ??= firstNum(u.total_cost_usd, u.cost_usd, u.costUsd);
    }
    if (rawIn === null && rawOut === null && rawCached === null && rawTotal === null && costUsd === null) return null;
    const inputTokens = rawIn ?? 0;
    const outputTokens = rawOut ?? 0;
    const cachedTokens = rawCached ?? 0;
    const totalTokens = rawTotal ?? (Math.max(inputTokens, cachedTokens) + outputTokens);
    return { inputTokens, outputTokens, cachedTokens, totalTokens, costUsd };
  }
  return null;
}

const MAX_LEDGER_RUNS = 60;
const MAX_SNAPSHOT_RUNS = 40;
const freshLedger = () => ({ calls: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0, costUsd: 0, reported: 0, runs: [] });
let ledger = freshLedger();

function recordUsage({ engine, job, tools, command, ms, ok, usage }) {
  const entry = {
    at: new Date().toISOString(),
    engine,
    label: LABEL[engine] ?? engine,
    job,
    tools,
    command,
    ms: Math.max(0, Math.round(ms)),
    ok: !!ok,
    usage: usage ? { ...usage } : null,
  };
  ledger.calls += 1;
  if (usage) {
    ledger.reported += 1;
    ledger.inputTokens += usage.inputTokens ?? 0;
    ledger.outputTokens += usage.outputTokens ?? 0;
    ledger.cachedTokens += usage.cachedTokens ?? 0;
    ledger.totalTokens += usage.totalTokens ?? 0;
    if (typeof usage.costUsd === 'number' && Number.isFinite(usage.costUsd)) {
      ledger.costUsd = Math.round((ledger.costUsd + usage.costUsd) * 1e6) / 1e6;
    }
  }
  ledger.runs.push(entry);
  if (ledger.runs.length > MAX_LEDGER_RUNS) ledger.runs.splice(0, ledger.runs.length - MAX_LEDGER_RUNS);
}

export function usageSnapshot() {
  return {
    calls: ledger.calls,
    inputTokens: ledger.inputTokens,
    outputTokens: ledger.outputTokens,
    cachedTokens: ledger.cachedTokens,
    totalTokens: ledger.totalTokens,
    costUsd: ledger.costUsd,
    hasReportedUsage: ledger.reported > 0,
    runs: ledger.runs.slice(-MAX_SNAPSHOT_RUNS).reverse().map((r) => ({ ...r, usage: r.usage ? { ...r.usage } : null })),
    commands: commandCatalog(),
  };
}

export function resetUsage() {
  ledger = freshLedger();
}

const ADAPTERS = {
  claude: {
    bin: () => agent('claude'),
    folders: true,
    start({ job, systemFile, prompt, cwd, tools, readDirs }) {
      const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--system-prompt-file', systemFile, '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence', '--model', CLAUDE_MODEL[job] ?? 'sonnet', '--effort', EFFORT[job] ?? 'low'];
      if (tools === 'make') {
        // Writes: the work folder only. Reads: the work folder and, if the player said yes, one project folder. Everything else is refused (checked by hand against 2.1.337).
        const dirs = readDirs.flatMap((d) => [...new Set([path.resolve(d), abs(d)])]);
        // In a worktree, .git is the server's: the agent edits files, the server commits.
        const own = [...new Set([path.resolve(cwd), abs(cwd)])].flatMap((d) => [`Edit(/${d}/.git)`, `Write(/${d}/.git)`, `Edit(/${d}/.git/**)`, `Write(/${d}/.git/**)`]);
        const deny = [...SECRET_FILES.map((f) => `Read(//**/${f})`), ...dirs.flatMap((d) => [`Edit(/${d}/**)`, `Write(/${d}/**)`]), ...own];
        args.push('--tools', 'Read,Write,Edit,Glob,Grep', '--permission-mode', 'acceptEdits', '--settings', JSON.stringify({ permissions: { deny } }));
        if (dirs.length) args.push('--add-dir', ...dirs);
      } else args.push('--tools', '');
      return { cmd: this.bin(), args, input: prompt, cwd };
    },
    read(o, s, on) {
      const u = extractUsage('claude', o);
      if (u) s.usage = u;
      if (o.type === 'stream_event') {
        const e = o.event;
        if (e.type === 'content_block_start') { s.tool = { name: e.content_block?.name, json: '' }; if (e.content_block?.type === 'text' && s.text) { s.text += '\n'; on.text('\n'); } }
        else if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') { s.text += e.delta.text; on.text(e.delta.text); }
        else if (e.type === 'content_block_delta' && e.delta.type === 'thinking_delta') on.think(e.delta.estimated_tokens ?? 0);
        else if (e.type === 'content_block_delta' && e.delta.type === 'input_json_delta') { s.tool.json += e.delta.partial_json; if (s.tool.name === 'Write' || s.tool.name === 'Edit') on.bytes(s.tool.json); }
      } else if (o.type === 'assistant') {
        for (const c of o.message?.content ?? []) {
          if (c.type === 'text') on.said(c.text);
          if (c.type === 'tool_use') on.tool({ name: c.name, file: c.input?.file_path ?? c.input?.path ?? c.input?.pattern });
        }
      } else if (o.type === 'result') { s.done = true; s.final = o.result ?? ''; if (o.is_error) s.error = o.result || o.subtype || 'error'; }
    },
  },
  codex: {
    bin: () => agent('codex'),
    folders: true,
    start({ job, system, prompt, cwd, tools, readDirs }) {
      const extra = ['--disable', 'apps', '--disable', 'plugins', '--disable', 'skill_search', '--disable', 'multi_agent', '--disable', 'memories', '--disable', 'browser_use', '--disable', 'computer_use', '--disable', 'image_generation'];
      const args = ['exec', '--json', '--ephemeral', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '-C', cwd, '-c', `model_reasoning_effort="${EFFORT[job] ?? 'low'}"`, '-c', 'web_search="disabled"', ...extra];
      if (tools === 'make') {
        // "-s workspace-write" lets the shell read the whole disk, so this uses a permission profile instead:
        // write the work folder, read system basics and one allowed project folder, no network, no secrets files.
        const fsRules = { ':minimal': 'read', ':project_roots': { '.': 'write' } };
        for (const d of ['/tmp', '/private/tmp', '/var/tmp', os.tmpdir(), abs(os.tmpdir())]) fsRules[d] = 'none'; // other programs keep private files there
        for (const d of readDirs.map(abs)) fsRules[d] = 'read';
        for (const d of [...readDirs.map(abs), abs(cwd)]) for (const f of SECRET_FILES) fsRules[`${d}/**/${f}`] = 'none'; // a worktree holds whatever they committed
        fsRules[path.join(abs(cwd), '.git')] = 'read'; // in a worktree, .git is the server's
        const toml = (v) => typeof v === 'string' ? JSON.stringify(v) : `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}=${toml(x)}`).join(',')}}`;
        args.push('-c', 'shell_environment_policy.inherit="core"', '-c', 'default_permissions="team"', '-c', `permissions.team.filesystem=${toml(fsRules)}`);
      } else args.push('-s', 'read-only', '--disable', 'shell_tool', '--disable', 'unified_exec');
      return { cmd: this.bin(), args: [...args, '-'], input: `${system}\n\n${prompt}`, cwd };
    },
    read(o, s, on) {
      const u = extractUsage('codex', o);
      if (u) s.usage = u;
      const it = o.item;
      if (o.type === 'item.completed' && it?.type === 'agent_message') { if (s.text) on.text('\n'); s.text += (s.text ? '\n' : '') + it.text; s.final = it.text; on.text(it.text); on.said(it.text); }
      else if (o.type === 'item.started' && it?.type === 'command_execution') on.tool({ name: 'Read', file: null });
      else if (it?.type === 'file_change') on.tool({ name: 'Write', file: it.changes?.[0]?.path });
      else if (o.type === 'turn.completed') s.done = true;
      else if (o.type === 'turn.failed') s.error = o.error?.message ?? 'failed';
      else if (o.type === 'error' && !/reconnect|retry/i.test(o.message ?? '')) s.warn = o.message;
    },
  },
  gemini: {
    bin: () => agent('agy') ?? agent('gemini'),
    // Its file rules can be refused but not narrowed to one folder in print mode, so it gets no folder at all:
    // every tool is denied and the finished file comes back as text. Web search has no deny rule; a search ends the run.
    folders: false,
    // Prefer Argon (e.g. gemini-pro-orchestrator-argon) for copy/talk/read/doc jobs and Gemini 4 Neon (low for check, medium for make) with clean fallback.
    async prepare() {
      if (this.quick !== undefined && this.makeModel !== undefined && this.copyModel !== undefined) return;
      const out = await new Promise((r) => execFile(this.bin(), ['models'], { timeout: 8000, env: childEnv('gemini') }, (e, stdout) => r(e ? '' : stdout)));
      const findModel = (patterns) => patterns.map((n) => new RegExp(`(?:^|[\\s*•-])(gemini-\\S*${n}\\b)`, 'm').exec(out)?.[1]).find(Boolean) ?? '';
      this.quick = findModel(['4-neon-low', 'neon-low', 'carbon-low', 'flash-low', 'hydrogen-medium']);
      this.makeModel = findModel(['4-neon-medium', 'neon-medium', '4-neon-low', 'neon-low', 'carbon-medium', 'hydrogen-medium']);
      this.copyModel = findModel(['pro-orchestrator-argon', '4-argon-low', '4-argon', 'argon']) || this.quick || this.makeModel;
    },
    start({ job, kind = null, system, prompt, cwd }) {
      const bin = this.bin(), all = `${system}\n\nAnswer directly. Do not use any tools.\n\n${prompt}`;
      if (/agy(?:\.\w+)?$/.test(bin)) {
        const deny = ['read_file(*)', 'write_file(*)', 'command(*)', 'unsandboxed(*)', 'read_url(*)', 'execute_url(*)', 'mcp(*)', 'search_web(*)'];
        const chosenModel = isCopyJob(job, kind)
          ? (this.copyModel || this.quick || this.makeModel)
          : job === 'make'
            ? (this.makeModel || this.quick)
            : (this.quick || this.makeModel);
        return { cmd: bin, args: ['--output-format', 'stream-json', '--input-format', 'stream-json', '--sandbox', '--disable-slash-commands', '--settings', JSON.stringify({ permissions: { deny } }), ...(chosenModel ? ['--model', chosenModel] : ['--effort', EFFORT[job] ?? 'low']), '-p', ''], input: `${JSON.stringify({ event: 'user', message: { role: 'user', content: all } })}\n`, cwd };
      }
      // The older Gemini CLI: without a person to approve, it may only read its own working folder, which is empty here.
      return { cmd: bin, args: ['-p', '', '-o', 'text', '-e', 'none'], input: all, cwd, plain: true };
    },
    read(o, s, on) {
      const usage = extractUsage('gemini', o);
      if (usage) s.usage = usage;
      const u = o.step_update;
      if (u?.text_delta) { s.text += u.text_delta; on.text(u.text_delta); }
      else if (u?.step_type === 'tool' && /search_web|read_url|browser/.test(u.tool_name ?? '')) { s.error = 'it tried to use the web'; on.abort(); }
      else if (o.event === 'result') { s.done = true; s.final = o.result?.response ?? ''; if (!s.text) { s.text = s.final; on.text(s.final); } if (o.result?.status !== 'SUCCESS') s.error = o.result?.error || o.result?.status; }
    },
  },
};

/**
 * Gemini watches a finished film and says what to change: video understanding, as the model-selection skill has it. The film
 * is copied alone into an empty folder; Gemini may only read there (no shell, no writing, no web, no tools from elsewhere).
 * Returns up to three short notes, or null.
 */
export async function watchFilm(file, { signal, timeoutMs = 180000 } = {}) {
  const bin = agent('agy'); if (!bin || !fs.existsSync(file) || timeoutMs < 20000) return null;
  let dir = null;
  const clean = () => { try { if (dir) fs.rmSync(dir, { recursive: true, force: true }); } catch { /* the temp folder goes with the next sweep */ } };
  try { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'team-watch-')); fs.copyFileSync(file, path.join(dir, 'film.mp4')); } catch { clean(); return null; }
  const deny = ['write_file(*)', 'command(*)', 'unsandboxed(*)', 'read_url(*)', 'execute_url(*)', 'mcp(*)', 'search_web(*)'];
  const prompt = 'Watch film.mp4 in this folder, all of it, picture and sound. Reply with only a JSON array of at most three notes, each at most 6 words, each one thing to change that a viewer would notice (clipped text, unreadable caption, timing, a missing beat). [] if nothing needs changing. Read no other file.';
  const started = Date.now();
  let okRun = false, usage = null;
  try {
    const out = await new Promise((ok, no) => {
      const p = spawn(bin, ['-p', prompt, '--output-format', 'json', '--sandbox', '--disable-slash-commands', '--settings', JSON.stringify({ permissions: { deny } }), '--print-timeout', `${Math.round(timeoutMs / 1000)}s`], { cwd: dir, env: childEnv('gemini'), stdio: ['ignore', 'pipe', 'ignore'] });
      let buf = ''; p.stdout.on('data', (d) => { buf += d; }); p.on('error', no); p.on('close', (code) => (code === 0 ? ok(buf) : no(new Error(`exit ${code}`)))); // notes only from a review that finished
      const t = setTimeout(() => p.kill('SIGKILL'), timeoutMs + 5000); p.on('close', () => clearTimeout(t));
      signal?.addEventListener('abort', () => p.kill('SIGKILL'), { once: true });
    });
    const parsed = JSON.parse(out);
    okRun = true;
    usage = extractUsage('gemini', parsed);
    const said = parsed.response ?? '', arr = JSON.parse(/\[[\s\S]*\]/.exec(said)?.[0] ?? 'null');
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : null;
  } catch { return null; } finally {
    recordUsage({ engine: 'gemini', job: 'watch', tools: 'none', command: commandSummary('gemini', 'watch', 'none'), ms: Date.now() - started, ok: okRun, usage });
    clean();
  }
}

function mapNeonProxyError(status, data, fallback = '') {
  const code = data?.code;
  const msg = typeof data?.message === 'string' && data.message.trim()
    ? data.message.trim()
    : typeof data?.error === 'string' && data.error.trim()
      ? data.error.trim()
      : fallback;
  if (status === 402 || code === 'credits') {
    return new EngineError('limit', 'The shared Neon test pass is out of credits right now. Switch to a local AI account or top up AI Studio credits.', 'neon');
  }
  if (status === 429 || code === 'limit') {
    return new EngineError('limit', msg || 'Shared Neon daily limit reached.', 'neon');
  }
  if (status === 503 || code === 'disabled') {
    return new EngineError('missing', msg || 'Shared Neon test pass is paused.', 'neon');
  }
  if (status === 401 || code === 'auth') {
    return new EngineError('signin', msg || 'Invalid Neon test pass.', 'neon');
  }
  return explain('neon', msg || (status ? `HTTP ${status}` : 'failed'));
}

async function readSse(body, onFrame) {
  const reader = body.getReader();
  const dec = new TextDecoder('utf-8');
  let buf = '';
  const dispatch = (rawFrame) => {
    const lines = rawFrame.split('\n');
    let event = 'message';
    const dataLines = [];
    for (const line of lines) {
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.startsWith('data: ') ? line.slice(6) : line.slice(5));
    }
    if (!dataLines.length) return;
    onFrame(event, dataLines.join('\n'));
  };
  while (true) {
    const { value, done } = await reader.read();
    if (value) buf = (buf + dec.decode(value, { stream: true })).replace(/\r\n/g, '\n');
    let cut;
    while ((cut = buf.indexOf('\n\n')) >= 0) {
      const frame = buf.slice(0, cut);
      buf = buf.slice(cut + 2);
      if (frame.trim()) dispatch(frame);
    }
    if (done) {
      const tail = (buf + dec.decode()).replace(/\r\n/g, '\n').trim();
      if (tail) dispatch(tail);
      break;
    }
  }
}

async function runNeon({ job = 'talk', kind = null, system, prompt, tools = 'none', onText = () => {}, onSaid = () => {}, signal, timeoutMs = 120000 }) {
  if (signal?.aborted) throw new EngineError('stopped', 'Stopped.', 'neon');
  const cfg = neonMode();
  if (!cfg) throw new EngineError('missing', `${LABEL.neon} is not configured.`, 'neon');
  const thinkingLevel = neonThinkingLevel(job, kind);
  const maxOutputTokens = job === 'make' ? 16384 : 8192;
  const model = neonModelFor(job, kind);
  const started = Date.now();
  const ctl = new AbortController();
  let timedOut = false;
  const onAbort = () => ctl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, timeoutMs);
  let text = '', finalText = '', usage = null, okRun = false;

  try {
    if (cfg.mode === 'direct') {
      const apiBase = (process.env.TEAM_NEON_API_BASE || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
      const url = `${apiBase}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
      const payload = {
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          thinkingConfig: { thinkingLevel },
          maxOutputTokens,
        },
      };
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.key },
        body: JSON.stringify(payload),
        signal: ctl.signal,
      });
      if (!res.ok) {
        const raw = await res.text().catch(() => '');
        let j = null; try { j = JSON.parse(raw); } catch { /* plain text */ }
        const msg = j?.error?.message || raw.slice(0, 200);
        if (res.status === 401 || res.status === 403) throw new EngineError('signin', 'Gemini 4 Neon API key was rejected.', 'neon');
        if (res.status === 402) throw new EngineError('limit', 'Gemini 4 Neon API credits are out right now.', 'neon');
        if (res.status === 429 || res.status === 503 || res.status === 529) throw new EngineError('limit', msg || 'Gemini 4 Neon rate limit reached.', 'neon');
        throw explain('neon', msg || `HTTP ${res.status}`);
      }
      if (!res.body) throw new EngineError('failed', `${LABEL.neon} returned an empty response.`, 'neon');
      await readSse(res.body, (_event, data) => {
        const trimmed = data.trim();
        if (!trimmed || trimmed === '[DONE]') return;
        let obj;
        try { obj = JSON.parse(trimmed); } catch { return; }
        if (obj.error) throw explain('neon', obj.error.message || 'API error');
        const u = extractUsage('neon', obj);
        if (u) usage = u;
        for (const cand of obj.candidates ?? []) {
          for (const part of cand.content?.parts ?? []) {
            if (part?.thought === true) continue;
            if (typeof part?.text === 'string' && part.text.length > 0) {
              text += part.text;
              onText(part.text);
            }
          }
        }
      });
      finalText = text;
    } else {
      const url = `${cfg.proxyUrl}/v1/generate`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-ambition-pass': cfg.pass },
        body: JSON.stringify({ model, job, ...(kind ? { kind } : {}), system, prompt, thinkingLevel, maxOutputTokens, stream: true }),
        signal: ctl.signal,
      });
      if (!res.ok) {
        const raw = await res.text().catch(() => '');
        let data = null; try { data = JSON.parse(raw); } catch { /* plain text */ }
        throw mapNeonProxyError(res.status, data, raw.slice(0, 200));
      }
      const ctype = (res.headers.get('content-type') || '').toLowerCase();
      if (ctype.includes('text/event-stream') && res.body) {
        await readSse(res.body, (event, data) => {
          const trimmed = data.trim();
          if (!trimmed || trimmed === '[DONE]') return;
          let obj;
          try { obj = JSON.parse(trimmed); } catch { return; }
          if (event === 'delta') {
            if (typeof obj.text === 'string' && obj.text.length > 0) {
              text += obj.text;
              onText(obj.text);
            }
          } else if (event === 'done') {
            if (typeof obj.text === 'string' && obj.text.length > 0) {
              finalText = obj.text;
              if (!text) { text = obj.text; onText(obj.text); }
            }
            const u = extractUsage('neon', { usage: obj.usage ?? obj.usageMetadata });
            if (u) usage = u;
          } else if (event === 'error') {
            throw mapNeonProxyError(obj.status, obj, obj.message);
          }
        });
      } else {
        const obj = await res.json().catch(() => null);
        if (!obj) throw new EngineError('failed', `${LABEL.neon} returned an invalid response.`, 'neon');
        if (obj.error || obj.code) throw mapNeonProxyError(obj.status, obj, obj.message || obj.error);
        if (typeof obj.text === 'string' && obj.text.length > 0) {
          text = obj.text;
          finalText = obj.text;
          onText(obj.text);
        }
        const u = extractUsage('neon', { usage: obj.usage ?? obj.usageMetadata });
        if (u) usage = u;
      }
    }

    const outText = text || finalText;
    if (!outText && tools === 'none') throw new EngineError('failed', `${LABEL.neon} stopped without an answer.`, 'neon');
    if (outText) onSaid(outText);
    okRun = true;
    return { text: outText, final: finalText || outText, delivered: 'text' };
  } catch (e) {
    if (e instanceof EngineError) throw e;
    if (timedOut) throw new EngineError('timeout', `${LABEL.neon} took too long.`, 'neon');
    if (signal?.aborted) throw new EngineError('stopped', 'Stopped.', 'neon');
    throw explain('neon', e?.message || 'failed');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    recordUsage({ engine: 'neon', job, tools, command: commandSummary('neon', job, tools, kind), ms: Date.now() - started, ok: okRun, usage });
  }
}

export const warmUp = (id) => {
  if (id === 'neon') { const cfg = neonMode(); if (cfg?.mode === 'proxy') checkNeonHealth(cfg.proxyUrl).catch(() => {}); return; }
  if (ADAPTERS[id]?.bin()) ADAPTERS[id].prepare?.();
};
export const canReadFolders = (id) => !!ADAPTERS[id]?.folders;

export async function run({ id, job = 'talk', kind = null, system, prompt, cwd, tools = 'none', readDirs = [], onText = () => {}, onSaid = () => {}, onTool = () => {}, onBytes = () => {}, onThink = () => {}, signal, timeoutMs = 120000 }) {
  if (id === 'neon') return runNeon({ job, kind, system, prompt, tools, onText, onSaid, signal, timeoutMs });
  const a = ADAPTERS[id];
  if (!a?.bin()) throw new EngineError('missing', `${LABEL[id] ?? id} is not on this computer.`, id);
  if (signal?.aborted) throw new EngineError('stopped', 'Stopped.', id);
  await a.prepare?.();
  return new Promise((resolve, reject) => {
    const started = Date.now();
    // Anyone on this computer can list command lines, so nothing personal goes into one: prompts go through stdin and a private file.
    const tmp = tempDir(), systemFile = path.join(tmp, 'system.md');
    fs.writeFileSync(systemFile, system, { mode: 0o600 });
    const { cmd, args, input, cwd: dir, plain } = a.start({ job, kind, systemFile, system, prompt, cwd, tools, readDirs: a.folders ? readDirs : [] });
    const p = startProcess(cmd, args, { cwd: dir, env: childEnv(id), stdio: ['pipe', 'pipe', 'pipe'] });
    own(tmp, p);
    const s = { text: '', final: '', error: null, done: false, usage: null };
    let buf = '', err = '', ended = false, why = null;
    const end = (fn, v, ok) => {
      if (ended) return;
      ended = true; clearTimeout(timer); dropTemp(tmp); signal?.removeEventListener('abort', stop);
      recordUsage({ engine: id, job, tools, command: commandSummary(id, job, tools, kind), ms: Date.now() - started, ok, usage: s.usage || null });
      fn(v);
    };
    const stop = () => { why = new EngineError('stopped', 'Stopped.', id); killGroup(p); };
    const timer = setTimeout(() => { why = new EngineError('timeout', `${LABEL[id]} took too long.`, id); killGroup(p); }, timeoutMs);
    signal?.addEventListener('abort', stop);
    const on = { text: onText, said: onSaid, tool: onTool, bytes: onBytes, think: onThink, abort: () => killGroup(p) };
    p.stdin.on('error', () => {}); p.stdin.end(input);
    const readLine = (line) => { if (line[0] !== '{') return; let o; try { o = JSON.parse(line); } catch { return; } try { a.read(o, s, on); } catch (e) { s.error ??= e.message; } };
    p.stdout.setEncoding('utf8').on('data', (d) => {
      if (plain) { s.text += d; onText(d); return; }
      buf += d; let nl;
      while ((nl = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, nl); buf = buf.slice(nl + 1); readLine(line); }
    });
    p.stderr.setEncoding('utf8').on('data', (d) => { err = (err + d).slice(-3000); });
    p.on('error', (e) => end(reject, explain(id, e.message), false));
    p.on('close', (code) => {
      if (!plain && buf) readLine(buf.trim());
      if (why) return end(reject, why, false);
      if (s.error) return end(reject, explain(id, s.error), false);
      if ((code !== 0 && !s.done) || (!s.text && !s.final && tools === 'none')) return end(reject, code === null ? new EngineError('failed', `${LABEL[id]} was closed before it finished.`, id) : explain(id, s.warn || err || `exit ${code}`), false);
      end(resolve, { text: s.text || s.final, final: s.final || s.text, delivered: a.folders ? 'files' : 'text' }, true);
    });
  });
}

const version = (bin) => new Promise((r) => execFile(bin, ['--version'], { timeout: 5000, env: childEnv() }, (e, out) => r(e ? null : /\d+\.\d+[\w.-]*/.exec(out)?.[0] ?? null)));

/** Installed engines, and how much the player really uses each (by listing chat files). */
export async function detect(files, versions = new Map()) {
  const total = files.length || 1;
  const detectNeon = async () => {
    const cfg = neonMode();
    const model = neonModel();
    const copy = copyModel();
    const models = [...new Set([model, copy])];
    if (!cfg) {
      return { id: 'neon', label: LABEL.neon, installed: false, available: false, hosted: false, model, copyModel: copy, models, version: models.join(' + '), sessions: 0, lastUsed: null, share: 0 };
    }
    if (cfg.mode === 'direct') {
      return { id: 'neon', label: LABEL.neon, installed: true, available: true, hosted: false, model, copyModel: copy, models, version: models.join(' + '), sessions: 0, lastUsed: null, share: 0 };
    }
    const health = await checkNeonHealth(cfg.proxyUrl);
    const ok = Boolean(health.ok && health.enabled);
    const liveModel = health.model || model;
    const liveCopyModel = health.copyModel || copy;
    const liveModels = Array.isArray(health.models) && health.models.length ? health.models : [...new Set([liveModel, liveCopyModel])];
    return {
      id: 'neon',
      label: LABEL.neon,
      installed: ok,
      available: ok,
      hosted: true,
      model: liveModel,
      copyModel: liveCopyModel,
      models: liveModels,
      version: liveModels.join(' + '),
      sessions: 0,
      lastUsed: null,
      share: 0,
      ...(health.remainingToday !== null ? { remainingToday: health.remainingToday } : {}),
      ...(health.dailyLimit !== null ? { dailyLimit: health.dailyLimit } : {}),
    };
  };
  const [neonEntry, ...cliEntries] = await Promise.all([
    detectNeon(),
    ...Object.keys(ADAPTERS).map(async (id) => {
      const bin = ADAPTERS[id].bin(), mine = files.filter((f) => f.engine === id);
      if (bin && !versions.has(id)) versions.set(id, await version(bin));
      const last = mine.reduce((m, f) => Math.max(m, f.mtime), 0);
      return { id, label: LABEL[id], installed: !!bin, version: versions.get(id) ?? null, sessions: mine.length, lastUsed: last ? new Date(last).toISOString() : null, share: Math.round((mine.length / total) * 100) / 100 };
    }),
  ]);
  return [neonEntry, ...cliEntries];
}
/**
 * Who does which work, as the author's model-selection skill recommends: writing goes to Gemini, pages, worlds, games and
 * films (UI and animation) to Claude, code and tables to Codex, and Codex also gives the second review (the fact check).
 * Only an agent that is on this computer; otherwise the player's own choice does it.
 */
export const ROUTE = { doc: 'gemini', page: 'claude', world: 'claude', game: 'claude', film: 'claude', code: 'codex', table: 'codex' };
export const engineFor = (kind, engines, fallback) => (engines.some((e) => e.id === ROUTE[kind] && e.installed) ? ROUTE[kind] : fallback);
/** Errors that mean this agent cannot work right now (not signed in, not there, out of its limit): another agent can take the job. */
export const cannotWork = (e) => ['signin', 'missing', 'limit'].includes(e?.code);
export const reviewerFor = (engines, main) => (main !== 'codex' && engines.some((e) => e.id === 'codex' && e.installed) ? 'codex' : main);

export function chooseEngine(engines, saved, from = startedFrom()) {
  const ok = engines.filter((e) => e.installed);
  if (!ok.length) return null;
  const pick = ok.find((e) => e.id === saved);
  if (pick) return pick.id;
  const neon = ok.find((e) => e.id === 'neon');
  if (neon) return 'neon';
  const top = [...ok].sort((a, b) => (b.sessions ?? 0) - (a.sessions ?? 0))[0];
  const here = ok.find((e) => e.id === from);
  if (here && ((here.sessions ?? 0) > 0 || (top?.sessions ?? 0) <= 0)) return here.id;
  return (top ?? here ?? ok[0])?.id ?? null;
}
