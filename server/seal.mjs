// The seal round everything the AI makes. Used for the game's frame, the hidden check, saved copies and the hosted sample.
// The headers close the network for fetch, images, scripts, forms and frames. Two things get past headers in browsers:
// WebRTC and <link rel=preconnect>. So the first script in every made page takes them away, and every way to open a child frame, which would bring a fresh WebRTC with it. Trusted Types guards
// the ways to write tags from a string. Checked by test/seal.mjs.
// What is left: Chrome looks up the name of an address that a page tries to move to, and only then refuses the move.
const TAGS = ['iframe', 'frame', 'frameset', 'object', 'embed', 'link', 'portal', 'fencedframe'];

// Runs in the page. No comments inside: it goes out as one line. `define` loses "extends"; the last part is for browsers without Trusted Types.
function guard(tags) {
  const bind = Function.prototype.call.bind.bind(Function.prototype.call), low = bind(''.toLowerCase), has = bind(''.includes), cut = bind(''.slice), at = bind(''.lastIndexOf);
  const no = () => { throw new Error('This is not allowed in a made page.'); }, set = (o, k, value) => { try { Object.defineProperty(o, k, { value, writable: false, configurable: false }); } catch { } };
  const tag = (n) => { n = low(`${n}`); n = cut(n, at(n, ':') + 1); for (let i = 0; i < tags.length; i++) if (n === tags[i]) no(); };
  const html = (s) => { s = `${s}`; const l = low(s); for (let i = 0; i < tags.length; i++) if (has(l, `<${tags[i]}`) || (has(l, 'xmlns') && has(l, `:${tags[i]}`))) no(); if (has(l, 'http-equiv')) no(); return s; };
  for (const k of Object.getOwnPropertyNames(window)) if (/^(?:webkit)?RTC|^XSLTProcessor$|^WebTransport|^SharedWorker$/.test(k)) set(window, k, undefined);
  const D = Document.prototype, make = D.createElement, makeNS = D.createElementNS, call = Reflect.apply, define = customElements.define, reg = customElements;
  set(D, 'createElement', function (n, o) { n = `${n}`; tag(n); return call(make, this, o?.is ? [n, o] : [n]); });
  set(D, 'createElementNS', function (ns, n) { n = `${n}`; tag(n); return call(makeNS, this, [ns, n]); });
  set(CustomElementRegistry.prototype, 'define', function (n, c) { return call(define, reg, [n, c]); });
  set(D, 'execCommand', no); set(window, 'open', no);
  if (window.trustedTypes) trustedTypes.createPolicy('default', { createHTML: html, createScript: (s) => s, createScriptURL: (s) => s });
  else {
    const wrap = (o, k) => { const f = o?.[k]; if (f) set(o, k, function (...a) { for (let i = 0; i < a.length; i++) if (typeof a[i] !== 'object') a[i] = html(a[i]); return call(f, this, a); }); };
    const put = (o, k) => { const d = Object.getOwnPropertyDescriptor(o, k); if (d?.set) Object.defineProperty(o, k, { get: d.get, set(v) { call(d.set, this, [html(v)]); }, configurable: false }); };
    put(Element.prototype, 'innerHTML'); put(Element.prototype, 'outerHTML'); put(ShadowRoot.prototype, 'innerHTML');
    for (const [o, k] of [[Element.prototype, 'insertAdjacentHTML'], [Element.prototype, 'setHTMLUnsafe'], [ShadowRoot.prototype, 'setHTMLUnsafe'], [Document, 'parseHTMLUnsafe'], [D, 'write'], [D, 'writeln'], [DOMParser.prototype, 'parseFromString'], [Range.prototype, 'createContextualFragment']]) wrap(o, k);
  }
  document.currentScript?.remove();
}

const GUARD = `<script>(${guard.toString().replace(/\s*\n\s*/g, ' ')})(${JSON.stringify(TAGS)})</script>`;
const STATIC = new RegExp(`<(?=/?(?:${TAGS.join('|')})\\b)`, 'gi');

/** The rules for a made page. `own`: addresses its own files may come from. */
export const rules = (own = '') => `default-src 'none'; script-src ${own} 'unsafe-inline' data:; style-src ${own} 'unsafe-inline'; img-src ${own} data: blob:; media-src ${own} data: blob:; font-src ${own} data:; connect-src 'none'; form-action 'none'; base-uri 'none'; require-trusted-types-for 'script'; trusted-types default`.replace(/ +/g, ' ');

/** What is in a made page that it may not have. Told to the maker, so that it does not lose a piece without knowing why. */
export const forbidden = (html) => [...new Set([...html.matchAll(new RegExp(`<(${TAGS.join('|')})\\b|\\b(RTCPeerConnection|RTCDataChannel)\\b`, 'gi'))].map((m) => (m[1] ? `<${m[1].toLowerCase()}>` : m[2])))];

/**
 * A made page with the guard as its very first script: our doctype, `head` (the rules, where no header carries them) and
 * the guard come before any byte of the page, so nothing in it runs first. No pattern decides where the page's own start
 * ends: a browser ends a comment at "--!>" or "<!-->" too. Its own doctype after ours is ignored by the browser.
 * On the first line, so that line numbers in errors stay right.
 */
export function seal(html, head = '') {
  // Everywhere, scripts too: what looks like a script to a pattern (one inside a comment or an attribute) may not be one to
  // the browser. The game refuses a page that has these words at all (forbidden), so in a page it hands over nothing changes.
  const body = String(html).replace(STATIC, '<x-').replace(/http-equiv/gi, 'data-was');
  return `<!doctype html>${head}${GUARD}${body}`;
}

const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
/** One file to send to somebody: the sealed page in a sealed frame, so that it can reach nothing wherever it is opened. */
export function portable(html, title) {
  const t = attr(String(title)).replace(/</g, '&lt;');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${rules()}; frame-src 'none'"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${t}</title><style>html,body,iframe{margin:0;width:100%;height:100%;border:0;display:block;overflow:hidden}</style></head><body><iframe title="${t}" sandbox="allow-scripts allow-pointer-lock" allow="fullscreen" onload="this.focus()" srcdoc="${attr(seal(html))}"></iframe></body></html>\n`;
}
