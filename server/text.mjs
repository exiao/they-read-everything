// Text helpers shared by the log reader and the model calls.
// Redaction and the injected-text patterns started in app/src/journey/trace-extract.ts.

const SECRETS = [
  /-----BEGIN [A-Z ]{0,30}PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z ]{0,30}PRIVATE KEY(?: BLOCK)?-----|$)/g,
  /\bsk-[A-Za-z0-9_-]{12,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{12,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{12,}/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bxox[abeprs]-[A-Za-z0-9-]{10,}/g,
  /\bhttps:\/\/hooks\.slack\.com\/\S+/g,
  /\bAIza[0-9A-Za-z_-]{20,}/g,
  /\bya29\.[0-9A-Za-z_-]{20,}/g,
  /\bglpat-[A-Za-z0-9_-]{12,}/g,
  /\b(?:sk|pk|rk|whsec)_(?:live_|test_)?[A-Za-z0-9]{12,}/g,
  /\b(?:hf|npm|pypi|rnd|phx|phc|dop_v1|lin_api|ntn|secret)_[A-Za-z0-9_]{16,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*)?/g,
  /\b(?:Bearer|Basic)\s{1,5}(?=[A-Za-z0-9._~+/=-]*\d)[A-Za-z0-9._~+/=-]{12,}/g,
];
// name = value, "password is hunter2": keep the name, drop the value.
const ASSIGNED = /((?:[A-Za-z0-9]+[_-]){0,4}(?:api[_ -]?key|access[_ -]?key|secret[_ -]?key|private[_ -]?key|token|secret|passwd|password|passcode|passphrase|pwd|otp)s?["']?\s*(?:=|:|=>|\bis\b:?)\s*["'`]?)([^\s"'`,;]{4,})/gi;
const PLAIN_AFTER_IS = /^(?:wrong|right|not|the|a|an|too|missing|expired|invalid|in|on|set|still|required|working|broken|there|being|what|correct|incorrect|gone|used|stored|safe|bad|good|empty|null|undefined|true|false|optional|\[redacted\])[.!?)]*$/i;
const URL_LOGIN = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi;
const URL_SECRET = /([?&#](?:k|key|api_?key|token|access_token|refresh_token|id_token|code|sig|signature|secret|auth|password|x-amz-[a-z-]+)=)[^&\s#"')]+/gi;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const FILE_ENDINGS = new Set(['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'avif', 'ico', 'pdf', 'wav', 'webm', 'json', 'csv', 'txt', 'html', 'css', 'js', 'mjs', 'ts', 'tsx', 'yml', 'yaml', 'log']);
const PHONE = /(?<![\w.:/-])(?:\+\d{1,3}[\s.-]?(?:\(?\d{1,4}\)?[\s.-]?){2,5}\d{2,4}|\(\d{3}\)\s?\d{3}[\s.-]?\d{4}|\d{3}[\s.-]\d{3}[\s.-]\d{4}|1[\s.-]\d{3}[\s.-]\d{3}[\s.-]\d{4})(?![\w-]|\.\d)/g;
const CARD = /(?<![\w.-])\d(?:[ -]?\d){12,18}(?![\w-]|\.\d)/g;
const SSN = /(?<![\w-])\d{3}-\d{2}-\d{4}(?![\w-])/g;
const LONG = /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{28,}(?![A-Za-z0-9_-])/g;
const UNSAFE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u034f\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]|\udb40[\udc00-\udc7f]/g;

const luhn = (s) => {
  let sum = 0, alt = false;
  for (let i = s.length - 1; i >= 0; i--) { let n = +s[i]; if (alt && (n *= 2) > 9) n -= 9; sum += n; alt = !alt; }
  return sum % 10 === 0;
};

/** Takes keys, tokens, passwords, emails and phone numbers out. Everything that is stored or sent has been through here. */
export function redact(s) {
  if (!s) return '';
  let out = String(s).replace(UNSAFE, ' ');
  for (const re of SECRETS) out = out.replace(re, '[redacted]');
  out = out.replace(URL_LOGIN, '$1[redacted]@').replace(URL_SECRET, '$1[redacted]');
  out = out.replace(ASSIGNED, (m, name, value) => {
    const spoken = /\bis\b:?\s*["'`]?$/i.test(name) || /:\s+["'`]?$/.test(name);
    if (spoken && (PLAIN_AFTER_IS.test(value) || (/:\s*["'`]?$/.test(name) && /^[a-z]+[.!?)]*$/.test(value) && !/pass|pwd|otp/i.test(name)))) return m;
    if (/^(?:process\.env|os\.environ|\$\{?[A-Z_]+|<[a-z])/i.test(value)) return m;
    return `${name}[redacted]`;
  });
  out = out.replace(EMAIL, (m) => (FILE_ENDINGS.has(m.slice(m.lastIndexOf('.') + 1).toLowerCase()) && !/\.[a-z]{2,}\.[a-z]+$/i.test(m.slice(m.indexOf('@')))) ? m : '[redacted]');
  out = out.replace(SSN, '[redacted]').replace(PHONE, '[redacted]');
  out = out.replace(CARD, (m) => luhn(m.replace(/\D/g, '')) ? '[redacted]' : m);
  // A long run that mixes lower case, upper case and digits is a key, not a word. Plain hex of 40 or more is too.
  out = out.replace(LONG, (m) => (/[a-z]/.test(m) && /[A-Z]/.test(m) && /\d.*\d/.test(m) && !/^(?:[a-z]+|[A-Z]?[a-z]+|\d{1,4})(?:[-_](?:[A-Za-z][a-z]*|\d{1,4}))+$/.test(m)) || /^[0-9a-f]{40,}$/i.test(m) ? '[redacted]' : m);
  return out;
}

export const squash = (s) => String(s ?? '').replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim();

export function trimTo(s, max) {
  s = squash(s);
  if (s.length <= max) return s;
  const cut = s.lastIndexOf(' ', max);
  return s.slice(0, cut > max * 0.6 ? cut : max).trim();
}

/** Model-written speech: no em dashes, no markdown, one line. Never used on the player's own quotes. */
export const speech = (s, max = 400) => {
  const t = squash(String(s ?? '').replace(/\s*[\u2014\u2013]\s*/g, ', ').replace(/\*\*|__|`/g, ''));
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return end > max * 0.4 ? cut.slice(0, end + 1) : trimTo(t, max);
};

// This line is in every prompt the game sends, so that its own calls never come back as the player's words.
export const OWN_MARK = '[ambition-team game call]';

// Harness tags have a hyphen or an underscore in the name; tags people type (<div>, <b>) do not.
const BLOCK = /<([a-z]+(?:[-_][a-z]+)+|skill|heartbeat|instructions|image)\b[^>]*>[\s\S]*?<\/\1\b[^>]*>/gi;
const INJECTED = [
  /^<(?:system|command|local-command|environment|user_instructions|user-prompt|instructions|turn_aborted|task-|subagent|teammate|cross-session|peer|agent-|bash-|skill|heartbeat|scheduled|automation|send_user_message|hook|persisted|external_|codex_|permissions|collaboration|app-context|plugins)/i,
  /^Caveat: The messages below/, /^# AGENTS\.md/i, /^AGENTS\.md instructions/i, /^\[Request interrupted/i,
  /^This session is being continued from a previous conversation/i, /^Base directory for this skill:/i,
  /^\[(?:Workflow harness|SYSTEM NOTIFICATION|Automation|Scheduled|Cron|Heartbeat|Image:|Tool result|Cross-session)/i,
  /^(?:Automation|Scheduled task|Cron job)\s*(?::|ID\b)/i, /^Stop hook feedback/i, /^The next (?:image|file|attachment) is untrusted/i, /^Another (?:Claude|agent) session/i,
  /^You are (?:a|an|the) (?:sub-?agent|teammate|worker|reviewer agent|Claude agent)\b/i, /^Please continue the conversation from where we left/i,
  /^(?:Continue from where you left off\.?|No response requested\.?)$/i, /^Another language model started to solve this problem/i,
];
const REQUEST_MARK = /^#{1,3}\s*My request(?: for [A-Za-z ]+)?:?\s*$/im;

/** What the person typed inside one "user" message, or '' when a program wrote it. */
export function typedText(raw) {
  if (!raw || raw.includes(OWN_MARK)) return '';
  let t = String(raw);
  const args = /<command-args>([\s\S]*?)<\/command-args>/i.exec(t);
  if (/<command-name>/i.test(t)) return args ? squash(args[1].replace(BLOCK, ' ')) : '';
  if (/^\s*<(?:bash-input|local-command)/i.test(t)) return '';
  const mark = REQUEST_MARK.exec(t);
  if (mark) t = t.slice(mark.index + mark[0].length);
  else if (/^\s*# (?:Files mentioned by the user|Context from my IDE|Browser comments|In app browser)/i.test(t)) return '';
  t = t.replace(BLOCK, ' ').replace(/\[Image(?: #\d+|: [^\]]*)\]/gi, ' ').replace(/<\/?image\b[^>]*>/gi, ' ').trim();
  if (INJECTED.some((r) => r.test(t))) return '';
  return squash(t.replace(/\[(\$[\w:-]+)\]\([^)]*\)/g, '$1')); // a skill picked from a menu: keep its name
}

const WRONG = [
  /^(?:no\b|nope|don'?t|stop\b|wrong|ugh|never\b|you keep|way too|too (?:long|much|slow|many|wordy|generic)|this (?:isn'?t|doesn'?t|sucks|makes no|is (?:wrong|bad|not|slop|too))|that'?s (?:not|wrong)|these don'?t|still (?:not|wrong|broken|the same|too)|not (?:what|that|like)|tl;?dr)/i,
  /\b(?:not what i|you should have|i (?:already )?(?:said|told you|asked)|makes no sense|try again|doesn'?t work|didn'?t work|does not work|not working|still broken|too wordy|why (?:did|didn'?t|are|is it still) you|you (?:forgot|missed|ignored|didn'?t)|redo (?:this|it)|sounds like ai|ai slop|slop)\b/i,
];
export const isCorrection = (t) => t.length >= 3 && t.length <= 400 && WRONG.some((r) => r.test(t));
export const isAngry = (t) => /\b(?:wtf|fuck\w*|shit\w*|damn|ugh+|terrible|awful|horrible|garbage|useless|sucks|annoying|ridiculous)\b|!{2,}|\?{2,}/i.test(t) || (t.length > 12 && t === t.toUpperCase() && /[A-Z]{4}/.test(t));

const STOP = new Set('the a an and or but for with that this from into your you have has had make just some more only when what where which there their they them then than also very here it its is are was were be been do does did can could should would will i im me my we our us to of in on at by as so if not no yes ok please now about up out all any get let like want need use using one'.split(' '));
export const words = (s) => (String(s).toLowerCase().replace(/[\u2019']/g, '').match(/[a-z0-9]{2,}/g) ?? []).filter((w) => !STOP.has(w));
/** Cheap stem, so that "screens" meets "screen" and "launching" meets "launch". */
export const stem = (w) => w.length > 4 ? w.replace(/(?:ing|ers|er|ed|es|s)$/, '') : w;

const flat = (s) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').toLowerCase();
/** Finds a quote in a text ignoring case, spacing and curly quotes, and gives back the original letters. */
export function findQuote(text, quote) {
  const t = squash(text);
  const q = squash(quote).replace(/^["'\u201c\u2018]+|["'\u201d\u2019]+$/g, '').replace(/(?:\.\.\.|\u2026)$/, '').trim();
  if (q.length < 2) return null;
  const at = flat(t).indexOf(flat(q));
  return at < 0 ? null : t.slice(at, at + q.length);
}

/** Pulls whole top-level JSON objects out of text that is still arriving, whatever is written around them. */
export function jsonStream(onObject) {
  let buf = '', depth = 0, start = -1, inStr = false, esc = false, i = 0;
  return (chunk) => {
    buf += chunk;
    for (; i < buf.length; i++) {
      const c = buf[i];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"' && depth) inStr = true;
      else if (c === '{') { if (!depth++) start = i; }
      else if (c === '}' && depth && !--depth) {
        try { onObject(JSON.parse(buf.slice(start, i + 1))); } catch { /* not JSON: skip it */ }
        buf = buf.slice(i + 1); i = -1;
      }
    }
  };
}
