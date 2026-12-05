// Text helpers shared by the log reader and the model calls.
// Redaction and the injected-text patterns started in app/src/journey/trace-extract.ts.

const SECRETS = [
  /-----BEGIN [A-Z ]{0,30}PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z ]{0,30}PRIVATE KEY(?: BLOCK)?-----|$)/g,
  /\bsk-[A-Za-z0-9_-]{12,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{12,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{12,}/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bxox[abeprs]-[A-Za-z0-9-]{10,}/g,
  /\bhttps:\/\/(?:hooks\.slack\.com|(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks|[\w.-]*webhook[\w.-]*\.\w+|hooks\.zapier\.com)\/\S+/gi,
  /\bAIza[0-9A-Za-z_-]{20,}/g,
  /\bya29\.[0-9A-Za-z_-]{20,}/g,
  /\bglpat-[A-Za-z0-9_-]{12,}/g,
  /\b(?:sk|pk|rk|whsec)_(?:live_|test_)?[A-Za-z0-9]{12,}/g,
  /\b(?:hf|npm|pypi|rnd|phx|phc|dop_v1|lin_api|ntn|secret)_[A-Za-z0-9_]{16,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*)?/g,
  /\b(?:Bearer|Basic)\s{1,5}(?=[A-Za-z0-9._~+/=-]*(?:\d|[a-z][A-Z]|[A-Za-z]{24}))[A-Za-z0-9._~+/=-]{12,}/g,
  // 40 characters that mix cases and digits, with slashes or pluses: a cloud secret key.
  /(?<![A-Za-z0-9+/=_.-])(?=[A-Za-z0-9+/]*[+/])(?=[A-Za-z0-9+/]*[a-z])(?=[A-Za-z0-9+/]*[A-Z])(?=[A-Za-z0-9+/]*\d)(?![a-z]+\/[a-z]+\/)[A-Za-z0-9+/]{40}(?![A-Za-z0-9+/_.-])/g,
];
// name = value, "password is hunter2": keep the name, drop the value.
const NAMED = String.raw`((?:[A-Za-z0-9]+[_-]){0,4}(?:api[_ -]?key|access[_ -]?key|secret[_ -]?key|private[_ -]?key|token|secret|passwd|password|pass ?word|pa\u00dfwort|passwort|kennwort|contrase\u00f1a|mot de passe|senha|passcode|passphrase|pwd|otp)s?["']?\s*(?:=|:|=>|\bis\b:?)\s*`;
const ASSIGNED = new RegExp(`${NAMED}["'\`]?)([^\\s"'\`,;]{4,})`, 'gi');
// The same, in quotes and with spaces in it ("correct horse battery staple"): all of it goes, up to the closing quote.
const QUOTED_SECRET = new RegExp(`${NAMED})(["'\`])((?:(?!\\2)[^\\n]){1,200}?\\s(?:(?!\\2)[^\\n]){0,200}?)\\2`, 'gi');
const PLAIN_AFTER_IS = /^(?:wrong|right|not|the|a|an|too|missing|expired|invalid|in|on|set|still|required|working|broken|there|being|what|correct|incorrect|gone|used|stored|safe|bad|good|empty|null|undefined|true|false|optional|\[redacted\])[.!?)]*$/i;
const URL_LOGIN = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi;
const URL_SECRET = /([?&#](?:k|key|api_?key|token|access_token|refresh_token|id_token|code|sig|signature|secret|auth|password|x-amz-[a-z-]+)=)[^&\s#"')]+/gi;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// What stands right after an address or a login name is the password, also when nobody calls it one.
const mixed = (w) => w.length >= 6 && /[A-Za-z]/.test(w) && /[\d!@#$%^&*?]/.test(w) && !/^(?:https?:|\d+(?:st|nd|rd|th|am|pm|px|k|m|b|x|s)?[,.]?$|v?\d+(?:\.\d+)+$|\w+\.(?:md|csv|json|html?|js|ts|png|pdf)$)/i.test(w);
const AFTER_EMAIL = /(\[redacted\][)>\]]?)(\s*[,;:/|]\s*|\s+(?:and|with|pw|pass(?:word)?|pwd)\s*:?\s+|\s+)([^\s,;]{4,})/g;
const LOGIN = /(\b(?:log ?in|sign ?in|user(?:name)?|creds?|credentials?|account)\b[^\n/,:|]{0,30}\s*[/,:|]\s*)([^\s,;]{6,})/gi;
const BARE_PHONE = /(\b(?:call|phone|text|ring|mobile|cell|tel|whatsapp|sms|number is|reach (?:me|him|her|them))\b[^\d\n]{0,24})(\d{10,12})(?!\d)/gi;
const FILE_ENDINGS = new Set(['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'avif', 'ico', 'pdf', 'wav', 'webm', 'json', 'csv', 'txt', 'html', 'css', 'js', 'mjs', 'ts', 'tsx', 'yml', 'yaml', 'log']);
const PHONE = /(?<![\w.:/-])(?:\+\d{1,3}[\s.-]?(?:\(?\d{1,4}\)?[\s.-]?){2,5}\d{2,4}|\(\d{3}\)\s?\d{3}[\s.-]?\d{4}|\d{3}[\s.-]\d{3}[\s.-]\d{4}|1[\s.-]\d{3}[\s.-]\d{3}[\s.-]\d{4})(?![\w-]|\.\d)/g;
const CARD = /(?<![\w.-])\d(?:[ -]?\d){12,18}(?![\w-]|\.\d)/g;
const SSN = /(?<![\w-])\d{3}-\d{2}-\d{4}(?![\w-])/g;
const LONG = /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{28,}(?![A-Za-z0-9_-])/g;
const UNSAFE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/g;
const UNSEEN = /[\u00ad\u034f\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]|\udb40[\udc00-\udc7f]/g; // characters nobody sees: gone, not a space, or they would split a word
const visible = (s) => String(s ?? '').replace(UNSEEN, '').replace(UNSAFE, ' ');

const luhn = (s) => {
  let sum = 0, alt = false;
  for (let i = s.length - 1; i >= 0; i--) { let n = +s[i]; if (alt && (n *= 2) > 9) n -= 9; sum += n; alt = !alt; }
  return sum % 10 === 0;
};

/** Takes keys, tokens, passwords, emails and phone numbers out. Everything that is stored or sent has been through here. */
export function redact(s) {
  if (!s) return '';
  let out = visible(s);
  for (const re of SECRETS) out = out.replace(re, '[redacted]');
  out = out.replace(URL_LOGIN, '$1[redacted]@').replace(URL_SECRET, '$1[redacted]');
  out = out.replace(QUOTED_SECRET, '$1$2[redacted]$2');
  out = out.replace(ASSIGNED, (m, name, value) => {
    const spoken = /\bis\b:?\s*["'`]?$/i.test(name) || /:\s+["'`]?$/.test(name);
    if (spoken && (PLAIN_AFTER_IS.test(value) || (/:\s*["'`]?$/.test(name) && /^[a-z]+[.!?)]*$/.test(value) && !/pass|pwd|otp/i.test(name)))) return m;
    if (/^(?:process\.env|os\.environ|\$\{?[A-Z_]+|<[a-z])/i.test(value)) return m;
    return `${name}[redacted]`;
  });
  out = out.replace(EMAIL, (m) => (FILE_ENDINGS.has(m.slice(m.lastIndexOf('.') + 1).toLowerCase()) && !/\.[a-z]{2,}\.[a-z]+$/i.test(m.slice(m.indexOf('@')))) ? m : '[redacted]');
  out = out.replace(AFTER_EMAIL, (m, a, sep, w) => (mixed(w) || (/[/:|]|pw|pass/i.test(sep) && !/^\[|^https?/.test(w) && /^\S{6,}$/.test(w)) ? `${a}${sep}[redacted]` : m));
  out = out.replace(LOGIN, (m, a, w) => (mixed(w) && !w.startsWith('[') ? `${a}[redacted]` : m)).replace(BARE_PHONE, '$1[redacted]');
  out = out.replace(SSN, '[redacted]').replace(PHONE, '[redacted]');
  out = out.replace(CARD, (m) => luhn(m.replace(/\D/g, '')) ? '[redacted]' : m);
  // A long run that mixes lower case, upper case and digits is a key, not a word. Plain hex of 40 or more is too.
  out = out.replace(LONG, (m) => (/[a-z]/.test(m) && /[A-Z]/.test(m) && /\d.*\d/.test(m) && !/^(?:[a-z]+|[A-Z]?[a-z]+|\d{1,4})(?:[-_](?:[A-Za-z][a-z]*|\d{1,4}))+$/.test(m)) || /^[0-9a-f]{40,}$/i.test(m) ? '[redacted]' : m);
  return out;
}

export const squash = (s) => visible(s).replace(/\s+/g, ' ').trim();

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
  /^\[(?:Workflow harness|Artifact comment|SYSTEM NOTIFICATION|Automation|Scheduled|Cron|Heartbeat|Image:|Tool result|Cross-session)/i,
  /^(?:Automation|Scheduled task|Cron job)\s*(?::|ID\b)/i, /^Stop hook feedback/i, /^The next (?:image|file|attachment) is untrusted/i, /^Another (?:Claude|agent) session/i,
  /^You are (?:a|an|the) (?:sub-?agent|teammate|worker|reviewer agent|Claude agent)\b/i, /^Please continue the conversation from where we left/i,
  /^(?:Continue from where you left off\.?|No response requested\.?)$/i, /^Another language model started to solve this problem/i,
];
const REQUEST_MARK = /^#{1,3}\s*My request(?: for [A-Za-z ]+)?:?\s*$/im;

function messageBody(raw) {
  if (!raw || raw.includes(OWN_MARK)) return '';
  let t = String(raw);
  const args = /<command-args>([\s\S]*?)<\/command-args>/i.exec(t);
  if (/<command-name>/i.test(t)) return args ? args[1].replace(BLOCK, ' ') : '';
  if (/^\s*<(?:bash-input|local-command)/i.test(t)) return '';
  const mark = REQUEST_MARK.exec(t);
  if (mark) t = t.slice(mark.index + mark[0].length);
  else if (/^\s*# (?:Files mentioned by the user|Context from my IDE|Browser comments|In app browser)/i.test(t)) return '';
  t = t.replace(BLOCK, ' ').replace(/\[Image(?: #\d+|: [^\]]*)\]/gi, ' ').replace(/<\/?image\b[^>]*>/gi, ' ').trim();
  if (INJECTED.some((r) => r.test(t))) return '';
  t = t.replace(/\s*The next (?:image|file|attachment) is untrusted[\s\S]*$/i, '').replace(/@["\u201c]([^"\u201d\n]+)["\u201d]/g, (m, f) => `@${f.split(/[\\/]/).pop()}`); // what a browser tool added; an attached file's name
  return t.replace(/\[(\$[\w:-]+)\]\([^)]*\)/g, '$1'); // a skill picked from a menu: keep its name
}
/** Everything in one "user" message that a person sent, or '' when a program wrote it. */
export const typedText = (raw) => squash(messageBody(raw));

// Marks of a text that somebody else wrote and the person pasted: an AI's answer, a log, a mail, a chat.
const PASTED_LINE = /^\s*(?:\|.*\|\s*$|#{1,6}\s|[-*\u2022]\s+\*\*|\d+[.)]\s+\*\*|\*\*[^*\n]+\*\*|>\s|[\u23fa\u23bf\u2502\u251c\u2514\u256d\u2570]|at \S+.*:\d+|\[?\d{4}-\d\d-\d\d[T ]\d\d:\d\d|(?:Traceback|\w*Error|\w*Exception)\b.*:)/;
const PASTED_REST = /^\s*(?:(?:From|Sent|Subject|To|Cc): \S|-{2,} ?(?:Forwarded|Original)|[A-Z][\w.'-]*(?: [A-Z][\w.'-]*){0,3}\s+\[?\d{1,2}:\d\d\s?(?:AM|PM)?\]?\s*$)/;
const QUOTED = /["\u201c]([^"\u201c\u201d]{30,})["\u201d]/g;
/** -> { text: their own words, pasted: what they put in from elsewhere }. A quote may only ever come from `text`. */
export function typedParts(raw) {
  const body = messageBody(raw).replace(/\r/g, '').replace(/```[\s\S]*?(?:```|$)/g, (m) => `\n\n\u0001${m}\n\n`);
  const blocks = body.split(/\n\s*\n/).map((b) => ({ b, p: b.includes('\u0001') || b.split('\n').some((l) => PASTED_LINE.test(l)) }));
  const first = blocks.findIndex((x) => x.p), last = blocks.findLastIndex((x) => x.p), own = [], other = [];
  blocks.forEach((x, i) => {
    if (first >= 0 && i >= first && i <= last) { other.push(x.b); own.push('\u2026'); return; }
    const lines = x.b.split('\n'), cut = lines.findIndex((l) => PASTED_REST.test(l));
    if (cut >= 0 || other.rest) { other.rest = true; own.push(lines.slice(0, Math.max(0, cut)).join('\n')); other.push(lines.slice(Math.max(0, cut)).join('\n')); } else own.push(x.b);
  });
  const text = squash(own.join('\n').replace(QUOTED, (m, q) => { if (q.trim().split(/\s+/).length < 9) return m; other.push(q); return ' \u2026 '; })).replace(/(?:\u2026\s*){2,}/g, '\u2026 ').replace(/^\u2026\s*|\s*\u2026$/g, '');
  return { text, pasted: squash(other.join('\n').replace(/\u0001/g, '')) };
}

const WRONG = [
  /^(?:no\b|nope|don'?t|stop\b|wrong|ugh|never\b|you keep|way too|too (?:long|much|slow|many|wordy|generic)|this (?:isn'?t|doesn'?t|sucks|makes no|is (?:wrong|bad|not|slop|too))|that'?s (?:not|wrong)|these don'?t|still (?:not|wrong|broken|the same|too)|not (?:what|that|like)|tl;?dr)/i,
  /\b(?:not what i|you should have|i (?:already )?(?:said|told you|asked)|makes no sense|try again|doesn'?t work|didn'?t work|does not work|not working|still broken|too wordy|why (?:did|didn'?t|are|is it still) you|you (?:forgot|missed|ignored|didn'?t)|redo (?:this|it)|sounds like ai|ai slop|slop)\b/i,
];
export const isCorrection = (t) => t.length >= 3 && t.length <= 400 && WRONG.some((r) => r.test(t));
/** Stricter: only lines that say it got something wrong. For counting out loud. */
const COMPLAINT = [
  /^(?:no|nope|wrong|ugh)\b(?! (?:need|rush|worries|problem|i(?:'m| am| will|'ll)|one|more\b))|^(?:you keep|way too|too (?:long|much|slow|many|wordy|generic|big|small)|this (?:isn'?t|doesn'?t|sucks|makes no|is (?:wrong|bad|not|slop|too|still))|that'?s (?:not|wrong)|these don'?t|still (?:not|wrong|broken|the same|too)|not (?:what|that|like)|(?:it'?s|its) (?:still|not|wrong|too))/i,
  /\b(?:not what i|you should have|i (?:already )?(?:said|told you)|makes no sense|looks? (?:so |really |still )?(?:terrible|awful|horrible|ugly|bad|weak|off)|(?:is|are) (?:terrible|horrible|awful|useless)|you suck|(?:doesn'?t|didn'?t|does not|did not) work|not working|still broken|too wordy|why (?:did|didn'?t|are|is it still) you|you (?:forgot|missed|ignored|didn'?t|broke)|redo (?:this|it)|sounds like ai|ai slop)\b/i,
];
export const isComplaint = (t) => t.length >= 3 && t.length <= 240 && !/^no don'?t\b|^(?:why|how|what|when|should|can|could)\b(?! (?:did|didn'?t|are) you)/i.test(t) && (!/\?$/.test(t) || /^(?:why|ugh|no)\b/i.test(t)) && COMPLAINT.some((r) => r.test(t));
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
