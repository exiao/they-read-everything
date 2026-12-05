// Puts a delivered thing on screen: a doc, a table, a code change, a film, or a page or game in a sealed frame.
import { h } from './dom.js';
import { t } from './copy.js';

export const kindOf = (w) => w.kind || w.deliverable?.kind || 'doc';

export function renderWork(work) {
  const kind = kindOf(work);
  if (kind === 'doc' && work.text?.trim()) return h('div', { class: 'sheet-wrap', tabIndex: 0 }, h('article', { class: 'sheet' }, markdown(work.text)));
  if (kind === 'table') { const rows = work.data?.rows ? [work.data.columns || Object.keys(work.data.rows[0] || {}), ...work.data.rows.map((r) => (Array.isArray(r) ? r : Object.values(r)))] : csv(work.text || ''); if (rows.length) return grid(rows); }
  // A change to something a page shows: try the page first, the changed files one tap away.
  if (kind === 'code' && work.url && work.diff) return tabs([[t('view.try'), () => frame(work)], [(work.landed?.files || []).map((f) => f.file).join(', ') || t('kind.code'), () => diff(work.diff)]]);
  if (kind === 'code' && (work.diff || work.text)) return diff(work.diff || work.text);
  if (!work.url) return h('p', { class: 'viewer-note' }, t('view.empty'));
  if (/\.(mp4|webm)(\?|$)/.test(work.url))
    return h('video', { class: 'film', src: work.url, autoplay: true, loop: true, muted: true, playsInline: true, controls: true, onerror: (e) => e.target.replaceWith(h('p', { class: 'viewer-note' }, t('view.empty'))) });
  return frame(work);
}
// Generated code: no same-origin, no forms, no popups. It cannot see the game.
const frame = (work) => h('iframe', { class: 'frame', src: work.url, title: work.title, sandbox: 'allow-scripts allow-pointer-lock', allow: 'fullscreen', onload: (e) => e.target.focus({ preventScroll: true }) });
function tabs(list) {
  const stage = h('div', { class: 'tab-stage' }), bar = h('div', { class: 'tabs', role: 'tablist' });
  const show = (i) => { for (const [n, b] of [...bar.children].entries()) b.setAttribute('aria-selected', String(n === i)); stage.replaceChildren(list[i][1]()); };
  bar.append(...list.map(([label], i) => h('button', { type: 'button', role: 'tab', class: 'tab', onclick: () => show(i) }, label)));
  show(0);
  return h('div', { class: 'tabbed' }, bar, stage);
}

// A table as a table, first row as its head.
function grid([head, ...rows]) {
  const n = head.map((_, i) => rows.every((r) => !r[i] || /^[-+]?[$£€]?[\d.,]+%?$/.test(r[i].trim()))); // numbers line up on the right
  return h('div', { class: 'sheet-wrap', tabIndex: 0 }, h('div', { class: 'sheet wide table' }, h('table', {},
    h('thead', {}, h('tr', {}, head.map((c, i) => h('th', { class: n[i] ? 'n' : '' }, c)))),
    h('tbody', {}, rows.map((r) => h('tr', {}, head.map((_, i) => h('td', { class: n[i] ? 'n' : '' }, r[i] ?? ''))))))));
}
// CSV with quoted fields, as spreadsheets write it.
export function csv(text) {
  const rows = [[]];
  let cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); }
    else cell += c;
  }
  if (cell || rows.at(-1).length) rows.at(-1).push(cell);
  return rows.filter((r) => r.some((c) => c.trim()));
}
// A unified diff, one line at a time, added and removed lines marked.
function diff(text) {
  return h('div', { class: 'sheet-wrap code', tabIndex: 0 }, h('pre', { class: 'diff' }, text.split('\n').map((l) =>
    h('span', { class: /^(\+\+\+|---|diff |index )/.test(l) ? 'file' : l.startsWith('@@') ? 'hunk' : l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : '' }, l + '\n'))));
}

// Enough markdown for a finished piece of writing. Builds nodes, never HTML strings.
export function markdown(src) {
  const out = document.createDocumentFragment();
  const lines = String(src).replace(/\r/g, '').split('\n');
  let i = 0;
  const isList = (l) => /^\s*([-*+]|\d+[.)])\s+/.test(l);
  const special = (l) => !l.trim() || /^(#{1,6}\s|>|```|\s*([-*_])(\s*\2){2,}\s*$)/.test(l) || isList(l) || /^\s*\|.*\|\s*$/.test(l);
  while (i < lines.length) {
    const l = lines[i];
    let m;
    if (!l.trim()) { i++; continue; }
    if ((m = l.match(/^(#{1,6})\s+(.*)/))) { out.append(h('h' + Math.min(4, m[1].length + 1), {}, inline(m[2]))); i++; continue; }
    if (/^```/.test(l)) {
      const code = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) code.push(lines[i]);
      i++;
      out.append(h('pre', {}, h('code', {}, code.join('\n'))));
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.append(h('hr')); i++; continue; }
    if (/^>/.test(l)) {
      const q = [];
      while (i < lines.length && /^>/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ''));
      out.append(h('blockquote', {}, markdown(q.join('\n'))));
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++].trim().slice(1, -1).split('|').map((c) => c.trim()));
      const head = rows[1]?.every((c) => /^:?-+:?$/.test(c)) ? rows.splice(0, 2)[0] : null;
      out.append(h('div', { class: 'table' }, h('table', {},
        head && h('thead', {}, h('tr', {}, head.map((c) => h('th', {}, inline(c))))),
        h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, inline(c)))))))));
      continue;
    }
    if (isList(l)) {
      const ordered = /^\s*\d/.test(l);
      const items = [];
      while (i < lines.length && (isList(lines[i]) || (lines[i].trim() && /^\s{2,}/.test(lines[i])))) {
        if (isList(lines[i])) items.push(lines[i].replace(/^\s*([-*+]|\d+[.)])\s+/, ''));
        else items[items.length - 1] += ' ' + lines[i].trim();
        i++;
      }
      out.append(h(ordered ? 'ol' : 'ul', {}, items.map((x) => h('li', {}, inline(x.replace(/^\[[ xX]\]\s*/, ''))))));
      continue;
    }
    const para = [lines[i++]];
    while (i < lines.length && !special(lines[i])) para.push(lines[i++]);
    const p = h('p');
    para.forEach((x, n) => { if (n) p.append(h('br')); p.append(inline(x.trim())); });
    out.append(p);
  }
  return out;
}
function inline(s) {
  const f = document.createDocumentFragment();
  const re = /(`[^`]+`)|\*\*(.+?)\*\*|__(.+?)__|\*(?!\s)([^*]+?)\*|(?<!\w)_(?!\s)([^_]+?)_(?!\w)|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0, m;
  while ((m = re.exec(s))) {
    f.append(s.slice(last, m.index));
    if (m[1]) f.append(h('code', {}, m[1].slice(1, -1)));
    else if (m[2] || m[3]) f.append(h('strong', {}, inline(m[2] || m[3])));
    else if (m[4] || m[5]) f.append(h('em', {}, inline(m[4] || m[5])));
    else f.append(m[6], /^https?:/.test(m[7]) && m[7] !== m[6] ? ` (${m[7]})` : '');
    last = m.index + m[0].length;
  }
  f.append(s.slice(last));
  return f;
}
